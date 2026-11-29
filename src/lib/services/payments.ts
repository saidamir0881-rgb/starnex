import mongoose from "mongoose";
import { randomInt, randomUUID } from "node:crypto";
import { connectDB } from "@/lib/db";
import { Payment, Transaction, User } from "@/models";
import { createHamyonPayment, getHamyonPaymentStatus, hamyonConfig, hasHamyonCredentials, isHamyonConfigured } from "@/lib/services/hamyon";

export async function createPayment(userId: string, baseAmount: number) {
  if (!isHamyonConfigured()) {
    throw new Error(hasHamyonCredentials()
      ? "Avtomatik to‘lov uchun saytni ochiq HTTPS domeniga joylash kerak."
      : "HamyonAPI sozlanmagan.");
  }
  await connectDB();
  const now = new Date();
  await Payment.updateMany({ status: { $in: ["pending", "awaiting_review"] }, expiresAt: { $lte: now } }, { $set: { status: "expired" } });
  for (let attempt = 0; attempt < 30; attempt++) {
    const surcharge = randomInt(1, 100);
    try {
      const payment = await Payment.create({
        userId, baseAmount, surcharge, amount: baseAmount + surcharge,
        expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
        provider: "hamyon", status: "pending", idempotencyKey: randomUUID()
      });
      try {
        const hamyon = await createHamyonPayment(payment.amount, String(payment._id));
        payment.providerPaymentId = hamyon.paymentId;
        payment.card = hamyon.card;
        payment.expiresAt = hamyon.expiresAt;
        await payment.save();
        return payment;
      } catch (error) {
        payment.status = "failed";
        await payment.save();
        const message = error instanceof Error ? error.message : "";
        if (/HAMYON_AMOUNT_BUSY|ochiq to‘lov|ochiq to'lov|bu summada|mavjud to‘lov|open payment/i.test(message)) continue;
        throw error;
      }
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  throw new Error("Hozir noyob to‘lov summasi ajratilmadi. Qayta urinib ko‘ring.");
}

export async function applyHamyonResult(input: { orderId: string; paymentId: string; amount: number; status: "paid" | "cancel" }) {
  await connectDB();
  const payment = await Payment.findOne({ _id: input.orderId, provider: "hamyon", providerPaymentId: input.paymentId, amount: input.amount });
  if (!payment) return "not_found" as const;
  if (payment.status === "succeeded" || payment.status === "failed") return payment.status;

  if (input.status === "cancel") {
    await Payment.updateOne({ _id: payment._id, status: { $in: ["pending", "expired"] } }, { $set: { status: "failed", providerStatus: "cancel" } });
    return "failed" as const;
  }

  let session: mongoose.ClientSession | undefined;
  try {
    session = await mongoose.startSession();
    const activeSession = session;
    await activeSession.withTransaction(async () => {
      const claimed = await Payment.findOneAndUpdate(
        { _id: payment._id, status: { $in: ["pending", "expired"] }, providerStatus: { $ne: "cancel" } },
        { $set: { status: "succeeded", providerStatus: "paid", reviewedAt: new Date() } },
        { new: true, session: activeSession },
      );
      if (!claimed) {
        const current = await Payment.findById(payment._id).session(activeSession);
        if (current?.status === "succeeded") return;
        throw new Error("Payment is no longer payable");
      }
      const updatedUser = await User.updateOne({ _id: claimed.userId }, { $inc: { balance: claimed.baseAmount } }, { session: activeSession });
      if (updatedUser.matchedCount !== 1) throw new Error("Payment owner not found");
      await Transaction.create([{
        userId: claimed.userId,
        type: "deposit",
        amount: claimed.baseAmount,
        status: "succeeded",
        description: "HamyonAPI tasdiqlagan balans to‘ldirish",
        referenceId: String(claimed._id),
      }], { session: activeSession });
    });
    return "succeeded" as const;
  } finally {
    await session?.endSession();
  }
}

async function reconcileHamyonPayment(payment: any) {
  const config = hamyonConfig();
  if (!config || !payment.providerPaymentId) return;
  const status = await getHamyonPaymentStatus(payment.providerPaymentId);
  const matches = String(status.payment_id) === String(payment.providerPaymentId)
    && String(status.order_id) === String(payment._id)
    && String(status.shop_id) === config.shopId
    && Number(status.amount) === payment.amount;
  if (!matches) return;
  if (status.status === "paid" || status.status === "cancel") {
    await applyHamyonResult({ orderId: String(payment._id), paymentId: payment.providerPaymentId, amount: payment.amount, status: status.status });
  } else if (typeof status.status === "string") {
    await Payment.updateOne({ _id: payment._id, status: { $in: ["pending", "expired"] } }, { $set: { providerStatus: status.status } });
  }
}

export async function reconcileHamyonPayments(userId: string) {
  await connectDB();
  const now = Date.now();
  const checkBefore = new Date(now - 15_000);
  const stillRelevantAfter = new Date(now - 60 * 60 * 1000);
  const candidates = await Payment.find({
    userId,
    provider: "hamyon",
    providerPaymentId: { $type: "string" },
    status: { $in: ["pending", "expired"] },
    createdAt: { $gte: stillRelevantAfter },
    $or: [{ statusCheckedAt: { $exists: false } }, { statusCheckedAt: { $lte: checkBefore } }],
  }).sort({ createdAt: -1 }).limit(10).lean<any[]>();

  await Promise.allSettled(candidates.map(async payment => {
    const claimed = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $in: ["pending", "expired"] }, $or: [{ statusCheckedAt: { $exists: false } }, { statusCheckedAt: { $lte: checkBefore } }] },
      { $set: { statusCheckedAt: new Date() } },
      { new: true },
    ).lean<any>();
    if (claimed) await reconcileHamyonPayment(claimed);
  }));
}
