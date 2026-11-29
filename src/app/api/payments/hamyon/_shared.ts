import { NextResponse } from "next/server";
import { isHamyonConfigured, verifyHamyonSignature } from "@/lib/services/hamyon";

export type HamyonCallback = { shop_id: string; payment_id: string; order_id: string; amount: string; status: string; sign: string };

export async function readHamyonCallback(request: Request): Promise<HamyonCallback | null> {
  let values: Record<string, unknown>;
  try {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body: unknown = await request.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) return null;
      values = body as Record<string, unknown>;
    } else {
      const form = await request.formData();
      values = Object.fromEntries(form.entries());
    }
  } catch {
    return null;
  }
  const asString = (key: string) => typeof values[key] === "string" || typeof values[key] === "number" ? String(values[key]) : "";
  const callback = {
    shop_id: asString("shop_id"),
    payment_id: asString("payment_id"),
    order_id: asString("order_id"),
    amount: asString("amount"),
    status: asString("status").toLowerCase(),
    sign: asString("sign"),
  };
  if (!isHamyonConfigured() || !callback.payment_id || !callback.order_id || !callback.status || !verifyHamyonSignature({ shopId: callback.shop_id, paymentId: callback.payment_id, amount: callback.amount, sign: callback.sign })) return null;
  return callback;
}

export const invalidCallback = () => NextResponse.json({ ok: false }, { status: 401 });
