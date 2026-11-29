import { z } from "zod";

const BASE_URL = "https://paystars.uz/api/v1";
const TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = 3;
const MAX_SERVER_WAIT_MS = 15_000;

export type PayStarsErrorCode = "not_configured" | "invalid_key" | "insufficient_balance" | "username_invalid" | "verification_required" | "price_changed" | "rate_limited" | "temporarily_unavailable" | "upstream_error";
export class PayStarsError extends Error {
  readonly httpStatus: number;
  readonly code: PayStarsErrorCode;
  readonly retryAfterSeconds?: number;
  constructor(httpStatus: number, code: PayStarsErrorCode, retryAfterSeconds?: number) {
    super(paystarsSafeMessage(httpStatus, code, retryAfterSeconds));
    this.httpStatus = httpStatus;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.name = "PayStarsError";
  }
}

export function paystarsSafeMessage(status: number, code?: string, retryAfter?: number) {
  if (status === 400) return "Buyurtma ma’lumotlarini tekshirib, qayta urinib ko‘ring.";
  if (status === 401) return "PayStars API kaliti yaroqsiz. Do‘kon egasi sozlamani tekshirishi kerak.";
  if (status === 402 || code === "insufficient_balance") return "PayStars USD balansi yetarli emas. Balansni USDT (TON, BEP20 yoki TRC20) bilan to‘ldiring.";
  if (status === 409 && code === "price_changed") return "Narx yangilandi. Yangi narxni ko‘rib, xaridni qayta tasdiqlang.";
  if (status === 409) return "Username tekshiruvi eskirgan. Username’ni qayta tekshirib tasdiqlang.";
  if (status === 422) return "Bu Telegram username yoki tanlangan xizmat hozir mavjud emas.";
  if (status === 429) return `So‘rov limiti vaqtincha to‘ldi. ${retryAfter && retryAfter > 0 ? `${retryAfter} soniyadan keyin` : "Birozdan keyin"} qayta urinib ko‘ring.`;
  if (status === 503 || code === "temporarily_unavailable") return "PayStars vaqtincha ishlamayapti. Birozdan keyin qayta urinib ko‘ring.";
  if (code === "not_configured") return "PayStars hali sozlanmagan. Do‘kon egasi server kalitini qo‘shishi kerak.";
  return "PayStars bilan bog‘lanishda xatolik. Buyurtmalar bo‘limidan holatni tekshiring.";
}

function retryAfterSeconds(value: string | null) {
  if (!value) return undefined;
  const seconds = Number(value);
  const parsed = Number.isFinite(seconds) ? seconds : (Date.parse(value) - Date.now()) / 1000;
  return Math.max(0, Math.ceil(parsed));
}

function sleep(ms: number) { return new Promise(resolve => setTimeout(resolve, ms)); }

function errorCode(payload: unknown) {
  const shape = z.object({ detail: z.object({ code: z.string().optional() }).passthrough().optional(), code: z.string().optional() }).passthrough().safeParse(payload);
  return shape.success ? shape.data.detail?.code || shape.data.code : undefined;
}

export class PayStarsClient {
  get configured() { return Boolean(process.env.PAYSTARS_API_KEY?.trim()); }

  async request<T>(path: string, options: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string; schema: z.ZodType<T> }): Promise<T> {
    const apiKey = process.env.PAYSTARS_API_KEY?.trim();
    if (!apiKey) throw new PayStarsError(503, "not_configured");
    if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Invalid PayStars path");

    const method = options.method || "GET";
    // Freeze the serialized body so retries cannot mutate the idempotent payload.
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      let response: Response;
      try {
        response = await fetch(`${BASE_URL}${path}`, {
          method,
          headers: {
            "X-API-Key": apiKey,
            Accept: "application/json",
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
          },
          body,
          cache: "no-store",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        console.warn(JSON.stringify({ event: "paystars.network_error", path, method, attempt: attempt + 1 }));
        if (attempt + 1 === MAX_ATTEMPTS) throw new PayStarsError(503, "temporarily_unavailable");
        await sleep(Math.floor(Math.random() * Math.min(250 * 2 ** attempt, 2_000)));
        continue;
      }

      const retryAfter = retryAfterSeconds(response.headers.get("retry-after"));
      let payload: unknown;
      try { payload = await response.json(); } catch { payload = null; }

      if (response.status === 429) {
        console.warn(JSON.stringify({ event: "paystars.rate_limited", path, retryAfterSeconds: retryAfter ?? null }));
        if (attempt + 1 < MAX_ATTEMPTS && retryAfter !== undefined && retryAfter <= MAX_SERVER_WAIT_MS / 1000) {
          await sleep(retryAfter * 1000);
          continue;
        }
        throw new PayStarsError(429, "rate_limited", retryAfter);
      }
      if (response.status === 503) {
        console.warn(JSON.stringify({ event: "paystars.unavailable", path, attempt: attempt + 1 }));
        if (attempt + 1 < MAX_ATTEMPTS) {
          await sleep(Math.floor(Math.random() * Math.min(300 * 2 ** attempt, 2_000)));
          continue;
        }
        throw new PayStarsError(503, "temporarily_unavailable");
      }
      if (!response.ok) {
        const code = errorCode(payload);
        const safeCode: PayStarsErrorCode = code === "price_changed" || code === "insufficient_balance" ? code : response.status === 401 ? "invalid_key" : response.status === 409 ? "verification_required" : response.status === 422 ? "username_invalid" : "upstream_error";
        console.info(JSON.stringify({ event: "paystars.response_error", path, status: response.status, code: safeCode }));
        throw new PayStarsError(response.status, safeCode, retryAfter);
      }
      const parsed = options.schema.safeParse(payload);
      if (!parsed.success) {
        console.error(JSON.stringify({ event: "paystars.invalid_response", path, status: response.status }));
        throw new PayStarsError(502, "upstream_error");
      }
      return parsed.data;
    }
    throw new PayStarsError(503, "temporarily_unavailable");
  }
}
