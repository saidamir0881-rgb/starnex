import { PayStarsClient } from "./client";
import {
  checkUsernameResponseSchema, providerOrderEnvelopeSchema, providerOrdersResponseSchema,
  quoteInputSchema, quoteResponseSchema, unwrapOrder, unwrapOrders, usernameSchema, walletResponseSchema,
} from "./schemas";
import type { PayStarsKind, PayStarsOrder, UsdQuote, UsdWallet, UsernameCheck } from "./types";

const safeImageUrl = (raw?: string | null) => {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !(url.hostname === "telesco.pe" || url.hostname.endsWith(".telesco.pe"))) return null;
    return url.toString();
  } catch { return null; }
};

export class PayStarsService {
  constructor(private readonly client = new PayStarsClient()) {}
  get configured() { return this.client.configured; }

  async getWallet(): Promise<UsdWallet> {
    return this.client.request("/usd/wallet", { schema: walletResponseSchema });
  }

  async checkUsername(rawUsername: string, kind: PayStarsKind): Promise<UsernameCheck> {
    const username = usernameSchema.parse(rawUsername);
    const result = await this.client.request("/check-username", {
      method: "POST", body: { username, kind }, schema: checkUsernameResponseSchema,
    });
    const normalized = usernameSchema.parse(result.username || username);
    if (!result.valid || (kind === "premium" && result.premium_active) || normalized.toLowerCase() !== username.toLowerCase() || !result.verification_token) {
      throw Object.assign(new Error(result.premium_active && kind === "premium" ? "Bu Telegram hisobida Premium allaqachon faol." : "Telegram username xarid uchun yaroqli emas."), { code: "username_invalid" as const });
    }
    return {
      valid: true,
      username: normalized,
      nickname: (result.nickname || normalized).slice(0, 100),
      photoUrl: safeImageUrl(result.photo_url),
      premiumActive: result.premium_active,
      verificationToken: result.verification_token,
      expiresIn: Math.min(result.verification_expires_in || 180, 180),
    };
  }

  async quote(input: { kind: "stars"; username: string; quantity: number } | { kind: "premium"; username: string; months: 3 | 6 | 12 }): Promise<UsdQuote> {
    const body = quoteInputSchema.parse(input);
    const result = await this.client.request("/usd/quote", { method: "POST", body, schema: quoteResponseSchema });
    if (!Number.isFinite(result.usd) || result.usd <= 0) throw new Error("PayStars quote ma’lumoti yaroqsiz");
    return { usd: Math.round(result.usd * 100) / 100 };
  }

  async buy(input: { kind: PayStarsKind; username: string; quantity?: number; months?: 3 | 6 | 12; verificationToken: string; maxUsd: number; idempotencyKey: string }): Promise<PayStarsOrder> {
    const username = usernameSchema.parse(input.username);
    if (input.kind === "stars" && (!Number.isSafeInteger(input.quantity) || (input.quantity as number) < 50 || (input.quantity as number) > 10_000)) throw new Error("Stars quantity is invalid");
    if (input.kind === "premium" && ![3, 6, 12].includes(input.months || 0)) throw new Error("Premium months are invalid");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.idempotencyKey)) throw new Error("Idempotency key is invalid");
    if (!Number.isFinite(input.maxUsd) || input.maxUsd <= 0 || !input.verificationToken) throw new Error("Purchase data is invalid");
    const product = input.kind === "stars"
      ? { quantity: input.quantity }
      : { months: input.months };
    const body = {
      username,
      ...product,
      verification_token: input.verificationToken,
      currency: "USD",
      max_usd: input.maxUsd,
    };
    const path = input.kind === "stars" ? "/stars/buy" : "/premium/buy";
    const response = await this.client.request(path, { method: "POST", body, idempotencyKey: input.idempotencyKey, schema: providerOrderEnvelopeSchema });
    const order = unwrapOrder(response);
    if (String(order.order_id).length > 100) throw new Error("PayStars order id is invalid");
    console.info(JSON.stringify({ event: "paystars.order_created", kind: input.kind, status: order.status }));
    return { order_id: order.order_id, status: order.status, cost: order.cost, balance: order.balance, username: order.username };
  }

  async getOrder(orderId: string): Promise<PayStarsOrder> {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(orderId)) throw new Error("Order id is invalid");
    const envelope = await this.client.request(`/order/${encodeURIComponent(orderId)}`, { schema: providerOrderEnvelopeSchema });
    const order = unwrapOrder(envelope);
    if (String(order.order_id) !== orderId) throw new Error("PayStars order id mismatch");
    return { order_id: order.order_id, status: order.status, cost: order.cost, balance: order.balance, username: order.username };
  }

  async getOrders(): Promise<PayStarsOrder[]> {
    const response = await this.client.request("/orders", { schema: providerOrdersResponseSchema });
    return unwrapOrders(response).map(order => ({ order_id: order.order_id, status: order.status, cost: order.cost, balance: order.balance, username: order.username }));
  }
}

export const payStars = new PayStarsService();
