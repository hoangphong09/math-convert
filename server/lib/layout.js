// Sắp xếp lại bố cục tài liệu Markdown cho gọn gàng – KHÔNG đụng tới công thức và nội dung chữ.
//
// Cách làm: "khoá" mọi công thức ($...$, $$...$$), ảnh và dòng bảng thành mã giữ chỗ, chỉ sắp xếp phần còn lại,
// rồi mở khoá. Sau cùng kiểm tra (contentGuard): dãy công thức phải giống hệt từng ký tự và dãy chữ/số phải giữ nguyên
// – nếu khác, không trả kết quả (lỗi lập trình, không được âm thầm làm hỏng tài liệu).

// Tách công thức giống cách trang xem trước tách (parseInline() trong markdown.js): $$...$$ hoặc $...$,
// bỏ qua cặp đứng sau "\\" (như \\$), và $...$ không vượt qua dòng trống (mỗi đoạn văn được tách riêng khi hiển thị).
const MATH_RE = /\$\$([\s\S]+?)\$\$|\$((?:\\\$|[^$\n]|\n(?![ \t]*\n))+?)\$/g;
const OPEN = '\uE000';
const CLOSE = '\uE001';
const TOKEN_RE = /\uE000(\d+)\uE001/g;

/** Vị trí các công thức: [{ start, end }]. Dùng chung cho bước khoá và bước kiểm tra để hai bước luôn khớp nhau. */
function scanMath(md) {
  const out = [];
  const re = new RegExp(MATH_RE.source, 'g');
  let m;
  while ((m = re.exec(md))) {
    if (m.index > 0 && md[m.index - 1] === '\\') continue; // giống parseInline: bỏ cả cặp
    out.push({ start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Thay mỗi công thức bằng fn(chuỗi công thức). */
export function replaceMath(md, fn) {
  let res = '';
  let last = 0;
  for (const { start, end } of scanMath(md)) { res += md.slice(last, start) + fn(md.slice(start, end)); last = end; }
  return res + md.slice(last);
}

/** Danh sách công thức theo thứ tự (dạng nguyên văn, kể cả $ / $$). */
export function mathSegments(md) {
  return scanMath(md).map(({ start, end }) => md.slice(start, end));
}

/** Chữ và số của tài liệu (bỏ công thức, ký hiệu Markdown, dấu câu, khoảng trắng) – dùng để chứng minh không mất/thêm chữ. */
export function textSignature(md) {
  let s = md.normalize('NFC');
  s = replaceMath(s, () => ' ');
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  return [...s.toLowerCase()].filter((c) => /[\p{L}\p{N}]/u.test(c)).join(''); // không phân biệt hoa/thường: "câu 1" -> "Câu 1"
}

/** Kiểm tra tài liệu sau khi sắp xếp: công thức giống hệt, chữ/số giữ nguyên. Trả về null nếu đạt, hoặc lý do. */
export function contentGuard(before, after) {
  const a = mathSegments(before);
  const b = mathSegments(after);
  if (a.length !== b.length) return `số công thức thay đổi (${a.length} → ${b.length})`;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `công thức #${i + 1} bị thay đổi: ${a[i].slice(0, 60)} → ${b[i].slice(0, 60)}`;
  const ta = textSignature(before);
  const tb = textSignature(after);
  if (ta !== tb) {
    let i = 0;
    while (i < ta.length && ta[i] === tb[i]) i++;
    return `nội dung chữ bị thay đổi gần "…${ta.slice(Math.max(0, i - 20), i + 20)}…"`;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------

// Nhãn cấu trúc của tài liệu Toán. Chỉ nhận khi có số thứ tự hoặc dấu kết thúc ngay sau,
// để không nhầm câu văn thường như "Giải phương trình…", "Ví dụ như…".
const LABEL_WORDS = [
  'Câu', 'Bài tập', 'Bài', 'Ví dụ minh hoạ', 'Ví dụ minh họa', 'Ví dụ', 'VD', 'Dạng toán', 'Dạng', 'Phần', 'Chương', 'Chủ đề', 'Tiết',
  'Lời giải', 'Hướng dẫn giải', 'Hướng dẫn', 'Đáp án', 'Đáp số', 'Nhận xét', 'Chú ý', 'Lưu ý', 'Định lí', 'Định lý', 'Định nghĩa',
  'Tính chất', 'Hệ quả', 'Phương pháp giải', 'Phương pháp', 'Bổ đề', 'Mệnh đề', 'Bài toán', 'Thí dụ',
];
const NUM = '(?:\\d+(?:\\.\\d+)*[a-z]?|[IVXLC]+)';
const LABEL_RE = new RegExp(`^(${LABEL_WORDS.map((w) => w.replace(/ /g, '\\s+')).join('|')})(?:\\s*(${NUM}))?\\s*([.:)])?(?=\\s|$)`, 'iu');
const SECTION_WORDS = /^(phần|chương|chủ đề)$/iu;

// Phương án trắc nghiệm A. B. C. D. / ý a) b) c) d) đứng chung một dòng.
const OPTION_RE = /(^|\s)([A-D])\s*([.)])\s+/g;
const SUBITEM_RE = /(^|\s)([a-d])\s*(\))\s+/g;

/** Vị trí các nhãn A, B, C, D (hoặc a, b, c, d) theo đúng thứ tự trong dòng; null nếu không đủ dãy. */
function orderedMarkers(line, re, letters) {
  const found = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(line))) {
    const idx = found.length;
    if (idx < letters.length && m[2] === letters[idx]) found.push({ at: m.index + m[1].length, mark: `${m[2]}${m[3]}`, len: m[0].length - m[1].length });
    re.lastIndex = m.index + Math.max(1, m[1].length);
  }
  return found.length >= 3 ? found : null;
}

/** Tách "A. … B. … C. … D. …" thành từng dòng; phần trước "A." (đề bài) giữ một dòng riêng. */
function splitMarkers(line, re, letters, stats, key) {
  const marks = orderedMarkers(line, re, letters);
  if (!marks) return [line];
  const parts = [];
  const head = line.slice(0, marks[0].at).trim();
  if (head) parts.push(head);
  marks.forEach((mk, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].at : line.length;
    const body = line.slice(mk.at + mk.len, end).trim();
    parts.push(`${mk.mark} ${body}`.trim());
  });
  stats[key] += marks.length;
  return parts;
}

/** Gộp in đậm bị vụn: "**Câu** **1**:" -> "**Câu 1**:", bỏ "****" rỗng, bỏ khoảng trắng sát dấu **. */
function tidyEmphasis(line, stats) {
  let s = line;
  const before = s;
  s = s.replace(/\*\*\s*\*\*/g, '');
  for (let prev; prev !== s;) { prev = s; s = s.replace(/\*\*([^*\n]+?)\*\*([ \t]*)\*\*([^*\n]+?)\*\*/g, '**$1$2$3**'); }
  s = s.replace(/\*\*[ \t]+([^*\n]+?)\*\*/g, ' **$1**').replace(/\*\*([^*\n]+?)[ \t]+\*\*/g, '**$1** ');
  if (s !== before) stats.emphasis++;
  return s;
}

/** Chuẩn hoá nhãn đầu dòng: "câu1 :" -> "**Câu 1:**", "**Dạng 4.** abc" giữ nguyên dạng đậm, sửa khoảng trắng. */
function formatLabel(line, stats) {
  const plain = line.replace(/^\*\*(.+?)\*\*/, '$1'); // nhãn có thể đã in đậm một phần
  const m = plain.match(LABEL_RE);
  if (!m) return { line, label: null };
  const [all, word, num, punct] = m;
  if (!num && !punct) return { line, label: null };
  // "Câu" phải có số; "Lời giải", "Đáp án"… phải có dấu kết thúc hoặc đứng một mình
  const wordNorm = word.replace(/\s+/g, ' ');
  if (/^(câu|bài|ví dụ|vd|dạng|tiết|thí dụ)$/iu.test(wordNorm) && !num) return { line, label: null };
  let rest = plain.slice(all.length).trim();
  rest = rest.replace(/^\*\*\s*/, '');
  // nhãn gốc đã in đậm cả cụm (vd. "**Câu 1: Tìm x**") -> chỉ giữ đậm phần nhãn
  if (line.startsWith('**') && !line.replace(/^\*\*.+?\*\*/, '').trim() && rest.endsWith('**')) rest = rest.replace(/\*\*$/, '').trim();
  rest = rest.replace(/^\*\*$/, '');
  const label = `${wordNorm[0].toUpperCase()}${wordNorm.slice(1)}${num ? ` ${num}` : ''}${punct || ''}`;
  const out = `**${label}**${rest ? ` ${rest}` : ''}`;
  if (out !== line) stats.labels++;
  return { line: out, label: { word: wordNorm, num, rest } };
}

const isUpperTitle = (s) => {
  const letters = [...s.replace(/\uE000\d+\uE001/g, '')].filter((c) => /\p{L}/u.test(c));
  return letters.length >= 4 && letters.every((c) => c === c.toUpperCase());
};

/**
 * Sắp xếp bố cục. Trả về { markdown, stats }.
 * stats: số chỗ đã sửa theo loại – dùng để báo cho người dùng.
 */
export function tidyLayout(input) {
  const stats = { labels: 0, options: 0, subitems: 0, headings: 0, emphasis: 0, joined: 0, spaces: 0, blankLines: 0, bullets: 0 };
  let md = input.normalize('NFC').replace(/\r\n?/g, '\n');

  // 1) Khoá công thức và ảnh (không bao giờ bị sửa)
  const saved = [];
  const lock = (s) => { saved.push(s); return `${OPEN}${saved.length - 1}${CLOSE}`; };
  md = replaceMath(md, lock);
  md = md.replace(/!\[[^\]]*\]\([^)\s]+\)/g, (s) => lock(s));

  // 2) Xử lý từng dòng (dòng bảng giữ nguyên)
  const blankBefore = (md.match(/\n{3,}/g) || []).length;
  const lines = md.split('\n');
  const out = [];
  for (let raw of lines) {
    if (/^\s*\|/.test(raw)) { out.push(raw.trimEnd()); continue; }
    let line = raw.replace(/[\u00A0\u2007\u202F\t]/g, ' ').trimEnd();
    const indent = '';
    line = line.trim();
    // khoảng trắng thừa, khoảng trắng trước dấu câu, trong ngoặc
    const sp = line;
    line = line.replace(/ {2,}/g, ' ').replace(/ +([,.;:?!)])/g, '$1').replace(/\( +/g, '(');
    if (line !== sp) stats.spaces++;
    // dòng chỉ còn ký hiệu định dạng rỗng
    if (/^(\*+|_+|\*\*\s*\*\*)$/.test(line)) { out.push(''); continue; }
    // gạch đầu dòng: •, ●, ▪, –, + -> "- "
    const b = line.match(/^([•●▪◦○■□➢➤►–—+])\s+(.*)$/u);
    if (b) { line = `- ${b[2]}`; stats.bullets++; }
    // tiêu đề Markdown: "#Tiêu đề" -> "# Tiêu đề", bỏ ** thừa trong tiêu đề
    const h = line.match(/^(#{1,6})\s*(.*)$/);
    if (h) {
      const text = h[2].replace(/^\*\*(.*)\*\*$/, '$1').trim();
      const nl = `${h[1]} ${text}`;
      if (nl !== line) stats.headings++;
      out.push(indent + nl);
      continue;
    }
    // dòng trích dẫn "> …" (khẳng định của câu đúng/sai) và gạch đầu dòng: xử lý phần sau ký hiệu, giữ ký hiệu
    const pre = line.match(/^(>\s?|[-*+]\s)/);
    const prefix = pre ? (pre[1].startsWith('>') ? '> ' : pre[1]) : '';
    if (pre) line = line.slice(pre[1].length).trim();
    line = tidyEmphasis(line, stats);

    // tách phương án / ý con đứng chung dòng (không tách trong gạch đầu dòng)
    let parts = [line];
    if (!prefix || prefix === '> ') {
      parts = splitMarkers(line, OPTION_RE, ['A', 'B', 'C', 'D'], stats, 'options');
      parts = parts.flatMap((p) => splitMarkers(p, SUBITEM_RE, ['a', 'b', 'c', 'd'], stats, 'subitems'));
    }
    if (prefix) {
      // trích dẫn: mỗi ý một khối "> " riêng (các dòng "> " liền nhau sẽ bị gộp thành một đoạn khi hiển thị)
      parts.forEach((p, i) => { out.push(prefix + p); if (parts.length > 1 && i < parts.length - 1) out.push(''); });
      if (parts.length > 1) out.push('');
      continue;
    }

    for (let p of parts) {
      const { line: fl, label } = formatLabel(p, stats);
      p = fl;
      // "PHẦN I. TRẮC NGHIỆM", "Chương 2 …", "I. LÝ THUYẾT" -> tiêu đề mục
      const roman = p.replace(/\*\*/g, '').match(/^([IVX]+)\s*[.)]\s+(.+)$/);
      if ((label && SECTION_WORDS.test(label.word) && label.num) || (roman && isUpperTitle(roman[2]))) {
        p = `## ${p.replace(/\*\*/g, '')}`;
        stats.headings++;
      }
      out.push(p);
      if (parts.length > 1) out.push('');
    }
  }

  // 3) Ghép đoạn văn bị ngắt giữa câu (do xuống dòng cứng trong Word/PDF)
  const blocks = out.join('\n').split(/\n{2,}/);
  const merged = [];
  // Khối không được nối vào khối trước: tiêu đề, danh sách, trích dẫn, bảng, phương án, câu mới…
  const startsNew = (s) => /^(#{1,6}\s|[-*+]\s|>|\||\*\*|[A-Da-d][.)]\s|\d+[.)]\s)/.test(s) || LABEL_RE.test(s);
  // Khối không được nối thêm vào: tiêu đề, danh sách, trích dẫn, bảng, ảnh/công thức đứng riêng
  const closed = (s) => /^(#{1,6}\s|[-*+]\s|>|\|)/.test(s) || /^\uE000\d+\uE001$/.test(s.trim());
  for (const blk of blocks) {
    const prev = merged[merged.length - 1];
    const t = blk.trim();
    if (prev !== undefined && t && /^\p{Ll}/u.test(t) && !startsNew(t) && !closed(prev)
      && !/[.:;?!)\]]\s*$/.test(prev) && !/\uE001\s*$/.test(prev) && !prev.includes('\n')) {
      merged[merged.length - 1] = `${prev.trimEnd()} ${t}`;
      stats.joined++;
    } else merged.push(blk);
  }

  // 4) Dòng trống: đúng một dòng trống giữa các khối, bỏ đầu/cuối
  md = merged.map((x) => x.replace(/^\n+|\n+$/g, '')).filter((x) => x.trim() !== '').join('\n\n');
  stats.blankLines = blankBefore;

  // 5) Mở khoá
  md = md.replace(TOKEN_RE, (_, i) => saved[Number(i)]);
  md = `${md.trim()}\n`;

  const why = contentGuard(input, md);
  if (why) throw new Error(`Sắp xếp bố cục bị huỷ để bảo toàn nội dung: ${why}`);
  return { markdown: md, stats };
}

/** Mô tả ngắn các thay đổi để hiển thị cho người dùng. */
export function describeStats(stats) {
  const parts = [];
  if (stats.labels) parts.push(`${stats.labels} nhãn câu/mục`);
  if (stats.options) parts.push(`tách ${stats.options} phương án A–D`);
  if (stats.subitems) parts.push(`tách ${stats.subitems} ý a)–d)`);
  if (stats.headings) parts.push(`${stats.headings} tiêu đề`);
  if (stats.emphasis) parts.push(`${stats.emphasis} chỗ in đậm vụn`);
  if (stats.joined) parts.push(`nối ${stats.joined} đoạn bị ngắt giữa câu`);
  if (stats.bullets) parts.push(`${stats.bullets} gạch đầu dòng`);
  if (stats.spaces) parts.push(`${stats.spaces} dòng thừa khoảng trắng`);
  if (stats.blankLines) parts.push(`${stats.blankLines} cụm dòng trống thừa`);
  return parts.length ? parts.join(', ') : 'bố cục đã gọn, không cần sửa';
}
