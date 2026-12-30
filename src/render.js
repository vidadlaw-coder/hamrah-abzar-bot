import http from "node:http";
import { createBot } from "./app.js";

const { BOT_TOKEN, WEBHOOK_SECRET, PORT = "3000", RENDER_EXTERNAL_URL } = process.env;
if (!BOT_TOKEN) throw new Error("BOT_TOKEN environment variable is required.");
if (!WEBHOOK_SECRET || WEBHOOK_SECRET.length < 32) {
  throw new Error("WEBHOOK_SECRET must be set and contain at least 32 characters.");
}

const bot = createBot(BOT_TOKEN);
const webhookPath = `/telegram/${WEBHOOK_SECRET}`;
const maxBodyBytes = 1024 * 1024;
let inFlight = 0;
const maxInFlight = 50;

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, service: "daneshjoyar-bot" }));
    return;
  }
  if (req.method !== "POST" || req.url !== webhookPath) {
    res.writeHead(404); res.end("Not found"); return;
  }
  if (req.headers["x-telegram-bot-api-secret-token"] !== WEBHOOK_SECRET) {
    res.writeHead(401); res.end("Unauthorized"); return;
  }
  if (inFlight >= maxInFlight) {
    res.writeHead(503, { "retry-after": "2" }); res.end("Busy"); return;
  }

  inFlight += 1;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBodyBytes) {
        res.writeHead(413); res.end("Payload too large"); return;
      }
      chunks.push(chunk);
    }
    const update = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    await bot.handleUpdate(update);
    res.writeHead(200); res.end("OK");
  } catch (error) {
    console.error("Webhook request failed", error);
    if (!res.headersSent) { res.writeHead(400); res.end("Bad request"); }
  } finally {
    inFlight -= 1;
  }
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`);
  server.close(async () => {
    try { await bot.telegram.deleteWebhook({ drop_pending_updates: false }); } catch (error) {
      console.error("Could not delete webhook", error);
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

server.listen(Number(PORT), async () => {
  console.log(`HTTP server listening on ${PORT}`);
  if (RENDER_EXTERNAL_URL) {
    const base = RENDER_EXTERNAL_URL.replace(/\/$/, "");
    await bot.telegram.setWebhook(`${base}${webhookPath}`, {
      secret_token: WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"]
    });
    console.log("Telegram webhook configured.");
  } else {
    console.warn("RENDER_EXTERNAL_URL is missing; webhook was not configured.");
  }
});

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
