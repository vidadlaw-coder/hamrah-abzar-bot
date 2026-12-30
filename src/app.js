import { Telegraf, Markup } from "telegraf";
import { calculateCumulativeGpa, calculateGpa, calculateRequiredScore, formatNumber, parseNumber, textStatistics } from "./lib/format.js";

const sessions = new Map();
const rateLimits = new Map();
const SESSION_TTL_MS = 20 * 60 * 1000;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX = 8;

function mainMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback("📚 ابزارهای درسی و آموزشی", "section:education")],
    [Markup.button.callback("🧰 ابزارهای کاربردی دانشجویی", "section:utilities")],
    [Markup.button.callback("🤖 دستیار هوشمند دانشجو", "section:assistant")],
    [Markup.button.callback("📅 مدیریت زندگی دانشجویی", "section:management")]
  ]);
}

function sectionMenu(section) {
  const back = [Markup.button.callback("⬅️ بازگشت به منوی اصلی", "menu")];
  const menus = {
    education: [
      [Markup.button.callback("📊 محاسبه معدل ترمی", "tool:gpa")],
      [Markup.button.callback("🎓 محاسبه معدل کل", "tool:cumulative")],
      [Markup.button.callback("🎯 محاسبه نمره موردنیاز", "tool:required")],
      [Markup.button.callback("🗓 برنامه‌ریز مطالعه", "tool:study")]
    ],
    utilities: [
      [Markup.button.callback("📝 آمار متن", "tool:text")],
      [Markup.button.callback("📎 ابزارهای PDF — به‌زودی", "soon:pdf")],
      [Markup.button.callback("🔄 تبدیل PDF و Word — به‌زودی", "soon:convert")]
    ],
    assistant: [
      [Markup.button.callback("📖 خلاصه‌سازی جزوه و کتاب — به‌زودی", "soon:summarize")],
      [Markup.button.callback("🔎 استخراج نکات مهم امتحانی — به‌زودی", "soon:exam-points")],
      [Markup.button.callback("🗒 تبدیل متن به جزوه خلاصه — به‌زودی", "soon:notes")]
    ],
    management: [
      [Markup.button.callback("🗓 تقویم آموزشی — به‌زودی", "soon:calendar")],
      [Markup.button.callback("⏰ یادآور امتحان و تکلیف — به‌زودی", "soon:reminders")],
      [Markup.button.callback("✅ مدیریت کارهای روزانه — به‌زودی", "soon:tasks")],
      [Markup.button.callback("📈 پیگیری پیشرفت تحصیلی — به‌زودی", "soon:progress")]
    ]
  };
  return Markup.inlineKeyboard([...(menus[section] ?? []), back]);
}

function setFlow(ctx, flow, step, data = {}) {
  sessions.set(ctx.from.id, { flow, step, data, updatedAt: Date.now() });
}

function getFlow(ctx) {
  const item = sessions.get(ctx.from.id);
  if (!item) return null;
  if (Date.now() - item.updatedAt > SESSION_TTL_MS) {
    sessions.delete(ctx.from.id);
    return null;
  }
  item.updatedAt = Date.now();
  return item;
}

function clearFlow(ctx) {
  sessions.delete(ctx.from.id);
}

function parsePairs(input) {
  return input.split(/\n+/).map((line) => {
    const parts = line.trim().split(/[،,;؛\s]+/).filter(Boolean);
    if (parts.length !== 2) return null;
    const grade = parseNumber(parts[0]);
    const units = parseNumber(parts[1]);
    return grade === null || units === null ? null : { grade, units };
  });
}

function rateLimit(ctx, next) {
  const id = ctx.from?.id;
  if (!id) return next();
  const now = Date.now();
  const entry = rateLimits.get(id) ?? { start: now, count: 0 };
  if (now - entry.start > RATE_WINDOW_MS) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  rateLimits.set(id, entry);
  if (entry.count > RATE_MAX) {
    return ctx.reply("درخواست‌ها خیلی سریع ارسال می‌شن. چند ثانیه صبر کن.");
  }
  return next();
}

export function createBot(token) {
  if (!token) throw new Error("BOT_TOKEN تنظیم نشده است.");
  const bot = new Telegraf(token);
  bot.use(rateLimit);

  bot.start(async (ctx) => {
    clearFlow(ctx);
    await ctx.reply(
      "سلام! به دانشجویار خوش اومدی.\nتمام ابزارهای موردنیاز دانشجو، یک‌جا.\n\nاز منوی زیر یک ابزار انتخاب کن.",
      mainMenu()
    );
  });

  const sectionTitles = {
    education: "📚 ابزارهای درسی و آموزشی",
    utilities: "🧰 ابزارهای کاربردی دانشجویی",
    assistant: "🤖 دستیار هوشمند دانشجو",
    management: "📅 مدیریت زندگی دانشجویی"
  };
  for (const [section, title] of Object.entries(sectionTitles)) {
    bot.action(`section:${section}`, async (ctx) => {
      clearFlow(ctx);
      await ctx.answerCbQuery();
      await ctx.editMessageText(title + "\\nاز امکانات این بخش انتخاب کن:", sectionMenu(section));
    });
  }
  bot.action(/^soon:/, async (ctx) => {
    await ctx.answerCbQuery("این قابلیت هنوز آماده انتشار نیست.", { show_alert: true });
  });

  bot.command("menu", (ctx) => ctx.reply("ابزارهای دانشجویار:", mainMenu()));
  bot.command("cancel", async (ctx) => {
    clearFlow(ctx);
    await ctx.reply("فرایند فعلی لغو شد.", mainMenu());
  });
  bot.action("menu", async (ctx) => {
    clearFlow(ctx);
    await ctx.answerCbQuery();
    await ctx.editMessageText("ابزارهای دانشجویار:", mainMenu());
  });

  bot.action("tool:gpa", async (ctx) => {
    setFlow(ctx, "gpa", "items");
    await ctx.answerCbQuery();
    await ctx.reply("نمره و تعداد واحد هر درس رو در یک خط بفرست؛ اول نمره، بعد واحد.\nمثال:\n۱۸٫۵، ۳\n۱۶، ۲\n\nبرای لغو /cancel رو بفرست.");
  });

  bot.action("tool:cumulative", async (ctx) => {
    setFlow(ctx, "cumulative", "previousGpa");
    await ctx.answerCbQuery();
    await ctx.reply("معدل کل فعلی‌ات چند است؟ اگر هنوز معدل نداری، عدد ۰ را بفرست.");
  });

  bot.action("tool:required", async (ctx) => {
    setFlow(ctx, "required", "current");
    await ctx.answerCbQuery();
    await ctx.reply("نمره فعلی‌ات از ۲۰ چند است؟");
  });

  bot.action("tool:study", async (ctx) => {
    setFlow(ctx, "study", "hours");
    await ctx.answerCbQuery();
    await ctx.reply("چند ساعت امروز برای مطالعه وقت داری؟ (مثلاً ۴)");
  });

  bot.action("tool:text", async (ctx) => {
    setFlow(ctx, "text", "content");
    await ctx.answerCbQuery();
    await ctx.reply("متنت رو بفرست تا تعداد کلمات، کاراکترها و خطوطش رو حساب کنم.");
  });

  bot.on("text", async (ctx) => {
    const flow = getFlow(ctx);
    if (!flow) {
      await ctx.reply("برای دیدن ابزارها /menu رو بفرست.", mainMenu());
      return;
    }
    const input = ctx.message.text.trim();

    if (flow.flow === "gpa") {
      const rows = parsePairs(input);
      if (rows.some((row) => row === null)) {
        await ctx.reply("قالب ورودی درست نیست. هر خط رو به شکل «نمره، واحد» بفرست؛ مثل ۱۸٫۵، ۳");
        return;
      }
      try {
        const result = calculateGpa(rows);
        clearFlow(ctx);
        await ctx.reply(`معدل ترمی: ${formatNumber(result.gpa)}\nمجموع واحدها: ${formatNumber(result.units, 1)}`, mainMenu());
      } catch (error) {
        await ctx.reply(error.message);
      }
      return;
    }

    if (flow.flow === "cumulative") {
      if (flow.step === "previousGpa") {
        const value = parseNumber(input);
        if (value === null || value < 0 || value > 20) return ctx.reply("معدل باید بین ۰ تا ۲۰ باشه.");
        flow.data.previousGpa = value;
        flow.step = "previousUnits";
        return ctx.reply("تا پایان ترم قبل چند واحد گذروندی؟ اگر ترم اولی، ۰ بفرست.");
      }
      if (flow.step === "previousUnits") {
        const value = parseNumber(input);
        if (value === null || !Number.isInteger(value) || value < 0 || value > 300) return ctx.reply("تعداد واحد باید یک عدد صحیح بین ۰ تا ۳۰۰ باشه.");
        flow.data.previousUnits = value;
        flow.step = "courses";
        return ctx.reply("نمره و تعداد واحد درس‌های این ترم رو هرکدوم در یک خط بفرست؛ اول نمره، بعد واحد. مثال:\n۱۸٫۵، ۳\n۱۶، ۲");
      }
      if (flow.step === "courses") {
        const rows = parsePairs(input);
        if (rows.some((row) => row === null)) return ctx.reply("قالب ورودی درست نیست. هر خط رو به شکل «نمره، واحد» بفرست.");
        try {
          const result = calculateCumulativeGpa({ ...flow.data, currentCourses: rows });
          clearFlow(ctx);
          return ctx.reply(`معدل کل جدید: ${formatNumber(result.gpa)}\nمجموع واحدها: ${formatNumber(result.units, 1)}`, mainMenu());
        } catch (error) {
          return ctx.reply(error.message);
        }
      }
    }

    if (flow.flow === "required") {
      const value = parseNumber(input);
      if (flow.step === "current") {
        if (value === null || value < 0 || value > 20) return ctx.reply("نمره فعلی باید بین ۰ تا ۲۰ باشه.");
        flow.data.current = value; flow.step = "weight";
        return ctx.reply("این نمره چند درصد از نمره نهایی رو تشکیل می‌ده؟ (مثلاً ۴۰)");
      }
      if (flow.step === "weight") {
        if (value === null || value <= 0 || value >= 100) return ctx.reply("درصد باید بیشتر از صفر و کمتر از ۱۰۰ باشه.");
        flow.data.currentWeight = value; flow.step = "target";
        return ctx.reply("نمره نهایی هدفت از ۲۰ چنده؟");
      }
      if (flow.step === "target") {
        if (value === null || value < 0 || value > 20) return ctx.reply("نمره هدف باید بین ۰ تا ۲۰ باشه.");
        flow.data.target = value;
        const result = calculateRequiredScore({ ...flow.data, totalWeight: 100 });
        clearFlow(ctx);
        if (!result.possible) {
          return ctx.reply(`برای رسیدن به هدفت باید ${formatNumber(result.required)} از ۲۰ بگیری؛ این هدف با وزن‌های واردشده ممکن نیست.`, mainMenu());
        }
        if (result.alreadyAchieved) {
          return ctx.reply(`با نمره فعلی، هدفت یعنی ${formatNumber(flow.data.target)} از همین حالا تأمین شده؛ برای حفظ آن باید در بخش باقی‌مانده حداقل ۰ بگیری.`, mainMenu());
        }
        return ctx.reply(`برای رسیدن به نمره نهایی ${formatNumber(flow.data.target)}، باید در بخش باقی‌مانده حداقل ${formatNumber(result.required)} از ۲۰ بگیری.`, mainMenu());
      }
    }

    if (flow.flow === "study") {
      const hours = parseNumber(input);
      if (flow.step === "hours") {
        if (hours === null || hours <= 0 || hours > 18) return ctx.reply("زمان رو به ساعت و بین ۰ تا ۱۸ وارد کن.");
        flow.data.minutes = Math.round(hours * 60);
        flow.step = "tasks";
        return ctx.reply("حالا درس‌ها یا کارها رو هرکدوم در یک خط بفرست. می‌تونی اولویت رو هم با علامت ! مشخص کنی.\nمثال:\n!حقوق مدنی\nاصول فقه\nزبان");
      }
      if (flow.step === "tasks") {
        const tasks = input.split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
        if (!tasks.length) return ctx.reply("حداقل یک درس یا کار وارد کن.");
        const total = flow.data.minutes;
        const breakMin = 5;
        const weightedTasks = tasks.map((task) => ({ task, weight: task.startsWith("!") ? 1.5 : 1 }));
        const totalWeight = weightedTasks.reduce((sum, item) => sum + item.weight, 0);
        let allocated = 0;
        const durations = weightedTasks.map((item, index) => {
          const duration = index === weightedTasks.length - 1
            ? total - allocated
            : Math.floor(total * item.weight / totalWeight);
          allocated += duration;
          return duration;
        });
        const lines = weightedTasks.map(({ task }, index) =>
          `${index + 1}. ${task.replace(/^!/, "")} — ${durations[index]} دقیقه`
        );
        clearFlow(ctx);
        const restTotal = Math.max(0, tasks.length - 1) * breakMin;
        return ctx.reply(`برنامه پیشنهادی مطالعه (مجموع مطالعه: ${total} دقیقه):\n\n${lines.join("\n")}\n\nبین هر دو بخش ${breakMin} دقیقه استراحت کن؛ زمان استراحت جدا از زمان مطالعه است (در مجموع ${restTotal} دقیقه). درس‌های علامت‌دار با ! زمان بیشتری گرفته‌اند.`, mainMenu());
      }
    }

    if (flow.flow === "text") {
      const stats = textStatistics(input);
      clearFlow(ctx);
      await ctx.reply(
        `آمار متن:\n• کلمات: ${formatNumber(stats.words, 0)}\n• کاراکترها با فاصله: ${formatNumber(stats.characters, 0)}\n• کاراکترها بدون فاصله: ${formatNumber(stats.charactersNoSpaces, 0)}\n• خطوط: ${formatNumber(stats.lines, 0)}`,
        mainMenu()
      );
    }
  });

  bot.catch((error, ctx) => {
    console.error("Telegram update failed", error);
    return ctx.reply("هنگام پردازش درخواست خطایی رخ داد. دوباره تلاش کن یا /menu رو بفرست.").catch(() => {});
  });

  return bot;
}
