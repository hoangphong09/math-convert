// Đọc lớp chữ của PDF (không cần AI) bằng pdf.js -> Markdown.
//
// Dùng khi chưa cấu hình ANTHROPIC_API_KEY, hoặc để có văn bản ngay khi tải lên. PDF xuất từ Word/LaTeX có lớp chữ
// nên đọc được; PDF scan (chỉ có ảnh) thì không – khi đó cần AI nhận dạng.
// - Ghép các mẩu chữ thành dòng theo toạ độ, tách đoạn theo khoảng cách dòng.
// - Bỏ chữ xoay chéo (watermark in chéo trang) – không bao giờ là nội dung đề.
// - Chỉ số trên/dưới nhỏ (x², uₙ do font nhỏ hơn và lệch dòng) -> $^{2}$ / $_{n}$.
// - Chữ in đậm (font Bold) -> **...**. Font VNI/TCVN3 -> Unicode.
import { createRequire } from 'module';
import path from 'path';
import { fixLegacyText } from './legacyFonts.js';

const require = createRequire(import.meta.url);
let pdfjsPromise;
async function loadPdfjs() {
  pdfjsPromise ||= (async () => {
    // nạp sẵn worker (chạy cùng tiến trình) để Vercel đóng gói được và không cần Web Worker
    globalThis.pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    return import('pdfjs-dist/legacy/build/pdf.mjs');
  })();
  return pdfjsPromise;
}
const PDFJS_DIR = path.dirname(require.resolve('pdfjs-dist/package.json'));

const SUP_DIGITS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', 'ⁿ': 'n' };
const SUB_CHARS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', 'ₙ': 'n', 'ₖ': 'k', 'ᵢ': 'i', 'ⱼ': 'j', 'ₘ': 'm', 'ₓ': 'x' };
const SUP_RE = new RegExp(`([\\p{L}\\p{N})])([${Object.keys(SUP_DIGITS).join('')}]+)`, 'gu');
const SUB_RE = new RegExp(`([\\p{L}\\p{N})])([${Object.keys(SUB_CHARS).join('')}]+)`, 'gu');

/** Ký tự chỉ số Unicode (x², uₙ) -> công thức LaTeX. */
function unicodeScripts(text) {
  return text
    .replace(SUP_RE, (_, b, s) => `$${b}^{${[...s].map((c) => SUP_DIGITS[c]).join('')}}$`)
    .replace(SUB_RE, (_, b, s) => `$${b}_{${[...s].map((c) => SUB_CHARS[c]).join('')}}$`)
    .replace(/\$\s*\$/g, '');
}

const escapeMd = (s) => s.replace(/([*_`\\])/g, '\\$1').replace(/\$/g, '\\$');

/**
 * @returns {{ markdown: string, stats: object, warnings: string[], hasText: boolean }}
 */
export async function pdfToMarkdown(buffer) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: path.join(PDFJS_DIR, 'cmaps') + path.sep,
    cMapPacked: true,
    standardFontDataUrl: path.join(PDFJS_DIR, 'standard_fonts') + path.sep,
    useSystemFonts: false,
    isEvalSupported: false,
    disableFontFace: true,
    fontExtraProperties: true, // để đọc được tên font thật (biết chữ đậm)
    verbosity: 0,
  });
  const doc = await task.promise;

  const stats = { pages: doc.numPages, rotatedDropped: 0, legacyFontRuns: 0, chars: 0 };
  const blocks = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    await page.getOperatorList(); // nạp font của trang (tên font thật)
    const tc = await page.getTextContent({ includeMarkedContent: false });
    const [, y0, , y1] = page.view;
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim() && !it.hasEOL) { if (it.str === ' ') items.push({ space: true, ...pos(it) }); continue; }
      const [a, b, c, d] = it.transform;
      if (Math.abs(b) > 0.05 * Math.abs(a || 1) || Math.abs(c) > 0.05 * Math.abs(d || 1)) { stats.rotatedDropped++; continue; } // chữ xoay: watermark
      const style = tc.styles[it.fontName] || {};
      const family = `${style.fontFamily || ''} ${it.fontName}`;
      let str = it.str;
      const fixed = fixLegacyText(str, style.fontFamily || '');
      if (fixed !== str) { stats.legacyFontRuns++; str = fixed; }
      const fontName = fontRealName(page, it.fontName) || family;
      items.push({ str, bold: /bold|black|heavy|semibold|,b\b/i.test(fontName), ...pos(it) });
    }
    page.cleanup();
    for (const b of pageToBlocks(items, stats, { top: y1, bottom: y0 })) blocks.push({ ...b, page: p });
    blocks.push({ pageBreak: true });
  }
  await task.destroy();

  // Đầu/chân trang: dòng ở lề trên/dưới lặp lại ở nhiều trang (so sánh không kể chữ số: "Trang 1", "Trang 2")
  const keyOf = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();
  const pagesOf = new Map();
  for (const b of blocks) if (b.margin) { const k = keyOf(b.text); if (!pagesOf.has(k)) pagesOf.set(k, new Set()); pagesOf.get(k).add(b.page); }
  const runningLines = [...new Set(blocks.filter((b) => b.margin && doc.numPages > 1 && pagesOf.get(keyOf(b.text)).size >= Math.min(2, doc.numPages)).map((b) => b.text))];

  const markdown = blocks
    .filter((b, i, arr) => !(b.pageBreak && (i === arr.length - 1)))
    .map((b) => (b.pageBreak ? '' : b.text))
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n';
  const hasText = stats.chars >= Math.max(20, 15 * doc.numPages);
  const warnings = [];
  if (stats.rotatedDropped) warnings.push(`Đã bỏ ${stats.rotatedDropped} mẩu chữ in chéo trang (watermark) khi đọc PDF.`);
  if (hasText) warnings.push('PDF được đọc trực tiếp từ lớp chữ (không AI): hình vẽ chưa được trích xuất, công thức phức tạp (phân số, căn, tích phân) có thể bị vỡ. Bật AI (ANTHROPIC_API_KEY) để nhận dạng chính xác.');
  return { markdown: hasText ? markdown : '', stats, warnings, hasText, runningLines: hasText ? runningLines : [] };
}

function pos(it) {
  const [a, b, , d, e, f] = it.transform;
  const size = Math.hypot(b, d) || Math.abs(a) || it.height || 10;
  return { x: e, y: f, w: it.width, h: size };
}

// Tên font thật (để biết in đậm): pdf.js giữ trong commonObjs sau khi trang được xử lý
function fontRealName(page, id) {
  try {
    return (page.commonObjs.has(id) && page.commonObjs.get(id)?.name) || '';
  } catch { return ''; }
}

/** Ghép mẩu chữ -> dòng -> đoạn. */
function pageToBlocks(items, stats, { top, bottom }) {
  const words = items.filter((i) => !i.space);
  if (!words.length) return [];
  const sizes = words.map((w) => w.h).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 10;

  // Gom thành dòng: cùng đường cơ sở (chỉ số trên/dưới lệch ít hơn ~0.6 cỡ chữ vẫn thuộc dòng đó)
  const sorted = [...words].sort((p, q) => q.y - p.y || p.x - q.x);
  const lines = [];
  for (const w of sorted) {
    const small = w.h < body * 0.82;
    const line = lines.find((l) => Math.abs(l.y - w.y) < (small ? body * 0.6 : Math.max(w.h, l.h) * 0.45));
    if (line) { line.items.push(w); if (!small && w.h >= line.h) { line.y = (line.y + w.y) / 2; line.h = w.h; } }
    else lines.push({ y: w.y, h: small ? body : w.h, items: [w] });
  }
  lines.sort((p, q) => q.y - p.y);

  // khoảng cách dòng thường gặp của trang (trung vị) – cách xa hơn hẳn thì là đoạn mới
  const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
  const typical = gaps[Math.floor(gaps.length / 2)] || body * 1.3;
  const margin = (top - bottom) * 0.07;
  const left = Math.min(...lines.map((l) => Math.min(...l.items.map((i) => i.x))));
  const right = Math.max(...lines.map((l) => Math.max(...l.items.map((i) => i.x + i.w))));

  const out = [];
  let para = null;
  let prev = null;
  for (const line of lines) {
    line.items.sort((p, q) => p.x - q.x);
    const text = lineText(line, body);
    if (!text.trim()) continue;
    stats.chars += text.replace(/\s/g, '').length;
    const inMargin = line.y > top - margin || line.y < bottom + margin;
    const gap = prev ? prev.y - line.y : 0;
    line.x = line.items[0].x;
    const boldLine = /^\*\*[^*]+\*\*$/.test(text.trim()); // cả dòng in đậm: tiêu đề / nhãn riêng
    const newPara = !para || inMargin || para.margin || boldLine || para.bold || gap > Math.max(typical * 1.4, body * 1.2) || gap < 0
      || line.x - prev.x > body * 0.8 // thụt vào sâu hơn: gạch đầu dòng / ý con
      // hai dòng gạch đầu dòng liền nhau (cùng thụt vào, dòng trước kết thúc sớm)
      || (line.x > left + body * 0.8 && Math.abs(line.x - prev.x) < 2 && prev.end < right - (right - left) * 0.2)
      || /^\s*(\*\*)?(câu|bài|ví dụ|phần|chương|[A-D]\.|[a-d]\))/iu.test(text) || /[.:?!]\**$/.test(para.text.trim());
    if (newPara) { para = { text, margin: inMargin, bold: boldLine }; out.push(para); }
    else para.text += ` ${text}`;
    line.end = line.items[line.items.length - 1].x + line.items[line.items.length - 1].w;
    prev = line;
  }
  return out.map((p) => ({ text: p.text.replace(/\s+/g, ' ').replace(/\*\*(\s+)\*\*/g, '$1').replace(/\*{4}/g, '').trim(), margin: p.margin }));
}

function lineText(line, body) {
  // tách thành các đoạn liền nhau cùng kiểu (đậm / thường / chỉ số), rồi mới ghép
  const segs = [];
  let lastEnd = null;
  const base = line.y;
  for (const it of line.items) {
    const gap = lastEnd != null && it.x - lastEnd > Math.min(it.h, body) * 0.18;
    lastEnd = it.x + it.w;
    const small = it.h < body * 0.82 && /^[\p{L}\p{N}+\-−′'*]{1,3}$/u.test(it.str.trim());
    const last = segs[segs.length - 1];
    if (small && Math.abs(it.y - base) > body * 0.15) {
      const kind = it.y > base ? '^' : '_';
      const v = it.str.trim().replace(/−/g, '-').replace(/′/g, "'");
      if (last?.math && last.kind === kind && !gap) last.v += v; // chỉ số liền nhau: gộp
      else segs.push({ math: true, kind, v });
      continue;
    }
    const text = (gap && !/^\s/.test(it.str) ? ' ' : '') + it.str;
    if (last && !last.math && last.bold === it.bold) last.text += text;
    else segs.push({ text, bold: it.bold });
  }
  let out = '';
  for (const sg of segs) {
    if (sg.math) { out = out.replace(/\s+$/, '') + `$${sg.kind}{${sg.v}}$`; continue; }
    const t = escapeMd(sg.text);
    if (sg.bold && t.trim()) {
      const lead = t.match(/^\s*/)[0]; const trail = t.match(/\s*$/)[0];
      out += `${lead}**${t.trim()}**${trail}`;
    } else out += t;
  }
  // x$^{2}$ -> $x^{2}$ khi chỉ số đi liền sau một chữ cái Latin đứng riêng / số / ")" – không gắn vào chữ tiếng Việt ("hạn")
  out = out.replace(/(?<![\p{L}\p{N}])([A-Za-z]|\d+|\))\$([\^_]\{[^}]*\})\$/gu, (_, b, sc) => `$${b}${sc}$`);
  return unicodeScripts(out);
}
