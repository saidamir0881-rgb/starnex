import { timingSafeEqual, createHash } from "node:crypto";

const baseUrl = "https://hamyon-api.uz";

export function hamyonConfig() {
  const shopId = process.env.HAMYON_SHOP_ID?.trim();
  const shopKey = process.env.HAMYON_SHOP_KEY?.trim();
  const appUrl = process.env.APP_URL?.trim();
  let callbackHost = "";
  try { callbackHost = new URL(appUrl || "").hostname.toLowerCase(); } catch { return null; }
  if (!shopId || !shopKey || !appUrl?.startsWith("https://") || callbackHost === "localhost" || callbackHost.endsWith(".local")) return null;
  return { shopId, shopKey };
}

export function hasHamyonCredentials() {
  return Boolean(process.env.HAMYON_SHOP_ID?.trim() && process.env.HAMYON_SHOP_KEY?.trim());
}

export async function createHamyonPayment(amount: number, orderId: string) {
  const config = hamyonConfig();
  if (!config) throw new Error("Hamyon API sozlanmagan");

  const body = new URLSearchParams({
    shop_id: config.shopId,
    shop_key: config.shopKey,
    amount: String(amount),
    order_id: orderId,
  });
  const response = await fetch(`${baseUrl}/payment/create`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== "object") {
    throw new Error("Hamyon orqali to‘lov yaratilmadi. Qayta urinib ko‘ring.");
  }
  const result = data as Record<string, unknown>;
  if (typeof result.payment_id !== "string" || !result.payment_id || Number(result.amount) !== amount || typeof result.card !== "string") {
    if (typeof result.error === "string" && /ochiq to‘lov|ochiq to'lov|bu summada|mavjud to‘lov|open payment/i.test(result.error)) throw new Error("HAMYON_AMOUNT_BUSY");
    throw new Error("Hamyon orqali to‘lov yaratilmadi. Sozlamalarni tekshirib qayta urinib ko‘ring.");
  }
  const expireAt = Number(result.expire_at);
  const expiresIn = Number(result.expires_in);
  return {
    paymentId: result.payment_id,
    card: result.card,
    expiresAt: Number.isFinite(expireAt) && expireAt > 0
      ? new Date(expireAt * 1000)
      : new Date(Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 300) * 1000),
  };
}

export async function getHamyonPaymentStatus(paymentId: string) {
  const response = await fetch(`${baseUrl}/payment/status?payment_id=${encodeURIComponent(paymentId)}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== "object") throw new Error("Hamyon to‘lov holati olinmadi");
  return data as Record<string, unknown>;
}

export function verifyHamyonSignature(input: {
  shopId: string;
  paymentId: string;
  amount: string;
  sign: string;
}) {
  const config = hamyonConfig();
  if (!config || input.shopId !== config.shopId || !/^\d+$/.test(input.amount)) return false;
  const expected = createHash("md5")
    .update(`${config.shopId}${input.paymentId}${input.amount}${config.shopKey}`)
    .digest();
  let provided: Buffer;
  try {
    if (!/^[a-f\d]{32}$/i.test(input.sign)) return false;
    provided = Buffer.from(input.sign, "hex");
  } catch {
    return false;
  }
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export function isHamyonConfigured() {
  return hamyonConfig() !== null;
}
