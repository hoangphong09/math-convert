// Xoá watermark khỏi tài liệu Markdown (theo quy tắc, không cần AI).
//
// Xoá:
// - dòng quảng cáo: link web, nhóm Facebook/Zalo, "tài liệu được chia sẻ bởi…", số điện thoại liên hệ, "file word"…
// - dòng đầu/chân trang lặp lại nhiều lần (tên trường, tên giáo viên, tên tài liệu in ở mỗi trang), số trang
// - link web chèn giữa câu ("(Nguồn: abc.com)"), logo / ảnh mờ (ảnh lặp lại ở nhiều trang, ảnh chìm trong file Word)
//
// Không bao giờ đụng tới công thức: công thức được khoá trước khi xử lý; dòng có công thức, dòng nhãn câu hỏi
// (Câu 1, Bài 2, A., a)…) không bị xoá cả dòng. Cuối cùng kiểm tra dãy công thức giống hệt bản gốc.
import { replaceMath, mathSegments } from './layout.js';

const OPEN = String.fromCharCode(0xE000);
const CLOSE = String.fromCharCode(0xE001);
const TOKEN_RE = new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g');

const TLD = '(?:com|vn|net|org|edu|gov|info|io|me|xyz|site|online|top|club|pro|biz|co|tk|ml|ly|gl|link)';
const URL_SRC = `(?:https?:\\/\\/|www\\.)[^\\s)\\]>]+|(?<![\\p{L}\\p{N}@.])(?:[a-z0-9][a-z0-9-]*\\.)+${TLD}(?:\\.[a-z]{2})?(?![\\p{L}\\p{N}])(?:\\/[^\\s)\\]>]*)?`;
const URL_RE = new RegExp(URL_SRC, 'giu');
const MD_LINK_RE = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const SOCIAL_RE = /(?<![\p{L}])(facebook|fb\.com|fanpage|zalo|youtube|tiktok|telegram|messenger|instagram)(?![\p{L}])/iu;
const PROMO_RES = [
  /tài liệu\s+(được\s+)?(chia sẻ|sưu tầm|biên soạn|tổng hợp|cung cấp|phát hành|đăng tải)\s*(bởi|tại|từ|miễn phí|trên)/iu,
  /(chia sẻ|sưu tầm|đăng tải)\s+(bởi|tại|từ|trên)\s/iu,
  /(tham gia|vào|gia nhập|join)\s+(nhóm|group|cộng đồng)/iu,
  /(nhóm|group|cộng đồng)\s+(zalo|facebook|fb|telegram)/iu,
  /(liên hệ|lh|ib|inbox|hotline|sđt|đt|điện thoại|zalo)\s*[:.]?\s*\+?\d[\d .]{8,}/iu,
  /(mua|đặt mua|nhận|tải|download|tải về|xem thêm|trọn bộ)\s+(trọn bộ|file|tài liệu|bộ đề|đề thi|bản word|full)/iu,
  /(?<![\p{L}])file\s+word(?![\p{L}])/iu,
  /(theo dõi|follow|đăng ký|subscribe)\s+(kênh|fanpage|page|trang)/iu,
  /(bản quyền thuộc|copyright|©|all rights reserved)/iu,
];
const PAGE_NUM_RES = [
  /^(trang|page|tr\.)\s*\d{1,4}(\s*(\/|trên|of)\s*\d{1,4})?$/iu,
  /^[-–—]\s*\d{1,4}\s*[-–—]$/u,
];
// Dòng là nội dung câu hỏi / lời giải: không xoá cả dòng dù lặp lại hay có link
const PROTECTED_RE = /^(câu|bài|ví dụ|vd|lời giải|hướng dẫn|giải|đáp án|chọn|ta có|ta được|vậy|suy ra|do đó|khi đó|xét|với|nên|gọi|đặt|cho|tính|tìm|chứng minh|nhận xét|chú ý|lưu ý|định lí|định lý|định nghĩa|tính chất|hệ quả|[A-Da-d]\s*[.)]|[IVX]+\s*[.)]|\d+\s*[.)])(?![\p{L}])/iu;
// Tiêu đề cấu trúc (lặp lại hợp lệ khi tài liệu có nhiều đề): không coi là đầu/chân trang
const STRUCT_RE = /^(phần|chương|chủ đề|dạng|tiết|mục)(?![\p{L}])|(mã\s+)?đề\s+(số\s+)?\d|mã\s+đề/iu;
// Ghi chú hình của AI khi chép PDF/ảnh: *[Hình: logo …]*
const LOGO_NOTE_RE = /^\*?\[(hình|ảnh|logo|hình ảnh)[^\]]*(logo|watermark|biểu tượng|chữ mờ|hình mờ|in chìm|mã qr|qr code|nhãn hiệu|thương hiệu)[^\]]*\]\*?$/iu;
const IMAGE_ONLY_RE = /^(?:!\[[^\]]*\]\(([^)\s]+)\)\s*)+$/;

/** Bỏ ký hiệu Markdown, giữ chữ. */
function plainText(line) {
  return line
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+)+/, '')
    .replace(MD_LINK_RE, '$1 $2')
    .replace(/\*\*|__|(?<![\\*])\*(?!\*)/g, '')
    .replace(/\\([*_|$])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
const repeatKey = (plain) => plain.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();

/** Xoá link web chèn giữa câu (cả cụm "(Nguồn: abc.com)", "– Tải tại abc.com"). Trả về dòng mới. */
function stripInlineLinks(line, removed) {
  const lead = '(?:[\\s,;:|•·–—-]*)';
  const intro = '(?:(?:nguồn|theo|website|web|xem thêm(?:\\s+tại)?|tải(?:\\s+thêm)?(?:\\s+tại)?|truy cập|tham khảo(?:\\s+tại)?|tại)\\s*:?\\s*)?';
  const re = new RegExp(`${lead}[([]?\\s*${intro}(?:${URL_SRC})(?:\\s*[)\\]])?`, 'giu');
  let out = line.replace(MD_LINK_RE, (m, text, href) => {
    if (!new RegExp(URL_SRC, 'iu').test(href)) return m; // [](media/...) hay neo nội bộ: giữ
    removed.push(href);
    return new RegExp(URL_SRC, 'iu').test(text) ? '' : text; // link dạng chữ: giữ chữ, bỏ đường dẫn
  });
  out = out.replace(re, (m) => { removed.push(m.trim()); return ''; });
  return out;
}

/**
 * Xoá watermark. suspectImages: ảnh được đánh dấu là watermark khi đọc file Word (ảnh chìm, ảnh mờ).
 * suspectLines: dòng đầu/chân trang mà bộ đọc PDF nhận ra (nằm ở lề trên/dưới, lặp lại qua các trang).
 * Trả về { markdown, removed: [{ text, reason }], stats }.
 */
export function removeWatermarks(input, { suspectImages = [], suspectLines = [] } = {}) {
  const src = String(input ?? '').normalize('NFC').replace(/\r\n?/g, '\n');
  const locked = [];
  const md = replaceMath(src, (m) => { locked.push(m); return `${OPEN}${locked.length - 1}${CLOSE}`; });
  const lines = md.split('\n');
  const stats = { promo: 0, links: 0, repeated: 0, pageNumbers: 0, images: 0 };
  const removed = [];
  const suspects = new Set(suspectImages.map((s) => String(s).replace(/^\/?/, '')));
  const runningLines = new Set(suspectLines.map((s) => String(s).normalize('NFC').trim()));

  // Đếm số lần xuất hiện của từng dòng và từng ảnh
  const keyCount = new Map();
  const imgCount = new Map();
  let fracPages = 0;
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    for (const m of t.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) imgCount.set(m[1], (imgCount.get(m[1]) || 0) + 1);
    if (t.includes(OPEN) || t.startsWith('|')) continue;
    const p = plainText(t);
    if (/^\d{1,3}\s*\/\s*\d{1,3}$/.test(p)) fracPages++;
    const k = repeatKey(p);
    if (k) keyCount.set(k, (keyCount.get(k) || 0) + 1);
  }

  const drop = (line, reason, key) => { removed.push({ text: line.trim(), reason }); stats[key]++; };
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith('|')) { out.push(line); continue; } // bảng: giữ nguyên

    // Ảnh / logo
    const img = t.match(IMAGE_ONLY_RE);
    if (img) {
      const srcs = [...t.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]);
      if (srcs.every((s) => suspects.has(s) || (imgCount.get(s) || 0) >= 3)) { drop(line, 'Logo / ảnh mờ', 'images'); continue; }
      out.push(line); continue;
    }
    if (LOGO_NOTE_RE.test(t)) { drop(line, 'Logo / ảnh mờ', 'images'); continue; }

    // Dòng nằm ở lề trên/dưới và lặp lại qua các trang (bộ đọc PDF đánh dấu)
    if (runningLines.size && runningLines.has(t.replace(TOKEN_RE, (_, i) => locked[Number(i)]))) { drop(line, 'Đầu / chân trang lặp lại', 'repeated'); continue; }
    const hasMath = t.includes(OPEN);
    const p = plainText(t);
    const isProtected = PROTECTED_RE.test(p);

    if (!hasMath && !isProtected) {
      if (PAGE_NUM_RES.some((re) => re.test(p) || re.test(t)) || (fracPages >= 3 && /^\d{1,3}\s*\/\s*\d{1,3}$/.test(p))) { drop(line, 'Số trang', 'pageNumbers'); continue; }
      const short = p.length <= 200;
      const hasUrl = new RegExp(URL_SRC, 'iu').test(p);
      if (short && (hasUrl || SOCIAL_RE.test(p) || PROMO_RES.some((re) => re.test(p)))) {
        drop(line, hasUrl ? 'Link web / quảng cáo' : 'Quảng cáo nhóm / tài liệu', 'promo'); continue;
      }
      const k = repeatKey(p);
      if (!/^#{1,6}\s/.test(t) && !STRUCT_RE.test(p) && k.length >= 8 && p.length <= 150 && (keyCount.get(k) || 0) >= 3 && !/[?:]$/.test(p)) {
        drop(line, 'Đầu / chân trang lặp lại', 'repeated'); continue;
      }
    }

    // Còn lại: chỉ bỏ link web chèn trong dòng
    const links = [];
    const cleaned = stripInlineLinks(line, links);
    if (links.length) {
      stats.links += links.length;
      links.forEach((l) => removed.push({ text: l, reason: 'Link web trong câu' }));
      if (!plainText(cleaned).replace(/[\s.,;:|•·–—-]/g, '') && !cleaned.includes(OPEN)) continue; // dòng chỉ còn dấu câu
      out.push(cleaned.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/, ''));
    } else out.push(line);
  }

  let result = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  result = result.replace(TOKEN_RE, (_, i) => locked[Number(i)]);
  if (!result.endsWith('\n') && result) result += '\n';

  const a = mathSegments(src); const b = mathSegments(result);
  if (a.length !== b.length || a.some((s, i) => s !== b[i])) {
    throw new Error('Xoá watermark bị huỷ để bảo toàn công thức (lỗi nội bộ, tài liệu được giữ nguyên).');
  }
  return { markdown: result, removed, stats };
}

/** Tóm tắt kết quả bằng tiếng Việt. */
export function describeWatermark(stats) {
  const parts = [];
  if (stats.repeated) parts.push(`${stats.repeated} dòng đầu/chân trang lặp lại`);
  if (stats.promo) parts.push(`${stats.promo} dòng quảng cáo, link web`);
  if (stats.links) parts.push(`${stats.links} link web trong câu`);
  if (stats.pageNumbers) parts.push(`${stats.pageNumbers} số trang`);
  if (stats.images) parts.push(`${stats.images} logo/ảnh mờ`);
  return parts.join(', ');
}
