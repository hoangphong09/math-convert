// Kiểm tra cấu trúc OMML theo lược đồ ECMA-376 Part 1, shared-math.xsd (bản Transitional).
// Word từ chối mở (hoặc báo "unreadable content") khi công thức sai cấu trúc, nên mọi công thức xuất ra phải qua bước này.
import { DOMParser } from '@xmldom/xmldom';

export const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
export const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

// Phần tử toán được phép trong một "đối số" (m:e, m:num, m:den, m:sub, m:sup, m:lim, m:deg, m:fName) và trong m:oMath.
const MATH_ELEMENTS = new Set(['acc', 'bar', 'box', 'borderBox', 'd', 'eqArr', 'f', 'func', 'groupChr', 'limLow', 'limUpp', 'm', 'nary', 'phant', 'rad', 'sPre', 'sSub', 'sSubSup', 'sSup', 'r']);
const ARG = { arg: true };

// Mô hình nội dung: danh sách [tên, số lần] theo đúng thứ tự. '?' = 0..1, '1' = đúng 1, '+' = 1..n, '*' = 0..n.
const SEQ = {
  oMathPara: [['oMathParaPr', '?'], ['oMath', '+']],
  acc: [['accPr', '?'], ['e', '1']],
  accPr: [['chr', '?'], ['ctrlPr', '?']],
  bar: [['barPr', '?'], ['e', '1']],
  barPr: [['pos', '?'], ['ctrlPr', '?']],
  box: [['boxPr', '?'], ['e', '1']],
  boxPr: [['opEmu', '?'], ['noBreak', '?'], ['diff', '?'], ['brk', '?'], ['aln', '?'], ['ctrlPr', '?']],
  borderBox: [['borderBoxPr', '?'], ['e', '1']],
  borderBoxPr: [['hideTop', '?'], ['hideBot', '?'], ['hideLeft', '?'], ['hideRight', '?'], ['strikeH', '?'], ['strikeV', '?'], ['strikeBLTR', '?'], ['strikeTLBR', '?'], ['ctrlPr', '?']],
  d: [['dPr', '?'], ['e', '+']],
  dPr: [['begChr', '?'], ['sepChr', '?'], ['endChr', '?'], ['grow', '?'], ['shp', '?'], ['ctrlPr', '?']],
  eqArr: [['eqArrPr', '?'], ['e', '+']],
  eqArrPr: [['baseJc', '?'], ['maxDist', '?'], ['objDist', '?'], ['rSpRule', '?'], ['rSp', '?'], ['ctrlPr', '?']],
  f: [['fPr', '?'], ['num', '1'], ['den', '1']],
  fPr: [['type', '?'], ['ctrlPr', '?']],
  func: [['funcPr', '?'], ['fName', '1'], ['e', '1']],
  funcPr: [['ctrlPr', '?']],
  groupChr: [['groupChrPr', '?'], ['e', '1']],
  groupChrPr: [['chr', '?'], ['pos', '?'], ['vertJc', '?'], ['ctrlPr', '?']],
  limLow: [['limLowPr', '?'], ['e', '1'], ['lim', '1']],
  limLowPr: [['ctrlPr', '?']],
  limUpp: [['limUppPr', '?'], ['e', '1'], ['lim', '1']],
  limUppPr: [['ctrlPr', '?']],
  m: [['mPr', '?'], ['mr', '+']],
  mPr: [['baseJc', '?'], ['plcHide', '?'], ['rSpRule', '?'], ['cGpRule', '?'], ['rSp', '?'], ['cSp', '?'], ['cGp', '?'], ['mcs', '?'], ['ctrlPr', '?']],
  mcs: [['mc', '+']],
  mc: [['mcPr', '?']],
  mcPr: [['count', '?'], ['mcJc', '?']],
  mr: [['e', '+']],
  nary: [['naryPr', '?'], ['sub', '1'], ['sup', '1'], ['e', '1']],
  naryPr: [['chr', '?'], ['limLoc', '?'], ['grow', '?'], ['subHide', '?'], ['supHide', '?'], ['ctrlPr', '?']],
  phant: [['phantPr', '?'], ['e', '1']],
  phantPr: [['show', '?'], ['zeroWid', '?'], ['zeroAsc', '?'], ['zeroDesc', '?'], ['transp', '?'], ['ctrlPr', '?']],
  rad: [['radPr', '?'], ['deg', '1'], ['e', '1']],
  radPr: [['degHide', '?'], ['ctrlPr', '?']],
  sPre: [['sPrePr', '?'], ['sub', '1'], ['sup', '1'], ['e', '1']],
  sPrePr: [['ctrlPr', '?']],
  sSub: [['sSubPr', '?'], ['e', '1'], ['sub', '1']],
  sSubPr: [['ctrlPr', '?']],
  sSubSup: [['sSubSupPr', '?'], ['e', '1'], ['sub', '1'], ['sup', '1']],
  sSubSupPr: [['alnScr', '?'], ['ctrlPr', '?']],
  sSup: [['sSupPr', '?'], ['e', '1'], ['sup', '1']],
  sSupPr: [['ctrlPr', '?']],
  argPr: [['argSz', '?']],
  rPr: [['lit', '?'], ['nor', '?'], ['scr', '?'], ['sty', '?'], ['brk', '?'], ['aln', '?']],
};
for (const k of ['e', 'num', 'den', 'sub', 'sup', 'lim', 'deg', 'fName']) SEQ[k] = ARG;

// Giá trị hợp lệ của thuộc tính m:val.
const ON_OFF = ['on', 'off', 'true', 'false', '0', '1'];
const VALS = {
  type: ['bar', 'skw', 'lin', 'noBar'], pos: ['top', 'bot'], vertJc: ['top', 'bot'], limLoc: ['undOvr', 'subSup'], shp: ['centered', 'match'],
  baseJc: ['top', 'bot', 'center'], mcJc: ['left', 'right', 'center', 'inside', 'outside'],
  scr: ['roman', 'script', 'fraktur', 'double-struck', 'sans-serif', 'monospace'], sty: ['p', 'b', 'i', 'bi'],
};
for (const k of ['grow', 'subHide', 'supHide', 'degHide', 'plcHide', 'lit', 'nor', 'alnScr', 'opEmu', 'noBreak', 'diff', 'aln', 'show', 'zeroWid', 'zeroAsc', 'zeroDesc', 'transp',
  'hideTop', 'hideBot', 'hideLeft', 'hideRight', 'strikeH', 'strikeV', 'strikeBLTR', 'strikeTLBR']) VALS[k] = ON_OFF;
const CHAR_PROPS = new Set(['chr', 'begChr', 'sepChr', 'endChr']); // ST_Char: tối đa 1 ký tự

const elems = (n) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);
const isM = (n) => n.namespaceURI === M_NS;

function checkSeq(node, model, errs, path) {
  const kids = elems(node);
  let i = 0;
  for (const [name, occ] of model) {
    let count = 0;
    while (i < kids.length && isM(kids[i]) && kids[i].localName === name) { count++; i++; }
    if ((occ === '1' || occ === '+') && count === 0) errs.push(`${path}: thiếu m:${name}`);
    if ((occ === '1' || occ === '?') && count > 1) errs.push(`${path}: m:${name} xuất hiện ${count} lần`);
  }
  if (i < kids.length) errs.push(`${path}: phần tử không hợp lệ/sai thứ tự <${kids[i].nodeName}>`);
}

function checkArg(node, errs, path) {
  const kids = elems(node);
  let i = 0;
  if (kids[i] && isM(kids[i]) && kids[i].localName === 'argPr') i++;
  for (; i < kids.length; i++) {
    const k = kids[i];
    if (isM(k) && MATH_ELEMENTS.has(k.localName)) continue;
    if (isM(k) && k.localName === 'ctrlPr' && i === kids.length - 1) continue;
    errs.push(`${path}: <${k.nodeName}> không được nằm trong m:${node.localName}`);
  }
}

function checkRun(node, errs, path) {
  const kids = elems(node);
  let i = 0;
  if (kids[i] && isM(kids[i]) && kids[i].localName === 'rPr') i++;
  if (kids[i] && kids[i].namespaceURI === W_NS && kids[i].localName === 'rPr') i++;
  for (; i < kids.length; i++) {
    const k = kids[i];
    if (isM(k) && k.localName === 't') continue;
    if (k.namespaceURI === W_NS && ['t', 'br', 'tab', 'sym', 'noBreakHyphen', 'softHyphen'].includes(k.localName)) continue;
    errs.push(`${path}: <${k.nodeName}> không được nằm trong m:r`);
  }
}

function walk(node, errs, path) {
  if (!isM(node)) return; // phần tử w:* bên trong (w:rPr, ...) không kiểm tra sâu
  const name = node.localName;
  const p = `${path}/${name}`;
  if (name === 'oMath') checkArg(node, errs, p);
  else if (name === 'r') checkRun(node, errs, p);
  else if (name === 't') { if (elems(node).length) errs.push(`${p}: m:t chứa phần tử con`); return; }
  else if (name === 'ctrlPr') return;
  else if (SEQ[name] === ARG) checkArg(node, errs, p);
  else if (SEQ[name]) checkSeq(node, SEQ[name], errs, p);
  else if (VALS[name] || CHAR_PROPS.has(name) || ['argSz', 'count', 'maxDist', 'objDist', 'rSpRule', 'rSp', 'cGpRule', 'cSp', 'cGp', 'brk', 'oMathParaPr'].includes(name)) { /* lá */ }
  else errs.push(`${p}: phần tử không có trong lược đồ OMML`);

  if (VALS[name] || CHAR_PROPS.has(name)) {
    const v = node.getAttributeNS(M_NS, 'val');
    const hasVal = node.hasAttributeNS(M_NS, 'val');
    if (VALS[name] && hasVal && !VALS[name].includes(v)) errs.push(`${p}: m:val="${v}" không hợp lệ`);
    if (CHAR_PROPS.has(name)) {
      if (!hasVal && name !== 'chr') errs.push(`${p}: thiếu m:val`);
      if ([...v].length > 1) errs.push(`${p}: m:val="${v}" dài quá 1 ký tự`);
    }
    if (name === 'scr' || name === 'sty') { if (!hasVal) errs.push(`${p}: thiếu m:val`); }
  }
  for (const k of elems(node)) walk(k, errs, p);
}

/** Trả về danh sách lỗi (rỗng = hợp lệ). xml: một chuỗi <m:oMath>… hoặc <m:oMathPara>… (có hoặc không có xmlns). */
export function validateOmml(xml) {
  const errs = [];
  const wrapped = `<root xmlns:m="${M_NS}" xmlns:w="${W_NS}">${xml}</root>`;
  let doc;
  try {
    doc = new DOMParser({ onError: (level, msg) => { if (level !== 'warning') errs.push(`XML hỏng: ${msg}`); } }).parseFromString(wrapped, 'text/xml');
  } catch (e) { return [`XML hỏng: ${e.message}`]; }
  if (errs.length) return errs;
  const top = elems(doc.documentElement);
  if (!top.length) return ['rỗng'];
  for (const n of top) {
    if (!isM(n) || !['oMath', 'oMathPara'].includes(n.localName)) errs.push(`gốc không phải m:oMath/m:oMathPara: <${n.nodeName}>`);
    else walk(n, errs, '');
  }
  return errs;
}
