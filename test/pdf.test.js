import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { mergePdfBuffers, splitPdfBuffer, inspectPdfBuffer, parsePdfPageRanges } from "../src/lib/pdf.js";

async function samplePdf(pageCount = 3) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) doc.addPage();
  doc.setTitle("آزمایش دانشجویار");
  return doc.save();
}

test("merges PDF documents and preserves all pages", async () => {
  const a = await samplePdf(2);
  const b = await samplePdf(1);
  const merged = await mergePdfBuffers([a, b]);
  const doc = await PDFDocument.load(merged);
  assert.equal(doc.getPageCount(), 3);
});

test("splits selected page ranges", async () => {
  const source = await samplePdf(4);
  const parts = await splitPdfBuffer(source, [{ start: 1, end: 2 }, { start: 4, end: 4 }]);
  assert.equal(parts.length, 2);
  assert.equal((await PDFDocument.load(parts[0].bytes)).getPageCount(), 2);
  assert.equal((await PDFDocument.load(parts[1].bytes)).getPageCount(), 1);
});

test("rejects invalid page ranges", async () => {
  const source = await samplePdf(2);
  await assert.rejects(() => splitPdfBuffer(source, [{ start: 0, end: 3 }]), /بازه صفحات/);
});

test("reads PDF page count and metadata", async () => {
  const source = await samplePdf(3);
  const info = await inspectPdfBuffer(source);
  assert.equal(info.pages, 3);
  assert.equal(info.title, "آزمایش دانشجویار");
});

\ntest("parses Persian and Latin PDF page ranges", () => {
  assert.deepEqual(parsePdfPageRanges("۱-۳، ۵–۷, ۹-۹"), [
    { start: 1, end: 3 }, { start: 5, end: 7 }, { start: 9, end: 9 }
  ]);
  assert.throws(() => parsePdfPageRanges("۱ تا ۳"), /قالب بازه/);
});
