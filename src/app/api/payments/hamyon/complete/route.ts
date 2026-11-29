import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Payment, Transaction, User } from "@/models";
import { invalidCallback, readHamyonCallback } from "@/app/api/payments/hamyon/_shared";

export async function POST(request: Request) {
  const callback = await readHamyonCallback(request);
  if (!callback) return invalidCallback();
  if (callback.status !== "paid" && callback.status !== "cancel") return NextResponse.json({ ok: false }, { status: 400 });
  const amount = Number(callback.amount);
  if (!Number.isSafeInteger(amount)) return NextResponse.json({ ok: false }, { status: 400 });

  let session: mongoose.ClientSession | undefined;
  try {
    await connectDB();
    const payment = await Payment.findOne({ _id: callback.order_id, provider: "hamyon", providerPaymentId: callback.payment_id, amount });
    if (!payment) return NextResponse.json({ ok: false }, { status: 404 });
    if (payment.status === "succeeded" || payment.status === "failed") return NextResponse.json({ ok: true });

    if (callback.status === "cancel") {
      await Payment.updateOne({ _id: payment._id, status: { $in: ["pending", "expired"] } }, { $set: { status: "failed", providerStatus: "cancel" } });
      return NextResponse.json({ ok: true });
    }

    const activeSession = await mongoose.startSession();
    session = activeSession;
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
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  } finally {
    await session?.endSession();
  }
}
