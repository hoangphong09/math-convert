// Đọc file .docx -> Markdown có công thức LaTeX ($...$).
// Hỗ trợ: MathType (OLE Equation.DSMT4/3), Word Equation (OMML), font VNI/TCVN3, ký tự font Symbol,
// danh sách đánh số, tiêu đề, bảng, hình ảnh.
import path from 'path';
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { oleToLatex } from './mtef.js';
import { ommlToLatex } from './omml.js';
import { fixLegacyText } from './legacyFonts.js';
import { charToTex } from './symbols.js';

const SYMBOL_FONT = {
  0x22:'∀',0x24:'∃',0x27:'∋',0x2d:'−',0x40:'≅',0x44:'Δ',0x46:'Φ',0x47:'Γ',0x4c:'Λ',0x50:'Π',0x51:'Θ',0x53:'Σ',
  0x57:'Ω',0x61:'α',0x62:'β',0x63:'χ',0x64:'δ',0x65:'ε',0x66:'φ',0x67:'γ',0x68:'η',0x69:'ι',0x6a:'ϕ',0x6b:'κ',
  0x6c:'λ',0x6d:'μ',0x6e:'ν',0x70:'π',0x71:'θ',0x72:'ρ',0x73:'σ',0x74:'τ',0x75:'υ',0x77:'ω',0x78:'ξ',0x79:'ψ',
  0x7a:'ζ',0xa3:'≤',0xa5:'∞',0xab:'↔',0xac:'←',0xad:'↑',0xae:'→',0xaf:'↓',0xb0:'°',0xb1:'±',0xb3:'≥',0xb4:'×',
  0xb6:'∂',0xb9:'≠',0xba:'≡',0xbb:'≈',0xbc:'…',0xc6:'∅',0xc7:'∩',0xc8:'∪',0xc9:'⊃',0xca:'⊇',0xcc:'⊂',0xcd:'⊆',
  0xce:'∈',0xcf:'∉',0xd0:'∠',0xd1:'∇',0xd6:'√',0xd7:'⋅',0xdb:'⇔',0xdc:'⇐',0xde:'⇒',0xf2:'∫',
};
const MATHY_SYMBOLS = new Set([...'∀∃∋≅ΔΦΓΛΠΘΣΩαβχδεφγηικλμνπθρστυωξψζ≤∞↔←→≥×∂≠≡≈∅∩∪⊃⊇⊂⊆∈∉∠∇√⇔⇐⇒∫±']);

const kids = (el, name) => {
  const out = [];
  for (let c = el?.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || c.nodeName === name)) out.push(c);
  return out;
};
const child = (el, name) => kids(el, name)[0];
const val = (el) => el?.getAttribute('w:val');

function toRoman(n) {
  const m = [[1000,'m'],[900,'cm'],[500,'d'],[400,'cd'],[100,'c'],[90,'xc'],[50,'l'],[40,'xl'],[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']];
  let s = ''; for (const [v, r] of m) while (n >= v) { s += r; n -= v; } return s;
}
function fmtNum(n, fmt) {
  switch (fmt) {
    case 'lowerLetter': return String.fromCharCode(96 + ((n - 1) % 26) + 1);
    case 'upperLetter': return String.fromCharCode(64 + ((n - 1) % 26) + 1);
    case 'lowerRoman': return toRoman(n);
    case 'upperRoman': return toRoman(n).toUpperCase();
    default: return String(n);
  }
}

/** saveMedia(name, buffer) – hàm async lưu ảnh của tài liệu */
export async function docxToMarkdown(buffer, saveMediaFile) {
  const zip = await JSZip.loadAsync(buffer);
  const parse = async (p) => {
    const f = zip.file(p);
    if (!f) return null;
    return new DOMParser().parseFromString(await f.async('string'), 'text/xml');
  };
  const doc = await parse('word/document.xml');
  if (!doc) throw new Error('File .docx không hợp lệ (thiếu word/document.xml)');

  // quan hệ r:id -> đường dẫn
  const rels = {};
  const relDoc = await parse('word/_rels/document.xml.rels');
  if (relDoc) for (const r of Array.from(relDoc.getElementsByTagName('Relationship'))) rels[r.getAttribute('Id')] = r.getAttribute('Target');

  // styles: styleId -> heading level
  const headingOf = {};
  const stylesDoc = await parse('word/styles.xml');
  let defaultFont = '';
  if (stylesDoc) {
    for (const s of Array.from(stylesDoc.getElementsByTagName('w:style'))) {
      const id = s.getAttribute('w:styleId');
      const name = (val(child(s, 'w:name')) || '').toLowerCase();
      const m = name.match(/^heading (\d)$/) || id.match(/^Heading(\d)$/);
      if (m) headingOf[id] = Number(m[1]);
      else if (name === 'title') headingOf[id] = 1;
    }
    const rf = stylesDoc.getElementsByTagName('w:docDefaults')[0]?.getElementsByTagName('w:rFonts')[0];
    defaultFont = rf?.getAttribute('w:ascii') || '';
  }

  // numbering
  const numMap = {}; const absMap = {};
  const numDoc = await parse('word/numbering.xml');
  if (numDoc) {
    for (const a of Array.from(numDoc.getElementsByTagName('w:abstractNum'))) {
      const lvls = {};
      for (const l of kids(a, 'w:lvl')) {
        lvls[l.getAttribute('w:ilvl')] = {
          fmt: val(child(l, 'w:numFmt')) || 'decimal',
          text: val(child(l, 'w:lvlText')) ?? '%1.',
          start: Number(val(child(l, 'w:start')) || 1),
        };
      }
      absMap[a.getAttribute('w:abstractNumId')] = lvls;
    }
    for (const n of Array.from(numDoc.getElementsByTagName('w:num'))) {
      numMap[n.getAttribute('w:numId')] = val(child(n, 'w:abstractNumId'));
    }
  }
  const counters = {};

  const stats = { equations: 0, mathtype: 0, omml: 0, failed: 0, images: 0, legacyFontRuns: 0, paragraphs: 0 };
  const warnings = [];
  const savedMedia = new Map();
  const watermarkMedia = new Set(); // ảnh mờ / ảnh chìm / logo – chỉ bị xoá khi người dùng chọn "Xoá watermark"

  async function saveMedia(target) {
    if (!target) return null;
    const p = path.posix.normalize(path.posix.join('word', target));
    if (savedMedia.has(p)) return savedMedia.get(p);
    const f = zip.file(p);
    if (!f) return null;
    const name = path.posix.basename(p);
    const ext = path.extname(name).toLowerCase();
    if (['.wmf', '.emf'].includes(ext)) {
      warnings.push(`Ảnh ${name} ở định dạng ${ext} (trình duyệt không hiển thị được).`);
    }
    await saveMediaFile(name, await f.async('nodebuffer'));
    const rel = `media/${name}`;
    savedMedia.set(p, rel);
    stats.images++;
    return rel;
  }

  async function equationFromOle(rid) {
    const target = rels[rid];
    const f = target && zip.file(path.posix.normalize(path.posix.join('word', target)));
    if (!f) throw new Error('thiếu dữ liệu OLE');
    return oleToLatex(await f.async('nodebuffer'));
  }

  // ---------- inline ----------
  async function collectInline(el, segs) {
    for (const c of kids(el)) {
      switch (c.nodeName) {
        case 'w:r': await runSegs(c, segs); break;
        case 'm:oMathPara':
          for (const m of Array.from(c.getElementsByTagName('m:oMath'))) {
            segs.push({ kind: 'math', tex: ommlToLatex(m), display: true }); stats.equations++; stats.omml++;
          }
          break;
        case 'm:oMath': segs.push({ kind: 'math', tex: ommlToLatex(c) }); stats.equations++; stats.omml++; break;
        case 'w:hyperlink': case 'w:ins': case 'w:smartTag': case 'w:fldSimple': case 'w:customXml': case 'w:sdt': case 'w:sdtContent': case 'w:bdo': case 'w:dir':
          await collectInline(c, segs); break;
        case 'mc:AlternateContent': {
          const ch = child(c, 'mc:Choice') || child(c, 'mc:Fallback');
          if (ch) await collectInline(ch, segs);
          break;
        }
        default: break;
      }
    }
  }

  async function runSegs(r, segs, container = r) {
    const rPr = child(r, 'w:rPr');
    const rf = rPr && child(rPr, 'w:rFonts');
    const font = rf ? (rf.getAttribute('w:ascii') || rf.getAttribute('w:hAnsi') || rf.getAttribute('w:cs') || '') : defaultFont;
    const fmt = {
      b: !!(rPr && child(rPr, 'w:b') && val(child(rPr, 'w:b')) !== '0' && val(child(rPr, 'w:b')) !== 'false'),
      i: !!(rPr && child(rPr, 'w:i') && val(child(rPr, 'w:i')) !== '0' && val(child(rPr, 'w:i')) !== 'false'),
      va: rPr && val(child(rPr, 'w:vertAlign')),
    };
    const isSymbolFont = /^symbol$/i.test(font);
    for (const c of kids(container)) {
      switch (c.nodeName) {
        case 'w:t': {
          let t = c.textContent;
          if (isSymbolFont) t = [...t].map((ch) => SYMBOL_FONT[ch.charCodeAt(0) & 0xff] ?? ch).join('');
          else {
            const fixed = fixLegacyText(t, font);
            if (fixed !== t) stats.legacyFontRuns++;
            t = fixed;
          }
          segs.push({ kind: 'text', text: t, ...fmt });
          break;
        }
        case 'w:tab': segs.push({ kind: 'text', text: ' ', ...fmt }); break;
        case 'w:br': case 'w:cr': segs.push({ kind: 'br' }); break;
        case 'w:sym': {
          const code = parseInt(c.getAttribute('w:char'), 16) & 0xff;
          const ch = SYMBOL_FONT[code];
          if (ch) segs.push(MATHY_SYMBOLS.has(ch) ? { kind: 'math', tex: charToTex(ch).trim(), sym: true } : { kind: 'text', text: ch, ...fmt });
          break;
        }
        case 'w:object': {
          const ole = c.getElementsByTagName('o:OLEObject')[0];
          const prog = ole?.getAttribute('ProgID') || '';
          if (ole && /^Equation\./i.test(prog)) {
            stats.equations++; stats.mathtype++;
            try {
              const tex = await equationFromOle(ole.getAttribute('r:id'));
              segs.push({ kind: 'math', tex });
            } catch (e) {
              stats.failed++;
              warnings.push(`Không giải mã được công thức #${stats.equations}: ${e.message}`);
              // dùng ảnh xem trước của công thức nếu có
              const img = c.getElementsByTagName('v:imagedata')[0];
              const rel = img && await saveMedia(rels[img.getAttribute('r:id')]);
              segs.push({ kind: 'text', text: `[[CÔNG THỨC LỖI #${stats.equations}]]` });
              if (rel) segs.push({ kind: 'image', src: rel });
            }
          } else {
            const img = c.getElementsByTagName('v:imagedata')[0];
            const rel = img && await saveMedia(rels[img.getAttribute('r:id')]);
            if (rel) segs.push({ kind: 'image', src: rel });
          }
          break;
        }
        case 'w:pict': {
          const img = c.getElementsByTagName('v:imagedata')[0];
          const rel = img && await saveMedia(rels[img.getAttribute('r:id')]);
          if (rel) { segs.push({ kind: 'image', src: rel }); if (isVmlWatermark(c, img)) watermarkMedia.add(rel); }
          break;
        }
        case 'w:drawing': {
          for (const blip of Array.from(c.getElementsByTagName('a:blip'))) {
            const rel = await saveMedia(rels[blip.getAttribute('r:embed')]);
            if (rel) { segs.push({ kind: 'image', src: rel }); if (isDrawingWatermark(c, blip)) watermarkMedia.add(rel); }
          }
          break;
        }
        case 'mc:AlternateContent': {
          const ch = child(c, 'mc:Choice') || child(c, 'mc:Fallback');
          if (ch) await runSegs(r, segs, ch);
          break;
        }
        default: break;
      }
    }
  }

  function segsToMd(segs) {
    // gộp text cùng định dạng
    const merged = [];
    for (const s of segs) {
      const last = merged[merged.length - 1];
      if (s.kind === 'text' && last?.kind === 'text' && last.b === s.b && last.i === s.i && last.va === s.va) last.text += s.text;
      else if (s.kind === 'math' && last?.kind === 'math' && !s.display && !last.display) last.tex += ' ' + s.tex;
      else merged.push({ ...s });
    }
    const onlyMath = merged.filter((s) => !(s.kind === 'text' && !s.text.trim()));
    if (onlyMath.length === 1 && onlyMath[0].kind === 'math' && !onlyMath[0].sym) {
      return `$$${onlyMath[0].tex}$$`;
    }
    let out = '';
    for (const s of merged) {
      if (s.kind === 'br') out += '  \n';
      else if (s.kind === 'image') out += `\n\n![](${s.src})\n\n`;
      else if (s.kind === 'math') out += s.display ? `\n\n$$${s.tex}$$\n\n` : `$${s.tex}$`;
      else {
        let t = s.text.replace(/\*/g, '\\*');
        if (s.va === 'superscript' && t.trim()) { out += `$^{${t.trim()}}$`; continue; }
        if (s.va === 'subscript' && t.trim()) { out += `$_{${t.trim()}}$`; continue; }
        if ((s.b || s.i) && t.trim() && !(t.trim().length <= 2 && t === t.trim())) {
          const lead = t.match(/^\s*/)[0]; const trail = t.match(/\s*$/)[0];
          const mark = s.b && s.i ? '***' : s.b ? '**' : '*';
          t = `${lead}${mark}${t.trim()}${mark}${trail}`;
        }
        out += t;
      }
    }
    return out.replace(/[ \t]+$/gm, '').replace(/^ +/, '');
  }

  async function paragraph(p) {
    const pPr = child(p, 'w:pPr');
    const segs = [];
    await collectInline(p, segs);
    let md = segsToMd(segs).trim();
    stats.paragraphs++;
    let prefix = '';
    const styleId = pPr && val(child(pPr, 'w:pStyle'));
    const numPr = pPr && child(pPr, 'w:numPr');
    if (numPr) {
      const numId = val(child(numPr, 'w:numId'));
      const ilvl = val(child(numPr, 'w:ilvl')) || '0';
      const abs = numMap[numId];
      const lvls = absMap[abs];
      if (lvls && numId !== '0') {
        const key = abs;
        counters[key] ||= {};
        const lv = lvls[ilvl] || { fmt: 'decimal', text: '%1.', start: 1 };
        counters[key][ilvl] = (counters[key][ilvl] ?? lv.start - 1) + 1;
        for (const k of Object.keys(counters[key])) if (Number(k) > Number(ilvl)) delete counters[key][k];
        if (lv.fmt === 'bullet' || lv.fmt === 'none') prefix = lv.fmt === 'bullet' ? '- ' : '';
        else {
          prefix = lv.text.replace(/%(\d)/g, (_, d) => {
            const li = String(Number(d) - 1);
            const l = lvls[li] || lv;
            return fmtNum(counters[key][li] ?? l.start, l.fmt);
          }) + ' ';
        }
      }
    }
    if (!md && !prefix) return '';
    const h = styleId && headingOf[styleId];
    if (h) return `${'#'.repeat(Math.min(h + 1, 6))} ${(prefix + md).replace(/\*\*/g, '')}`;
    return prefix + md;
  }

  async function table(tbl) {
    const rows = [];
    for (const tr of kids(tbl, 'w:tr')) {
      const cells = [];
      for (const tc of kids(tr, 'w:tc')) {
        const tcPr = child(tc, 'w:tcPr');
        const span = Number(val(tcPr && child(tcPr, 'w:gridSpan')) || 1);
        const parts = [];
        for (const p of kids(tc)) {
          if (p.nodeName === 'w:p') { const t = await paragraph(p); if (t) parts.push(t); }
          else if (p.nodeName === 'w:tbl') parts.push(await table(p));
        }
        const text = parts.join('<br>').replace(/\n+/g, ' ').replace(/\$\$/g, '$');
        cells.push(text);
        for (let k = 1; k < span; k++) cells.push('');
      }
      rows.push(cells);
    }
    if (!rows.length) return '';
    const n = Math.max(...rows.map((r) => r.length));
    const line = (r) => `| ${Array.from({ length: n }, (_, i) => escapePipes(r[i] ?? '')).join(' | ')} |`;
    return [line(rows[0]), `|${' --- |'.repeat(n)}`, ...rows.slice(1).map(line)].join('\n');
  }

  async function block(el, out) {
    for (const c of kids(el)) {
      if (c.nodeName === 'w:p') { const t = await paragraph(c); out.push(t); }
      else if (c.nodeName === 'w:tbl') out.push(await table(c));
      else if (c.nodeName === 'w:sdt') { const content = child(c, 'w:sdtContent'); if (content) await block(content, out); }
      else if (c.nodeName === 'w:customXml') await block(c, out);
    }
  }

  const body = doc.getElementsByTagName('w:body')[0];
  const out = [];
  await block(body, out);
  // gộp: bỏ dòng trống thừa
  const markdown = out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return { markdown, stats, warnings, watermarkMedia: [...watermarkMedia] };
}

// Ảnh kiểu watermark trong Word: ảnh làm mờ (Washout / độ trong suốt), ảnh chìm sau chữ, hoặc tên/mô tả là watermark/logo.
const WM_NAME = /watermark|logo|hình mờ|chữ mờ/i;
function isDrawingWatermark(drawing, blip) {
  const docPr = drawing.getElementsByTagName('wp:docPr')[0];
  if (docPr && WM_NAME.test(`${docPr.getAttribute('name') || ''} ${docPr.getAttribute('descr') || ''}`)) return true;
  const alpha = blip.getElementsByTagName('a:alphaModFix')[0];
  if (alpha && Number(alpha.getAttribute('amt') || 100000) <= 70000) return true;
  const lum = blip.getElementsByTagName('a:lum')[0];
  const washout = lum && Number(lum.getAttribute('bright') || 0) > 0 && Number(lum.getAttribute('contrast') || 0) < 0;
  const anchor = drawing.getElementsByTagName('wp:anchor')[0];
  return Boolean(washout || (anchor?.getAttribute('behindDoc') === '1' && lum));
}
function isVmlWatermark(pict, img) {
  const shape = pict.getElementsByTagName('v:shape')[0];
  if (shape && WM_NAME.test(`${shape.getAttribute('id') || ''} ${shape.getAttribute('alt') || ''} ${shape.getAttribute('o:spid') || ''}`)) return true;
  return Boolean(img.getAttribute('gain') || img.getAttribute('blacklevel')) || /z-index:\s*-/.test(shape?.getAttribute('style') || '');
}

// thoát dấu | nằm ngoài công thức trong ô bảng
function escapePipes(s) {
  let out = ''; let inMath = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '$' && s[i - 1] !== '\\') inMath = !inMath;
    if (ch === '|' && !inMath) out += '\\|';
    else out += ch;
  }
  return out;
}
