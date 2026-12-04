// Rà soát bước xuất công thức sang Word: node scripts/math/audit.mjs [--verbose]
// Với mỗi công thức mà KaTeX hiển thị được (tức xem trước trên web đúng), kiểm tra:
//   1. latexToOmml không ném lỗi (nếu ném -> trong file Word thành chữ LaTeX màu đỏ)
//   2. OMML đúng lược đồ ECMA-376 (nếu sai -> Word báo lỗi file / mất công thức)
//   3. Không mất ký tự so với MathML của KaTeX
//   4. Giữ kiểu chữ (ℝ, chữ đậm, chữ thường trong \text{...})
// Thoát với mã 1 nếu có lỗi -> dùng được trong CI.
import katex from 'katex';
import { DOMParser } from '@xmldom/xmldom';
import JSZip from 'jszip';
import { latexToOmml, markdownToDocx } from '../../server/lib/exportDocx.js';
import { renderHtml } from '../../server/lib/markdown.js';
import { validateOmml, M_NS } from '../../server/lib/ommlSchema.js';
import { handwritten, generated } from './corpus.mjs';

const verbose = process.argv.includes('--verbose');
const IGNORE = /[\s ⁡-⁤​   ]/gu;

const elemsByTag = (doc, ns, tag) => Array.from(ns ? doc.getElementsByTagNameNS(ns, tag) : doc.getElementsByTagName(tag));

// ---- Đặc trưng của MathML (KaTeX) ----
function mathmlInfo(tex, display) {
  const mml = katex.renderToString(tex, { output: 'mathml', throwOnError: true, strict: 'ignore', displayMode: display })
    .replace(/^[\s\S]*?(<math[\s\S]*<\/math>)[\s\S]*$/, '$1').replace(/<annotation[\s\S]*?<\/annotation>/g, '');
  const doc = new DOMParser().parseFromString(mml, 'text/xml');
  let text = '';
  const variants = new Map(); // mathvariant -> ký tự
  for (const tag of ['mi', 'mn', 'mo', 'mtext', 'ms']) {
    for (const el of elemsByTag(doc, null, tag)) {
      if (Array.from(el.childNodes).some((c) => c.nodeType === 1)) continue; // chỉ đếm thẻ lá (KaTeX có lồng mi/mo)
      const t = el.textContent.replace(IGNORE, '');
      text += t;
      let v = el.getAttribute('mathvariant');
      for (let p = el.parentNode; !v && p && p.getAttribute; p = p.parentNode) v = p.tagName === 'mstyle' ? p.getAttribute('mathvariant') : null;
      if (v && t) variants.set(tag === 'mtext' ? `text:${v}` : v, t);
    }
  }
  return { text: text.replace(/\.{3,4}/g, ''), variants }; // "..." của \dddot được vẽ bằng dấu ⃛
}

// ---- Đặc trưng của OMML ----
function ommlInfo(omml) {
  const doc = new DOMParser().parseFromString(`<root xmlns:m="${M_NS}" xmlns:w="w">${omml}</root>`, 'text/xml');
  let text = '';
  for (const t of elemsByTag(doc, M_NS, 't')) text += t.textContent.replace(IGNORE, '');
  for (const tag of ['chr', 'begChr', 'endChr', 'sepChr']) for (const el of elemsByTag(doc, M_NS, tag)) text += (el.getAttributeNS(M_NS, 'val') || '').replace(IGNORE, '');
  const scr = new Set(elemsByTag(doc, M_NS, 'scr').map((e) => e.getAttributeNS(M_NS, 'val')));
  const sty = new Set(elemsByTag(doc, M_NS, 'sty').map((e) => e.getAttributeNS(M_NS, 'val')));
  const xml = omml;
  return { text, scr, sty, xml };
}

// Ký tự KaTeX dùng để vẽ dấu/mũi tên mà OMML biểu diễn bằng cấu trúc (m:acc, m:groupChr, m:bar...) – không tính là mất.
const DRAWN = new Set([...'ˉ¯^ˇ˘´`˙¨~˜ˆˊˋ˚→←↔⃗⏟⏞︸︷⌢⏜⏝‾_⃡⃖⃐⃑⇀↼', '...']);
// Ký tự tương đương: KaTeX và Word có thể dùng hai mã khác nhau cho cùng một ký hiệu.
const EQUIV = { 'ı': 'i', 'ȷ': 'j', '−': '-', '′': "'", '∣': '|', '∥': '‖', '⟨': '〈', '⟩': '〉', 'ˆ': '^', '˜': '~', '⁡': '' };
// So sánh trên chữ cơ sở: tách dấu (NFD) rồi bỏ dấu kết hợp – chữ "ế" ghép lại vẫn khớp với e + ˆ + ˊ của KaTeX.
const norm = (s) => [...s.normalize('NFD').replace(/[\u0300-\u036f\u20d0-\u20ff]/g, '')].map((c) => (c in EQUIV ? EQUIV[c] : c)).filter((c) => !DRAWN.has(c)).join('');

function missingChars(a, b) {
  const count = new Map();
  for (const c of norm(b)) count.set(c, (count.get(c) || 0) + 1);
  const miss = [];
  for (const c of norm(a)) {
    if (DRAWN.has(c)) continue;
    const n = count.get(c) || 0;
    if (n > 0) count.set(c, n - 1); else miss.push(c);
  }
  return miss;
}

const VARIANT_TO_SCR = { 'double-struck': 'double-struck', fraktur: 'fraktur', script: 'script', 'bold-script': 'script', 'bold-fraktur': 'fraktur', 'sans-serif': 'sans-serif', 'bold-sans-serif': 'sans-serif', 'sans-serif-italic': 'sans-serif', 'sans-serif-bold-italic': 'sans-serif', monospace: 'monospace' };

export function auditOne(tex, display = false) {
  let ml;
  try { ml = mathmlInfo(tex, display); } catch (e) { return { status: 'katex', message: e.message }; }
  let omml;
  try { omml = latexToOmml(tex, display); } catch (e) { return { status: 'throw', message: e.message }; }
  const schema = validateOmml(omml);
  if (schema.length) return { status: 'schema', message: schema.slice(0, 3).join(' | '), omml };
  const om = ommlInfo(omml);
  const problems = [];
  const miss = missingChars(ml.text, om.text);
  if (miss.length) problems.push(`mất ký tự: ${[...new Set(miss)].join(' ')}`);
  for (const [key] of ml.variants) {
    if (key.startsWith('text:')) { // chữ trong \text{...}: định dạng nằm ở w:rPr
      const v = key.slice(5);
      if (/bold/.test(v) && !om.xml.includes('<w:b/>')) problems.push(`mất chữ đậm (${key})`);
      if (/italic/.test(v) && !om.xml.includes('<w:i/>')) problems.push(`mất chữ nghiêng (${key})`);
      if (/monospace|sans-serif/.test(v) && !om.xml.includes('<w:rFonts')) problems.push(`mất phông (${key})`);
      continue;
    }
    const v = key;
    const scr = VARIANT_TO_SCR[v];
    if (scr && !om.scr.has(scr)) problems.push(`mất kiểu chữ ${v}`);
    if (/bold/.test(v) && !om.sty.has('b') && !om.sty.has('bi')) problems.push(`mất chữ đậm (${v})`);
  }
  // Dấu (m:acc) phải là dấu kết hợp Unicode như Word dùng; ký tự dấu đứng riêng (ˉ ^ ~ ˙...) là dấu chưa được ánh xạ.
  for (const m of omml.matchAll(/<m:accPr><m:chr m:val="([^"]*)"/g)) {
    if (/^[\u02b0-\u02ff^~`´¨¯]$/u.test(m[1])) problems.push(`dấu chưa ánh xạ sang dấu kết hợp: ${m[1]} U+${m[1].codePointAt(0).toString(16)}`);
  }
  // Ô trống: Word hiện ô vuông chấm chấm cho chỉ số rỗng / chỉ số căn rỗng không ẩn.
  if (/<m:(sSub|sSup|sSubSup)>(?:(?!<\/m:\1>).)*?<m:(sub|sup)><\/m:\2>/s.test(omml) || /<m:(sub|sup)\/>/.test(omml)) {
    if (/<m:(sSub|sSup|sSubSup)><m:e>(?:(?!<m:sPre>).)*?<m:(sub|sup)><\/m:\2>/s.test(omml)) problems.push('chỉ số rỗng (ô trống trong Word)');
  }
  if (/<m:rad><m:deg><\/m:deg>/.test(omml)) problems.push('chỉ số căn rỗng không ẩn (ô trống trong Word)');
  if (problems.length) return { status: 'content', message: problems.join('; '), omml };
  return { status: 'ok' };
}

// ---- Chạy ----
const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const suites = [['viết tay', handwritten], ['tổ hợp lồng nhau', generated()]];
  let bad = 0;
  for (const [label, list] of suites) {
    const tally = { ok: 0, katex: 0, throw: 0, schema: 0, content: 0 };
    const samples = { throw: [], schema: [], content: [], katex: [] };
    for (const tex of list) {
      for (const display of [false, true]) {
        const r = auditOne(tex, display);
        tally[r.status]++;
        if (r.status !== 'ok' && samples[r.status].length < (verbose ? 1000 : 15)) samples[r.status].push(`${display ? '[hiển thị] ' : ''}${tex}\n      → ${r.message}`);
      }
    }
    console.log(`\n=== ${label}: ${list.length} công thức ===`);
    console.log(tally);
    for (const [k, title] of [['throw', 'NÉM LỖI (chữ đỏ trong Word)'], ['schema', 'SAI LƯỢC ĐỒ OMML (Word có thể báo lỗi file)'], ['content', 'MẤT NỘI DUNG / KIỂU CHỮ'], ['katex', 'KaTeX không hiểu (xem trước trên web cũng báo lỗi – không phải lỗi xuất Word)']]) {
      if (samples[k].length) console.log(`\n-- ${title}:\n  ${samples[k].join('\n  ')}`);
    }
    bad += tally.throw + tally.schema + tally.content;
  }
  // ---- Chữ tiếng Việt trong \text{...}: KaTeX tách "ế" thành e + ˆ + ˊ, phải ghép lại đúng ký tự Unicode và giữ định dạng ----
  const VN = 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ';
  const vnBad = [];
  for (const ch of VN) {
    for (const [cmd, fmt] of [['text', ''], ['textbf', '<w:b/>'], ['textit', '<w:i/>']]) {
      const word = `T${ch}m`;
      const o = latexToOmml(`\\${cmd}{${word}}`);
      const runs = [...o.matchAll(/<m:r>([\s\S]*?)<m:t[^>]*>([^<]*)<\/m:t><\/m:r>/g)];
      const text = runs.map((r) => r[2]).join('');
      const fmtOk = !fmt || runs.every((r) => r[1].includes(fmt));
      if (text !== word || !fmtOk) vnBad.push(`\\${cmd}{${word}} → "${text}"${fmtOk ? '' : ' (mất định dạng)'}`);
    }
  }
  console.log(`\n=== Chữ tiếng Việt: ${VN.length} chữ × 3 kiểu (\\text, \\textbf, \\textit) ===`);
  console.log({ sai: vnBad.length });
  if (vnBad.length) console.log(`  ${vnBad.slice(0, 15).join('\n  ')}`);
  bad += vnBad.length;

  // ---- Khớp web <-> Word trên cả tài liệu: mỗi công thức trong mọi ngữ cảnh Markdown ----
  // Quy tắc: công thức nào xem trước trên web hiển thị được thì file Word cũng phải xuất được (không chữ đỏ),
  // và document.xml phải là XML hợp lệ với mọi công thức đúng lược đồ OMML.
  const contexts = [
    (t) => `Đoạn văn có công thức $${t}$ ở giữa.`,
    (t) => `$$${t}$$`,
    (t) => `Ta có $$${t}$$ nằm giữa đoạn.`,
    (t) => `- Ý thứ nhất: $${t}$`,
    (t) => `## Tiêu đề $${t}$`,
    (t) => `| Cột 1 | Cột 2 |\n|---|---|\n| $${t}$ | x |`,
    (t) => `> Trích dẫn $${t}$`,
    (t) => `**Đậm $${t}$** và *nghiêng*`,
  ];
  const md = handwritten.flatMap((t) => contexts.map((c) => c(t))).join('\n\n');
  // So theo số lần: một công thức lỗi trên web ở ngữ cảnh này không được che lỗi Word ở ngữ cảnh khác.
  const previewErrors = renderHtml(md).errors;
  const previewErr = new Set(previewErrors.map((e) => e.tex));
  const left = new Map();
  for (const e of previewErrors) left.set(e.tex, (left.get(e.tex) || 0) + 1);
  const { buffer, failures } = await markdownToDocx(md, new Map(), { title: 'audit' });
  const mismatch = failures.filter((f) => { const n = left.get(f.tex) || 0; left.set(f.tex, n - 1); return n <= 0; });
  const xml = await (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string');
  let docOk = true;
  new DOMParser({ onError: (l) => { if (l !== 'warning') docOk = false; } }).parseFromString(xml, 'text/xml');
  const paras = [...xml.matchAll(/<m:oMathPara>[\s\S]*?<\/m:oMathPara>/g)].map((m) => m[0]);
  const inline = [...xml.replace(/<m:oMathPara>[\s\S]*?<\/m:oMathPara>/g, '').matchAll(/<m:oMath>[\s\S]*?<\/m:oMath>/g)].map((m) => m[0]);
  const docSchema = [...paras, ...inline].filter((m) => validateOmml(m).length).length;
  console.log(`\n=== Khớp web <-> Word: ${handwritten.length} công thức × ${contexts.length} ngữ cảnh ===`);
  console.log({ loi_xem_truoc: previewErr.size, loi_word: failures.length, word_loi_ma_web_dung: mismatch.length, document_xml_hop_le: docOk, cong_thuc_trong_file: paras.length + inline.length, sai_luoc_do: docSchema });
  if (mismatch.length) console.log(`\n-- Web hiển thị được nhưng Word lỗi:\n  ${mismatch.slice(0, 15).map((f) => `${f.tex}\n      → ${f.message}`).join('\n  ')}`);
  bad += mismatch.length + (docOk ? 0 : 1) + docSchema;

  console.log(bad ? `\n✗ ${bad} trường hợp lỗi` : '\n✓ Không có lỗi xuất Word');
  process.exit(bad ? 1 : 0);
}
