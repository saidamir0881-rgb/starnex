import { randomInt, randomUUID } from "node:crypto";
import { connectDB } from "@/lib/db";
import { Payment } from "@/models";
import { createHamyonPayment, hasHamyonCredentials, isHamyonConfigured } from "@/lib/services/hamyon";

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
        if (/ochiq to‘lov|ochiq to'lov|bu summada|mavjud to‘lov|open payment/i.test(message)) continue;
        throw error;
      }
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  throw new Error("Hozir noyob to‘lov summasi ajratilmadi. Qayta urinib ko‘ring.");
}
