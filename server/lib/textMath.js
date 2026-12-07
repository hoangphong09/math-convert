// Chuyển biểu thức toán viết bằng chữ thường sang công thức LaTeX (theo quy tắc, không cần AI).
// Ví dụ: "lim ($x^{2}$ − 1)/(x − 1)" -> "$\lim \frac{x^{2} - 1}{x - 1}$", "y = x³ − 3x" -> "$y = x^{3} - 3x$",
// "uₙ = 1/n" -> "$u_{n} = \frac{1}{n}$", "khi x tiến tới 1" -> "khi $x$ tiến tới 1".
// Dùng cho "Rà soát công thức" khi chưa bật AI (chủ yếu với PDF đọc từ lớp chữ). Thận trọng:
// - chỉ gom một cụm thành công thức khi chắc là toán (có biến/hàm/công thức sẵn có, hoặc số kèm phép so sánh/phân số);
// - không đụng nhãn phương án "A.", ý "a)", chữ tiếng Việt, năm học "2025 – 2026";
// - công thức tạo ra phải hiển thị được bằng KaTeX, nếu không thì giữ nguyên chữ.
import katex from 'katex';
import { replaceMath } from './layout.js';

const OPEN = String.fromCharCode(0xE000);
const CLOSE = String.fromCharCode(0xE001);
const FUNCS = new Set(['lim', 'sin', 'cos', 'tan', 'cot', 'log', 'ln', 'max', 'min', 'sqrt', 'exp']);
const OPS = { '−': '-', '-': '-', '+': '+', '=': '=', '×': '\\times', '÷': '\\div', '·': '\\cdot', '*': '\\cdot', '/': '/', '<': '<', '>': '>', '≤': '\\le', '≥': '\\ge', '≠': '\\ne', '±': '\\pm', '∓': '\\mp', '^': '^', '→': '\\to', '∞': '\\infty', '√': '\\sqrt', '|': '|' };
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', 'ⁿ': 'n' };
const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₙ': 'n', 'ₖ': 'k', 'ᵢ': 'i', 'ⱼ': 'j', 'ₘ': 'm' };
const TOKEN_RE = new RegExp(`(\\s+)|(${OPEN}\\d+${CLOSE})|([${Object.keys(SUP).join('')}]+)|([${Object.keys(SUB).join('')}]+)|(\\p{L}+)|(\\d+(?:[.,]\\d+)?)|([()\\[\\]])|([−\\-+=×÷·*/<>≤≥≠±∓^→∞√|])|([\\s\\S])`, 'gu');

function tokenize(text) {
  const out = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    const [s, space, lock, sup, sub, word, num, paren, op] = m;
    if (space) out.push({ t: 'space', s });
    else if (lock) out.push({ t: 'math', s });
    else if (sup) out.push({ t: 'sup', s });
    else if (sub) out.push({ t: 'sub', s });
    else if (word) {
      if (/^[a-zA-Z]$/.test(word)) out.push({ t: 'var', s });
      else if (FUNCS.has(word)) out.push({ t: 'func', s });
      else if (/^[a-zA-Z]{1,3}$/.test(word) && /^[a-z]+$/.test(word) && !/[aeiouy]/.test(word.slice(1))) out.push({ t: 'vars', s }); // "xy", "ab" (không phải từ tiếng Việt)
      else out.push({ t: 'word', s });
    } else if (num) out.push({ t: 'num', s });
    else if (paren) out.push({ t: 'paren', s });
    else if (op) out.push({ t: 'op', s });
    else out.push({ t: 'other', s });
  }
  return out;
}

const MATHY = new Set(['math', 'sup', 'sub', 'var', 'vars', 'func', 'num', 'paren', 'op']);

/** Một cụm có đúng là toán không. */
function isMath(run) {
  const kinds = new Set(run.map((x) => x.t));
  const ops = run.filter((x) => x.t === 'op').map((x) => x.s);
  const hasVar = kinds.has('var') || kinds.has('vars') || kinds.has('func') || kinds.has('math') || kinds.has('sup') || kinds.has('sub');
  if (hasVar) {
    // một chữ cái đứng một mình: chỉ nhận chữ thường ("khi x tiến tới") – tránh "Đáp án A"
    if (run.length === 1 && run[0].t === 'var') return /^[a-z]$/.test(run[0].s);
    return true;
  }
  // chỉ có số: cần phép so sánh / phân số / mũ ("1/3", "2 + 3 = 5"); "2025 - 2026" không phải
  return kinds.has('num') && ops.some((o) => /[/=<>≤≥≠×÷^]/.test(o));
}

/** Cụm token -> LaTeX. */
function toLatex(run, locked) {
  let s = '';
  for (const x of run) {
    if (x.t === 'space') s += ' ';
    else if (x.t === 'math') s += locked[Number(x.s.slice(1, -1))].replace(/^\$\$?|\$\$?$/g, '');
    else if (x.t === 'sup') s += `^{${[...x.s].map((c) => SUP[c]).join('')}}`;
    else if (x.t === 'sub') s += `_{${[...x.s].map((c) => SUB[c]).join('')}}`;
    else if (x.t === 'func') s += `\\${x.s === 'sqrt' ? 'sqrt' : x.s} `;
    else if (x.t === 'op') s += OPS[x.s] === '/' ? '/' : (/^\\/.test(OPS[x.s]) ? `${OPS[x.s]} ` : OPS[x.s]);
    else s += x.s;
  }
  s = s.replace(/\\sqrt\s*(\([^()]*\)|[a-zA-Z0-9]+)/g, (_, a) => `\\sqrt{${a.replace(/^\((.*)\)$/, '$1')}}`);
  // phân số: (A)/(B), a/b
  const atom = '(\\([^()]*\\)|[a-zA-Z0-9]+(?:[\\^_]\\{[^{}]*\\})*)';
  const fracRe = new RegExp(`${atom}\\s*/\\s*${atom}`);
  for (let k = 0; k < 10 && fracRe.test(s); k++) {
    s = s.replace(fracRe, (_, a, b) => `\\frac{${a.replace(/^\((.*)\)$/, '$1')}}{${b.replace(/^\((.*)\)$/, '$1')}}`);
  }
  return s.replace(/\s+/g, ' ').trim();
}

function renders(tex) {
  try { katex.renderToString(tex, { throwOnError: true, strict: 'ignore' }); return true; } catch { return false; }
}

/** Gom các cụm toán trong một dòng (đã khoá công thức sẵn có). */
function convertLine(line, locked, stats) {
  const toks = tokenize(line);
  // Nhãn phương án "A." / "B)" / ý "a)" (sau khoảng trắng, trước khoảng trắng hoặc cuối dòng) hay số thứ tự "1." đầu dòng:
  // không bao giờ thuộc công thức
  const isLabel = (k) => {
    const x = toks[k]; const dot = toks[k + 1]?.s;
    if (!x || (dot !== '.' && dot !== ')') || (toks[k + 2] && toks[k + 2].t !== 'space')) return false;
    const before = toks.slice(0, k).map((y) => y.s).join('');
    if (x.t === 'var' && /^[A-Da-d]$/.test(x.s)) return !before || /[\s*]$/.test(before);
    if (x.t === 'num' && /^\d{1,3}$/.test(x.s)) return /^[\s*>#-]*$/.test(before);
    return false;
  };
  let out = '';
  let i = 0;
  while (i < toks.length) {
    if (!MATHY.has(toks[i].t)) { out += toks[i].s; i++; continue; }
    if (isLabel(i)) { out += toks[i].s + toks[i + 1].s; i += 2; continue; }
    let j = i;
    while (j < toks.length && !isLabel(j) && (MATHY.has(toks[j].t) || (toks[j].t === 'space' && toks[j + 1] && MATHY.has(toks[j + 1].t) && !isLabel(j + 1)))) j++;
    let run = toks.slice(i, j);
    // cắt ngoặc lẻ ở hai đầu, bỏ khoảng trắng hai đầu
    const bal = (r) => r.reduce((n, x) => n + (x.s === '(' ? 1 : x.s === ')' ? -1 : 0), 0);
    let lead = []; let trail = [];
    while (run.length && (run[0].t === 'space' || (run[0].s === '(' && bal(run) > 0))) lead.push(run.shift());
    while (run.length && (run[run.length - 1].t === 'space' || (run[run.length - 1].s === ')' && bal(run) < 0) || /^[-−+=]$/.test(run[run.length - 1].s))) trail.unshift(run.pop());
    const original = toks.slice(i, j).map((x) => x.s).join('');
    if (run.length && isMath(run) && !(run.length === 1 && run[0].t === 'math')) {
      const tex = toLatex(run, locked);
      if (tex && renders(tex)) {
        out += lead.map((x) => x.s).join('') + `$${tex}$` + trail.map((x) => x.s).join('');
        stats.converted++;
        i = j; continue;
      }
    }
    out += original; i = j;
  }
  return out;
}

/** Trả về { markdown, converted }. Bảng, tiêu đề, ảnh vẫn được xử lý theo từng dòng; công thức sẵn có giữ nguyên nội dung. */
export function textToLatex(md) {
  const locked = [];
  const src = replaceMath(md, (m) => { locked.push(m); return `${OPEN}${locked.length - 1}${CLOSE}`; });
  const stats = { converted: 0 };
  const lines = src.split('\n').map((line) => {
    if (/^\s*!\[/.test(line) || /^\s*\|?\s*-{3,}/.test(line)) return line;
    if (/^\s*(trang|page|tr\.)\s*\d+\s*(\/|trên|of)\s*\d+\s*$/iu.test(line)) return line; // số trang "Trang 1/2"
    if (/^\s*\|/.test(line)) return line.split(/(?<!\\)(\|)/).map((cell) => (cell === '|' ? cell : convertLine(cell, locked, stats))).join(''); // bảng: từng ô
    return convertLine(line, locked, stats);
  });
  const markdown = lines.join('\n').replace(new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g'), (_, k) => locked[Number(k)]);
  return { markdown, converted: stats.converted };
}
