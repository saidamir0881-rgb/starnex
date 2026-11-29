import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Order } from "@/models";
import { providerErrorResponse, retryPendingOrder, syncProviderOrder } from "@/lib/services/paystars-orders";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let user;
  try { user = await requireUser(); } catch { return NextResponse.json({ error: "Kirish kerak.", code: "unauthorized" }, { status: 401 }); }
  try {
    const { id } = await params;
    await connectDB();
    const order = await Order.findOne({ _id: id, userId: user._id, provider: "paystars" }).lean<any>();
    if (!order) return NextResponse.json({ error: "Buyurtma topilmadi." }, { status: 404 });
    if (["pending", "processing"].includes(order.status) && !order.providerOrderId) {
      const retried = await retryPendingOrder(String(user._id), String(order._id));
      return NextResponse.json({ order: retried }, { headers: { "Cache-Control": "no-store" } });
    }
    const synced = ["pending", "processing"].includes(order.status) ? await syncProviderOrder(order) : order;
    return NextResponse.json({ order: synced }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const safe = providerErrorResponse(error);
    return NextResponse.json(safe.body, { status: safe.status, headers: { "Cache-Control": "no-store" } });
  }
}
