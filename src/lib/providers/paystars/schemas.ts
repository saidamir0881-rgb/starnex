import { z } from "zod";
export const paystarsConfigSchema=z.object({apiKey:z.string().min(1),baseUrl:z.url()});
export const providerOrderRequestSchema=z.object({username:z.string().regex(/^[A-Za-z0-9_]{5,32}$/),amount:z.number().int().positive(),idempotencyKey:z.string().min(12)});
