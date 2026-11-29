import { z } from "zod";

export const paystarsConfigSchema = z.object({ apiKey: z.string().min(1), baseUrl: z.url().refine(value => value.startsWith("https://")) });
export const usernameSchema = z.string().trim().transform(value => value.replace(/^@/, "")).pipe(z.string().regex(/^[A-Za-z0-9_]{5,32}$/));
export const kindSchema = z.enum(["stars", "premium"]);
export const verificationInputSchema = z.object({ username: usernameSchema, kind: kindSchema });
export const quoteInputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("stars"), username: usernameSchema, quantity: z.number().int().min(50).max(10_000) }),
  z.object({ kind: z.literal("premium"), username: usernameSchema, months: z.union([z.literal(3), z.literal(6), z.literal(12)]) }),
]);
const numeric = z.union([z.number(), z.string()]).transform(value => Number(value)).refine(value => Number.isFinite(value) && value >= 0);
export const quoteResponseSchema = z.object({ usd: numeric });

export const checkUsernameResponseSchema = z.object({
  valid: z.boolean(),
  username: usernameSchema.optional(),
  nickname: z.string().max(100).nullable().optional(),
  photo_url: z.union([z.string().url(), z.literal("")]).nullable().optional(),
  premium_active: z.boolean(),
  verification_token: z.string().min(8).max(4096).nullable().optional(),
  verification_expires_in: z.number().int().nonnegative().max(180).optional(),
});

const walletChainSchema = z.object({ address: z.string().max(256), memo: z.string().max(256).optional(), contract: z.string().max(256).optional(), qr_url: z.string().url().optional(), qr: z.string().url().optional(), enabled: z.boolean(), ttl_min: z.number().int().nonnegative().optional() });
export const walletResponseSchema = z.object({
  ok: z.literal(true),
  usd: z.object({ balance: numeric, micros: z.number().int().nonnegative().optional() }),
  min_deposit: numeric.optional(),
  ton: walletChainSchema.optional(),
  bsc: walletChainSchema.optional(),
  trc20: walletChainSchema.optional(),
});

export const providerOrderSchema = z.object({
  ok: z.boolean().optional(),
  order_id: z.union([z.string(), z.number()]).optional(),
  id: z.union([z.string(), z.number()]).optional(),
  status: z.enum(["pending", "processing", "completed", "failed"]),
  quantity: z.number().int().positive().optional(),
  months: z.number().int().positive().optional(),
  cost: numeric.optional(),
  balance: numeric.optional(),
  currency: z.string().optional(),
  username: usernameSchema.optional(),
}).passthrough().refine(order => order.order_id !== undefined || order.id !== undefined).transform(order => ({ ...order, order_id: order.order_id ?? order.id! }));
export const providerOrderEnvelopeSchema = z.union([providerOrderSchema, z.object({ order: providerOrderSchema }).passthrough(), z.object({ data: providerOrderSchema }).passthrough()]);
export const providerOrdersResponseSchema = z.union([
  z.array(providerOrderSchema),
  z.object({ orders: z.array(providerOrderSchema) }).passthrough(),
  z.object({ data: z.array(providerOrderSchema) }).passthrough(),
]);
export function unwrapOrder(value: z.infer<typeof providerOrderEnvelopeSchema>): z.infer<typeof providerOrderSchema> {
  if ("order" in value) return value.order as z.infer<typeof providerOrderSchema>;
  if ("data" in value) return value.data as z.infer<typeof providerOrderSchema>;
  return value as z.infer<typeof providerOrderSchema>;
}
export function unwrapOrders(value: z.infer<typeof providerOrdersResponseSchema>) {
  if (Array.isArray(value)) return value as z.infer<typeof providerOrderSchema>[];
  return ("orders" in value ? value.orders : value.data) as z.infer<typeof providerOrderSchema>[];
}
