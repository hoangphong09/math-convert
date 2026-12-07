// MathDoc – giao diện
const $ = (s) => document.querySelector(s);
const state = { job: null, config: null, dirty: false, busy: false, renderTimer: null };

const SUGGESTIONS = [
  'Đưa 4 phương án A, B, C, D của mỗi câu lên cùng một dòng',
  'Viết hệ phương trình bằng \\begin{cases}',
  'Đánh lại số thứ tự câu hỏi liên tục từ 1',
  'Bỏ in đậm thừa, chỉ in đậm nhãn "Câu", "Ví dụ"',
  'Các ý a), b), c), d) mỗi ý một dòng',
];

async function api(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
  return data;
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}

// ---------- Google Analytics ----------
// Chỉ bật khi máy chủ có GA_MEASUREMENT_ID. Không gửi ?job=... lên GA để không lộ link tài liệu.
function initAnalytics(id) {
  if (!id) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', id, { page_location: location.origin + location.pathname, page_title: document.title });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
}
const track = (name, params) => { if (window.gtag) window.gtag('event', name, params); };

// ---------- Khởi động ----------
async function init() {
  state.config = await api('/api/config');
  initAnalytics(state.config.gaId);
  const b = $('#aiBadge');
  if (state.config.aiEnabled) { b.textContent = `AI: ${state.config.model}`; b.className = 'badge on'; }
  else { b.textContent = 'AI chưa bật – chỉ chuyển đổi cơ bản'; b.className = 'badge off'; b.title = 'Thêm ANTHROPIC_API_KEY vào file .env rồi khởi động lại máy chủ'; }
  $('#maxMb').textContent = state.config.maxUploadMb;
  if (state.config.storageError) { $('#uploadMsg').className = 'msg error'; $('#uploadMsg').textContent = state.config.storageError; }

  $('#chips').innerHTML = SUGGESTIONS.map((s) => `<button class="chip">${escapeHtml(s)}</button>`).join('');
  $('#chips').addEventListener('click', (e) => { if (e.target.classList.contains('chip')) $('#instruction').value = e.target.textContent; });

  bindUpload();
  bindWork();
  const id = new URLSearchParams(location.search).get('job');
  if (id) openJob(id).catch(() => showUpload());
  else showUpload();
}

function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- Upload ----------
function bindUpload() {
  const drop = $('#drop'); const input = $('#fileInput');
  input.addEventListener('change', () => input.files[0] && uploadFile(input.files[0]));
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) uploadFile(f); });
  $('#newBtn').addEventListener('click', () => { if (confirmLeave()) showUpload(); });
}

async function uploadFile(file) {
  const msg = $('#uploadMsg');
  msg.className = 'msg'; msg.textContent = `Đang tải lên và phân tích “${file.name}”…`;
  try {
    const mb = file.size / 1024 / 1024;
    if (mb > state.config.maxUploadMb) throw new Error(`File vượt quá ${state.config.maxUploadMb}MB`);
    let job;
    if (mb > state.config.directUploadMb && state.config.blobUpload) {
      // file lớn: tải thẳng lên Vercel Blob rồi báo máy chủ xử lý
      const { upload } = await import('https://esm.sh/@vercel/blob@2.9.0/client');
      const blob = await upload(`uploads/${file.name}`, file, {
        access: 'private', handleUploadUrl: '/api/blob-upload', multipart: mb > 8,
        onUploadProgress: (p) => { msg.textContent = `Đang tải lên… ${Math.round(p.percentage)}%`; },
      });
      msg.textContent = 'Đang phân tích tài liệu…';
      job = await api('/api/jobs', json('POST', { blobPathname: blob.pathname, name: file.name }));
    } else {
      const fd = new FormData(); fd.append('file', file);
      job = await api('/api/jobs', { method: 'POST', body: fd });
    }
    rememberJob(job);
    track('upload_file', { file_kind: job.kind, size_mb: Math.round(mb * 10) / 10 });
    msg.textContent = '';
    showWork(job);
  } catch (e) {
    msg.className = 'msg error'; msg.textContent = e.message;
  } finally { $('#fileInput').value = ''; }
}

function rememberJob(job) {
  const list = JSON.parse(localStorage.getItem('mathdoc.recent') || '[]').filter((j) => j.id !== job.id);
  list.unshift({ id: job.id, name: job.name, at: job.createdAt });
  localStorage.setItem('mathdoc.recent', JSON.stringify(list.slice(0, 10)));
}

function showUpload() {
  state.job = null;
  history.replaceState(null, '', '/');
  $('#uploadView').classList.remove('hidden'); $('#workView').classList.add('hidden'); $('#newBtn').classList.add('hidden');
  const list = JSON.parse(localStorage.getItem('mathdoc.recent') || '[]');
  $('#recent').classList.toggle('hidden', !list.length);
  $('#recentList').innerHTML = list.map((j) => `<li data-id="${j.id}"><span>${escapeHtml(j.name)}</span><span class="muted small">${new Date(j.at).toLocaleString('vi-VN')}</span></li>`).join('');
  $('#recentList').onclick = (e) => { const li = e.target.closest('li'); if (li) openJob(li.dataset.id).catch((err) => toast(err.message)); };
}

async function openJob(id) {
  const job = await api(`/api/jobs/${id}`);
  showWork(job);
}

// ---------- Work view ----------
function showWork(job) {
  $('#uploadView').classList.add('hidden'); $('#workView').classList.remove('hidden'); $('#newBtn').classList.remove('hidden');
  history.replaceState(null, '', `/?job=${job.id}`);
  applyJob(job);
}

function applyJob(job) {
  state.job = job;
  $('#fileName').textContent = job.name;
  const s = job.stats || {};
  const parts = [];
  if (s.equations != null) parts.push(`${s.equations} công thức (${s.mathtype || 0} MathType, ${s.omml || 0} Equation)`);
  if (s.failed) parts.push(`${s.failed} lỗi giải mã`);
  if (s.images) parts.push(`${s.images} hình`);
  if (s.legacyFontRuns) parts.push(`${s.legacyFontRuns} đoạn font cũ đã sửa`);
  $('#fileStats').textContent = parts.join(' · ') || job.kind.toUpperCase();

  $('#preview').innerHTML = job.html;
  $('#originalDoc').innerHTML = job.originalHtml || '';
  if (!state.dirty) $('#editor').value = job.markdown;
  showMathErrors(job.mathErrors || []);
  renderVersions(job);
  const warns = job.warnings || [];
  $('#warnCard').classList.toggle('hidden', !warns.length);
  $('#warnList').innerHTML = warns.map((w) => `<li>${escapeHtml(w)}</li>`).join('');

  setBusy(state.busy);
  $('#convertBtn').textContent = job.versions.length > 1 ? '⚡ Chuyển đổi lại' : '⚡ Chuyển đổi';

  const alerts = [];
  if (state.lastError) alerts.push(`<div class="alert error">Lỗi: ${escapeHtml(state.lastError)}</div>`);
  if (state.lastNote) alerts.push(`<div class="alert info">${escapeHtml(state.lastNote)}</div>`);
  if (!state.config.aiEnabled && job.versions.length <= 1) alerts.push('<div class="alert info">AI chưa được bật: “Chuyển đổi” sẽ chỉ chuẩn hoá cơ bản (công thức MathType/Equation và font VNI/TCVN3 vẫn được giải mã). Để AI rà soát toàn bộ văn bản, thêm <code>ANTHROPIC_API_KEY</code> vào file <code>.env</code>.</div>');
  $('#alerts').innerHTML = alerts.join('');
}

function showMathErrors(errors) {
  const pill = $('#mathErr');
  pill.classList.toggle('hidden', !errors.length);
  pill.textContent = `${errors.length} công thức lỗi`;
  pill.onclick = () => {
    const el = $('#preview .math-error');
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1500); }
  };
}

function renderVersions(job) {
  const n = job.versions.length;
  $('#versions').innerHTML = job.versions.map((v) => `<li class="${v.index === n - 1 ? 'current' : ''}">
      <span class="v-label" title="${escapeHtml(v.label)}">${v.index + 1}. ${escapeHtml(v.label)}<br><span class="muted small">${new Date(v.at).toLocaleTimeString('vi-VN')}</span></span>
      ${v.index === n - 1 ? '<span class="muted small">hiện tại</span>' : `<button data-i="${v.index}">Khôi phục</button>`}
    </li>`).reverse().join('');
}

function bindWork() {
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    $('#panes').dataset.view = t.dataset.view;
  }));

  $('#convertBtn').addEventListener('click', async () => {
    if (!confirmLeave()) return;
    track('convert', { file_kind: state.job.kind, ai: Boolean(state.config.aiEnabled) });
    runTask(`/api/jobs/${state.job.id}/convert`, { useAI: true });
  });

  $('#layoutBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#layoutMenu').classList.toggle('hidden'); $('#dlMenu').classList.add('hidden'); });
  document.addEventListener('click', () => $('#layoutMenu').classList.add('hidden'));
  $('#layoutMenu').addEventListener('click', async (e) => {
    const mode = e.target.closest('[data-mode]')?.dataset.mode; if (!mode) return;
    if (mode === 'ai' && !state.config.aiEnabled) return toast('Cần cấu hình ANTHROPIC_API_KEY để sắp xếp bằng AI. Hãy dùng chế độ “Nhanh”.', 4000);
    if (state.dirty) await saveEdits();
    track('layout', { mode, file_kind: state.job.kind });
    runTask(`/api/jobs/${state.job.id}/layout`, { useAI: mode === 'ai' });
  });

  $('#refineBtn').addEventListener('click', async () => {
    const instruction = $('#instruction').value.trim();
    if (!instruction) return toast('Hãy nhập yêu cầu sửa');
    if (!confirmLeave()) return;
    runTask(`/api/jobs/${state.job.id}/refine`, { instruction });
  });

  $('#versions').addEventListener('click', async (e) => {
    const i = e.target.dataset?.i; if (i == null) return;
    if (!confirmLeave()) return;
    const job = await api(`/api/jobs/${state.job.id}/restore/${i}`, { method: 'POST' });
    state.dirty = false; applyJob(job); toast('Đã khôi phục phiên bản');
  });

  $('#editor').addEventListener('input', () => {
    state.dirty = true; $('#saveBtn').disabled = false;
    clearTimeout(state.renderTimer);
    state.renderTimer = setTimeout(async () => {
      const r = await api('/api/render', json('POST', { markdown: $('#editor').value, jobId: state.job.id }));
      $('#preview').innerHTML = r.html; showMathErrors(r.errors);
    }, 500);
  });
  $('#saveBtn').addEventListener('click', saveEdits);
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's' && state.dirty) { e.preventDefault(); saveEdits(); } });

  $('#dlBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#dlMenu').classList.toggle('hidden'); $('#layoutMenu').classList.add('hidden'); });
  document.addEventListener('click', () => $('#dlMenu').classList.add('hidden'));
  $('#dlMenu').addEventListener('click', async (e) => {
    const fmt = e.target.dataset.fmt; if (!fmt) return;
    if (state.dirty) await saveEdits();
    track('download', { format: fmt });
    location.href = `/api/jobs/${state.job.id}/download?format=${fmt}`;
  });
  window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
}

async function saveEdits() {
  const job = await api(`/api/jobs/${state.job.id}/markdown`, json('PUT', { markdown: $('#editor').value }));
  state.dirty = false; applyJob(job); toast('Đã lưu');
}

function confirmLeave() {
  return !state.dirty || confirm('Bạn có chỉnh sửa chưa lưu. Bỏ qua các chỉnh sửa đó?');
}

// ---------- Tác vụ dài (đọc tiến độ dạng NDJSON) ----------
function setBusy(busy, text) {
  state.busy = busy;
  $('#progress').classList.toggle('hidden', !busy);
  if (text) $('#progressText').textContent = text;
  ['#convertBtn', '#refineBtn', '#layoutBtn'].forEach((sel) => { $(sel).disabled = busy; });
  $('#saveBtn').disabled = busy || !state.dirty;
  $('#editor').readOnly = busy;
}

async function runTask(url, body) {
  state.lastError = null;
  state.lastNote = null;
  setBusy(true, 'Đang gửi yêu cầu…');
  $('#progressBar').style.width = '3%';
  try {
    const res = await fetch(url, json('POST', body));
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `Lỗi ${res.status}`); }
    if (!(res.headers.get('content-type') || '').includes('ndjson')) {
      const d = await res.json();
      state.lastNote = d.note || null;
      state.dirty = false; applyJob(d.job); toast(d.note ? 'Hoàn tất' : 'Đã chuẩn hoá');
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = ''; let finished = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        const ev = JSON.parse(line);
        if (ev.type === 'progress') {
          $('#progressText').textContent = ev.total > 1 ? `${ev.label} – xong ${ev.done}/${ev.total} phần` : `${ev.label}…`;
          $('#progressBar').style.width = `${Math.max(3, (ev.done / ev.total) * 100)}%`;
        } else if (ev.type === 'done') {
          finished = true; state.lastNote = ev.note || null; state.dirty = false; state.busy = false; applyJob(ev.job); toast('Hoàn tất', 3000);
        } else if (ev.type === 'error') {
          throw new Error(ev.error);
        }
      }
    }
    if (!finished) throw new Error('Kết nối bị ngắt trước khi xử lý xong (có thể do vượt giới hạn thời gian của máy chủ).');
  } catch (e) {
    state.lastError = e.message;
    if (state.job) applyJob(state.job);
    toast(e.message, 5000);
  } finally {
    setBusy(false);
  }
}

init();
