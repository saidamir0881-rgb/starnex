import test from "node:test";
import assert from "node:assert/strict";
import { PayStarsClient, PayStarsError } from "../src/lib/providers/paystars/client.ts";
import { z } from "zod";
import { checkUsernameResponseSchema, quoteInputSchema, usernameSchema, walletResponseSchema } from "../src/lib/providers/paystars/schemas.ts";

const originalFetch = globalThis.fetch;
const originalKey = process.env.PAYSTARS_API_KEY;
const responseSchema = z.object({ ok: z.literal(true) });

test("PayStars client refuses missing API key without network or secret output", async () => {
  delete process.env.PAYSTARS_API_KEY;
  globalThis.fetch = async () => { throw new Error("fetch should not run"); };
  await assert.rejects(new PayStarsClient().request("/status", { schema: responseSchema }), (error: unknown) => error instanceof PayStarsError && error.code === "not_configured");
});

test("transient order retries preserve the exact payload and idempotency key", async () => {
  process.env.PAYSTARS_API_KEY = "test-key-never-log-this";
  const calls: { body: string | null; key: string | null }[] = [];
  globalThis.fetch = async (_url, init) => {
    calls.push({ body: typeof init?.body === "string" ? init.body : null, key: new Headers(init?.headers).get("Idempotency-Key") });
    return calls.length < 3 ? new Response(JSON.stringify({ detail: { code: "temporarily_unavailable" } }), { status: 503 }) : new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  const body = { username: "example_user", quantity: 100, verification_token: "private-verification-token", currency: "USD", max_usd: 1.23 };
  const result = await new PayStarsClient().request("/stars/buy", { method: "POST", body, idempotencyKey: "123e4567-e89b-42d3-a456-426614174000", schema: responseSchema });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.length, 3);
  assert.equal(new Set(calls.map(call => call.body)).size, 1);
  assert.equal(new Set(calls.map(call => call.key)).size, 1);
  assert.equal(calls[0].body, JSON.stringify(body));
});

test("429 exposes a safe retry interval and never returns upstream response text", async () => {
  process.env.PAYSTARS_API_KEY = "test-key-never-log-this";
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: { code: "rate_limited", message: "secret provider detail" } }), { status: 429, headers: { "Retry-After": "60" } });
  await assert.rejects(new PayStarsClient().request("/orders", { schema: responseSchema }), (error: unknown) => {
    assert.ok(error instanceof PayStarsError);
    assert.equal(error.retryAfterSeconds, 60);
    assert.equal(error.message.includes("secret provider detail"), false);
    return true;
  });
});

test("malformed success JSON fails schema validation", async () => {
  process.env.PAYSTARS_API_KEY = "test-key-never-log-this";
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: "yes" }), { status: 200 });
  await assert.rejects(new PayStarsClient().request("/orders", { schema: responseSchema }), (error: unknown) => error instanceof PayStarsError && error.code === "upstream_error");
});

test("PayStars username and product inputs are normalized and bounded", () => {
  assert.equal(usernameSchema.parse(" @sample_user "), "sample_user");
  assert.equal(usernameSchema.safeParse("@invalid-name").success, false);
  assert.equal(quoteInputSchema.safeParse({ kind: "premium", username: "sample_user", months: 3 }).success, true);
  assert.equal(quoteInputSchema.safeParse({ kind: "premium", username: "sample_user", months: 4 }).success, false);
  assert.equal(quoteInputSchema.safeParse({ kind: "stars", username: "sample_user", quantity: 10001 }).success, false);
});

test("profile and wallet schemas validate fields and strip unexpected upstream data", () => {
  assert.equal(checkUsernameResponseSchema.safeParse({ valid: true, nickname: "Name", premium_active: false, verification_token: "12345678", verification_expires_in: 180, api_key: "should-not-pass" }).success, true);
  assert.equal(checkUsernameResponseSchema.safeParse({ valid: false, username: "telegram", nickname: null, photo_url: null, premium_active: false, verification_token: null, verification_expires_in: 0, reason: "" }).success, true);
  const wallet = walletResponseSchema.parse({ ok: true, usd: { balance: "3.25", micros: 3250000 }, ton: { address: "UQtest", enabled: true }, api_key: "never return" });
  assert.equal(wallet.usd.balance, 3.25);
  assert.equal("api_key" in wallet, false);
});

test.after(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.PAYSTARS_API_KEY;
  else process.env.PAYSTARS_API_KEY = originalKey;
});
