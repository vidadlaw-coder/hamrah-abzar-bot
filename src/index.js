import "dotenv/config";
import { createBot } from "./app.js";

const bot = createBot(process.env.BOT_TOKEN);
await bot.launch();
console.log("DaneshjoYar bot started in polling mode.");

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
