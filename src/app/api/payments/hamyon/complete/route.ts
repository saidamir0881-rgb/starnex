import { NextResponse } from "next/server";
import { applyHamyonResult } from "@/lib/services/payments";
import { invalidCallback, readHamyonCallback } from "@/app/api/payments/hamyon/_shared";

export async function POST(request: Request) {
  const callback = await readHamyonCallback(request);
  if (!callback) return invalidCallback();
  if (callback.status !== "paid" && callback.status !== "cancel") return NextResponse.json({ ok: false }, { status: 400 });
  const amount = Number(callback.amount);
  if (!Number.isSafeInteger(amount)) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    const result = await applyHamyonResult({ orderId: callback.order_id, paymentId: callback.payment_id, amount, status: callback.status });
    if (result === "not_found") return NextResponse.json({ ok: false }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
