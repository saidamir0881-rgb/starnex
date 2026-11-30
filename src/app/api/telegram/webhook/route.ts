import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  message: z.object({
    text: z.string().max(4096).optional(),
    chat: z.object({ id: z.union([z.string(), z.number()]), type: z.string() }),
  }).optional(),
});
const telegramResponseSchema = z.object({ ok: z.literal(true) }).passthrough();

function secretMatches(received: string | null, expected: string) {
  if (!received) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function appUrl() {
  const raw = process.env.APP_URL?.trim();
  if (!raw) throw new Error("APP_URL is not configured");
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.hostname === "localhost" || url.hostname.endsWith(".local")) throw new Error("APP_URL must be public HTTPS");
  return url.origin;
}

async function sendMessage(chatId: string | number, text: string, site: string, privateChat: boolean) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error("Telegram bot is not configured");
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      reply_markup: {
        inline_keyboard: privateChat
          ? [[{ text: "⭐ STARNEX ilovasini ochish", web_app: { url: site } }], [{ text: "💳 Balans", url: `${site}/balance` }]]
          : [[{ text: "⭐ Stars do‘konini ochish", url: site }]],
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !telegramResponseSchema.safeParse(payload).success) throw new Error("Telegram sendMessage failed");
}

export async function POST(request: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!token || !secret) return NextResponse.json({ ok: false }, { status: 503 });
  if (!secretMatches(request.headers.get("x-telegram-bot-api-secret-token"), secret)) return NextResponse.json({ ok: false }, { status: 401 });

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: true });

  const message = parsed.data.message;
  const text = message?.text;
  if (!message || !text) return NextResponse.json({ ok: true });
  const command = text.trim().split(/\s+/, 1)[0].split("@", 1)[0].toLowerCase();
  if (!["/start", "/help", "/shop", "/stars"].includes(command)) return NextResponse.json({ ok: true });

  try {
    await sendMessage(message.chat.id, "STARNEX — Stars do‘koni. Ilovani oching, paketni tanlang va xaridni tasdiqlashdan oldin Telegram username’ingizni tekshiring.", appUrl(), message.chat.type === "private");
    return NextResponse.json({ ok: true });
  } catch {
    console.error(JSON.stringify({ event: "telegram_bot.reply_failed" }));
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
