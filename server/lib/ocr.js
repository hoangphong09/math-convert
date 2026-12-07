// Nhận dạng chữ trong ảnh chụp đề (OCR tiếng Việt, chạy ngay trên máy chủ, không cần AI) -> Markdown.
// Dùng khi chưa cấu hình ANTHROPIC_API_KEY. OCR đọc tốt chữ in, nhưng công thức nhiều tầng (phân số, căn, mũ)
// thường không chính xác – bật AI để nhận dạng chính xác. Chữ watermark mờ thường không bị nhận thành chữ.
import { createRequire } from 'module';
import path from 'path';

const require = createRequire(import.meta.url);
const VIE_DIR = path.join(path.dirname(require.resolve('@tesseract.js-data/vie/package.json')), '4.0.0');

const VAR_LIKE = /^\(?(?:\d*[a-zA-Z]\d*[²³°]?|\))$/;

/** Sửa các lỗi OCR hay gặp trong đề toán. */
export function cleanOcrLine(line) {
  return line
    .replace(/(^|\s)Cc\.(?=\s*\S)/g, '$1C.') // "Cc." -> "C."
    .replace(/(^|\s)([A-D])\.(?=[^\s.])/g, '$1$2. ') // "A.0" -> "A. 0"
    // "x — 1" -> "x − 1": OCR đọc dấu trừ thành gạch dài – chỉ đổi khi một bên là biến (x, 2x, x2, x²) hoặc ")"
    .replace(/(?<=^|[\s(])([\p{L}\p{N}²³°]+|\))\s+[—–]\s+(?=([\p{L}\p{N}(]+))/gu, (m, a, b) => (VAR_LIKE.test(a) || VAR_LIKE.test(b) ? `${a} − ` : m))
    .replace(/(^|\s)(Câu|Bài|Ví dụ)\s*(\d+)\s*([:.])/giu, '$1$2 $3$4') // "Câu1 :" -> "Câu 1:"
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Ghép dòng OCR thành đoạn (giống bộ đọc PDF). */
export function ocrTextToMarkdown(text) {
  const out = [];
  let para = null;
  for (const raw of text.split('\n')) {
    const line = cleanOcrLine(raw);
    if (!line) { para = null; continue; }
    const starts = /^(câu|bài|ví dụ|phần|chương|[A-D]\.|[a-d]\)|[-•+])/iu.test(line) || /^[\p{Lu}\d\s.–:-]{6,}$/u.test(line); // nhãn / dòng toàn chữ hoa (tiêu đề)
    if (!para || starts || /[.:?!]$/.test(para.text) || /^[\p{Lu}\d\s.–:-]{6,}$/u.test(para.text)) { para = { text: line }; out.push(para); }
    else para.text += ` ${line}`;
  }
  return out.map((p) => p.text.replace(/([*_`\\])/g, '\\$1').replace(/\$/g, '\\$')).join('\n\n').trim();
}

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', n: 'ⁿ' };
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] ?? 0; };

/** Dựng văn bản từ từng ký tự OCR: ký tự nhỏ nằm cao hơn đường chân chữ -> chỉ số trên (x² ...). */
function textFromBlocks(blocks) {
  const paras = [];
  for (const b of blocks || []) {
    for (const p of b.paragraphs || []) {
      const lines = [];
      for (const l of p.lines || []) {
        const syms = l.words.flatMap((w) => w.symbols || []);
        const base = median(syms.filter((x) => !/[gjpqyạọụịẹợựẠỌỤỊẸ,;]/.test(x.text)).map((x) => x.bbox.y1));
        const h = median(syms.filter((x) => /[\p{Lu}\d]/u.test(x.text)).map((x) => x.bbox.y1 - x.bbox.y0)) || median(syms.map((x) => x.bbox.y1 - x.bbox.y0));
        const words = l.words.map((w) => {
          const sy = w.symbols || [];
          let prevOk = false; // chỉ số chỉ đứng sau chữ cái / số / ngoặc đóng / chỉ số khác
          return sy.map((x) => {
            const raised = h && x.bbox.y1 < base - 0.25 * h && x.bbox.y1 - x.bbox.y0 < 0.75 * h;
            const out = raised && prevOk && SUP[x.text] ? SUP[x.text] : x.text;
            prevOk = /[\p{L}\p{N})⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ]/u.test(out);
            return out;
          }).join('') || w.text;
        });
        lines.push(words.join(' '));
      }
      paras.push(lines.join('\n'));
    }
  }
  return paras.join('\n\n');
}

/** @returns {{ markdown: string, hasText: boolean, confidence: number, warnings: string[] }} */
export async function imageToMarkdown(buffer) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('vie', 1, { langPath: VIE_DIR, gzip: true, cacheMethod: 'none' });
  try {
    const { data } = await worker.recognize(buffer, {}, { blocks: true, text: true });
    const markdown = ocrTextToMarkdown((data.blocks?.length ? textFromBlocks(data.blocks) : '') || data.text || '');
    const hasText = markdown.replace(/\s/g, '').length >= 20;
    const warnings = hasText
      ? ['Ảnh được nhận dạng chữ bằng OCR (không AI): hãy soát lại; công thức nhiều tầng (phân số, căn, số mũ) có thể chưa chính xác. Bật AI (ANTHROPIC_API_KEY) để nhận dạng chính xác.']
      : [];
    return { markdown: hasText ? `${markdown}\n` : '', hasText, confidence: data.confidence, warnings };
  } finally {
    await worker.terminate();
  }
}
