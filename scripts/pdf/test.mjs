// Kiểm thử xử lý PDF không cần AI + chuyển biểu thức dạng chữ sang công thức: node scripts/pdf/test.mjs (npm run test:pdf)
import fs from 'fs';
import assert from 'assert/strict';
import { PDFDocument } from 'pdf-lib';
import { pdfToMarkdown } from '../../server/lib/pdf.js';
import { imageToMarkdown, cleanOcrLine } from '../../server/lib/ocr.js';
import { textToLatex } from '../../server/lib/textMath.js';
import { removeWatermarks } from '../../server/lib/watermark.js';
import { tidyLayout, mathSegments } from '../../server/lib/layout.js';
import { renderHtml } from '../../server/lib/markdown.js';
import { handwritten } from '../math/corpus.mjs';

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`✓ ${name}`); } catch (e) { failed++; console.log(`✗ ${name}\n    ${e.message.split('\n').join('\n    ')}`); }
}
const pdf = fs.readFileSync(new URL('./de-watermark.pdf', import.meta.url)); // tạo bởi make-sample.py

await test('Đọc lớp chữ PDF: bỏ chữ in chéo, nhận đậm, chỉ số, nối dòng, đánh dấu đầu/chân trang', async () => {
  const r = await pdfToMarkdown(pdf);
  const md = r.markdown;
  assert.ok(r.hasText);
  assert.equal(r.stats.rotatedDropped, 2, 'watermark chữ xoay chéo (mỗi trang một lần) phải bị bỏ');
  assert.ok(!/THUVIENHOCLIEU\.COM/.test(md), 'còn chữ watermark in chéo');
  assert.ok(md.includes('**Câu 1:** Tính giới hạn lim ($x^{2}$ − 1)/(x − 1)'), md);
  assert.ok(md.includes('Cho dãy số $u_{n}$ = 1/n'), md);
  assert.ok(md.includes('khi n tăng dần ra vô cùng?'), 'dòng bị ngắt giữa câu phải được nối');
  assert.ok(md.includes('**PHẦN II. TỰ LUẬN**'), md);
  assert.deepEqual(r.runningLines.sort(), ['TRƯỜNG THPT CHUYÊN ABC – TỔ TOÁN Năm học 2025 – 2026', 'Trang 1/2', 'Trang 2/2']);
});

await test('PDF scan (không có lớp chữ): báo cần AI, không trả nội dung rỗng như thể đã đọc được', async () => {
  const doc = await PDFDocument.create(); doc.addPage(); doc.addPage();
  const r = await pdfToMarkdown(Buffer.from(await doc.save()));
  assert.equal(r.hasText, false);
  assert.equal(r.markdown, '');
});

await test('Cả 3 tính năng không AI trên PDF: watermark → công thức → format', async () => {
  const r = await pdfToMarkdown(pdf);
  const w = removeWatermarks(r.markdown, { suspectLines: r.runningLines });
  assert.ok(!/TRƯỜNG THPT CHUYÊN ABC|Trang \d\/2|thuvienhoclieu/.test(w.markdown), w.markdown);
  const f = textToLatex(w.markdown);
  const md = tidyLayout(f.markdown).markdown;
  for (const s of [
    '**Câu 1:** Tính giới hạn $\\lim \\frac{x^{2} - 1}{x - 1}$ khi $x$ tiến tới 1.',
    '**Câu 2:** Cho dãy số $u_{n} = \\frac{1}{n}$.',
    '**Câu 3:** Hàm số $y = x^{3} - 3x$ liên tục',
    '**Câu 4:** Tính $\\lim \\frac{2n + 1}{n + 3}$.',
    '\n\nA. 1\n\nB. 2\n\nC. 3\n\nD. $\\frac{1}{3}$',
    '## PHẦN II. TỰ LUẬN',
    'phương trình $x^{5} - 3x + 1 = 0$ có ít nhất một nghiệm',
  ]) assert.ok(md.includes(s), `thiếu: ${s}\n--- kết quả ---\n${md}`);
  assert.equal(renderHtml(md).errors.length, 0, 'có công thức không hiển thị được');
});

await test('Chuyển biểu thức dạng chữ: đúng các trường hợp thường gặp, không đụng chữ thường / nhãn', () => {
  const cases = {
    'Hàm số f(x) = x² + 1 đồng biến.': 'Hàm số $f(x) = x^{2} + 1$ đồng biến.',
    'Giải phương trình √(x + 1) = 3 với x ≥ −1.': 'Giải phương trình $\\sqrt{x + 1} = 3$ với $x \\ge -1$.',
    'A. 0 B. 1 C. 2 D. +∞': 'A. 0 B. 1 C. 2 D. +∞',
    'A. $1$ B. 2 C. x = 1 D. 1/3': 'A. $1$ B. 2 C. $x = 1$ D. $\\frac{1}{3}$',
    'a) f(x) = 1 b) f(2) = 4': 'a) $f(x) = 1$ b) $f(2) = 4$',
    'Năm học 2025 – 2026 và 2025 - 2026': 'Năm học 2025 – 2026 và 2025 - 2026',
    'Đáp án A. Điểm M nằm trên đường thẳng d.': 'Đáp án A. Điểm M nằm trên đường thẳng d.',
    'Một nhóm 5 học sinh, mỗi bạn được 2 cái kẹo.': 'Một nhóm 5 học sinh, mỗi bạn được 2 cái kẹo.',
    '| x | 1 | 2 |': '| $x$ | 1 | 2 |',
  };
  for (const [src, want] of Object.entries(cases)) assert.equal(textToLatex(src).markdown, want, src);
});

await test('Công thức sẵn có (456 công thức) không bị đổi nội dung, không phát sinh lỗi hiển thị', () => {
  const doc = handwritten.map((t, i) => `**Câu ${i + 1}:** Cho $${t}$ với x = 2 và (a + 1)/(b + 2).\n\nA. $${t}$ B. 1/2 C. 3 D. 4`).join('\n\n');
  const r = textToLatex(doc);
  // mỗi công thức gốc vẫn còn nguyên (có thể nằm trong công thức lớn hơn)
  for (const m of mathSegments(doc)) assert.ok(r.markdown.includes(m.replace(/^\$+|\$+$/g, '')), `mất: ${m}`);
  assert.ok(renderHtml(r.markdown).errors.length <= renderHtml(doc).errors.length, 'phát sinh công thức lỗi');
});

await test('Ảnh chụp (OCR, không AI): đọc được chữ tiếng Việt, số mũ, nhãn câu; không đọc chữ watermark mờ', async () => {
  const img = fs.readFileSync(new URL('./de-anh-chup.png', import.meta.url)); // trang 1 của de-watermark.pdf, 150 dpi
  const r = await imageToMarkdown(img);
  assert.ok(r.hasText);
  const md = r.markdown;
  for (const s of ['ĐỀ KIỂM TRA GIỚI HẠN', 'Câu 1: Tính giới hạn lim (x² − 1)/(x − 1) khi x tiến tới 1.', 'Câu 2: Cho dãy số', 'bao nhiêu khi n tăng dần ra vô cùng?', 'A. 0 B. 1 C. -1 D. 2']) {
    assert.ok(md.includes(s), `thiếu: ${s}\n--- kết quả ---\n${md}`);
  }
  assert.ok(!/THUVIENHOCLIEU/i.test(md), 'đọc nhầm chữ watermark');
  const f = tidyLayout(textToLatex(removeWatermarks(md).markdown).markdown).markdown;
  assert.ok(f.includes('**Câu 1:** Tính giới hạn $\\lim \\frac{x^{2} - 1}{x - 1}$ khi $x$ tiến tới 1.'), f);
  assert.ok(!f.includes('Trang 1/2'), 'số trang chưa bị xoá');
});

await test('Sửa lỗi OCR hay gặp', () => {
  assert.equal(cleanOcrLine('A.0 B.1 Cc.-1 D.2'), 'A. 0 B. 1 C. -1 D. 2');
  assert.equal(cleanOcrLine('Tính (x — 1)/(x2 — 1)'), 'Tính (x − 1)/(x2 − 1)');
  assert.equal(cleanOcrLine('Năm học 2025 – 2026 và Hà Nội — Huế'), 'Năm học 2025 – 2026 và Hà Nội — Huế');
  assert.equal(cleanOcrLine('y = x° — 3x và 2 — x'), 'y = x° − 3x và 2 − x');
  assert.equal(cleanOcrLine('Câu1 : Tính'), 'Câu 1: Tính');
});

console.log(failed ? `\n✗ ${failed} kiểm thử lỗi` : '\n✓ Tất cả kiểm thử PDF / công thức không AI đạt');
process.exit(failed ? 1 : 0);
