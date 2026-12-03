// Bộ phân tích Markdown tối giản (đủ cho tài liệu toán) + render HTML bằng KaTeX.
// Dùng chung cho xem trước, xuất HTML và xuất DOCX.
import katex from 'katex';

// ---------- Block ----------
export function parseBlocks(md) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l || '');
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { i++; continue; }
    // công thức hiển thị nhiều dòng
    if (t.startsWith('$$')) {
      let buf = t.slice(2);
      if (buf.endsWith('$$') && buf.length >= 2) { blocks.push({ type: 'math', tex: buf.slice(0, -2).trim() }); i++; continue; }
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) { buf += '\n' + lines[i]; i++; }
      if (i < lines.length) { buf += '\n' + lines[i].trim().slice(0, -2); i++; }
      blocks.push({ type: 'math', tex: buf.trim() });
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) { blocks.push({ type: 'heading', level: h[1].length, text: h[2] }); i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { blocks.push({ type: 'hr' }); i++; continue; }
    const img = t.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (img) { blocks.push({ type: 'image', alt: img[1], src: img[2] }); i++; continue; }
    if (t.startsWith('|') && isTableSep(lines[i + 1])) {
      const rows = [splitRow(t)];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(splitRow(lines[i].trim())); i++; }
      blocks.push({ type: 'table', rows });
      continue;
    }
    if (/^[-*+]\s+/.test(t)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        let item = lines[i].replace(/^\s*[-*+]\s+/, '');
        i++;
        while (i < lines.length && lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i])) { item += '\n' + lines[i].trim(); i++; }
        items.push(item);
      }
      blocks.push({ type: 'list', items });
      continue;
    }
    if (t.startsWith('>')) {
      const buf = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) { buf.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
      blocks.push({ type: 'quote', text: buf.join('\n') });
      continue;
    }
    // đoạn văn
    const buf = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\$\$|[-*+]\s|>|\|)/.test(lines[i].trim()) && !/^!\[[^\]]*\]\([^)]*\)$/.test(lines[i].trim())) {
      buf.push(lines[i]); i++;
    }
    blocks.push({ type: 'para', text: buf.join('\n') });
  }
  return blocks;
}

function splitRow(row) {
  let s = row.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = []; let cur = ''; let inMath = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|' && !inMath) { cur += '|'; i++; continue; }
    if (ch === '$' && s[i - 1] !== '\\') inMath = !inMath;
    if (ch === '|' && !inMath) { cells.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

// ---------- Inline ----------
// trả về [{t:'text', v, b, i} | {t:'math', v, display} | {t:'img', src, alt} | {t:'br'}]
export function parseInline(text) {
  const out = [];
  // tách công thức trước
  const re = /\$\$([\s\S]+?)\$\$|\$((?:\\\$|[^$])+?)\$/g;
  let last = 0; let m;
  const pushText = (s) => { if (s) emphasis(s, out); };
  while ((m = re.exec(text))) {
    if (m.index > 0 && text[m.index - 1] === '\\') continue;
    pushText(text.slice(last, m.index));
    if (m[1] !== undefined) out.push({ t: 'math', v: m[1].trim(), display: true });
    else out.push({ t: 'math', v: m[2].trim(), display: false });
    last = re.lastIndex;
  }
  pushText(text.slice(last));
  return out;
}

const state = { b: false, i: false };
function emphasis(s, out) {
  const re = /(\*\*\*|\*\*|\*|!\[[^\]]*\]\([^)\s]+\)|<br\s*\/?>| {2,}\n|\\\n|\\[*$|\\_])/g;
  let last = 0; let m;
  const push = (v) => { if (v) out.push({ t: 'text', v: v.replace(/\n/g, ' '), b: state.b, i: state.i }); };
  while ((m = re.exec(s))) {
    push(s.slice(last, m.index));
    const tok = m[1];
    if (tok === '***') { state.b = !state.b; state.i = !state.i; }
    else if (tok === '**') state.b = !state.b;
    else if (tok === '*') state.i = !state.i;
    else if (tok.startsWith('![')) { const mm = tok.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/); out.push({ t: 'img', alt: mm[1], src: mm[2] }); }
    else if (tok.startsWith('\\') && tok.length === 2 && tok[1] !== '\n') push(tok[1]);
    else out.push({ t: 'br' });
    last = re.lastIndex;
  }
  push(s.slice(last));
}
function inlineTokens(text) {
  state.b = false; state.i = false;
  const toks = parseInline(text);
  state.b = false; state.i = false;
  return toks;
}
export { inlineTokens };

// ---------- HTML ----------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderMath(tex, display, errors) {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: 'ignore', trust: false, output: 'htmlAndMathml' });
  } catch (e) {
    errors?.push({ tex, message: e.message });
    return `<span class="math-error" title="${esc(e.message)}">${esc(display ? `$$${tex}$$` : `$${tex}$`)}</span>`;
  }
}

function inlineHtml(text, opts, errors) {
  let html = '';
  for (const tk of inlineTokens(text)) {
    if (tk.t === 'math') html += renderMath(tk.v, tk.display, errors);
    else if (tk.t === 'br') html += '<br>';
    else if (tk.t === 'img') html += `<img src="${esc(opts.resolveSrc(tk.src))}" alt="${esc(tk.alt)}">`;
    else {
      let s = esc(tk.v);
      if (tk.b) s = `<strong>${s}</strong>`;
      if (tk.i) s = `<em>${s}</em>`;
      html += s;
    }
  }
  return html;
}

/** Render markdown -> {html, errors}. Mỗi block mang data-line để đồng bộ cuộn. */
export function renderHtml(md, opts = {}) {
  const o = { resolveSrc: (s) => s, ...opts };
  const errors = [];
  const parts = [];
  for (const b of parseBlocks(md)) {
    switch (b.type) {
      case 'heading': parts.push(`<h${b.level}>${inlineHtml(b.text, o, errors)}</h${b.level}>`); break;
      case 'math': parts.push(`<div class="math-block">${renderMath(b.tex, true, errors)}</div>`); break;
      case 'hr': parts.push('<hr>'); break;
      case 'image': parts.push(`<figure><img src="${esc(o.resolveSrc(b.src))}" alt="${esc(b.alt)}"></figure>`); break;
      case 'list': parts.push(`<ul>${b.items.map((it) => `<li>${inlineHtml(it, o, errors)}</li>`).join('')}</ul>`); break;
      case 'quote': parts.push(`<blockquote>${inlineHtml(b.text, o, errors)}</blockquote>`); break;
      case 'table': {
        const [head, ...rows] = b.rows;
        parts.push(`<table><thead><tr>${head.map((c) => `<th>${inlineHtml(c, o, errors)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inlineHtml(c, o, errors)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        break;
      }
      default: parts.push(`<p>${inlineHtml(b.text, o, errors)}</p>`);
    }
  }
  return { html: parts.join('\n'), errors };
}
