import { PDFDocument } from "pdf-lib";
import { normalizeDigits } from "./format.js";

const MAX_PDF_BYTES = 8 * 1024 * 1024;
const MAX_PDF_PAGES = 250;

export function parsePdfPageRanges(input) {
  const normalized = normalizeDigits(input);
  const parts = normalized.split(/[،,;؛]+/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length || parts.length > 10) throw new Error("بین ۱ تا ۱۰ بازه صفحه وارد کن؛ نمونه: ۱-۳، ۵-۷.");
  return parts.map((part) => {
    const match = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (!match) throw new Error("قالب بازه درست نیست. نمونه: ۱-۳، ۵-۷");
    return { start: Number(match[1]), end: Number(match[2]) };
  });
}

function assertPdfSize(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    throw new Error("فایل PDF خالی یا نامعتبر است.");
  }
  if (bytes.byteLength > MAX_PDF_BYTES) {
    throw new Error("حجم هر فایل باید حداکثر ۸ مگابایت باشد.");
  }
}

export async function mergePdfBuffers(buffers) {
  if (!Array.isArray(buffers) || buffers.length < 2 || buffers.length > 5) {
    throw new Error("برای ادغام باید بین ۲ تا ۵ فایل PDF بفرستی.");
  }
  const output = await PDFDocument.create();
  for (const bytes of buffers) {
    assertPdfSize(bytes);
    let source;
    try {
      source = await PDFDocument.load(bytes, { updateMetadata: false });
    } catch {
      throw new Error("یکی از فایل‌ها PDF معتبر نیست یا رمزگذاری شده است.");
    }
    const pages = source.getPageIndices();
    if (output.getPageCount() + pages.length > MAX_PDF_PAGES) {
      throw new Error("مجموع صفحات فایل‌ها نباید بیشتر از ۲۵۰ صفحه باشد.");
    }
    const copied = await output.copyPages(source, pages);
    copied.forEach((page) => output.addPage(page));
  }
  return output.save();
}

export async function splitPdfBuffer(bytes, ranges) {
  assertPdfSize(bytes);
  let source;
  try {
    source = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch {
    throw new Error("فایل PDF معتبر نیست یا رمزگذاری شده است.");
  }
  const total = source.getPageCount();
  if (total > MAX_PDF_PAGES) throw new Error("این فایل بیش از ۲۵۰ صفحه دارد.");
  if (!Array.isArray(ranges) || ranges.length < 1 || ranges.length > 10) {
    throw new Error("بازه صفحات معتبر نیست.");
  }
  const outputs = [];
  for (const range of ranges) {
    const start = Number(range.start);
    const end = Number(range.end);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > total) {
      throw new Error(`بازه صفحات باید بین ۱ تا ${total} و به شکل شروع-پایان باشد.`);
    }
    const doc = await PDFDocument.create();
    const pages = await doc.copyPages(source, Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i));
    pages.forEach((page) => doc.addPage(page));
    outputs.push({ name: `pages-${start}-${end}.pdf`, bytes: await doc.save() });
  }
  return outputs;
}

export async function inspectPdfBuffer(bytes) {
  assertPdfSize(bytes);
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch {
    throw new Error("فایل PDF معتبر نیست یا رمزگذاری شده است.");
  }
  return {
    pages: doc.getPageCount(),
    title: doc.getTitle() || "ثبت نشده",
    author: doc.getAuthor() || "ثبت نشده",
    subject: doc.getSubject() || "ثبت نشده",
    creator: doc.getCreator() || "ثبت نشده",
    producer: doc.getProducer() || "ثبت نشده"
  };
}
