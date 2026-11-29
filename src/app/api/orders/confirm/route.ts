import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { confirmPurchase, providerErrorResponse } from "@/lib/services/paystars-orders";
import { rateLimit, sameOrigin } from "@/lib/security";

const schema = z.object({ draftId: z.string().regex(/^[a-f\d]{24}$/i) });

export async function POST(req: Request) {
  const limited = rateLimit(req, "paystars-order-confirm", 20, 60_000);
  if (limited) return limited;
  if (!sameOrigin(req)) return NextResponse.json({ error: "So‘rov manbasi tasdiqlanmadi.", code: "invalid_origin" }, { status: 403 });
  let user;
  try { user = await requireUser(); } catch { return NextResponse.json({ error: "Xarid qilish uchun sessiya kerak.", code: "unauthorized" }, { status: 401 }); }
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Tasdiqlash so‘rovi noto‘g‘ri.", code: "invalid_input" }, { status: 400 });
    const order = await confirmPurchase(String(user._id), parsed.data.draftId);
    return NextResponse.json({ order }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const safe = providerErrorResponse(error);
    return NextResponse.json(safe.body, { status: safe.status, headers: { "Cache-Control": "no-store" } });
  }
}
