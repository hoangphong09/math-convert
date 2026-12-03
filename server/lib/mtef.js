// Giải mã công thức MathType (OLE "Equation.DSMT4", định dạng nhị phân MTEF v5) sang LaTeX.
import CFB from 'cfb';
import { charToTex, fenceToTex, funcToTex } from './symbols.js';
import { detectLegacyFont, vniToUnicode, tcvn3ToUnicode } from './legacyFonts.js';

const REC = {
  END: 0, LINE: 1, CHAR: 2, TMPL: 3, PILE: 4, MATRIX: 5, EMBELL: 6, RULER: 7, FONT_STYLE_DEF: 8,
  SIZE: 9, FULL: 10, SUB: 11, SUB2: 12, SYM: 13, SUBSYM: 14, COLOR: 15, COLOR_DEF: 16, FONT_DEF: 17,
  EQN_PREFS: 18, ENCODING_DEF: 19,
};
const OPT_NUDGE = 0x08;
const OPT_LINE_NULL = 0x01;
const OPT_LINE_LSPACE = 0x04;
const OPT_LP_RULER = 0x02;
const OPT_CHAR_EMBELL = 0x01;
const OPT_CHAR_ENC_CHAR_8 = 0x04;
const OPT_CHAR_ENC_CHAR_16 = 0x10;
const OPT_CHAR_ENC_NO_MTCODE = 0x20;

// typeface styles
const FN = { TEXT: 1, FUNCTION: 2, VARIABLE: 3, LCGREEK: 4, UCGREEK: 5, SYMBOL: 6, VECTOR: 7, NUMBER: 8,
  USER1: 9, USER2: 10, MTEXTRA: 11, TEXT_FE: 12, EXPAND: 22, MARKER: 23, SPACE: 24 };

class Reader {
  constructor(buf) { this.b = buf; this.p = 0; }
  eof() { return this.p >= this.b.length; }
  u8() { if (this.p >= this.b.length) throw new Error('MTEF: unexpected end'); return this.b[this.p++]; }
  u16() { const v = this.b.readUInt16LE(this.p); this.p += 2; return v; }
  i16() { const v = this.b.readInt16LE(this.p); this.p += 2; return v; }
  cstr() { let s = ''; let c; while ((c = this.u8()) !== 0) s += String.fromCharCode(c); return s; }
  nudge(opt) {
    if (!(opt & OPT_NUDGE)) return;
    const dx = this.u8(); const dy = this.u8();
    if (dx === 128 && dy === 128) { this.i16(); this.i16(); }
  }
  dimArray() {
    // [count][nibbles...] mỗi giá trị kết thúc bằng nibble 0xF
    const count = this.u8();
    let done = 0; let hi = true; let byte = 0;
    let first = true; // nibble đầu mỗi giá trị là đơn vị
    while (done < count) {
      let nib;
      if (hi) { byte = this.u8(); nib = byte >> 4; } else { nib = byte & 0x0f; }
      hi = !hi;
      if (first) { first = false; continue; }
      if (nib === 0x0f) { done++; first = true; }
    }
  }
}

function parseEquation(buf) {
  const r = new Reader(buf);
  const ctx = { fonts: [], styles: [], encodings: [] };
  const version = r.u8();
  if (version !== 5) throw new Error(`MTEF version ${version} chưa hỗ trợ`);
  r.u8(); r.u8(); r.u8(); r.u8(); // platform, product, version, subversion
  r.cstr(); // application key
  r.u8(); // equation options
  const root = parseList(r, ctx, true);
  return { root, ctx };
}

// Đọc danh sách record cho tới END. Trả về mảng object.
function parseList(r, ctx, top = false) {
  const items = [];
  while (!r.eof()) {
    const tag = r.u8();
    if (tag === REC.END) break;
    const obj = parseRecord(tag, r, ctx);
    if (obj) items.push(obj);
  }
  return items;
}

function parseRecord(tag, r, ctx) {
  switch (tag) {
    case REC.LINE: {
      const opt = r.u8();
      r.nudge(opt);
      if (opt & OPT_LINE_LSPACE) r.i16();
      if (opt & OPT_LP_RULER) parseRuler(r);
      if (opt & OPT_LINE_NULL) return { type: 'line', items: [], isNull: true };
      return { type: 'line', items: parseList(r, ctx) };
    }
    case REC.CHAR: {
      const opt = r.u8();
      r.nudge(opt);
      const typeface = r.u8() - 128;
      let code = null;
      if (!(opt & OPT_CHAR_ENC_NO_MTCODE)) code = r.u16();
      let fontPos = null;
      if (opt & OPT_CHAR_ENC_CHAR_8) fontPos = r.u8();
      if (opt & OPT_CHAR_ENC_CHAR_16) fontPos = r.u16();
      if (code === null) code = fontPos ?? 32;
      let embells = [];
      if (opt & OPT_CHAR_EMBELL) embells = parseList(r, ctx).filter((e) => e.type === 'embell');
      return { type: 'char', typeface, code, fontPos, embells, font: fontNameFor(typeface, ctx) };
    }
    case REC.TMPL: {
      const opt = r.u8();
      r.nudge(opt);
      const selector = r.u8();
      let variation = r.u8();
      if (variation & 0x80) variation = (variation & 0x7f) | (r.u8() << 8);
      r.u8(); // template-specific options
      const subs = parseList(r, ctx);
      return { type: 'tmpl', selector, variation, subs };
    }
    case REC.PILE: {
      const opt = r.u8();
      r.nudge(opt);
      const halign = r.u8(); r.u8();
      if (opt & OPT_LP_RULER) parseRuler(r);
      const lines = parseList(r, ctx).filter((o) => o.type === 'line');
      return { type: 'pile', halign, lines };
    }
    case REC.MATRIX: {
      const opt = r.u8();
      r.nudge(opt);
      r.u8(); const hj = r.u8(); r.u8();
      const rows = r.u8(); const cols = r.u8();
      // row/col partition lines: (n+1) giá trị 2-bit, làm tròn lên byte
      r.p += Math.ceil(((rows + 1) * 2) / 8);
      r.p += Math.ceil(((cols + 1) * 2) / 8);
      const cells = parseList(r, ctx).filter((o) => o.type === 'line');
      return { type: 'matrix', rows, cols, hj, cells };
    }
    case REC.EMBELL: {
      const opt = r.u8();
      r.nudge(opt);
      return { type: 'embell', kind: r.u8() };
    }
    case REC.RULER: parseRuler(r, true); return null;
    case REC.FONT_STYLE_DEF: r.u8(); r.u8(); return null;
    case REC.SIZE: {
      const s = r.u8();
      if (s === 101) r.i16();
      else if (s === 100) { r.u8(); r.i16(); }
      else r.u8();
      return null;
    }
    case REC.FULL: case REC.SUB: case REC.SUB2: case REC.SYM: case REC.SUBSYM: return null;
    case REC.COLOR: r.u8(); return null;
    case REC.COLOR_DEF: {
      const opt = r.u8();
      const n = opt & 0x01 ? 4 : 3;
      for (let i = 0; i < n; i++) r.u16();
      if (opt & 0x04) r.cstr();
      return null;
    }
    case REC.FONT_DEF: {
      const enc = r.u8(); const name = r.cstr();
      ctx.fonts.push({ enc, name });
      return null;
    }
    case REC.EQN_PREFS: {
      r.u8(); // options
      r.dimArray(); // sizes
      r.dimArray(); // spaces
      const n = r.u8();
      for (let i = 0; i < n; i++) {
        const fdef = r.u8();
        let style = 0;
        if (fdef !== 0) style = r.u8();
        ctx.styles.push({ fdef, style });
      }
      return null;
    }
    case REC.ENCODING_DEF: ctx.encodings.push(r.cstr()); return null;
    default: {
      if (tag >= 100) {
        // Độ dài bản ghi tương lai: thường 16-bit, nhưng MathType 7 ghi 8-bit cho bản ghi TeX (102)
        const save = r.p; const len16 = r.u16();
        if (r.p + len16 > r.b.length) { r.p = save; const len8 = r.u8(); r.p += len8; } else r.p += len16;
        return null;
      }
      throw new Error(`MTEF: record lạ ${tag} tại ${r.p - 1}`);
    }
  }
}

function parseRuler(r, alreadyTagged = false) {
  const n = r.u8();
  for (let i = 0; i < n; i++) { r.u8(); r.i16(); }
}

function fontNameFor(typeface, ctx) {
  let idx;
  if (typeface > 0) {
    const st = ctx.styles[typeface - 1];
    idx = st ? st.fdef : 0;
  } else idx = -typeface;
  const f = ctx.fonts[idx - 1];
  return f ? f.name : '';
}

// ===================== Render sang LaTeX =====================

const SPACE_CODES = { 0xef04: '\\,', 0xef05: '\\;', 0xef06: '\\quad ', 0xef07: '\\qquad ', 0xef08: '\\,', 0xef01: '', 0xef02: '\\,' , 0xef03: '\\:' };

function decodeChar(ch) {
  const code = ch.code;
  // MT Extra / PUA thường gặp
  const pua = {
    0xe901: '\\cdots ', 0xe900: '\\ldots ', 0xe902: '\\vdots ', 0xe903: '\\ddots ', 0xeb1a: '\\to ',
    0xec0c: '\\overset{\\frown}{}', 0xe98f: '\\Rightarrow ', 0xe921: '\\Rightarrow ',
  };
  if (pua[code] !== undefined) return { tex: pua[code], raw: '' };
  let c = String.fromCharCode(code);
  return { raw: c };
}

function isTextChar(ch) {
  return ch.typeface === FN.TEXT || ch.typeface === FN.TEXT_FE;
}

function legacyDecode(str, font) {
  const kind = detectLegacyFont(font);
  if (kind === 'vni') return vniToUnicode(str);
  if (kind === 'tcvn3') return tcvn3ToUnicode(str);
  return str;
}

function embellWrap(tex, embells) {
  for (const e of embells) {
    switch (e.kind) {
      case 2: tex = `\\dot{${tex}}`; break;
      case 3: tex = `\\ddot{${tex}}`; break;
      case 4: tex = `\\dddot{${tex}}`; break;
      case 5: tex = `${tex}'`; break;
      case 6: tex = `${tex}''`; break;
      case 7: tex = `{}'${tex}`; break;
      case 8: tex = `\\tilde{${tex}}`; break;
      case 9: tex = `\\hat{${tex}}`; break;
      case 10: tex = `\\not{${tex}}`; break;
      case 11: tex = `\\vec{${tex}}`; break;
      case 12: tex = `\\overleftarrow{${tex}}`; break;
      case 13: tex = `\\overleftrightarrow{${tex}}`; break;
      case 14: tex = `\\vec{${tex}}`; break;
      case 15: tex = `\\overleftarrow{${tex}}`; break;
      case 16: tex = `\\bar{${tex}}`; break;
      case 17: tex = `\\overline{${tex}}`; break;
      case 18: tex = `${tex}'''`; break;
      case 19: tex = `\\overset{\\frown}{${tex}}`; break;
      default: break;
    }
  }
  return tex;
}

function renderLine(items) {
  let out = '';
  let i = 0;
  while (i < items.length) {
    const it = items[i];
    if (it.type === 'char') {
      // gom các ký tự cùng loại (text / function) liên tiếp
      if (isTextChar(it) || it.typeface === FN.FUNCTION) {
        const kind = isTextChar(it) ? 'text' : 'func';
        let raw = '';
        let font = it.font;
        let j = i;
        while (j < items.length && items[j].type === 'char' && !items[j].embells.length &&
          (kind === 'text' ? isTextChar(items[j]) : (items[j].typeface === FN.FUNCTION && /[A-Za-z]/.test(String.fromCharCode(items[j].code))))) {
          const d = decodeChar(items[j]);
          if (d.tex !== undefined) break;
          raw += d.raw; j++;
        }
        if (j === i) { out += renderChar(it); i++; continue; }
        raw = legacyDecode(raw, font);
        if (kind === 'func') out += splitFunc(raw);
        else out += renderText(raw);
        i = j;
        continue;
      }
      out += renderChar(it);
      i++;
      continue;
    }
    if (it.type === 'tmpl') { out += renderTemplate(it); i++; continue; }
    if (it.type === 'pile') { out += renderPile(it); i++; continue; }
    if (it.type === 'matrix') { out += renderMatrix(it); i++; continue; }
    if (it.type === 'line') { out += renderLine(it.items); i++; continue; }
    i++;
  }
  return out;
}

function renderText(raw) {
  // phần chữ thường trong công thức: nếu chỉ là dấu cách/ký hiệu thì giữ nguyên
  if (!raw.trim()) return raw.length ? '\\ ' : '';
  if (/^[0-9.,;:()+\-=<>\s]+$/.test(raw)) return raw;
  const esc = raw.replace(/([{}%#&$_])/g, '\\$1');
  return `\\text{${esc}}`;
}

function splitFunc(raw) {
  // "sinx" không xảy ra vì x là variable; nhưng có thể "lim" "sin" liền nhau
  const t = raw.trim();
  if (!t) return '';
  const known = ['arcsin','arccos','arctan','arccot','sinh','cosh','tanh','coth','cotg','sin','cos','tan','cot','tg','log','ln','lg','lim','max','min','exp','sup','inf','det','mod'];
  let rest = t; let out = '';
  while (rest.length) {
    const k = known.find((w) => rest.startsWith(w));
    if (k) { out += funcToTex(k); rest = rest.slice(k.length); continue; }
    // không khớp: lấy toàn bộ phần còn lại
    out += /^[A-Za-z]+$/.test(rest) ? funcToTex(rest) : rest; rest = '';
  }
  return out;
}

function renderChar(ch) {
  if (ch.typeface === FN.SPACE) return SPACE_CODES[ch.code] ?? ' ';
  if (ch.code === 0x2061 || ch.code === 0x2062 || ch.code === 0x2063 || ch.code === 0x200b) return '';
  const d = decodeChar(ch);
  let tex;
  if (d.tex !== undefined) tex = d.tex;
  else {
    let c = d.raw;
    if (detectLegacyFont(ch.font)) c = legacyDecode(c, ch.font);
    if (ch.typeface === FN.VECTOR) tex = `\\mathbf{${c}}`;
    else tex = charToTex(c);
  }
  if (ch.embells.length) tex = embellWrap(tex.trim(), ch.embells);
  return tex;
}

function slotsAndChars(t) {
  const slots = []; const chars = [];
  for (const s of t.subs) {
    if (s.type === 'char') chars.push(s);
    else slots.push(s);
  }
  return { slots, chars };
}

function renderSlot(s) {
  if (!s) return '';
  if (s.type === 'line') return renderLine(s.items).trim();
  if (s.type === 'pile') return renderPile(s);
  if (s.type === 'matrix') return renderMatrix(s);
  return '';
}

function group(x) {
  const t = x.trim();
  if (t.length === 1) return t;
  return `{${t}}`;
}

const BIG_OPS = { 15: '\\int', 16: '\\sum', 17: '\\prod', 18: '\\coprod', 19: '\\bigcup', 20: '\\bigcap', 21: '\\int', 22: '\\sum' };

function renderTemplate(t) {
  const { slots, chars } = slotsAndChars(t);
  const sel = t.selector;
  const v = t.variation;
  const S = (i) => renderSlot(slots[i]);
  // Ký tự ngoặc hợp lệ; mã riêng (PUA) của MathType -> bỏ qua để dùng ngoặc mặc định của template
  const fenceChar = (c) => {
    if (!c) return '';
    const ch = String.fromCharCode(c.code);
    return '()[]{}|‖⟨⟩〈〉⌊⌋⌈⌉'.includes(ch) ? ch : '';
  };

  // 0..9: các loại ngoặc
  if (sel <= 9) {
    let left = ''; let right = '';
    const defaults = {
      0: ['⟨', '⟩'], 1: ['(', ')'], 2: ['{', '}'], 3: ['[', ']'], 4: ['|', '|'], 5: ['‖', '‖'],
      6: ['⌊', '⌋'], 7: ['⌈', '⌉'], 8: ['[', '['], 9: ['(', ')'],
    };
    if (sel === 9) {
      // khoảng: lấy đúng ký tự trong record
      left = fenceChar(chars[0]); right = fenceChar(chars[1]);
    } else {
      const hasL = (v & 0x1) !== 0; const hasR = (v & 0x2) !== 0;
      const both = hasL && hasR;
      if (both || (!hasL && !hasR)) { left = fenceChar(chars[0]) || defaults[sel][0]; right = fenceChar(chars[1]) || defaults[sel][1]; }
      else if (hasL) { left = fenceChar(chars[0]) || defaults[sel][0]; }
      else { right = fenceChar(chars[0]) || defaults[sel][1]; }
    }
    const inner = S(0);
    // ngoặc nhọn trái một bên + pile => hệ phương trình
    if (sel === 2 && left && !right && slots[0]?.type === 'line' && slots[0].items.length === 1 && slots[0].items[0].type === 'pile') {
      return `\\left\\{ ${renderPile(slots[0].items[0], true)} \\right.`;
    }
    if (sel === 3 && left && !right && slots[0]?.type === 'line' && slots[0].items.length === 1 && slots[0].items[0].type === 'pile') {
      return `\\left[ ${renderPile(slots[0].items[0], true)} \\right.`;
    }
    const simple = /^[^\\{}]*$/.test(inner) && !/[\^_]/.test(inner) && inner.length < 40 && ['(', ')', '[', ']'].includes(left || right);
    if (simple && left && right && sel !== 2) return `${fenceToTex(left)}${inner}${fenceToTex(right)}`;
    return `\\left${fenceToTex(left)} ${inner} \\right${fenceToTex(right)}`;
  }
  switch (sel) {
    case 10: { // căn
      const idx = S(1);
      return idx ? `\\sqrt[${idx}]{${S(0)}}` : `\\sqrt{${S(0)}}`;
    }
    case 11: { // phân số
      if (v & 0x2) return `${group(S(0))}/${group(S(1))}`; // slash
      return `\\frac{${S(0)}}{${S(1)}}`;
    }
    case 12: return `\\underline{${S(0)}}`;
    case 13: return `\\overline{${S(0)}}`;
    case 14: { // mũi tên có chữ
      const top = S(0); const bot = S(1);
      const arrow = (v & 0x1) ? 'xleftarrow' : 'xrightarrow';
      return bot ? `\\${arrow}[${bot}]{${top}}` : `\\${arrow}{${top}}`;
    }
    case 15: case 16: case 17: case 18: case 19: case 20: case 21: case 22: {
      let op = BIG_OPS[sel];
      if (chars[0]) {
        const c = String.fromCharCode(chars[0].code);
        const m = { '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint', '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '⋃': '\\bigcup', '⋂': '\\bigcap' };
        op = m[c] ?? op;
      }
      const lo = S(1); const hi = S(2);
      return `${op}${lo ? `_{${lo}}` : ''}${hi ? `^{${hi}}` : ''} ${S(0)}`;
    }
    case 23: { // lim
      const main = S(0); const lo = S(1); const hi = S(2);
      let m = main.trim();
      if (!m.startsWith('\\')) m = funcToTex(m.replace(/\\text\{|\}/g, ''));
      return `${m.trim()}${lo ? `_{${lo}}` : ''}${hi ? `^{${hi}}` : ''} `;
    }
    case 24: return (v & 0x1) ? `\\overbrace{${S(0)}}^{${S(1)}}` : `\\underbrace{${S(0)}}_{${S(1)}}`;
    case 25: return (v & 0x1) ? `\\overbrace{${S(0)}}^{${S(1)}}` : `\\underbrace{${S(0)}}_{${S(1)}}`;
    case 26: return `${S(1)}\\,\\overline{)\\,${S(0)}}`;
    case 27: return `_{${S(0)}}`;
    case 28: return `^{${S(1)}}`;
    case 29: return `_{${S(0)}}^{${S(1)}}`;
    case 30: return `\\left\\langle ${S(0)} \\middle| ${S(1)} \\right\\rangle `;
    case 31: return (v & 0x1) ? `\\overleftarrow{${S(0)}}` : `\\overrightarrow{${S(0)}}`;
    case 32: return `\\widetilde{${S(0)}}`;
    case 33: return `\\widehat{${S(0)}}`;
    case 34: return `\\overset{\\frown}{${S(0)}}`;
    case 35: return `\\left. ${S(0)} \\right|_{${S(1)}}^{${S(2)}}`;
    case 36: return `\\cancel{${S(0)}}`;
    case 37: return `\\boxed{${S(0)}}`;
    default:
      return slots.map(renderSlot).join(' ');
  }
}

function renderPile(p, inFence = false) {
  const align = { 1: 'l', 2: 'c', 3: 'r', 4: 'l', 5: 'l' }[p.halign] || 'l';
  const rows = p.lines.map((l) => renderLine(l.items).trim());
  if (rows.length === 1) return rows[0];
  return `\\begin{array}{${align}} ${rows.join(' \\\\ ')} \\end{array}`;
}

function renderMatrix(m) {
  const rows = [];
  for (let r = 0; r < m.rows; r++) {
    const cells = [];
    for (let c = 0; c < m.cols; c++) cells.push(renderLine(m.cells[r * m.cols + c]?.items || []).trim());
    rows.push(cells.join(' & '));
  }
  return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
}

function tidy(tex) {
  return tex
    .replace(/\s+/g, ' ')
    .replace(/\\text\{([^}]*)\}\s*\\text\{/g, '\\text{$1')
    .replace(/ ([,;.)\]])/g, '$1')
    .replace(/\( /g, '(')
    .replace(/\^\{\^\{\\circ\}\}/g, '^{\\circ}')
    .replace(/\^\{([^{}]*)\}\^\{\\circ\}/g, '^{$1\\circ}')
    .trim();
}

export function mtefToLatex(mtefBuf) {
  const { root } = parseEquation(mtefBuf);
  return tidy(renderLine(root));
}

/** Nhận nội dung file oleObjectN.bin, trả về LaTeX (hoặc ném lỗi). */
export function oleToLatex(oleBuf) {
  const cfb = CFB.read(oleBuf, { type: 'buffer' });
  const entry = CFB.find(cfb, 'Equation Native');
  if (!entry) throw new Error('Không tìm thấy stream Equation Native');
  const b = Buffer.from(entry.content);
  const hdrLen = b.readUInt16LE(0); // EQNOLEFILEHDR.cbHdr (thường 28)
  return mtefToLatex(b.subarray(hdrLen));
}
