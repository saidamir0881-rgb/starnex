import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { payStars } from "@/lib/providers/paystars/service";
import { providerErrorResponse } from "@/lib/services/paystars-orders";

export async function GET() {
  try { await requireUser(); } catch { return NextResponse.json({ error: "Kirish kerak.", code: "unauthorized" }, { status: 401 }); }
  try {
    return NextResponse.json({ wallet: await payStars.getWallet() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const safe = providerErrorResponse(error);
    return NextResponse.json(safe.body, { status: safe.status, headers: { "Cache-Control": "no-store" } });
  }
}
