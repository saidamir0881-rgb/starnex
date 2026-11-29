import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { payStars } from "@/lib/providers/paystars/service";
import { Order } from "@/models";
import { providerErrorResponse, updateFromProvider } from "@/lib/services/paystars-orders";

export async function GET() {
  let user;
  try { user = await requireUser(); } catch { return NextResponse.json({ error: "Kirish kerak.", code: "unauthorized" }, { status: 401 }); }
  try {
    await connectDB();
    const [providerOrders, localOrders] = await Promise.all([
      payStars.getOrders(),
      Order.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50).lean<any[]>(),
    ]);
    const byId = new Map(providerOrders.map(order => [String(order.order_id), order]));
    const reconciled = await Promise.all(localOrders.map(async order => {
      const remote = order.providerOrderId ? byId.get(String(order.providerOrderId)) : undefined;
      return remote && order.provider === "paystars" ? updateFromProvider(order, remote) : order;
    }));
    return NextResponse.json({ orders: reconciled }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const safe = providerErrorResponse(error);
    return NextResponse.json(safe.body, { status: safe.status, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST() {
  return NextResponse.json({ error: "Buyurtma tasdiqlash oynasi orqali yuborilishi kerak.", code: "confirmation_required" }, { status: 410 });
}
