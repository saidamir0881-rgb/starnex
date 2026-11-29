import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { usernameSchema } from "@/lib/providers/paystars/schemas";
import { preparePurchase, providerErrorResponse } from "@/lib/services/paystars-orders";
import { rateLimit, sameOrigin } from "@/lib/security";
import { z } from "zod";

const schema = z.object({
  productType: z.enum(["stars", "premium"]),
  packageValue: z.number().int().positive(),
  telegramUsername: usernameSchema,
});

export async function POST(req: Request) {
  const limited = rateLimit(req, "paystars-username-check", 10, 60_000);
  if (limited) return limited;
  if (!sameOrigin(req)) return NextResponse.json({ error: "So‘rov manbasi tasdiqlanmadi.", code: "invalid_origin" }, { status: 403 });
  let user;
  try { user = await requireUser(); } catch { return NextResponse.json({ error: "Xarid qilish uchun sessiya kerak.", code: "unauthorized" }, { status: 401 }); }
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Mahsulot yoki Telegram username noto‘g‘ri.", code: "invalid_input" }, { status: 400 });
    const draft = await preparePurchase(String(user._id), parsed.data);
    return NextResponse.json({ draft }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const safe = providerErrorResponse(error);
    return NextResponse.json(safe.body, { status: safe.status, headers: { "Cache-Control": "no-store" } });
  }
}
