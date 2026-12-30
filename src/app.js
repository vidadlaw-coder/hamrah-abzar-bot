import { Telegraf, Markup, Input } from "telegraf";
import { mergePdfBuffers, splitPdfBuffer, inspectPdfBuffer } from "./lib/pdf.js";
import { summarizeText, extractKeyPoints, makeStudyNotes } from "./lib/study.js";
import { calculateCumulativeGpa, calculateGpa, calculateRequiredFutureGpa, calculateRequiredScore, formatNumber, normalizeDigits, parseNumber, textStatistics } from "./lib/format.js";

const sessions = new Map();
const userTasks = new Map();
const rateLimits = new Map();
const SESSION_TTL_MS = 20 * 60 * 1000;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX = 8;

function renderAssistantResult(flowName, input) {
  let output;
  if (flowName === "summarize") output = "خلاصه متن: " + summarizeText(input).join(" | ");
  if (flowName === "keypoints") output = "نکات کلیدی: " + extractKeyPoints(input).map((item, index) => (index + 1) + ". " + item).join(" | ");
  if (flowName === "notes") output = makeStudyNotes(input).text;
  if (output && output.length > 3900) output = output.slice(0, 3850) + " [خروجی برای محدودیت تلگرام کوتاه شده است.]";
  return output;
}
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
      [Markup.button.callback("📈 معدل لازم برای رسیدن به معدل کل هدف", "tool:futuregpa")],
      [Markup.button.callback("🗓 برنامه‌ریز مطالعه", "tool:study")]
    ],
    utilities: [
      [Markup.button.callback("📝 آمار متن", "tool:text")],
      [Markup.button.callback("📎 ادغام فایل‌های PDF", "tool:pdfmerge")],
      [Markup.button.callback("✂️ جداسازی صفحات PDF", "tool:pdfsplit")],
      [Markup.button.callback("ℹ️ مشخصات فایل PDF", "tool:pdfinfo")],
      [Markup.button.callback("🔄 تبدیل PDF و Word — نیازمند موتور تبدیل", "soon:convert")]
    ],
    assistant: [
      [Markup.button.callback("📖 خلاصه‌سازی متن و جزوه", "tool:summarize")],
      [Markup.button.callback("🔎 استخراج نکات مهم امتحانی", "tool:keypoints")],
      [Markup.button.callback("🗒 تبدیل متن به جزوه خلاصه", "tool:notes")]
    ],
    management: [
      [Markup.button.callback("🗓 تقویم آموزشی — نیازمند اطلاعات دانشگاه", "soon:calendar")],
      [Markup.button.callback("⏰ یادآور امتحان و تکلیف — نیازمند ذخیره‌سازی پایدار", "soon:reminders")],
      [Markup.button.callback("✅ افزودن کار روزانه", "task:add")],
      [Markup.button.callback("📋 مشاهده فهرست کارها", "task:list")],
      [Markup.button.callback("🧹 پاک‌کردن فهرست کارها", "task:clear")],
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
      await ctx.editMessageText(title + "\nاز امکانات این بخش انتخاب کن:", sectionMenu(section));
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
  bot.action("tool:futuregpa", async (ctx) => { setFlow(ctx, "futuregpa", "currentGpa"); await ctx.answerCbQuery(); await ctx.reply("معدل کل فعلی‌ات از ۲۰ چند است؟"); });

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
  for (const [action, flow, prompt] of [["tool:summarize", "summarize", "متن یا بخشی از جزوه رو بفرست (۸۰ تا ۱۲ هزار نویسه). خلاصه به روش استخراجی و بدون تولید اطلاعات جدید ساخته می‌شه."], ["tool:keypoints", "keypoints", "متن درس رو بفرست تا جمله‌های کلیدی برای مرور امتحان استخراج بشن (حداکثر ۱۲ هزار نویسه)."], ["tool:notes", "notes", "متن درس رو بفرست تا خلاصه و نکات کلیدی به شکل جزوه مرتب آماده بشه (حداکثر ۱۲ هزار نویسه)."]]) { bot.action(action, async (ctx) => { setFlow(ctx, flow, "content"); await ctx.answerCbQuery(); await ctx.reply(prompt); }); }
  bot.action("task:add", async (ctx) => { setFlow(ctx, "taskadd", "content"); await ctx.answerCbQuery(); await ctx.reply("عنوان کار رو بفرست. (حداکثر ۱۲۰ نویسه)"); });
  bot.action("task:list", async (ctx) => { await ctx.answerCbQuery(); const items = userTasks.get(ctx.from.id) ?? []; if (!items.length) return ctx.reply("فهرست کارهات خالیه.", sectionMenu("management")); return ctx.reply("کارهای ثبت‌شده:\n" + items.map((item, index) => (index + 1) + ". " + item).join("\n") + "\n\nتوجه: این فهرست موقت است و با راه‌اندازی مجدد بات پاک می‌شود.", sectionMenu("management")); });
  bot.action("task:clear", async (ctx) => { userTasks.delete(ctx.from.id); await ctx.answerCbQuery("فهرست پاک شد."); await ctx.reply("فهرست کارها پاک شد.", sectionMenu("management")); });
  bot.action("tool:pdfmerge", async (ctx) => {
    setFlow(ctx, "pdfmerge", "documents", { documents: [] });
    await ctx.answerCbQuery();
    await ctx.reply("اولین فایل PDF رو بفرست. می‌تونی ۲ تا ۵ فایل، هرکدوم حداکثر ۸ مگابایت، ارسال کنی.");
  });
  bot.action("tool:pdfsplit", async (ctx) => {
    setFlow(ctx, "pdfsplit", "document");
    await ctx.answerCbQuery();
    await ctx.reply("فایل PDF رو بفرست (حداکثر ۸ مگابایت و ۲۵۰ صفحه).");
  });
  bot.action("tool:pdfinfo", async (ctx) => {
    setFlow(ctx, "pdfinfo", "document");
    await ctx.answerCbQuery();
    await ctx.reply("فایل PDF رو بفرست تا تعداد صفحات و مشخصاتش رو استخراج کنم.");
  });
  bot.action("pdf:merge:more", async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.reply("فایل PDF بعدی رو بفرست.");
  });
  bot.action("pdf:merge:done", async (ctx) => {
    const flow = getFlow(ctx);
    await ctx.answerCbQuery();
    if (!flow || flow.flow !== "pdfmerge" || flow.data.documents.length < 2) {
      return ctx.reply("برای ادغام حداقل دو فایل لازم است.");
    }
    try {
      const merged = await mergePdfBuffers(flow.data.documents);
      clearFlow(ctx);
      await ctx.replyWithDocument(Input.fromBuffer(Buffer.from(merged), "daneshjoyar-merged.pdf"), {
        caption: "فایل‌های PDF با موفقیت ادغام شدند."
      });
      await ctx.reply("ابزارهای دانشجویار:", mainMenu());
    } catch (error) {
      clearFlow(ctx);
      await ctx.reply(error.message, mainMenu());
    }
  });

  bot.on("document", async (ctx, next) => {
    const flow = getFlow(ctx);
    if (!flow || !["pdfmerge", "pdfsplit", "pdfinfo", "summarize", "keypoints", "notes"].includes(flow.flow)) return next();
    const doc = ctx.message.document;
    if (["summarize", "keypoints", "notes"].includes(flow.flow)) {
      if (!doc.file_name?.toLowerCase().endsWith(".txt") && doc.mime_type !== "text/plain") return ctx.reply("برای خلاصه‌سازی فایل، فقط فایل متنی با پسوند TXT بفرست.");
      if (doc.file_size && doc.file_size > 64 * 1024) return ctx.reply("فایل متنی باید حداکثر ۶۴ کیلوبایت باشد.");
      try {
        const link = await ctx.telegram.getFileLink(doc.file_id);
        const response = await fetch(link);
        if (!response.ok) throw new Error("دریافت فایل متنی ناموفق بود.");
        const text = await response.text();
        const output = renderAssistantResult(flow.flow, text);
        clearFlow(ctx);
        return ctx.reply(output, mainMenu());
      } catch (error) { return ctx.reply(error.message || "پردازش فایل متنی ناموفق بود."); }
    }
    if (!doc.file_name?.toLowerCase().endsWith(".pdf") && doc.mime_type !== "application/pdf") {
      return ctx.reply("فقط فایل PDF قابل پردازش است. فایل رو با پسوند PDF بفرست.");
    }
    if (doc.file_size && doc.file_size > 8 * 1024 * 1024) {
      return ctx.reply("حجم فایل بیشتر از حد مجاز ۸ مگابایت است.");
    }
    try {
      const link = await ctx.telegram.getFileLink(doc.file_id);
      const response = await fetch(link);
      if (!response.ok) throw new Error("دریافت فایل از تلگرام ناموفق بود؛ دوباره ارسالش کن.");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > 8 * 1024 * 1024) throw new Error("حجم فایل بیشتر از حد مجاز ۸ مگابایت است.");
      if (flow.flow === "pdfmerge") {
        if (flow.data.documents.length >= 5) return ctx.reply("حداکثر ۵ فایل قابل ادغام است. گزینه پایان و ادغام رو بزن.");
        flow.data.documents.push(bytes);
        if (flow.data.documents.length < 2) {
          return ctx.reply("فایل اول دریافت شد. فایل دوم رو بفرست.", Markup.inlineKeyboard([
            [Markup.button.callback("ادامه با فایل دوم", "pdf:merge:more")]
          ]));
        }
        return ctx.reply(`تا الان ${flow.data.documents.length} فایل دریافت شده. فایل دیگری می‌فرستی؟`, Markup.inlineKeyboard([
          [Markup.button.callback("➕ افزودن فایل دیگر", "pdf:merge:more")],
          [Markup.button.callback("✅ پایان و ادغام", "pdf:merge:done")]
        ]));
      }
      flow.data.pdf = bytes;
      if (flow.flow === "pdfinfo") {
        const info = await inspectPdfBuffer(bytes);
        clearFlow(ctx);
        return ctx.reply(`مشخصات PDF:\n• تعداد صفحات: ${info.pages}\n• عنوان: ${info.title}\n• نویسنده: ${info.author}\n• موضوع: ${info.subject}\n• ایجادکننده: ${info.creator}\n• تولیدکننده: ${info.producer}`, mainMenu());
      }
      flow.step = "ranges";
      return ctx.reply("بازه صفحات رو مشخص کن؛ مثال: ۱-۳، ۵-۷. هر بازه در یک فایل جداگانه ساخته می‌شه.");
    } catch (error) {
      return ctx.reply(error.message || "پردازش فایل ناموفق بود. فایل PDF دیگری امتحان کن.");
    }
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

    if (flow.flow === "futuregpa") {
      const value = parseNumber(input);
      if (flow.step === "currentGpa") { if (value === null || value < 0 || value > 20) return ctx.reply("معدل باید بین ۰ تا ۲۰ باشد."); flow.data.currentGpa = value; flow.step = "completedUnits"; return ctx.reply("چند واحد گذراندی؟"); }
      if (flow.step === "completedUnits") { if (value === null || !Number.isInteger(value) || value < 0 || value > 300) return ctx.reply("واحدهای گذرانده باید عدد صحیح بین ۰ تا ۳۰۰ باشد."); flow.data.completedUnits = value; flow.step = "targetGpa"; return ctx.reply("معدل کل هدفت چند است؟"); }
      if (flow.step === "targetGpa") { if (value === null || value < 0 || value > 20) return ctx.reply("معدل هدف باید بین ۰ تا ۲۰ باشد."); flow.data.targetGpa = value; flow.step = "futureUnits"; return ctx.reply("چند واحد باقی مانده؟"); }
      if (flow.step === "futureUnits") { if (value === null || !Number.isInteger(value) || value <= 0 || value > 300) return ctx.reply("واحدهای باقی‌مانده باید عدد صحیح بین ۱ تا ۳۰۰ باشد."); const result = calculateRequiredFutureGpa({ ...flow.data, futureUnits: value }); clearFlow(ctx); if (!result.possible) return ctx.reply("این معدل هدف با سقف نمره ۲۰ ممکن نیست. معدل لازم: " + formatNumber(result.required), mainMenu()); if (result.alreadyAchieved) return ctx.reply("معدل هدف از قبل تأمین شده است؛ برای حفظ آن معدل صفر هم کافی است.", mainMenu()); return ctx.reply("برای رسیدن به معدل کل هدف باید در واحدهای باقی‌مانده حداقل معدل " + formatNumber(result.required) + " بگیری. فرمول: (معدل هدف × مجموع واحدها − معدل فعلی × واحدهای گذرانده) ÷ واحدهای باقی‌مانده.", mainMenu()); }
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

    if (flow.flow === "pdfsplit" && flow.step === "ranges") {
      const ranges = normalizeDigits(input).split(/[،,;؛]+/).map((part) => {
        const match = part.trim().match(/^(\\d+)\\s*[-–]\\s*(\\d+)$/);
        return match ? { start: Number(match[1]), end: Number(match[2]) } : null;
      });
      if (!ranges.length || ranges.some((range) => !range)) return ctx.reply("قالب بازه درست نیست. نمونه: ۱-۳، ۵-۷");
      try {
        const parts = await splitPdfBuffer(flow.data.pdf, ranges);
        clearFlow(ctx);
        for (const part of parts) {
          await ctx.replyWithDocument(Input.fromBuffer(Buffer.from(part.bytes), part.name));
        }
        return ctx.reply("جداسازی صفحات انجام شد.", mainMenu());
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    if (["summarize", "keypoints", "notes"].includes(flow.flow)) {
      try {
        const output = renderAssistantResult(flow.flow, input);
        clearFlow(ctx);
        return ctx.reply(output, mainMenu());
      } catch (error) { return ctx.reply(error.message); }
    }
    if (flow.flow === "taskadd") {
      if (!input || input.length > 120) return ctx.reply("عنوان کار باید بین ۱ تا ۱۲۰ نویسه باشد.");
      const items = userTasks.get(ctx.from.id) ?? [];
      if (items.length >= 30) return ctx.reply("حداکثر ۳۰ کار می‌توانی ثبت کنی؛ ابتدا چند مورد را پاک کن.");
      items.push(input); userTasks.set(ctx.from.id, items); clearFlow(ctx);
      return ctx.reply("کار به فهرست موقت اضافه شد. برای دیدنش «مشاهده فهرست کارها» رو بزن.", sectionMenu("management"));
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
