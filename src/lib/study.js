const STOP_WORDS = new Set([
  "از", "به", "در", "با", "برای", "که", "و", "یا", "را", "این", "آن", "یک", "های",
  "است", "هست", "بود", "شد", "می", "شود", "شده", "کرد", "کرده", "بر", "تا", "اما",
  "اگر", "هم", "نیز", "هر", "پس", "بین", "ضمن", "عنوان", "خود", "آنها", "ما", "من",
  "the", "a", "an", "and", "or", "of", "to", "in", "is", "are", "for", "on"
]);

function normalizeText(text) {
  return String(text ?? "").replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[\u064B-\u065F\u0670]/g, "").replace(/\u200c/g, " ")
    .replace(/\s+/g, " ").trim();
}

function splitSentences(text) {
  return String(text).replace(/\r/g, "").split(/(?<=[.!?؟؛])\s+|\n+/u)
    .map((sentence) => sentence.trim()).filter((sentence) => sentence.length > 12);
}

function tokenize(text) {
  return normalizeText(text).toLocaleLowerCase("fa").match(/[\p{L}\p{N}]{2,}/gu) ?? [];
}

function sentenceScores(sentences) {
  const tokens = sentences.map((sentence) => tokenize(sentence).filter((word) => !STOP_WORDS.has(word)));
  const documentFrequency = new Map();
  for (const words of tokens) for (const word of new Set(words)) {
    documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1);
  }
  return sentences.map((sentence, index) => {
    const words = tokens[index];
    const uniqueWords = new Set(words);
    const tfidf = [...uniqueWords].reduce((sum, word) => {
      const idf = Math.log(1 + sentences.length / (1 + documentFrequency.get(word)));
      const tf = words.filter((candidate) => candidate === word).length / Math.max(words.length, 1);
      return sum + tf * idf;
    }, 0);
    const positionBonus = index === 0 ? 1.12 : index === sentences.length - 1 ? 1.04 : 1;
    return { sentence, index, words: uniqueWords, score: tfidf * positionBonus };
  });
}

function selectDiverse(scored, count) {
  const selected = [];
  const remaining = [...scored];
  while (selected.length < count && remaining.length) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const overlap = selected.reduce((maximum, item) => {
        const intersection = [...candidate.words].filter((word) => item.words.has(word)).length;
        const union = new Set([...candidate.words, ...item.words]).size;
        return Math.max(maximum, union ? intersection / union : 0);
      }, 0);
      const adjusted = candidate.score * (1 - overlap * 0.72);
      if (adjusted > bestScore) { bestScore = adjusted; bestIndex = i; }
    }
    selected.push(remaining.splice(bestIndex, 1)[0]);
  }
  return selected;
}

function validateStudyText(text) {
  const source = String(text ?? "").trim();
  if (source.length < 80) throw new Error("برای پردازش، متن حداقل ۸۰ نویسه‌ای بفرست.");
  if (source.length > 12000) throw new Error("متن حداکثر می‌تواند ۱۲ هزار نویسه باشد؛ آن را در چند بخش بفرست.");
  const sentences = splitSentences(source);
  if (!sentences.length) throw new Error("جمله قابل تشخیصی در متن پیدا نشد.");
  return sentences;
}

export function summarizeText(text, maxSentences = 5) {
  const sentences = validateStudyText(text);
  const requested = Number.isFinite(Number(maxSentences)) ? Math.floor(Number(maxSentences)) : 5;
  const count = Math.max(1, Math.min(requested, 10, sentences.length));
  return selectDiverse(sentenceScores(sentences), count).sort((a, b) => a.index - b.index).map((item) => item.sentence);
}

export function extractKeyPoints(text, maxPoints = 7) {
  const sentences = validateStudyText(text);
  const requested = Number.isFinite(Number(maxPoints)) ? Math.floor(Number(maxPoints)) : 7;
  const count = Math.max(1, Math.min(requested, 10, sentences.length));
  return selectDiverse(sentenceScores(sentences), count).sort((a, b) => b.score - a.score).map((item) => item.sentence);
}

export function makeStudyNotes(text) {
  const summary = summarizeText(text, 6);
  const points = extractKeyPoints(text, 8);
  return {
    summary, points,
    text: "خلاصه درس\n\n" + summary.map((item) => "• " + item).join("\n") +
      "\n\nنکات کلیدی برای مرور\n\n" + points.map((item, index) => (index + 1) + ". " + item).join("\n")
  };
}
