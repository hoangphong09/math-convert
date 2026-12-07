// MathDoc – giao diện
const $ = (s) => document.querySelector(s);
const state = { job: null, config: null, dirty: false, busy: false, renderTimer: null };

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
    showWork(job, { openTasks: true });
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
function showWork(job, { openTasks = false } = {}) {
  $('#uploadView').classList.add('hidden'); $('#workView').classList.remove('hidden'); $('#newBtn').classList.remove('hidden');
  history.replaceState(null, '', `/?job=${job.id}`);
  state.notes = []; state.lastError = null;
  applyJob(job);
  resetTasks();
  showTasks(openTasks || job.versions.length <= 1);
}

function applyJob(job) {
  state.job = job;
  $('#fileName').textContent = job.name;
  const s = job.stats || {};
  const parts = [];
  if (s.equations != null) parts.push(`${s.equations} công thức (${s.mathtype || 0} MathType, ${s.omml || 0} Equation)`);
  if (s.failed) parts.push(`${s.failed} lỗi giải mã`);
  if (s.images) parts.push(`${s.images} hình`);
  if (s.pages) parts.push(`${s.pages} trang`);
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
  renderAlerts();
}

function renderAlerts() {
  const alerts = [];
  if (state.lastError) alerts.push(`<div class="alert error">Lỗi: ${escapeHtml(state.lastError)}</div>`);
  for (const n of state.notes || []) {
    const details = n.details?.length
      ? `<details><summary>Xem ${n.details.length} mục đã xoá</summary><ul>${n.details.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul></details>` : '';
    alerts.push(`<div class="alert ok"><button class="alert-x" data-note="${state.notes.indexOf(n)}" title="Ẩn">✕</button><b>${escapeHtml(n.step)}:</b> ${escapeHtml(n.note)}${details}</div>`);
  }
  $('#alerts').innerHTML = alerts.join('');
  $('#alerts').onclick = (e) => { const i = e.target.dataset?.note; if (i != null) { state.notes.splice(Number(i), 1); renderAlerts(); } };
}

// ---------- Chọn tính năng ----------
const TASK_ORDER = ['watermark', 'formula', 'layout']; // xoá rác trước, rồi rà soát công thức, sắp xếp bố cục sau cùng
const isVisual = (job) => job.kind === 'pdf' || job.kind === 'image';
const noText = (job) => isVisual(job) && !job.markdown.trim();
// Có AI: PDF/ảnh được AI nhận dạng lại từ file gốc (một lần) – trước mọi bước khác
const willTranscribe = (job, tasks) => isVisual(job) && state.config.aiEnabled && !job.transcribed && (noText(job) || tasks.includes('formula'));
const selectedTasks = () => [...document.querySelectorAll('.task-card[aria-checked="true"]')].map((c) => c.dataset.task);

function showTasks(open) {
  $('#taskPanel').classList.toggle('hidden', !open);
  $('#tasksBtn').classList.toggle('active', open);
}

function resetTasks() {
  document.querySelectorAll('.task-card').forEach((c) => c.setAttribute('aria-checked', 'false'));
  $('#layoutAi').checked = false;
  updateTaskUi();
}

function updateTaskUi() {
  const job = state.job; if (!job) return;
  const ai = state.config.aiEnabled;
  // Không AI: Word, PDF (lớp chữ) và ảnh (OCR) vẫn đọc được; nếu không đọc được chữ, máy chủ báo lỗi rõ ràng
  $('#formulaTag').textContent = ai ? 'Dùng AI' : 'Theo quy tắc – chưa bật AI';
  $('#formulaTag').classList.toggle('warn', !ai);
  $('#layoutAi').disabled = !ai;
  $('#layoutAiOpt').title = ai ? 'AI sắp xếp thêm; phần nào làm đổi công thức/nội dung sẽ tự bị loại' : 'Cần cấu hình ANTHROPIC_API_KEY';
  const tasks = selectedTasks();
  $('#runBtn').disabled = state.busy || !tasks.length;
  $('#runBtn').textContent = tasks.length > 1 ? `Bắt đầu xử lý (${tasks.length} bước)` : 'Bắt đầu xử lý';
  let hint = '';
  if (!tasks.length) hint = 'Chọn ít nhất một tính năng.';
  else if (willTranscribe(job, tasks)) hint = 'PDF/ảnh: AI sẽ nhận dạng lại nội dung từ file gốc trước (kèm rà soát công thức), sau đó chạy các bước đã chọn.';
  else if (job.kind === 'pdf' && !ai) hint = 'PDF được đọc trực tiếp từ lớp chữ (không AI): hình vẽ chưa được lấy ra, công thức phức tạp có thể chưa chuẩn. Bật AI để nhận dạng chính xác.';
  else if (job.kind === 'image' && !ai) hint = 'Ảnh được nhận dạng chữ bằng OCR (không AI): hãy soát lại kết quả, nhất là công thức. Bật AI để nhận dạng chính xác.';
  $('#taskHint').textContent = hint;
}

function buildSteps(tasks) {
  const job = state.job; const steps = [];
  const id = job.id;
  let formulaDone = false;
  if (willTranscribe(job, tasks)) { steps.push({ label: 'AI nhận dạng PDF/ảnh, rà soát công thức', url: `/api/jobs/${id}/convert`, body: { useAI: true } }); formulaDone = true; }
  else if (noText(job)) steps.push({ label: job.kind === 'image' ? 'Nhận dạng chữ (OCR)' : 'Đọc chữ từ PDF', url: `/api/jobs/${id}/convert`, body: { useAI: false, readOnly: true } });
  for (const t of TASK_ORDER.filter((x) => tasks.includes(x))) {
    if (t === 'watermark') steps.push({ label: 'Xoá watermark', url: `/api/jobs/${id}/watermark`, body: {} });
    if (t === 'formula' && !formulaDone) steps.push({ label: 'Rà soát công thức, sửa lỗi font', url: `/api/jobs/${id}/convert`, body: { useAI: true } });
    if (t === 'layout') { const useAI = $('#layoutAi').checked; steps.push({ label: useAI ? 'Sắp xếp format đề bài (AI)' : 'Sắp xếp format đề bài', url: `/api/jobs/${id}/layout`, body: { useAI } }); }
  }
  return steps;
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

  $('#tasksBtn').addEventListener('click', () => showTasks($('#taskPanel').classList.contains('hidden')));
  $('#taskClose').addEventListener('click', () => showTasks(false));
  document.querySelectorAll('.task-card').forEach((card) => {
    const toggle = () => {
      if (state.busy) return;
      card.setAttribute('aria-checked', card.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
      updateTaskUi();
    };
    card.addEventListener('click', (e) => { if (!e.target.closest('.task-opt')) toggle(); });
    card.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(); } });
  });
  $('#layoutAi').addEventListener('change', () => { // tích "Kỹ hơn bằng AI" thì chọn luôn thẻ sắp xếp
    if ($('#layoutAi').checked) $('.task-card[data-task="layout"]').setAttribute('aria-checked', 'true');
    updateTaskUi();
  });
  $('#runBtn').addEventListener('click', async () => {
    const tasks = selectedTasks(); if (!tasks.length) return;
    if (state.dirty) await saveEdits();
    track('run_tasks', { tasks: tasks.join(','), file_kind: state.job.kind, layout_ai: $('#layoutAi').checked });
    runSteps(buildSteps(tasks));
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

  $('#dlBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#dlMenu').classList.toggle('hidden'); });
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
  $('#tasksBtn').disabled = busy;
  document.querySelectorAll('.task-card').forEach((c) => c.classList.toggle('busy', busy));
  updateTaskUi();
  $('#saveBtn').disabled = busy || !state.dirty;
  $('#editor').readOnly = busy;
}

/** Chạy một bước: JSON (nhanh) hoặc NDJSON (tác vụ AI, có tiến độ). Trả về { job, note, details }. */
async function callTask(url, body, prefix) {
  const res = await fetch(url, json('POST', body));
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `Lỗi ${res.status}`); }
  if (!(res.headers.get('content-type') || '').includes('ndjson')) return res.json();
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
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
        $('#progressText').textContent = `${prefix}${ev.total > 1 ? ` – xong ${ev.done}/${ev.total} phần` : '…'}`;
        $('#progressBar').style.width = `${Math.max(3, (ev.done / ev.total) * 100)}%`;
      } else if (ev.type === 'done') return ev;
      else if (ev.type === 'error') throw new Error(ev.error);
    }
  }
  throw new Error('Kết nối bị ngắt trước khi xử lý xong (có thể do vượt giới hạn thời gian của máy chủ).');
}

/** Chạy lần lượt các bước đã chọn; dừng ở bước lỗi (các bước trước vẫn được lưu). */
async function runSteps(steps) {
  state.lastError = null;
  state.notes = [];
  setBusy(true, 'Đang bắt đầu…');
  let i = 0;
  try {
    for (; i < steps.length; i++) {
      const st = steps[i];
      const prefix = steps.length > 1 ? `Bước ${i + 1}/${steps.length}: ${st.label}` : st.label;
      $('#progressText').textContent = `${prefix}…`;
      $('#progressBar').style.width = '3%';
      const r = await callTask(st.url, st.body, prefix);
      state.dirty = false;
      state.notes.push({ step: st.label, note: r.note || 'Hoàn tất.', details: r.details });
      applyJob(r.job);
    }
    showTasks(false);
    toast('Hoàn tất', 3000);
  } catch (e) {
    state.lastError = steps.length > 1 ? `Bước ${i + 1} (${steps[i].label}): ${e.message}` : e.message;
    toast(e.message, 5000);
  } finally {
    setBusy(false);
    if (state.job) applyJob(state.job);
  }
}

init();
