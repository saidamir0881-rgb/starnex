export type ProviderStatus = "unconfigured" | "healthy" | "unhealthy";
export type ProviderResult<T> = { ok: true; data: T } | { ok: false; error: string };
export type ProviderOrderRequest = { username: string; amount: number; idempotencyKey: string };
export type ProviderOrder = { providerOrderId: string; status: string };
