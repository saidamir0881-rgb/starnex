import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Payment } from "@/models";
import { invalidCallback, readHamyonCallback } from "@/app/api/payments/hamyon/_shared";

export async function POST(request: Request) {
  const callback = await readHamyonCallback(request);
  if (!callback) return invalidCallback();
  await connectDB();
  const payment = await Payment.findOne({ _id: callback.order_id, provider: "hamyon", providerPaymentId: callback.payment_id, amount: Number(callback.amount) });
  if (!payment) return NextResponse.json({ ok: false }, { status: 404 });
  if (payment.status === "pending") {
    await Payment.updateOne({ _id: payment._id, status: "pending" }, { $set: { providerStatus: callback.status } });
  }
  return NextResponse.json({ ok: true });
}
