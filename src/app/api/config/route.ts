import { NextResponse } from "next/server";
import { payStars } from "@/lib/providers/paystars/service";
import { isHamyonConfigured } from "@/lib/services/hamyon";

export async function GET() {
  return NextResponse.json({ paystarsConfigured: payStars.configured, hamyonConfigured: isHamyonConfigured() }, { headers: { "Cache-Control": "no-store" } });
}
