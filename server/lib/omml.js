// Chuyển công thức Word Equation (OMML, thẻ m:oMath) sang LaTeX.
import { charToTex, fenceToTex, funcToTex } from './symbols.js';

const kids = (el, name) => {
  const out = [];
  for (let c = el?.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || c.nodeName === name)) out.push(c);
  return out;
};
const child = (el, name) => kids(el, name)[0];
const attr = (el, name) => el?.getAttribute?.(name) ?? null;
const prop = (el, prName, valName) => {
  const pr = child(el, prName);
  const v = pr && child(pr, valName);
  return v ? attr(v, 'm:val') : null;
};

const ACCENTS = { '̂': '\\hat', '^': '\\hat', '̃': '\\tilde', '~': '\\tilde', '̄': '\\bar', '¯': '\\bar', '⃗': '\\vec', '→': '\\overrightarrow', '̇': '\\dot', '̈': '\\ddot', '⌒': '\\overset{\\frown}', '⏜': '\\overset{\\frown}' };
const NARY = { '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint', '⋃': '\\bigcup', '⋂': '\\bigcap' };

function textToTex(t, isPlain) {
  if (isPlain) return `\\text{${t.replace(/([{}%#&$_\\])/g, '\\$1')}}`;
  // gom tên hàm nhiều chữ cái
  return [...t].map(charToTex).join('');
}

function run(el) {
  const rPr = child(el, 'm:rPr');
  const isPlain = !!(rPr && child(rPr, 'm:nor')) || (rPr && prop(el, 'm:rPr', 'm:sty') === 'p' && false);
  let s = '';
  for (const t of kids(el, 'm:t')) s += t.textContent;
  if (!s) return '';
  if (/^[A-Za-zÀ-ỹ]{2,}$/.test(s) && /[À-ỹ]/.test(s)) return `\\text{${s}}`;
  if (/\s[A-Za-zÀ-ỹ]{2,}/.test(s) && /[À-ỹ]/.test(s)) return `\\text{${s}}`;
  return textToTex(s, isPlain);
}

function e(el) { return el ? seq(el) : ''; }

function seq(el) {
  let out = '';
  for (const c of kids(el)) out += node(c);
  return out;
}

function node(n) {
  switch (n.nodeName) {
    case 'm:r': return run(n);
    case 'm:f': {
      const type = prop(n, 'm:fPr', 'm:type');
      const num = e(child(n, 'm:num')); const den = e(child(n, 'm:den'));
      if (type === 'lin') return `${num}/${den}`;
      if (type === 'noBar') return `\\genfrac{}{}{0pt}{}{${num}}{${den}}`;
      return `\\frac{${num}}{${den}}`;
    }
    case 'm:sSup': return `{${e(child(n, 'm:e'))}}^{${e(child(n, 'm:sup'))}}`;
    case 'm:sSub': return `{${e(child(n, 'm:e'))}}_{${e(child(n, 'm:sub'))}}`;
    case 'm:sSubSup': return `{${e(child(n, 'm:e'))}}_{${e(child(n, 'm:sub'))}}^{${e(child(n, 'm:sup'))}}`;
    case 'm:sPre': return `{}_{${e(child(n, 'm:sub'))}}^{${e(child(n, 'm:sup'))}}{${e(child(n, 'm:e'))}}`;
    case 'm:rad': {
      const deg = e(child(n, 'm:deg'));
      const hide = prop(n, 'm:radPr', 'm:degHide');
      return deg && hide !== '1' && hide !== 'on' ? `\\sqrt[${deg}]{${e(child(n, 'm:e'))}}` : `\\sqrt{${e(child(n, 'm:e'))}}`;
    }
    case 'm:d': {
      const pr = child(n, 'm:dPr');
      const get = (k, def) => { const v = pr && child(pr, k); return v ? (attr(v, 'm:val') ?? '') : def; };
      const beg = get('m:begChr', '('); const end = get('m:endChr', ')'); const sep = get('m:sepChr', '|');
      const parts = kids(n, 'm:e').map(e);
      return `\\left${fenceToTex(beg)} ${parts.join(` ${charToTex(sep)} `)} \\right${fenceToTex(end)}`;
    }
    case 'm:nary': {
      const pr = child(n, 'm:naryPr');
      const chrEl = pr && child(pr, 'm:chr');
      const chr = chrEl ? attr(chrEl, 'm:val') : '∫';
      const op = NARY[chr] ?? charToTex(chr);
      const sub = e(child(n, 'm:sub')); const sup = e(child(n, 'm:sup'));
      return `${op}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''} ${e(child(n, 'm:e'))}`;
    }
    case 'm:func': {
      const fn = child(n, 'm:fName');
      let name = e(fn);
      const plain = name.replace(/\\text\{([^}]*)\}/g, '$1');
      if (/^[A-Za-z]+$/.test(plain)) name = funcToTex(plain);
      return `${name} ${e(child(n, 'm:e'))}`;
    }
    case 'm:limLow': {
      let base = e(child(n, 'm:e'));
      if (/^[a-z]+$/.test(base)) base = funcToTex(base);
      return `${base}_{${e(child(n, 'm:lim'))}}`;
    }
    case 'm:limUpp': return `${e(child(n, 'm:e'))}^{${e(child(n, 'm:lim'))}}`;
    case 'm:acc': {
      const pr = child(n, 'm:accPr'); const c = pr && child(pr, 'm:chr');
      const ch = c ? attr(c, 'm:val') : '̂';
      return `${ACCENTS[ch] ?? '\\hat'}{${e(child(n, 'm:e'))}}`;
    }
    case 'm:bar': {
      const pos = prop(n, 'm:barPr', 'm:pos');
      return pos === 'bot' ? `\\underline{${e(child(n, 'm:e'))}}` : `\\overline{${e(child(n, 'm:e'))}}`;
    }
    case 'm:groupChr': {
      const pos = prop(n, 'm:groupChrPr', 'm:pos');
      return pos === 'top' ? `\\overbrace{${e(child(n, 'm:e'))}}` : `\\underbrace{${e(child(n, 'm:e'))}}`;
    }
    case 'm:box': case 'm:borderBox': return e(child(n, 'm:e'));
    case 'm:eqArr': return `\\begin{array}{l} ${kids(n, 'm:e').map(e).join(' \\\\ ')} \\end{array}`;
    case 'm:m': {
      const rows = kids(n, 'm:mr').map((r) => kids(r, 'm:e').map(e).join(' & '));
      return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
    }
    case 'm:oMath': return seq(n);
    case 'm:e': case 'm:num': case 'm:den': case 'm:sub': case 'm:sup': case 'm:deg': case 'm:lim': case 'm:fName': return seq(n);
    default:
      if (n.nodeName.endsWith('Pr')) return '';
      if (n.nodeName === 'w:r') { let s = ''; for (const t of n.getElementsByTagName('w:t')) s += t.textContent; return s ? `\\text{${s}}` : ''; }
      return seq(n);
  }
}

export function ommlToLatex(oMathEl) {
  return seq(oMathEl).replace(/\s+/g, ' ').replace(/\{([A-Za-z0-9])\}\^/g, '$1^').replace(/\{([A-Za-z0-9])\}_/g, '$1_').trim();
}
