import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Order, Pricing, PurchaseDraft, Transaction, User } from "@/models";
import { decryptSecret, encryptSecret } from "@/lib/security/token-vault";
import { PayStarsError, paystarsSafeMessage } from "@/lib/providers/paystars/client";
import { payStars } from "@/lib/providers/paystars/service";
import { usernameSchema } from "@/lib/providers/paystars/schemas";
import type { PayStarsKind, PayStarsOrder } from "@/lib/providers/paystars/types";

export class PurchaseFlowError extends Error {
  constructor(readonly httpStatus: number, readonly code: string, message: string, readonly refreshedDraft?: Record<string, unknown>) { super(message); }
}

export type PrepareInput = { productType: PayStarsKind; packageValue: number; telegramUsername: string };
export function publicDraft(draft: any) {
  return {
    id: String(draft._id), productType: draft.productType, packageValue: draft.packageValue,
    telegramUsername: draft.telegramUsername, nickname: draft.nickname, photoUrl: draft.photoUrl,
    premiumActive: draft.premiumActive, priceUzs: draft.productType === "stars" ? draft.packageValue * 200 : 0,
    verificationExpiresAt: draft.verificationExpiresAt,
  };
}
export function publicOrder(order: any) {
  const value = typeof order?.toObject === "function" ? order.toObject() : order;
  return { _id: String(value._id), productType: value.productType, packageValue: value.packageValue, telegramUsername: value.telegramUsername, price: value.price, currency: value.currency, status: value.status, provider: value.provider, providerOrderId: value.providerOrderId, providerStatus: value.providerStatus, failureReason: value.failureReason, createdAt: value.createdAt, updatedAt: value.updatedAt };
}

async function validateProduct(input: PrepareInput) {
  if (input.productType === "premium") {
    throw new PurchaseFlowError(422, "invalid_product", "Hozircha faqat Telegram Stars sotiladi.");
  } else {
    if (!Number.isSafeInteger(input.packageValue) || input.packageValue < 50 || input.packageValue > 10_000) throw new PurchaseFlowError(400, "invalid_product", "Stars miqdori 50 dan 10 000 gacha bo‘lishi kerak.");
    await connectDB();
    const exists = await Pricing.exists({ productType: "stars", packageValue: input.packageValue, isActive: true });
    if (!exists) throw new PurchaseFlowError(422, "invalid_product", "Bu Stars paketi hozir mavjud emas.");
  }
}

async function providerPreview(input: PrepareInput) {
  const check = await payStars.checkUsername(input.telegramUsername, input.productType);
  return { check };
}

export async function preparePurchase(userId: string, input: PrepareInput) {
  await validateProduct(input);
  await connectDB();
  const { check } = await providerPreview(input);
  const now = new Date();
  const draft = await PurchaseDraft.create({
    userId, productType: input.productType, packageValue: input.packageValue,
    telegramUsername: check.username, nickname: check.nickname, photoUrl: check.photoUrl,
    premiumActive: check.premiumActive, verificationTokenEncrypted: encryptSecret(check.verificationToken),
    verificationExpiresAt: new Date(now.getTime() + check.expiresIn * 1000),
    idempotencyKey: randomUUID(), state: "prepared",
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  });
  console.info(JSON.stringify({ event: "purchase.prepared", kind: input.productType }));
  return publicDraft(draft);
}

function providerStatus(status: PayStarsOrder["status"]) { return status; }
function toLocalStatus(status: PayStarsOrder["status"]) { return status; }

export async function updateFromProvider(order: any, result: PayStarsOrder) {
  if (result.username && usernameSchema.parse(result.username).toLowerCase() !== String(order.telegramUsername).toLowerCase()) throw new PayStarsError(502, "upstream_error");
  const nextStatus = toLocalStatus(providerStatus(result.status));
  const update: Record<string, unknown> = { status: nextStatus, providerStatus: result.status, providerOrderId: String(result.order_id) };
  if (result.cost !== undefined) update.providerCostUsd = result.cost;
  const clearToken = ["completed", "failed"].includes(nextStatus);
  const row = await Order.findOneAndUpdate(
    { _id: order._id, userId: order.userId, provider: "paystars", status: { $in: ["pending", "processing"] } },
    { $set: update, $unset: { providerSubmitLeaseUntil: 1, providerNextRetryAt: 1, ...(clearToken ? { verificationTokenEncrypted: 1 } : {}) } },
    { new: true },
  );
  const current = row || await Order.findById(order._id).lean<any>();
  if (result.status === "failed" && current && !current.balanceRefunded) await refundOrderBalance(current);
  return current;
}

async function refundOrderBalance(order: any) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const claimed = await Order.findOneAndUpdate(
        { _id: order._id, balanceRefunded: { $ne: true }, status: { $in: ["failed", "pending", "processing"] } },
        { $set: { balanceRefunded: true, status: "failed" } }, { new: true, session },
      );
      if (!claimed) return;
      await User.updateOne({ _id: claimed.userId }, { $inc: { balance: claimed.price } }, { session });
      await Transaction.create([{
        userId: claimed.userId, type: "refund", amount: claimed.price, status: "succeeded",
        description: "Bajarilmagan Stars buyurtmasi uchun balans qaytarildi", referenceId: `order-refund:${claimed._id}`,
      }], { session });
    });
  } finally { await session.endSession(); }
}

async function makeReplacement(userId: string, draft: any, code: string) {
  await PurchaseDraft.updateOne({ _id: draft._id, userId, state: { $in: ["prepared", "confirmed"] } }, { $set: { state: "superseded" } });
  try {
    const refreshed = await preparePurchase(userId, { productType: draft.productType, packageValue: draft.packageValue, telegramUsername: draft.telegramUsername });
    throw new PurchaseFlowError(409, code, paystarsSafeMessage(409, code), refreshed);
  } catch (error) {
    if (error instanceof PurchaseFlowError && error.refreshedDraft) throw error;
    if (error instanceof PayStarsError) throw new PurchaseFlowError(error.httpStatus, error.code, error.message);
    throw error;
  }
}

export async function confirmPurchase(userId: string, draftId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(draftId)) throw new PurchaseFlowError(404, "draft_not_found", "Tasdiqlash so‘rovi topilmadi.");
  let draft = await PurchaseDraft.findOne({ _id: draftId, userId }).select("+verificationTokenEncrypted");
  if (!draft) throw new PurchaseFlowError(404, "draft_not_found", "Tasdiqlash so‘rovi topilmadi yoki muddati tugagan.");
  if (draft.productType !== "stars") throw new PurchaseFlowError(422, "invalid_product", "Hozircha faqat Telegram Stars sotiladi.");
  if (draft.state === "superseded") throw new PurchaseFlowError(409, "verification_required", "Username tekshiruvini qayta bajaring.");

  const now = new Date();
  if (draft.state === "prepared") {
    if (draft.expiresAt <= now) throw new PurchaseFlowError(410, "draft_expired", "Tasdiqlash muddati tugadi. Xaridni qayta boshlang.");
    const priceUzs = draft.packageValue * 200;
    const buyer = await User.findById(userId).select("balance").lean<any>();
    if (!buyer || buyer.balance < priceUzs) {
      throw new PurchaseFlowError(402, "insufficient_uzs_balance", "Balansingizda mablag‘ yetarli emas. Avval so‘m balansingizni to‘ldiring.");
    }
    // Refresh an expiring recipient token before accepting the confirmation.
    if (draft.verificationExpiresAt.getTime() <= now.getTime() + 10_000) {
      return makeReplacement(userId, draft, "verification_required");
    }
    const freshQuote = await payStars.quote(draft.productType === "stars"
      ? { kind: "stars", username: draft.telegramUsername, quantity: draft.packageValue }
      : { kind: "premium", username: draft.telegramUsername, months: draft.packageValue as 3 | 6 | 12 });
    if (draft.quoteUsd != null && freshQuote.usd !== draft.quoteUsd) return makeReplacement(userId, draft, "price_changed");
    const shopWallet = await payStars.getWallet();
    if (shopWallet.usd.balance < freshQuote.usd) {
      throw new PurchaseFlowError(503, "shop_balance_low", "Stars xaridi vaqtincha mavjud emas. Do‘kon yetkazib berish balansini to‘ldirishi kerak.");
    }

    const session = await mongoose.startSession();
    try {
      let created: any;
      await session.withTransaction(async () => {
        const current = await PurchaseDraft.findOne({ _id: draftId, userId, state: "prepared", expiresAt: { $gt: new Date() } }).select("+verificationTokenEncrypted").session(session);
        if (!current) throw new PurchaseFlowError(409, "already_confirmed", "Bu xarid allaqachon tasdiqlangan.");
        const priceUzs = current.productType === "stars" ? current.packageValue * 200 : 0;
        const debitedUser = await User.findOneAndUpdate(
          { _id: userId, balance: { $gte: priceUzs } }, { $inc: { balance: -priceUzs } }, { new: true, session },
        );
        if (!debitedUser) throw new PurchaseFlowError(402, "insufficient_uzs_balance", "Balansingizda mablag‘ yetarli emas. Avval balansni to‘ldiring.");
        const [order] = await Order.create([{
          userId, productType: current.productType, packageValue: current.packageValue,
          starsAmount: current.productType === "stars" ? current.packageValue : undefined,
          premiumDuration: current.productType === "premium" ? current.packageValue : undefined,
          telegramUsername: current.telegramUsername, price: priceUzs, providerCostUsd: freshQuote.usd, currency: "UZS",
          status: "pending", provider: "paystars", idempotencyKey: current.idempotencyKey,
          verificationTokenEncrypted: current.verificationTokenEncrypted,
          verificationExpiresAt: current.verificationExpiresAt,
        }], { session });
        await Transaction.create([{
          userId, type: "purchase", amount: priceUzs, status: "succeeded",
          description: `${current.packageValue} Telegram Stars xaridi`, referenceId: `order:${order._id}`,
        }], { session });
        current.state = "confirmed";
        current.orderId = order._id;
        await current.save({ session });
        created = order;
      });
      draft = await PurchaseDraft.findById(draftId).select("+verificationTokenEncrypted");
      if (!draft) throw new PurchaseFlowError(404, "draft_not_found", "Xarid topilmadi.");
      return publicOrder(await submitConfirmedOrder(created || await Order.findOne({ userId, idempotencyKey: draft.idempotencyKey }).select("+verificationTokenEncrypted"), draft));
    } catch (error) {
      if (error instanceof PurchaseFlowError) throw error;
      // Duplicate submits may race on the unique user/idempotency index. Reuse the same persisted order.
      const persisted = await Order.findOne({ userId, idempotencyKey: draft.idempotencyKey }).select("+verificationTokenEncrypted");
      if (persisted) return publicOrder(await submitConfirmedOrder(persisted, draft));
      throw error;
    } finally { await session.endSession(); }
  }

  const existing = await Order.findOne({ _id: draft.orderId, userId, provider: "paystars" }).select("+verificationTokenEncrypted");
  if (!existing) throw new PurchaseFlowError(409, "order_not_ready", "Buyurtma tayyorlanmoqda. Birozdan keyin qayta tekshiring.");
  if (["completed", "failed", "cancelled", "refunded", "succeeded"].includes(existing.status)) return publicOrder(existing);
  return publicOrder(await submitConfirmedOrder(existing, draft));
}

async function submitConfirmedOrder(order: any, draft?: any) {
  if (order.providerOrderId) return syncProviderOrder(order);
  const now = new Date();
  const claimed = await Order.findOneAndUpdate({
    _id: order._id, userId: order.userId, provider: "paystars", status: { $in: ["pending", "processing"] }, providerOrderId: { $in: [null, ""] },
    $and: [
      { $or: [{ providerSubmitLeaseUntil: { $exists: false } }, { providerSubmitLeaseUntil: { $lte: now } }] },
      { $or: [{ providerNextRetryAt: { $exists: false } }, { providerNextRetryAt: { $lte: now } }] },
    ],
  }, { $set: { providerSubmitLeaseUntil: new Date(now.getTime() + 30_000) }, $inc: { providerAttemptCount: 1 } }, { new: true }).select("+verificationTokenEncrypted");
  if (!claimed) return Order.findById(order._id).lean<any>();
  order = claimed;
  try {
    const encryptedToken = order.verificationTokenEncrypted || draft?.verificationTokenEncrypted;
    if (!encryptedToken) throw new PurchaseFlowError(409, "verification_required", "Username tekshiruvini yangilang va xaridni qayta tasdiqlang.");
    const token = decryptSecret(encryptedToken);
    const result = await payStars.buy({
      kind: order.productType, username: order.telegramUsername,
      ...(order.productType === "stars" ? { quantity: order.packageValue } : { months: order.packageValue as 3 | 6 | 12 }),
      verificationToken: token, maxUsd: order.providerCostUsd, idempotencyKey: order.idempotencyKey,
    });
    return await updateFromProvider(order, result);
  } catch (error) {
    if (error instanceof PayStarsError && error.httpStatus === 409) {
      await Order.updateOne({ _id: order._id, status: { $in: ["pending", "processing"] } }, { $set: { status: "failed", failureReason: error.code }, $unset: { verificationTokenEncrypted: 1, providerSubmitLeaseUntil: 1, providerNextRetryAt: 1 } });
      await refundOrderBalance({ ...order.toObject(), status: "failed" });
      if (error.code === "price_changed" || error.code === "verification_required") return makeReplacement(String(order.userId), draft || order, error.code);
    }
    if (error instanceof PayStarsError && [400, 401, 402, 422].includes(error.httpStatus)) {
      await Order.updateOne({ _id: order._id, status: { $in: ["pending", "processing"] } }, { $set: { status: "failed", failureReason: error.code }, $unset: { verificationTokenEncrypted: 1, providerSubmitLeaseUntil: 1, providerNextRetryAt: 1 } });
      await refundOrderBalance({ ...order.toObject(), status: "failed" });
    }
    if (error instanceof PayStarsError && ![400, 401, 402, 409, 422].includes(error.httpStatus)) {
      const delaySeconds = error.httpStatus === 429 ? Math.max(error.retryAfterSeconds || 15, 1) : Math.min(60, 2 ** Math.min(Number(order.providerAttemptCount) || 1, 6));
      await Order.updateOne({ _id: order._id, status: { $in: ["pending", "processing"] } }, { $set: { providerNextRetryAt: new Date(Date.now() + delaySeconds * 1000) }, $unset: { providerSubmitLeaseUntil: 1 } });
    }
    // A timeout/503 is ambiguous: keep the same order and encrypted payload for a safe retry with its original key.
    if (error instanceof PayStarsError) throw new PurchaseFlowError(error.httpStatus, error.code, error.message);
    if (error instanceof PurchaseFlowError) {
      await Order.updateOne({ _id: order._id, status: { $in: ["pending", "processing"] } }, { $set: { status: "failed", failureReason: error.code }, $unset: { verificationTokenEncrypted: 1, providerSubmitLeaseUntil: 1, providerNextRetryAt: 1 } });
      await refundOrderBalance({ ...order.toObject(), status: "failed" });
      throw error;
    }
    console.error(JSON.stringify({ event: "purchase.submit_error", kind: order.productType }));
    throw new PurchaseFlowError(503, "temporarily_unavailable", paystarsSafeMessage(503));
  }
}

export async function syncProviderOrder(order: any) {
  if (!order.providerOrderId) return order;
  try {
    const result = await payStars.getOrder(String(order.providerOrderId));
    return await updateFromProvider(order, result);
  } catch (error) {
    if (error instanceof PayStarsError) throw new PurchaseFlowError(error.httpStatus, error.code, error.message);
    throw new PurchaseFlowError(503, "temporarily_unavailable", paystarsSafeMessage(503));
  }
}

export async function retryPendingOrder(userId: string, orderId: string) {
  await connectDB();
  const order = await Order.findOne({ _id: orderId, userId, provider: "paystars", status: { $in: ["pending", "processing"] } }).select("+verificationTokenEncrypted");
  if (!order) throw new PurchaseFlowError(404, "order_not_found", "Buyurtma topilmadi.");
  if (order.providerOrderId) return publicOrder(await syncProviderOrder(order));
  const draft = await PurchaseDraft.findOne({ orderId: order._id, userId }).select("+verificationTokenEncrypted");
  return publicOrder(await submitConfirmedOrder(order, draft));
}

export function providerErrorResponse(error: unknown) {
  if (error instanceof PurchaseFlowError) return { status: error.httpStatus, body: { error: error.message, code: error.code, ...(error.refreshedDraft ? { draft: error.refreshedDraft } : {}) } };
  if (error instanceof PayStarsError) return { status: error.httpStatus, body: { error: error.message, code: error.code, ...(error.retryAfterSeconds !== undefined ? { retryAfter: error.retryAfterSeconds } : {}) } };
  if (error && typeof error === "object" && "code" in error && error.code === "username_invalid") return { status: 422, body: { error: "Telegram username yoki tanlangan xizmat xarid uchun yaroqli emas.", code: "username_invalid" } };
  return { status: 503, body: { error: paystarsSafeMessage(503), code: "temporarily_unavailable" } };
}
