// Ứng dụng Express – dùng chung cho chạy local (server/index.js) và Vercel (api/index.js).
import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import multer from 'multer';
import { randomUUID } from 'crypto';
import { PDFDocument } from 'pdf-lib';
import { handleUpload } from '@vercel/blob/client';
import { docxToMarkdown } from './lib/docx.js';
import { renderHtml } from './lib/markdown.js';
import { markdownToDocx } from './lib/exportDocx.js';
import { buildStandaloneHtml } from './lib/exportHtml.js';
import { aiEnabled, aiNormalize, aiTranscribe, aiLayout, MODEL } from './lib/claude.js';
import { tidyLayout, contentGuard, mathSegments, describeStats } from './lib/layout.js';
import { removeWatermarks, describeWatermark } from './lib/watermark.js';
import { pdfToMarkdown } from './lib/pdf.js';
import { imageToMarkdown } from './lib/ocr.js';
import { textToLatex } from './lib/textMath.js';
import * as store from './lib/storage.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');

export const app = express();
app.use(express.json({ limit: '4mb' }));
app.use(express.static(path.join(ROOT, 'public')));

// Vercel giới hạn body request 4.5MB -> file lớn được trình duyệt tải thẳng lên Blob
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 30);
// Google Analytics 4 (vd: G-XXXXXXXXXX). Bỏ trống = không theo dõi.
const GA_ID = /^G-[A-Z0-9]+$/i.test(process.env.GA_MEASUREMENT_ID || '') ? process.env.GA_MEASUREMENT_ID : null;
const DIRECT_LIMIT_MB = store.useBlob ? 4 : MAX_MB;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024 } });

const KINDS = { '.docx': 'docx', '.pdf': 'pdf', '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.webp': 'image', '.md': 'markdown', '.txt': 'markdown' };
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.emf': 'image/x-emf', '.wmf': 'image/x-wmf', '.bmp': 'image/bmp' };

// ---------------- Job helpers ----------------
const current = (job) => job.versions[job.versions.length - 1]?.markdown ?? '';
function pushVersion(job, markdown, label) {
  job.versions.push({ markdown: markdown.normalize('NFC'), label, at: new Date().toISOString() });
  if (job.versions.length > 30) job.versions.splice(1, job.versions.length - 30); // giữ bản gốc + 29 bản gần nhất
}
const resolveMedia = (job, src) => (/^media\//.test(src) ? `/api/jobs/${job.id}/${src}` : src);

function publicJob(job) {
  const md = current(job);
  const opts = { resolveSrc: (s) => resolveMedia(job, s) };
  const { html, errors } = renderHtml(md, opts);
  return {
    id: job.id, name: job.name, kind: job.kind, stats: job.stats, warnings: job.warnings, createdAt: job.createdAt, transcribed: Boolean(job.transcribed),
    versions: job.versions.map((v, i) => ({ index: i, label: v.label, at: v.at })),
    markdown: md, html, mathErrors: errors,
    originalHtml: renderHtml(job.versions[0]?.markdown ?? '', opts).html,
  };
}

async function loadMediaMap(job, md) {
  const map = new Map();
  const names = new Set([...md.matchAll(/!\[[^\]]*\]\(media\/([^)\s]+)\)/g)].map((m) => m[1]));
  await Promise.all([...names].map(async (n) => {
    const f = await store.getFile(job.id, `media/${path.basename(n)}`);
    if (f) map.set(n, f.buffer);
  }));
  return map;
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function requireJob(req, res) {
  const job = await store.loadJob(req.params.id);
  if (!job) { res.status(404).json({ error: 'Không tìm thấy tài liệu' }); return null; }
  return job;
}

/**
 * Chạy tác vụ dài ngay trong request, gửi tiến độ dạng NDJSON:
 * {"type":"progress",...} ... {"type":"done","job":{...}} | {"type":"error","error":"..."}
 */
async function streamTask(res, job, label, fn) {
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  const send = (obj) => res.write(`${JSON.stringify(obj)}\n`);
  send({ type: 'progress', label, done: 0, total: 1 });
  const ping = setInterval(() => send({ type: 'ping' }), 10000);
  try {
    const r = await fn((done, total) => send({ type: 'progress', label, done, total }));
    const { markdown, note } = typeof r === 'string' ? { markdown: r } : r;
    pushVersion(job, markdown, label);
    await store.saveJob(job);
    send({ type: 'done', job: publicJob(job), note });
  } catch (e) {
    console.error(`[${job.id}]`, e);
    send({ type: 'error', error: e?.message || String(e) });
  } finally {
    clearInterval(ping);
    res.end();
  }
}

// ---------------- API ----------------
app.get('/api/config', (_req, res) => {
  res.json({ aiEnabled: aiEnabled(), model: MODEL, maxUploadMb: MAX_MB, directUploadMb: DIRECT_LIMIT_MB, blobUpload: store.useBlob, storageError: store.storageError, gaId: GA_ID });
});

// Cấp token cho trình duyệt tải file lớn thẳng lên Vercel Blob
app.post('/api/blob-upload', wrap(async (req, res) => {
  if (!store.useBlob) return res.status(400).json({ error: 'Blob chưa được cấu hình' });
  const result = await handleUpload({
    request: req,
    body: req.body,
    onBeforeGenerateToken: async (pathname) => {
      if (!pathname.startsWith('uploads/') || !KINDS[path.extname(pathname).toLowerCase()]) throw new Error('Tên file không hợp lệ');
      return { maximumSizeInBytes: MAX_MB * 1024 * 1024, addRandomSuffix: true };
    },
  });
  res.json(result);
}));

// Tạo job: multipart "file" (file nhỏ) hoặc JSON {blobPathname, name} (file đã tải lên Blob)
app.post('/api/jobs', upload.single('file'), wrap(async (req, res) => {
  let name; let buffer;
  if (req.file) {
    name = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    buffer = req.file.buffer;
  } else if (req.body?.blobPathname && store.useBlob) {
    if (!String(req.body.blobPathname).startsWith('uploads/')) return res.status(400).json({ error: 'Đường dẫn không hợp lệ' });
    name = String(req.body.name || path.basename(req.body.blobPathname));
    buffer = await store.readUploadedBlob(req.body.blobPathname);
  } else return res.status(400).json({ error: 'Chưa chọn file' });

  const ext = path.extname(name).toLowerCase();
  const kind = KINDS[ext];
  if (!kind) {
    const hint = ext === '.doc' ? ' File .doc (Word 97-2003) hãy mở bằng Word và lưu lại dạng .docx.' : '';
    return res.status(400).json({ error: `Định dạng ${ext || '(không rõ)'} chưa hỗ trợ.${hint}` });
  }
  const id = randomUUID();
  await store.putFile(id, `original${ext}`, buffer);
  const job = { id, name, kind, ext, stats: {}, warnings: [], versions: [], createdAt: new Date().toISOString() };

  if (kind === 'docx') {
    const r = await docxToMarkdown(buffer, (file, data) => store.putFile(id, `media/${file}`, data, MIME[path.extname(file).toLowerCase()]));
    job.stats = r.stats; job.warnings = r.warnings; job.watermarkMedia = r.watermarkMedia;
    pushVersion(job, r.markdown, 'Trích xuất tự động');
  } else if (kind === 'markdown') {
    pushVersion(job, buffer.toString('utf8'), 'Tải lên');
  } else if (await readVisualText(job, buffer)) {
    // PDF có lớp chữ / ảnh đọc được bằng OCR: đã có văn bản ngay, dùng được mọi tính năng kể cả khi chưa bật AI
  } else {
    job.warnings = [kind === 'pdf'
      ? 'Không đọc được chữ trong PDF này (bản scan mờ hoặc chỉ có hình) – cần AI (Claude) để nhận dạng nội dung.'
      : 'Không nhận dạng được chữ trong ảnh – hãy chụp rõ hơn, hoặc bật AI (Claude) để nhận dạng.'];
    pushVersion(job, '', 'Tải lên');
  }
  await store.saveJob(job);
  res.json(publicJob(job));
}));

app.get('/api/jobs/:id', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (job) res.json(publicJob(job));
}));

// Rà soát công thức, sửa lỗi font: AI rà soát bản hiện tại (hoặc chỉ chuẩn hoá cơ bản nếu không có AI).
// PDF/ảnh chưa có nội dung: AI nhận dạng từ file gốc. Chạy trên bản hiện tại để nối tiếp được các bước khác
// (xoá watermark, sắp xếp bố cục).
app.post('/api/jobs/:id/convert', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (!job) return;
  const useAI = req.body?.useAI !== false;
  let md = current(job);
  const visual = job.kind === 'pdf' || job.kind === 'image';
  const ai = aiEnabled() && useAI;
  // Có AI: PDF/ảnh được AI nhận dạng lại từ file gốc (chính xác hơn nhiều so với lớp chữ PDF), một lần.
  const transcribe = visual && ai && !job.transcribed;

  if (!ai) {
    if (!md.trim() && visual) { // tài liệu tải lên trước khi có bộ đọc PDF / OCR
      const f = await store.getFile(job.id, `original${job.ext}`);
      if (f && await readVisualText(job, f.buffer)) md = current(job);
    }
    if (md.trim() && req.body?.readOnly) { // chỉ đọc chữ (bước đầu với tài liệu cũ), các bước khác chạy sau
      await store.saveJob(job);
      return res.json({ type: 'done', job: publicJob(job), note: 'Đã đọc chữ từ tài liệu (không AI).' });
    }
    if (!md.trim()) {
      return res.status(400).json({ error: `Không đọc được chữ trong ${job.kind === 'image' ? 'ảnh' : 'PDF'} này (bản scan mờ hoặc chỉ có hình). Cần AI để nhận dạng: thêm ANTHROPIC_API_KEY trong cấu hình máy chủ (Vercel → Settings → Environment Variables).` });
    }
    const r = textToLatex(basicClean(md));
    pushVersion(job, r.markdown, 'Rà soát công thức (theo quy tắc, không AI)');
    await store.saveJob(job);
    const what = r.converted ? `Đã chuyển ${r.converted} biểu thức viết dạng chữ thành công thức (vd: x² − 1 → $x^{2} - 1$, a/b → phân số) và dọn khoảng trắng.` : 'Không tìm thấy biểu thức dạng chữ cần chuyển; đã dọn khoảng trắng.';
    return res.json({ type: 'done', job: publicJob(job), note: `${what} Công thức MathType/Equation và font VNI/TCVN3 được giải mã ngay khi tải lên. Bật AI (ANTHROPIC_API_KEY) để rà soát kỹ toàn bộ.` });
  }

  await streamTask(res, job, transcribe ? 'AI nhận dạng PDF/ảnh' : 'AI rà soát công thức, sửa lỗi font', async (progress) => {
    if (transcribe) {
      job.transcribed = true; // được lưu cùng phiên bản mới khi xong
      const f = await store.getFile(job.id, `original${job.ext}`);
      if (!f) throw new Error('Không tìm thấy file gốc');
      if (job.kind === 'pdf') return aiTranscribe(await splitPdf(f.buffer), progress);
      return aiTranscribe([{ kind: 'image', mediaType: MIME[job.ext], data: f.buffer.toString('base64') }], progress);
    }
    return aiNormalize(basicClean(md), progress);
  });
}));

// Xoá watermark (theo quy tắc, không cần AI): đầu/chân trang lặp lại, link web, quảng cáo nhóm/tài liệu, số trang, logo.
app.post('/api/jobs/:id/watermark', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (!job) return;
  const md = current(job);
  if (!md.trim()) return res.status(400).json({ error: 'Tài liệu chưa có nội dung văn bản. Với PDF/ảnh, cần nhận dạng nội dung trước.' });
  const r = removeWatermarks(md, { suspectImages: job.watermarkMedia || [], suspectLines: job.runningLines || [] });
  if (!r.removed.length) return res.json({ type: 'done', job: publicJob(job), note: 'Không tìm thấy watermark nào cần xoá.' });
  pushVersion(job, r.markdown, 'Xoá watermark');
  await store.saveJob(job);
  res.json({
    type: 'done', job: publicJob(job),
    note: `Đã xoá ${describeWatermark(r.stats)}. Công thức giữ nguyên. Nếu xoá nhầm, khôi phục ở “Lịch sử phiên bản”.`,
    details: r.removed.slice(0, 60).map((x) => `${x.reason}: ${x.text}`),
  });
}));

// Chỉ sắp xếp bố cục (không sửa công thức / nội dung). useAI=false: theo quy tắc, nhanh, không tốn phí.
// useAI=true: AI sắp xếp thêm; phần nào AI làm thay đổi công thức hay chữ thì giữ bản theo quy tắc.
app.post('/api/jobs/:id/layout', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (!job) return;
  const md = current(job);
  if (!md.trim()) return res.status(400).json({ error: 'Tài liệu chưa có nội dung văn bản. Với PDF/ảnh, cần nhận dạng nội dung trước.' });
  const useAI = req.body?.useAI === true;
  if (useAI && !aiEnabled()) return res.status(400).json({ error: 'Cần cấu hình ANTHROPIC_API_KEY để sắp xếp bằng AI. Bạn vẫn dùng được chế độ “Nhanh”.' });

  const base = tidyLayout(md);
  const formulas = mathSegments(md).length;
  if (!useAI) {
    pushVersion(job, base.markdown, 'Sắp xếp bố cục (nhanh)');
    await store.saveJob(job);
    return res.json({ type: 'done', job: publicJob(job), note: `Đã sắp xếp: ${describeStats(base.stats)}. Giữ nguyên ${formulas} công thức và toàn bộ nội dung chữ.` });
  }
  await streamTask(res, job, 'AI sắp xếp bố cục', async (progress) => {
    const ai = await aiLayout(base.markdown, contentGuard, progress);
    const final = tidyLayout(ai.markdown); // thống nhất định dạng lần cuối (cũng được kiểm tra nội dung)
    const why = contentGuard(md, final.markdown);
    if (why) throw new Error(`Huỷ để bảo toàn nội dung: ${why}`);
    let note = `Đã sắp xếp bố cục bằng AI. Giữ nguyên ${formulas} công thức và toàn bộ nội dung chữ.`;
    if (ai.rejected.length) {
      console.warn(`[${job.id}] AI sắp xếp bố cục: bỏ ${ai.rejected.length} phần`, JSON.stringify(ai.rejected));
      note += ` ${ai.rejected.length} phần AI làm thay đổi nội dung nên được giữ theo bản sắp xếp nhanh.`;
    }
    return { markdown: final.markdown, note };
  });
}));

// Lưu chỉnh sửa thủ công
app.put('/api/jobs/:id/markdown', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (!job) return;
  pushVersion(job, String(req.body?.markdown ?? ''), 'Sửa thủ công');
  await store.saveJob(job);
  res.json(publicJob(job));
}));

// Khôi phục phiên bản cũ
app.post('/api/jobs/:id/restore/:index', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (!job) return;
  const v = job.versions[Number(req.params.index)];
  if (!v) return res.status(404).json({ error: 'Không có phiên bản này' });
  pushVersion(job, v.markdown, `Khôi phục: ${v.label}`);
  await store.saveJob(job);
  res.json(publicJob(job));
}));

// Render xem trước (cho ô soạn thảo trực tiếp)
app.post('/api/render', (req, res) => {
  const id = String(req.body?.jobId || '');
  const r = renderHtml(String(req.body?.markdown ?? ''), { resolveSrc: (s) => (/^media\//.test(s) && id ? `/api/jobs/${id}/${s}` : s) });
  res.json(r);
});

app.get('/api/jobs/:id/media/:file', wrap(async (req, res) => {
  const name = path.basename(req.params.file);
  const f = /^[0-9a-f-]{36}$/.test(req.params.id) && await store.getFile(req.params.id, `media/${name}`);
  if (!f) return res.status(404).end();
  res.setHeader('Content-Type', f.contentType || MIME[path.extname(name).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.send(f.buffer);
}));

app.get('/api/jobs/:id/download', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (!job) return;
  const fmt = req.query.format || 'docx';
  const base = job.name.replace(/\.[^.]+$/, '') + '_chuan';
  const md = current(job);
  const disp = (n) => `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(n)}`;
  if (fmt === 'md') {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', disp(`${base}.md`));
    return res.send(md);
  }
  const media = await loadMediaMap(job, md);
  if (fmt === 'html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', disp(`${base}.html`));
    return res.send(buildStandaloneHtml(md, media, job.name));
  }
  const { buffer, failures } = await markdownToDocx(md, media, { title: job.name });
  // Công thức không xuất được sang Word (ghi LaTeX màu đỏ trong file) -> ghi log để phát hiện (Vercel: tab Logs).
  if (failures.length) console.warn(`[${job.id}] ${failures.length} công thức xuất Word lỗi:`, JSON.stringify(failures.slice(0, 20)));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', disp(`${base}.docx`));
  res.send(buffer);
}));

app.delete('/api/jobs/:id', wrap(async (req, res) => {
  const job = await requireJob(req, res);
  if (!job) return;
  await store.deleteJob(job.id);
  res.json({ ok: true });
}));

// ---------------- Tiện ích ----------------
/** Đọc chữ của PDF (lớp chữ) hoặc ảnh (OCR) – không cần AI – vào job. Trả về true nếu đọc được. */
async function readVisualText(job, buffer) {
  try {
    if (job.kind === 'pdf') {
      const r = await pdfToMarkdown(buffer);
      if (!r.hasText) return false;
      job.stats = { ...job.stats, pages: r.stats.pages };
      job.warnings = r.warnings;
      job.runningLines = r.runningLines;
      pushVersion(job, r.markdown, 'Đọc chữ từ PDF (không AI)');
      return true;
    }
    if (job.kind === 'image') {
      const r = await imageToMarkdown(buffer);
      if (!r.hasText) return false;
      job.warnings = r.warnings;
      pushVersion(job, r.markdown, 'Nhận dạng chữ từ ảnh (OCR, không AI)');
      return true;
    }
  } catch (e) {
    console.warn(`[${job.id}] không đọc được chữ (${job.kind}):`, e?.message);
  }
  return false;
}

function basicClean(md) {
  return md
    .normalize('NFC')
    .replace(/ /g, ' ')
    .replace(/([^\s])[ \t]{2,}(?=[^\s])/g, '$1 ')
    .replace(/\*\*[ \t]*\*\*/g, ' ')
    .replace(/\n{3,}/g, '\n\n');
}

async function splitPdf(buf, pagesPerPart = 6) {
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const n = src.getPageCount();
  if (n <= pagesPerPart) return [{ kind: 'pdf', data: buf.toString('base64'), pages: `1-${n}` }];
  const parts = [];
  for (let s = 0; s < n; s += pagesPerPart) {
    const doc = await PDFDocument.create();
    const idx = Array.from({ length: Math.min(pagesPerPart, n - s) }, (_, k) => s + k);
    (await doc.copyPages(src, idx)).forEach((p) => doc.addPage(p));
    parts.push({ kind: 'pdf', data: Buffer.from(await doc.save()).toString('base64'), pages: `${s + 1}-${s + idx.length}` });
  }
  return parts;
}

app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: `File vượt quá ${MAX_MB}MB` });
  console.error(err);
  if (res.headersSent) return res.end();
  res.status(err.status || 500).json({ error: err.message });
});

export default app;
