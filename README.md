# STARNEX

STARNEX is a Next.js 15, TypeScript and MongoDB web shop for Telegram Stars and Telegram Premium. PayStars is the source of truth for USD pricing, provider balance and delivery status. The app stores only user-owned purchase records, short-lived recipient confirmations and provider order IDs; it never deducts the local UZS wallet for PayStars purchases.

## Requirements

- Node.js 22 or newer
- MongoDB Atlas or a MongoDB replica set (transactions are used when confirming purchases)
- A PayStars API key created in the PayStars dashboard

## Local setup

```powershell
npm ci
Copy-Item .env.example .env.local
```

Set `MONGODB_URI`, `AUTH_SECRET` (at least 32 characters), `APP_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `PAYSTARS_API_KEY` in `.env.local`. Never paste the PayStars key into source code, browser config, logs, or Git. For Vercel, add the same `PAYSTARS_API_KEY` under Project → Settings → Environment Variables for Production and redeploy.

## Telegram bot

The bot answers `/start`, `/help`, `/shop` and `/stars`. In a private chat, its primary button opens the STARNEX Mini App; the app can prefill the sender's public Telegram username, then checks it with PayStars before showing the profile confirmation. The browser-provided Telegram username is only a convenience and is never treated as verified identity. Set `TELEGRAM_BOT_TOKEN`, a random `TELEGRAM_WEBHOOK_SECRET`, and the public HTTPS `APP_URL` in Vercel. In @BotFather, set the Mini App domain to your Vercel hostname. Never put the bot token in source code or Git. If a token has been shared in chat, revoke it with @BotFather and use a new token in Vercel. After adding both secrets in Vercel and waiting for deployment, run `./scripts/set-telegram-webhook.ps1`; it securely prompts for the new bot token and the exact webhook secret configured in Vercel. The endpoint validates Telegram's `X-Telegram-Bot-Api-Secret-Token` header.

Run the migration once against the intended database. It removes local catalog prices, creates Stars and Premium package rows, marks legacy UZS order currency, and creates the purchase draft indexes:

```powershell
npm run migrate:paystars
npm run seed:admin
npm run dev
```

The migration needs the MongoDB user's write permission and an Atlas network allowlist entry for the machine running it. Do not run it against production until `MONGODB_URI` points to the intended production cluster. `/api/health` reports database readiness without exposing connection details.

## Purchase flow

1. The user chooses a Stars amount or Premium duration (3, 6 or 12 months) and enters a Telegram username.
2. The server normalizes the username, checks the user with PayStars, validates the returned profile and gets a fresh USD quote. It stores the verification token encrypted at rest in a user-owned, expiring MongoDB draft. The token is never returned to the browser.
3. The shop shows the recipient photo (only HTTPS `telesco.pe` image hosts), nickname, username, Premium state, and USD quote. No provider order exists until the user explicitly confirms.
4. On confirmation the server refreshes quote/token validity, atomically creates one local provider-order mirror and marks the draft consumed. It then sends `currency: "USD"`, `max_usd` and a UUID `Idempotency-Key` to PayStars. Network retries reuse the saved payload and key.
5. Order status and history are synchronized from PayStars `/order/{order_id}` and `/orders`. User ownership is checked before every lookup; admin tools cannot mark a PayStars order complete.

The wallet screen reads `/usd/wallet` on the server and displays only enabled deposit networks returned by PayStars. This version does not accept or infer deposits from screenshots or client-submitted transaction claims.

## Internal API

- `GET /api/paystars/wallet` — authenticated PayStars USD balance and deposit details.
- `POST /api/orders/prepare` — authenticated recipient validation plus fresh quote; creates a confirmation draft.
- `POST /api/orders/confirm` — consumes the owner-bound draft and submits the order.
- `GET /api/orders` — provider order history joined to the current user's records.
- `GET /api/orders/{localOrderId}` — owner-checked PayStars polling and reconciliation.
- `GET /api/health` — MongoDB readiness.

The PayStars client is isolated in `src/lib/providers/paystars`. It pins the HTTPS base URL, reads its API key only from `PAYSTARS_API_KEY`, has an 8-second timeout, schema-validates JSON, uses bounded retries with jitter for transient errors, respects `Retry-After`, and emits structured logs without tokens, keys, usernames, or headers.

## Docker

```powershell
docker build -t starnex .
docker run --rm -p 3000:3000 --env-file .env.local starnex
```

The image uses Next.js standalone output, runs as an unprivileged user and has a health check against `/api/health`. Store secrets in the deployment platform's secret manager rather than baking them into the image.

## Verification

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## Operational notes

- PayStars wallet shortage is reported as a need to top up with USDT; STARNEX does not mark deposits paid itself.
- Provider `pending` and `processing` remain open. Only PayStars `completed` and `failed` become terminal local states.
- If a request times out after PayStars may have accepted it, the order stays pending and reuses its original idempotency key on retry/poll. Never create a replacement order based only on a timeout.
- Use a distinct API key for each environment. Rotate/revoke a key in PayStars if it is ever exposed.
