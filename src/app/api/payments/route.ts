import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Payment, User } from "@/models";
import { createPayment, reconcileHamyonPayments } from "@/lib/services/payments";
import { sameOrigin } from "@/lib/security";

const schema = z.object({ amount: z.number().int().min(1_000).max(10_000_000) });

export async function GET() {
  try {
    const user = await requireUser();
    await connectDB();
    await reconcileHamyonPayments(String(user._id));
    const [payments, freshUser] = await Promise.all([
      Payment.find({ userId: user._id, provider: "hamyon" }).sort({ createdAt: -1 }).limit(20).lean<any[]>(),
      User.findById(user._id).select("balance").lean<any>(),
    ]);
    return NextResponse.json({ payments, balance: freshUser?.balance ?? 0 }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Sessiya topilmadi" }, { status: 401 });
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "So‘rov manbasi tasdiqlanmadi." }, { status: 403 });
  let user;
  try { user = await requireUser(); } catch { return NextResponse.json({ error: "Sessiya topilmadi" }, { status: 401 }); }
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "To‘ldirish summasi 1 000 dan 10 000 000 so‘mgacha bo‘lishi kerak." }, { status: 400 });
    const payment = await createPayment(String(user._id), parsed.data.amount);
    return NextResponse.json({ payment: {
      _id: String(payment._id), amount: payment.amount, baseAmount: payment.baseAmount,
      surcharge: payment.surcharge, card: payment.card, expiresAt: payment.expiresAt,
      status: payment.status, createdAt: payment.createdAt,
    } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Hamyon to‘lovi yaratilmadi.";
    return NextResponse.json({ error: message }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
