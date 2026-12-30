const STOP_WORDS = new Set([
  "از", "به", "در", "با", "برای", "که", "و", "یا", "را", "این", "آن", "یک", "های",
  "است", "هست", "بود", "شد", "می", "شود", "شده", "کرد", "کرده", "بر", "تا", "اما",
  "اگر", "هم", "نیز", "هر", "پس", "بین", "ضمن", "عنوان", "خود", "آنها", "ما", "من",
  "the", "a", "an", "and", "or", "of", "to", "in", "is", "are", "for", "on"
]);

function splitSentences(text) {
  return String(text).replace(/\r/g, "").split(/(?<=[.!?؟؛])\s+|\n+/u).map((s) => s.trim()).filter((s) => s.length > 12);
}

function tokenize(text) {
  return String(text).toLocaleLowerCase("fa").match(/[\p{L}\p{N}]{2,}/gu) ?? [];
}

function scoreSentences(sentences) {
  const frequencies = new Map();
  for (const word of sentences.flatMap(tokenize)) {
    if (!STOP_WORDS.has(word)) frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
  }
  return sentences.map((sentence, index) => {
    const words = tokenize(sentence).filter((word) => !STOP_WORDS.has(word));
    const raw = words.reduce((sum, word) => sum + (frequencies.get(word) ?? 0), 0);
    const lengthPenalty = Math.sqrt(Math.max(words.length, 1));
    return { sentence, index, score: raw / lengthPenalty };
  });
}

export function summarizeText(text, maxSentences = 5) {
  const source = String(text ?? "").trim();
  if (source.length < 80) throw new Error("برای خلاصه‌سازی، متن حداقل ۸۰ نویسه‌ای بفرست.");
  if (source.length > 12000) throw new Error("متن برای پردازش مستقیم خیلی طولانی است؛ آن را در چند بخش بفرست (حداکثر ۱۲ هزار نویسه).");
  const sentences = splitSentences(source);
  if (!sentences.length) throw new Error("جمله قابل تشخیصی در متن پیدا نشد.");
  const count = Math.max(2, Math.min(Number(maxSentences) || 5, 10, Math.ceil(sentences.length * 0.4)));
  return scoreSentences(sentences)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.sentence);
}

export function extractKeyPoints(text, maxPoints = 7) {
  const source = String(text ?? "").trim();
  if (source.length < 80) throw new Error("برای استخراج نکات، متن حداقل ۸۰ نویسه‌ای بفرست.");
  if (source.length > 12000) throw new Error("متن حداکثر می‌تواند ۱۲ هزار نویسه باشد؛ آن را بخش‌بندی کن.");
  const sentences = splitSentences(source);
  if (!sentences.length) throw new Error("جمله قابل تشخیصی در متن پیدا نشد.");
  return scoreSentences(sentences)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(2, Math.min(maxPoints, 10)))
    .map((item) => item.sentence);
}

export function makeStudyNotes(text) {
  const summary = summarizeText(text, 6);
  const points = extractKeyPoints(text, 8);
  return {
    summary,
    points,
    text: "خلاصه درس\n\n" + summary.map((item) => "• " + item).join("\n") +
      "\n\nنکات کلیدی برای مرور\n\n" + points.map((item, index) => (index + 1) + ". " + item).join("\n")
  };
}
