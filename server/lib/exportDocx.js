// Xuất Markdown + LaTeX -> .docx với công thức Word gốc (OMML, sửa được trong Word).
import path from 'path';
import JSZip from 'jszip';
import katex from 'katex';
import { mml2omml } from 'mathml2omml';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { parseBlocks, inlineTokens } from './markdown.js';

const xmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function latexToOmml(tex, display = false) {
  let mml = katex.renderToString(tex, { output: 'mathml', throwOnError: true, strict: 'ignore', displayMode: display });
  mml = mml.replace(/^[\s\S]*?(<math[\s\S]*<\/math>)[\s\S]*$/, '$1')
    .replace(/<annotation[\s\S]*?<\/annotation>/g, '')
    .replace(/<\/?semantics>/g, '');
  let omml = mml2omml(mml);
  // mml2omml không escape nội dung chữ (vd. "x<y") -> escape lại trong <m:t>
  omml = omml.replace(/(<m:t(?: [^>]*)?>)([\s\S]*?)(<\/m:t>)/g, (_, a, t, b) =>
    a + t.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + b);
  omml = limitsToLimLow(omml);
  // bỏ khai báo xmlns lặp (đã có ở thẻ gốc document)
  omml = omml.replace(/ xmlns:(m|w)="[^"]*"/g, '');
  return omml;
}

const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const LIM_OPS = /^(?:lim|max|min|sup|inf)\u2061?$/;

/**
 * lim/max/min... dạng chỉ số dưới (m:sSub) -> m:limLow để Word đặt "x→x₀" ngay dưới chữ lim.
 * Làm trên cây XML (không dùng regex) để chỉ số dưới lồng nhau như x_{0} không làm hỏng thẻ.
 * Lỗi bất kỳ -> giữ nguyên OMML gốc (vẫn là công thức hợp lệ, chỉ hiển thị lim_{...} dạng chỉ số).
 */
function limitsToLimLow(omml) {
  try {
    let bad = false;
    const onError = (level) => { if (level !== 'warning') bad = true; };
    const doc = new DOMParser({ onError }).parseFromString(omml, 'text/xml');
    if (bad) return omml;
    const subs = Array.from(doc.getElementsByTagNameNS(M_NS, 'sSub'));
    let changed = false;
    for (const sSub of subs) {
      const kids = Array.from(sSub.childNodes).filter((n) => n.nodeType === 1);
      const e = kids.find((n) => n.localName === 'e');
      const sub = kids.find((n) => n.localName === 'sub');
      if (!e || !sub) continue;
      const runs = Array.from(e.childNodes).filter((n) => n.nodeType === 1);
      if (runs.length !== 1 || runs[0].localName !== 'r' || !LIM_OPS.test(runs[0].textContent.trim())) continue;
      const limLow = doc.createElementNS(M_NS, 'm:limLow');
      const newE = doc.createElementNS(M_NS, 'm:e');
      const lim = doc.createElementNS(M_NS, 'm:lim');
      newE.appendChild(runs[0]);
      while (sub.firstChild) lim.appendChild(sub.firstChild);
      limLow.appendChild(newE);
      limLow.appendChild(lim);
      sSub.parentNode.replaceChild(limLow, sSub);
      changed = true;
    }
    return changed ? new XMLSerializer().serializeToString(doc) : omml;
  } catch {
    return omml;
  }
}

function imageSize(buf, ext) {
  try {
    if (ext === '.png') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (ext === '.gif') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    if (ext === '.jpg' || ext === '.jpeg') {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + len;
      }
    }
  } catch { /* ignore */ }
  return { w: 480, h: 320 };
}

/** mediaMap: Map<tên file, Buffer> */
export async function markdownToDocx(md, mediaMap, { title = 'Tài liệu' } = {}) {
  const media = []; // {rid, name, buf, ext}
  const mediaByName = new Map();
  let rid = 10;
  let docPrId = 1;
  const failures = [];

  function addImage(src) {
    const name = path.basename(src);
    const data = mediaMap.get(name);
    if (!data) return null;
    if (!mediaByName.has(name)) {
      const ext = path.extname(name).toLowerCase();
      mediaByName.set(name, { rid: `rId${rid++}`, name, buf: data, ext });
      media.push(mediaByName.get(name));
    }
    return mediaByName.get(name);
  }

  function drawing(img) {
    let { w, h } = imageSize(img.buf, img.ext);
    const maxW = 6 * 914400; // 6 inch
    let cx = Math.round(w * 9525); let cy = Math.round(h * 9525);
    if (cx > maxW) { cy = Math.round(cy * maxW / cx); cx = maxW; }
    const id = docPrId++;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${xmlEsc(img.name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${img.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  function mathXml(tex, display) {
    try {
      const o = latexToOmml(tex, display);
      return display ? `<m:oMathPara>${o}</m:oMathPara>` : o;
    } catch (e) {
      failures.push({ tex, message: e.message });
      return `<w:r><w:rPr><w:color w:val="C00000"/></w:rPr><w:t xml:space="preserve">${xmlEsc(`$${tex}$`)}</w:t></w:r>`;
    }
  }

  function runs(text, extra = '') {
    let x = '';
    for (const tk of inlineTokens(text)) {
      if (tk.t === 'math') x += mathXml(tk.v, false);
      else if (tk.t === 'br') x += '<w:r><w:br/></w:r>';
      else if (tk.t === 'img') { const img = addImage(tk.src); if (img) x += drawing(img); }
      else {
        const rPr = `${tk.b ? '<w:b/>' : ''}${tk.i ? '<w:i/>' : ''}${extra}`;
        x += `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${xmlEsc(tk.v)}</w:t></w:r>`;
      }
    }
    return x;
  }

  const p = (inner, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
  const body = [];
  for (const b of parseBlocks(md)) {
    switch (b.type) {
      case 'heading': body.push(p(runs(b.text), `<w:pStyle w:val="Heading${Math.min(b.level, 4)}"/>`)); break;
      case 'math': body.push(p(mathXml(b.tex, true))); break;
      case 'hr': body.push(p('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>')); break;
      case 'image': { const img = addImage(b.src); body.push(p(img ? drawing(img) : runs(`[ảnh: ${b.src}]`), '<w:jc w:val="center"/>')); break; }
      case 'list': for (const it of b.items) body.push(p(runs(it), '<w:pStyle w:val="ListBullet"/>')); break;
      case 'quote': body.push(p(runs(b.text), '<w:ind w:left="567"/>')); break;
      case 'table': {
        const n = Math.max(...b.rows.map((r) => r.length));
        const rowsXml = b.rows.map((r, ri) => `<w:tr>${Array.from({ length: n }, (_, ci) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${p(runs(r[ci] ?? '', ri === 0 ? '<w:b/>' : ''))}</w:tc>`).join('')}</w:tr>`).join('');
        body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')}</w:tblBorders></w:tblPr>${rowsXml}</w:tbl>`);
        body.push(p(''));
        break;
      }
      default: body.push(p(runs(b.text)));
    }
  }

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[1, 2, 3, 4].map((l) => `<w:style w:type="paragraph" w:styleId="Heading${l}"><w:name w:val="heading ${l}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${l === 1 ? 240 : 160}" w:after="80"/>${l === 1 ? '<w:jc w:val="center"/>' : ''}<w:outlineLvl w:val="${l - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${[0, 34, 30, 28, 26][l]}"/>${l === 2 ? '<w:color w:val="1F3864"/>' : ''}</w:rPr></w:style>`).join('')}<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567" w:hanging="283"/></w:pPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;

  const ct = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.emf': 'image/x-emf', '.wmf': 'image/x-wmf', '.bmp': 'image/bmp', '.svg': 'image/svg+xml' };
  const exts = [...new Set(media.map((m) => m.ext))];
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.map((e) => `<Default Extension="${e.slice(1)}" ContentType="${ct[e] || 'application/octet-stream'}"/>`).join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map((m) => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${xmlEsc(m.name)}"/>`).join('')}</Relationships>`;
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(title)}</dc:title><dc:creator>MathDoc Converter</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created></cp:coreProperties>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('docProps/core.xml', core);
  zip.file('word/document.xml', documentXml);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/_rels/document.xml.rels', docRels);
  for (const m of media) zip.file(`word/media/${m.name}`, m.buf);
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { buffer, failures };
}
