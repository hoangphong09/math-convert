// Chuyển MathML (do KaTeX sinh ra) -> OMML (công thức Word gốc, sửa được trong Word).
//
// Thay cho thư viện mathml2omml, vốn có nhiều lỗi với MathML của KaTeX: để chữ trơ ngoài <m:t> sau ∑/∫ (mất nội dung),
// lồng <m:r> trong <m:t> với \bmod, \underset{..}{\max} (XML hỏng -> cả file Word hỏng), sinh m:scrLvl / sty="undefined"
// không có trong lược đồ, bỏ qua mpadded/mphantom.
// Bộ chuyển đổi này chỉ cần hỗ trợ tập thẻ KaTeX dùng; kết quả luôn được kiểm tra bằng ommlSchema.js.
import { DOMParser } from '@xmldom/xmldom';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const INVISIBLE = /[⁡-⁤​]/g;
const elems = (n) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);
// Đối số của msub/mfrac/...: bỏ <mo>⁡</mo> (ký tự vô hình) mà KaTeX đôi khi chèn thành một con riêng,
// vd. {{\log }_{2}} -> <msub><mi>log</mi><mo>⁡</mo><mn>2</mn></msub> (3 con) – nếu không bỏ sẽ mất chỉ số "2".
const kids = (n) => elems(n).filter((c) => !((c.localName || c.nodeName) === 'mo' && !elems(c).length && c.textContent !== '' && c.textContent.replace(INVISIBLE, '') === ''));

const NARY = new Set([...'∑∏∐∫∬∭∮∯∰∱∲∳⋃⋂⋁⋀⨁⨂⨀⨄⨆⨌']);
const LIM_NAMES = new Set(['lim', 'max', 'min', 'sup', 'inf', 'lim sup', 'lim inf', 'limsup', 'liminf', 'lim\u2009sup', 'lim\u2009inf']);
// Quan hệ/dấu câu kết thúc phần thân của ∑, ∫ (phần sau đó không thuộc biểu thức dưới dấu tổng/tích phân).
const RELATIONS = new Set([...'=≠<>≤≥⩽⩾≈≡≅∼≃∝⇒⇔⇐⟹⟺⟸→←↔∈∉∋⊂⊃⊆⊇⊄⊅⊊⊋≪≫,;:']);

// Dấu trên/dưới (m:acc). Ký tự KaTeX dùng -> ký tự Word dùng (dấu kết hợp).
const ACCENTS = {
  '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303', '¯': '\u0305', 'ˉ': '\u0305', '˙': '\u0307', '¨': '\u0308', 'ˇ': '\u030C', '˘': '\u0306',
  'ˊ': '\u0301', '´': '\u0301', 'ˋ': '\u0300', '`': '\u0300', '˚': '\u030A', '→': '\u20D7', '←': '\u20D6', '↔': '\u20E1', '↼': '\u20D0', '⇀': '\u20D1',
  '⌢': '\u0311', '⏜': '\u0311',
};
// Dấu KaTeX tách ra khỏi chữ có dấu trong \text{...} (vd. "ế" -> e + ˆ + ˊ) -> dấu kết hợp Unicode để ghép lại.
const TEXT_ACCENTS = { 'ˋ': '\u0300', '`': '\u0300', 'ˊ': '\u0301', '´': '\u0301', 'ˆ': '\u0302', '^': '\u0302', '˜': '\u0303', '~': '\u0303', '¯': '\u0304', 'ˉ': '\u0304', '˘': '\u0306', '˙': '\u0307', '¨': '\u0308', '˚': '\u030A', '˝': '\u030B', 'ˇ': '\u030C' };
// KaTeX đặt dấu lên chữ không chấm (ı, ȷ) cho "ì í ĩ" -> đổi lại i, j để ghép thành chữ chuẩn.
const DOTLESS = { 'ı': 'i', 'ȷ': 'j' };
/**
 * mover accent lồng nhau trên mtext -> { text: chữ đã ghép dấu (NFC), variant: kiểu chữ của mtext gốc (vd. bold trong \textbf) },
 * hoặc null nếu không phải dạng này.
 */
function composeText(n) {
  const t = n && (n.localName || n.nodeName);
  if (t === 'mtext' && !elems(n).length) return { text: n.textContent, variant: n.getAttribute('mathvariant') };
  if (t === 'mover' && n.getAttribute('accent') === 'true') {
    const [b, o] = kids(n);
    const base = composeText(b);
    const ch = o && (o.localName || o.nodeName) === 'mo' ? o.textContent : null;
    if (base && [...base.text].length === 1 && ch && TEXT_ACCENTS[ch]) {
      return { text: ((DOTLESS[base.text] || base.text) + TEXT_ACCENTS[ch]).normalize('NFC'), variant: base.variant };
    }
  }
  return null;
}
const isCombining = (c) => /^[̀-ͯ⃐-⃿]$/u.test(c);

const VARIANTS = {
  normal: ['', 'p'], bold: ['', 'b'], italic: ['', 'i'], 'bold-italic': ['', 'bi'],
  'double-struck': ['double-struck', 'p'], script: ['script', 'p'], 'bold-script': ['script', 'b'], fraktur: ['fraktur', 'p'], 'bold-fraktur': ['fraktur', 'b'],
  'sans-serif': ['sans-serif', 'p'], 'bold-sans-serif': ['sans-serif', 'b'], 'sans-serif-italic': ['sans-serif', 'i'], 'sans-serif-bold-italic': ['sans-serif', 'bi'], monospace: ['monospace', 'p'],
};

function cssColorToHex(c) {
  if (!c) return null;
  const named = { red: 'FF0000', blue: '0000FF', green: '008000', black: '000000', white: 'FFFFFF', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080', brown: 'A52A2A', magenta: 'FF00FF', cyan: '00FFFF', yellow: 'FFFF00' };
  if (named[c.toLowerCase()]) return named[c.toLowerCase()];
  let m = c.match(/^#([0-9a-f]{6})$/i); if (m) return m[1].toUpperCase();
  m = c.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i); if (m) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
  return null;
}

/** Một run OMML. kind: 'math' (mi/mn/mo) | 'text' (mtext). */
function run(text, ctx, kind = 'math', tag = '') {
  const t = text.replace(INVISIBLE, '');
  if (!t) return '';
  let mrPr = '';
  let wrPr = '';
  if (kind === 'text') {
    mrPr = '<m:nor/>';
    const v = ctx.variant || '';
    if (/bold/.test(v)) wrPr += '<w:b/>';
    if (/italic/.test(v)) wrPr += '<w:i/>';
    if (/monospace/.test(v)) wrPr = '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>' + wrPr;
    else if (/sans-serif/.test(v)) wrPr = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>' + wrPr;
  } else {
    let v = ctx.variant;
    if (!v && tag === 'mi' && [...t].length > 1) v = 'normal'; // tên hàm nhiều chữ: sin, log, lim...
    const [scr, sty] = VARIANTS[v] || ['', ''];
    if (scr) mrPr += `<m:scr m:val="${scr}"/>`;
    if (sty) mrPr += `<m:sty m:val="${sty}"/>`;
  }
  const color = cssColorToHex(ctx.color);
  if (color) wrPr += `<w:color w:val="${color}"/>`;
  return `<m:r>${mrPr ? `<m:rPr>${mrPr}</m:rPr>` : ''}${wrPr ? `<w:rPr>${wrPr}</w:rPr>` : ''}<m:t xml:space="preserve">${esc(t)}</m:t></m:r>`;
}

const tagOf = (n) => (n ? n.localName || n.nodeName : '');
const textOf = (n) => (n ? n.textContent.replace(INVISIBLE, '').trim() : '');

/** Bỏ lớp bọc mrow/mstyle/mpadded một con để nhìn thấy phần tử thật. */
function unwrap(n) {
  while (n && ['mrow', 'mstyle', 'mpadded'].includes(tagOf(n)) && elems(n).length === 1) n = elems(n)[0];
  return n;
}
/** Một mo chứa đúng một ký tự (dùng nhận diện dấu, toán tử lớn). */
function singleMo(n) {
  const u = unwrap(n);
  return u && tagOf(u) === 'mo' && !elems(u).length ? textOf(u) : null;
}
/** Cơ sở kiểu lim/max/min (kể cả có gạch trên/dưới như \varliminf) của chỉ số dưới -> nút cơ sở, hoặc null. */
function limBase(n) {
  let u = unwrap(n);
  if (u && tagOf(u) === 'mrow') {
    const k = elems(u).filter((c) => textOf(c) !== '');
    if (k.length !== 1) return null;
    u = unwrap(k[0]);
  }
  if (!u || !['mi', 'mo'].includes(tagOf(u))) return null;
  return LIM_NAMES.has(textOf(u).replace(/\s+/g, ' ')) ? u : null;
}
const isFence = (n) => tagOf(n) === 'mo' && n.getAttribute('fence') === 'true' && !n.hasAttribute('minsize');
const isEmpty = (n) => !n || (!textOf(n) && !elems(n).some((c) => ['mspace', 'mphantom', 'mtable', 'menclose'].includes(tagOf(c))));

const arg = (tag, inner) => `<m:${tag}>${inner}</m:${tag}>`;

export class MathmlToOmml {
  constructor() { this.warnings = []; }

  /** Chuyển một dãy nút anh em (nội dung của mrow / đối số). */
  seq(nodes, ctx) {
    nodes = nodes.filter((n) => n.nodeType === 1);
    // \left ... \right: mrow mở/đóng bằng mo fence -> m:d (dấu ngoặc co giãn)
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (nodes.length >= 1 && (isFence(first) || (nodes.length >= 2 && isFence(last)))) {
      const open = isFence(first);
      const close = nodes.length >= 2 && isFence(last);
      if (open || close) {
        const inner = nodes.slice(open ? 1 : 0, close ? -1 : undefined);
        const beg = open ? textOf(first) : '';
        const end = close ? textOf(last) : '';
        return `<m:d><m:dPr><m:begChr m:val="${esc(beg)}"/><m:endChr m:val="${esc(end)}"/></m:dPr><m:e>${this.seq(inner, ctx)}</m:e></m:d>`;
      }
    }
    let out = '';
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const t = tagOf(n);
      // Toán tử lớn (∑ ∫ ∏ ⋃ ...) có cận -> m:nary; phần thân là các nút tiếp theo cho tới dấu quan hệ.
      const scripted = ['msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover'].includes(t);
      const op = scripted ? singleMo(kids(n)[0]) : (t === 'mo' ? singleMo(n) : null);
      if (op && NARY.has(op)) {
        let j = i + 1;
        while (j < nodes.length && !RELATIONS.has(singleMo(nodes[j]) || '')) j++;
        if (j > i + 1) {
          out += this.nary(n, op, nodes.slice(i + 1, j), ctx);
          i = j - 1;
          continue;
        }
      }
      // Chỉ số trước ({}_{n}^{k}C) -> m:sPre
      if ((t === 'msubsup' || t === 'msub' || t === 'msup') && isEmpty(kids(n)[0]) && i + 1 < nodes.length && !elems(kids(n)[0]).length) {
        const k = kids(n);
        const sub = t === 'msup' ? '' : this.node(k[1], ctx);
        const sup = t === 'msub' ? '' : this.node(k[t === 'msup' ? 1 : 2], ctx);
        out += `<m:sPre>${arg('sub', sub)}${arg('sup', sup)}${arg('e', this.node(nodes[i + 1], ctx))}</m:sPre>`;
        i++;
        continue;
      }
      out += this.node(n, ctx);
    }
    return out;
  }

  nary(n, op, body, ctx) {
    const t = tagOf(n);
    const k = kids(n);
    let sub = '';
    let sup = '';
    if (t === 'msub' || t === 'munder') sub = this.node(k[1], ctx);
    if (t === 'msup' || t === 'mover') sup = this.node(k[1], ctx);
    if (t === 'msubsup' || t === 'munderover') { sub = this.node(k[1], ctx); sup = this.node(k[2], ctx); }
    const undOvr = t.startsWith('mu') || t === 'mover';
    const pr = `<m:naryPr><m:chr m:val="${esc(op)}"/><m:limLoc m:val="${undOvr ? 'undOvr' : 'subSup'}"/>${sub ? '' : '<m:subHide m:val="on"/>'}${sup ? '' : '<m:supHide m:val="on"/>'}</m:naryPr>`;
    return `<m:nary>${pr}${arg('sub', sub)}${arg('sup', sup)}${arg('e', this.seq(body, ctx))}</m:nary>`;
  }

  /** Dấu trên (mover) -> m:acc / m:bar / m:groupChr / m:limUpp. */
  over(base, over, n, ctx) {
    const ch = singleMo(over);
    const accent = n.getAttribute('accent') === 'true';
    if (ch === '‾') return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr>${arg('e', this.node(base, ctx))}</m:bar>`;
    if (ch === '⏞' || ch === '︷') return `<m:groupChr><m:groupChrPr><m:chr m:val="⏞"/><m:pos m:val="top"/><m:vertJc m:val="bot"/></m:groupChrPr>${arg('e', this.node(base, ctx))}</m:groupChr>`;
    if (ch && (accent || ACCENTS[ch] || isCombining(ch)) && [...ch].length === 1 && !(singleMo(base) && !accent)) {
      const c = isCombining(ch) ? ch : (ACCENTS[ch] || ch);
      return `<m:acc><m:accPr><m:chr m:val="${esc(c)}"/></m:accPr>${arg('e', this.node(base, ctx))}</m:acc>`;
    }
    return `<m:limUpp>${arg('e', this.node(base, ctx))}${arg('lim', this.node(over, ctx))}</m:limUpp>`;
  }

  under(base, under, n, ctx) {
    const ch = singleMo(under);
    if (ch === '‾' || ch === '_') return `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr>${arg('e', this.node(base, ctx))}</m:bar>`;
    if (ch === '⏟' || ch === '︸') return `<m:groupChr><m:groupChrPr><m:chr m:val="⏟"/><m:pos m:val="bot"/><m:vertJc m:val="top"/></m:groupChrPr>${arg('e', this.node(base, ctx))}</m:groupChr>`;
    const lb = limBase(base);
    const e = this.node(lb || base, ctx);
    return `<m:limLow>${arg('e', e)}${arg('lim', this.node(under, ctx))}</m:limLow>`;
  }

  table(n, ctx) {
    const rows = elems(n).filter((r) => ['mtr', 'mlabeledtr'].includes(tagOf(r))).map((r) => elems(r).filter((c) => tagOf(c) === 'mtd'));
    if (!rows.length) return '';
    const cols = Math.max(1, ...rows.map((r) => r.length));
    const aligns = (n.getAttribute('columnalign') || '').split(/\s+/).filter(Boolean);
    const jc = (i) => ({ left: 'left', right: 'right' })[aligns[Math.min(i, aligns.length - 1)]] || 'center';
    const groups = [];
    for (let i = 0; i < cols; i++) {
      const j = jc(i);
      if (groups.length && groups[groups.length - 1].jc === j) groups[groups.length - 1].count++;
      else groups.push({ jc: j, count: 1 });
    }
    const mcs = groups.map((g) => `<m:mc><m:mcPr><m:count m:val="${g.count}"/><m:mcJc m:val="${g.jc}"/></m:mcPr></m:mc>`).join('');
    const body = rows.map((cells) => {
      let x = '';
      for (let i = 0; i < cols; i++) x += arg('e', cells[i] ? this.seq(elems(cells[i]), ctx) : '');
      return `<m:mr>${x}</m:mr>`;
    }).join('');
    return `<m:m><m:mPr><m:baseJc m:val="center"/><m:plcHide m:val="on"/><m:mcs>${mcs}</m:mcs></m:mPr>${body}</m:m>`;
  }

  enclose(n, ctx) {
    const notes = (n.getAttribute('notation') || '').split(/\s+/);
    const inner = arg('e', this.seq(elems(n), ctx));
    const strikes = { updiagonalstrike: 'strikeBLTR', downdiagonalstrike: 'strikeTLBR', horizontalstrike: 'strikeH', verticalstrike: 'strikeV' };
    const s = notes.filter((x) => strikes[x]).map((x) => strikes[x]);
    if (s.length && !notes.includes('box')) {
      const order = ['strikeH', 'strikeV', 'strikeBLTR', 'strikeTLBR'];
      const pr = '<m:hideTop m:val="on"/><m:hideBot m:val="on"/><m:hideLeft m:val="on"/><m:hideRight m:val="on"/>' + order.filter((o) => s.includes(o)).map((o) => `<m:${o} m:val="on"/>`).join('');
      return `<m:borderBox><m:borderBoxPr>${pr}</m:borderBoxPr>${inner}</m:borderBox>`;
    }
    return `<m:borderBox>${inner}</m:borderBox>`;
  }

  node(n, ctx) {
    if (!n || n.nodeType !== 1) return '';
    const t = tagOf(n);
    const k = kids(n);
    const variant = n.getAttribute('mathvariant');
    const color = n.getAttribute('mathcolor');
    const c = variant || color ? { ...ctx, ...(variant ? { variant } : {}), ...(color ? { color } : {}) } : ctx;
    switch (t) {
      case 'math': case 'mrow': case 'mstyle': case 'mpadded': case 'semantics': case 'mtd': case 'merror':
        return this.seq(t === 'semantics' ? k.slice(0, 1) : k, c);
      case 'annotation': case 'annotation-xml': case 'none': case 'mprescripts': return '';
      case 'mi': case 'mn': case 'mo':
        // KaTeX đôi khi đặt phần tử bên trong mi/mo (\bmod, \overset{\frown}{AB}) -> xử lý như mrow
        if (k.length) return this.seq(k, c);
        // "|" gõ thường (giá trị tuyệt đối) KaTeX ghi là <mi>∣</mi> (U+2223 – Word coi là quan hệ, chèn khoảng trắng) -> "|".
        // \mid (<mo>∣</mo>, vd. P(A\mid B)) giữ nguyên.
        if (t === 'mi' && n.textContent === '∣') return run('|', c, 'math', t);
        if (t === 'mi' && n.textContent === '∥') return run('‖', c, 'math', t);
        return run(n.textContent, c, 'math', t);
      case 'mtext': case 'ms':
        if (k.length) return this.seq(k, c);
        return run(t === 'ms' ? `"${n.textContent}"` : n.textContent, c, 'text');
      case 'mspace': {
        const w = parseFloat(n.getAttribute('width') || '0');
        const unit = (n.getAttribute('width') || '').replace(/^[-\d.]+/, '');
        const em = unit === 'em' ? w : unit === 'ex' ? w / 2 : unit === 'pt' ? w / 10 : w;
        if (!(em > 0)) return '';
        const sp = em >= 0.9 ? '\u2003'.repeat(Math.max(1, Math.round(em))) : em >= 0.25 ? '\u2005' : '\u2009';
        return run(sp, c, 'text');
      }
      case 'mfrac': {
        const lt = n.getAttribute('linethickness');
        const noBar = lt !== null && parseFloat(lt) === 0;
        const pr = noBar ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : (n.getAttribute('bevelled') === 'true' ? '<m:fPr><m:type m:val="skw"/></m:fPr>' : '');
        return `<m:f>${pr}${arg('num', this.node(k[0], c))}${arg('den', this.node(k[1], c))}</m:f>`;
      }
      case 'msqrt': return `<m:rad><m:radPr><m:degHide m:val="on"/></m:radPr><m:deg/>${arg('e', this.seq(k, c))}</m:rad>`;
      case 'mroot': {
        // Chỉ số căn rỗng (MathType: \sqrt[{}]{x}) -> ẩn, nếu không Word hiện ô trống chấm chấm
        const deg = this.node(k[1], c);
        return `<m:rad>${deg ? '' : '<m:radPr><m:degHide m:val="on"/></m:radPr>'}${arg('deg', deg)}${arg('e', this.node(k[0], c))}</m:rad>`;
      }
      // Chỉ số rỗng (MathType: x_{}, x^{}) -> bỏ, nếu không Word hiện ô trống chấm chấm
      case 'msub': {
        const lb = limBase(k[0]);
        const sub = this.node(k[1], c);
        if (lb) return `<m:limLow>${arg('e', this.node(lb, c))}${arg('lim', sub)}</m:limLow>`;
        if (!sub) return this.node(k[0], c);
        return `<m:sSub>${arg('e', this.node(k[0], c))}${arg('sub', sub)}</m:sSub>`;
      }
      case 'msup': {
        const sup = this.node(k[1], c);
        if (!sup) return this.node(k[0], c);
        return `<m:sSup>${arg('e', this.node(k[0], c))}${arg('sup', sup)}</m:sSup>`;
      }
      case 'msubsup': {
        const lb = limBase(k[0]);
        const sub = this.node(k[1], c);
        const sup = this.node(k[2], c);
        const base = lb ? `<m:limLow>${arg('e', this.node(lb, c))}${arg('lim', sub)}</m:limLow>` : this.node(k[0], c);
        if (lb || !sub) return sup ? `<m:sSup>${arg('e', base)}${arg('sup', sup)}</m:sSup>` : base;
        if (!sup) return `<m:sSub>${arg('e', base)}${arg('sub', sub)}</m:sSub>`;
        return `<m:sSubSup>${arg('e', base)}${arg('sub', sub)}${arg('sup', sup)}</m:sSubSup>`;
      }
      case 'munder': return this.under(k[0], k[1], n, c);
      case 'mover': {
        const txt = composeText(n);
        if (txt) return run(txt.text, txt.variant ? { ...c, variant: txt.variant } : c, 'text');
        // \dddot, \ddddot: KaTeX ghi "..." / "...." -> dấu ba/bốn chấm của Word
        const dots = tagOf(unwrap(k[1])) === 'mtext' ? textOf(k[1]) : '';
        if (/^(\.{3}|⋯|…|\.{4})$/.test(dots)) return `<m:acc><m:accPr><m:chr m:val="${dots.length === 4 ? '\u20DC' : '\u20DB'}"/></m:accPr>${arg('e', this.node(k[0], c))}</m:acc>`;
        return this.over(k[0], k[1], n, c);
      }
      case 'munderover': {
        const op = singleMo(k[0]);
        if (op && NARY.has(op)) return this.nary(n, op, [], c);
        return `<m:limUpp>${arg('e', this.under(k[0], k[1], n, c))}${arg('lim', this.node(k[2], c))}</m:limUpp>`;
      }
      case 'mmultiscripts': {
        // base, (sub sup)*, mprescripts, (presub presup)*
        const idx = k.findIndex((x) => tagOf(x) === 'mprescripts');
        const post = idx < 0 ? k.slice(1) : k.slice(1, idx);
        const pre = idx < 0 ? [] : k.slice(idx + 1);
        let base = this.node(k[0], c);
        if (post.length >= 2) base = `<m:sSubSup>${arg('e', base)}${arg('sub', this.node(post[0], c))}${arg('sup', this.node(post[1], c))}</m:sSubSup>`;
        if (pre.length >= 2) base = `<m:sPre>${arg('sub', this.node(pre[0], c))}${arg('sup', this.node(pre[1], c))}${arg('e', base)}</m:sPre>`;
        return base;
      }
      case 'mtable': return this.table(n, c);
      case 'mtr': case 'mlabeledtr': return this.seq(k, c);
      case 'menclose': return this.enclose(n, c);
      case 'mphantom': return `<m:phant><m:phantPr><m:show m:val="off"/></m:phantPr>${arg('e', this.seq(k, c))}</m:phant>`;
      case 'mglyph': return '';
      default:
        this.warnings.push(`Thẻ MathML chưa hỗ trợ: ${t}`);
        return this.seq(k, c);
    }
  }
}

const MERGE = /<m:r>((?:<m:rPr>(?:(?!<\/m:rPr>)[\s\S])*<\/m:rPr>)?(?:<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>)?)<m:t xml:space="preserve">([^<]*)<\/m:t><\/m:r><m:r>\1<m:t xml:space="preserve">/g;
function mergeRuns(x) {
  for (let prev = ''; prev !== x;) { prev = x; x = x.replace(MERGE, '<m:r>$1<m:t xml:space="preserve">$2'); }
  return x;
}

/** mathml: chuỗi <math>…</math>. Trả về chuỗi <m:oMath>…</m:oMath> (không khai báo xmlns). */
export function mathmlToOmml(mathml) {
  let ok = true;
  let msg = '';
  let doc;
  try {
    doc = new DOMParser({ onError: (level, m) => { if (level !== 'warning') { ok = false; msg = m; } } }).parseFromString(mathml, 'text/xml');
  } catch (e) { ok = false; msg = e.message; }
  if (!ok) throw new Error(`MathML không hợp lệ: ${msg}`);
  const conv = new MathmlToOmml();
  return `<m:oMath>${mergeRuns(conv.node(doc.documentElement, {}))}</m:oMath>`;
}
