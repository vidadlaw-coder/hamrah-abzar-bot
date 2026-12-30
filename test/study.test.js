import test from "node:test";
import assert from "node:assert/strict";
import { summarizeText, extractKeyPoints, makeStudyNotes } from "../src/lib/study.js";

const source = "حقوق عمومی به سازمان‌دهی قدرت سیاسی و رابطه دولت و شهروندان می‌پردازد. حاکمیت قانون یکی از اصول بنیادین حقوق عمومی است. بر اساس این اصل، همه مقامات عمومی باید در حدود قانون عمل کنند. پاسخگویی اداری امکان نظارت بر تصمیمات و اقدامات دستگاه‌های اجرایی را فراهم می‌کند. نظارت قضایی نیز از حقوق اشخاص در برابر تصمیمات غیرقانونی حمایت می‌کند.";
test("summarizes a long study text with source sentences", () => {
  const result = summarizeText(source, 3);
  assert.ok(result.length >= 2 && result.length <= 3);
  for (const sentence of result) assert.ok(source.includes(sentence));
});
test("extracts key points and creates structured notes", () => {
  const points = extractKeyPoints(source, 4);
  const notes = makeStudyNotes(source);
  assert.ok(points.length >= 2);
  assert.match(notes.text, /نکات کلیدی برای مرور/);
});
test("does not duplicate near-identical sentences in a summary", () => {
  const text = "حاکمیت قانون یکی از اصول مهم حقوق عمومی و تضمین‌کننده محدودیت قدرت است. حاکمیت قانون یکی از اصول مهم حقوق عمومی و تضمین‌کننده محدودیت قدرت عمومی است. پاسخگویی اداری امکان نظارت شهروندان بر تصمیمات دستگاه‌های اجرایی را فراهم می‌کند.";
  const result = summarizeText(text, 2);
  assert.equal(new Set(result).size, result.length);
  assert.ok(!(result.includes(text.split('. ')[0] + '.') && result.includes(text.split('. ')[1] + '.')));
});
