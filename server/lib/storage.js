// Lưu trữ job: ổ đĩa (chạy local) hoặc Vercel Blob (khi có BLOB_READ_WRITE_TOKEN – dùng trên Vercel).
import fs from 'fs';
import path from 'path';
import { put, get, list, del } from '@vercel/blob';

export const useBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const LOCAL_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data', 'jobs'));
if (!useBlob && !process.env.VERCEL) fs.mkdirSync(LOCAL_DIR, { recursive: true });

const key = (id, rel) => `jobs/${id}/${rel}`;

async function streamToBuffer(stream) {
  const chunks = [];
  const reader = stream.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(Buffer.from(value)); }
  return Buffer.concat(chunks);
}

/** Ghi một file của job (rel: "job.json", "original.docx", "media/image1.png"). */
export async function putFile(id, rel, buf, contentType = 'application/octet-stream') {
  if (useBlob) {
    await put(key(id, rel), buf, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType });
    return;
  }
  const p = path.join(LOCAL_DIR, id, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf);
}

/** Đọc file của job; trả về {buffer, contentType} hoặc null. */
export async function getFile(id, rel) {
  if (useBlob) {
    const r = await get(key(id, rel), { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return { buffer: await streamToBuffer(r.stream), contentType: r.blob.contentType };
  }
  const p = path.join(LOCAL_DIR, id, rel);
  if (!fs.existsSync(p)) return null;
  return { buffer: fs.readFileSync(p), contentType: null };
}

export async function saveJob(job) {
  await putFile(job.id, 'job.json', Buffer.from(JSON.stringify(job)), 'application/json');
}

export async function loadJob(id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const f = await getFile(id, 'job.json');
  return f ? JSON.parse(f.buffer.toString('utf8')) : null;
}

export async function deleteJob(id) {
  if (useBlob) {
    let cursor;
    do {
      const r = await list({ prefix: `jobs/${id}/`, cursor });
      if (r.blobs.length) await del(r.blobs.map((b) => b.url));
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return;
  }
  fs.rmSync(path.join(LOCAL_DIR, id), { recursive: true, force: true });
}

/** Tải nội dung file người dùng đã upload thẳng lên Blob (upload phía trình duyệt). */
export async function readUploadedBlob(pathname) {
  const r = await get(pathname, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) throw new Error('Không đọc được file đã tải lên');
  const buffer = await streamToBuffer(r.stream);
  await del(r.blob.url).catch(() => {});
  return buffer;
}
