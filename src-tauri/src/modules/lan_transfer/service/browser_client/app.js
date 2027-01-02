const statusEl = document.getElementById('status');
const transfersEl = document.getElementById('transfers');
const transferState = new Map();
const dismissedServerTasks = new Set();
let serverDownloadTasks = [];
let downloadPollTimer = null;
let canRead = true;
let canUpload = true;
let pendingAccessId = '';
let allShares = [];
let activeShareId = '';
let activePath = '';
let activeEntries = [];
let activeFilter = '';
let autoCodeAttempted = false;
let lastSharesVersion = null;
let lastServerAppearanceVersion = Number(document.documentElement.dataset.appearanceVersion || '0');
let statusPollTimer = null;
let statusClearTimer = null;

const ICONS = {
  arrowUp: '<svg viewBox="0 0 24 24"><path d="m12 19V5m0 0-6 6m6-6 6 6"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 21h14"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
};

const VALID_THEMES = ['default', 'paper', 'nordic', 'contrast', 'aurora'];
const THEME_LABELS = { default: '石墨', paper: '暖纸', nordic: '峡湾', contrast: '高对比', aurora: '极光' };
const STORAGE_THEME_KEY = 'mftp-lan-theme';
const STORAGE_MODE_KEY = 'mftp-lan-mode';
let currentTheme = 'default';
let currentMode = 'system';

function readStored(key, fallback) {
  try { return window.localStorage.getItem(key) || fallback; } catch { return fallback; }
}

function writeStored(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* 隐私窗口或禁用存储时忽略 */ }
}

function isDarkEffective() {
  if (currentMode === 'dark') return true;
  if (currentMode === 'light') return false;
  return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function applyAppearance(theme, mode, persist = true) {
  currentTheme = VALID_THEMES.includes(theme) ? theme : 'default';
  currentMode = mode === 'light' || mode === 'dark' ? mode : 'system';
  const root = document.documentElement;
  if (currentTheme === 'default') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', currentTheme);
  if (currentMode === 'system') root.removeAttribute('data-mode');
  else root.setAttribute('data-mode', currentMode);
  if (persist) {
    writeStored(STORAGE_THEME_KEY, currentTheme);
    writeStored(STORAGE_MODE_KEY, currentMode);
  }
  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    const label = `主题：${THEME_LABELS[currentTheme]}（点击切换）`;
    themeBtn.title = label;
    themeBtn.setAttribute('aria-label', label);
  }
  const modeBtn = document.getElementById('mode-toggle');
  if (modeBtn) {
    const dark = isDarkEffective();
    modeBtn.innerHTML = `<span class="icon" aria-hidden="true">${dark ? ICONS.sun : ICONS.moon}</span>`;
    const label = dark ? '切换为日间模式' : '切换为夜间模式';
    modeBtn.title = label;
    modeBtn.setAttribute('aria-label', label);
  }
}

function createIcon(name, className = 'icon') {
  const icon = document.createElement('span');
  icon.className = className;
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = ICONS[name] || '';
  return icon;
}

function setStatus(message, tone = '', autoClearMs = 0) {
  if (statusClearTimer) {
    window.clearTimeout(statusClearTimer);
    statusClearTimer = null;
  }
  statusEl.textContent = message || '';
  if (tone) statusEl.dataset.tone = tone;
  else delete statusEl.dataset.tone;
  if (message && autoClearMs > 0) {
    statusClearTimer = window.setTimeout(() => {
      if (statusEl.textContent === message) setStatus('');
    }, autoClearMs);
  }
}

function extractUrlParams() {
  const hash = (window.location.hash || '').replace(/^#/, '');
  const hashParams = new URLSearchParams(hash);
  const searchParams = new URLSearchParams(window.location.search || '');
  const code = (hashParams.get('code') || searchParams.get('code') || '').trim();
  const theme = (hashParams.get('theme') || searchParams.get('theme') || '').trim();
  const mode = (hashParams.get('mode') || searchParams.get('mode') || '').trim();
  if ((code || theme || mode) && window.history && typeof window.history.replaceState === 'function') {
    window.history.replaceState(null, '', window.location.pathname);
  }
  return { code, theme, mode };
}

const initialUrlParams = extractUrlParams();
const initialCodeFromUrl = initialUrlParams.code;
const serverInitialTheme = document.documentElement.dataset.theme || 'default';
const serverInitialMode = document.documentElement.dataset.mode || 'light';
// 优先遵循主应用（服务端首帧注入）的主题与宿主机日夜间模式，若 URL 显式覆写则以其为准。
applyAppearance(
  VALID_THEMES.includes(initialUrlParams.theme) ? initialUrlParams.theme : serverInitialTheme,
  initialUrlParams.mode === 'light' || initialUrlParams.mode === 'dark' || initialUrlParams.mode === 'system'
    ? initialUrlParams.mode
    : serverInitialMode,
  false,
);

function permissionText(permission) {
  if (permission === 'readOnly') return '只读';
  if (permission === 'uploadOnly') return '仅上传';
  return '读写';
}

function formatBytes(value) {
  if (!Number.isFinite(value)) return '-';
  if (value >= 1024 * 1024 * 1024) return (value / 1024 / 1024 / 1024).toFixed(1) + ' GB';
  if (value >= 1024 * 1024) return (value / 1024 / 1024).toFixed(1) + ' MB';
  if (value >= 1024) return (value / 1024).toFixed(1) + ' KB';
  return Math.max(0, Math.round(value)) + ' B';
}

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '-';
  const total = Math.ceil(seconds);
  if (total < 60) return total + 's';
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return minutes + 'm ' + (total % 60) + 's';
  return Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm';
}

function updateTransfer(id, patch) {
  const prev = transferState.get(id) || { transferred: 0, total: 0, startedAt: Date.now(), updatedAt: Date.now(), status: '等待中' };
  transferState.set(id, { ...prev, ...patch, updatedAt: Date.now() });
  renderTransfers();
}

function serverTaskStatusLabel(status) {
  if (status === 'running') return '下载中';
  if (status === 'success') return '完成';
  if (status === 'canceled') return '已取消';
  if (status === 'failed') return '失败';
  return status || '下载中';
}

function renderTransfers() {
  transfersEl.innerHTML = '';
  const serverEntries = serverDownloadTasks
    .filter(task => !dismissedServerTasks.has(task.id))
    .map(task => ({
      direction: '下载',
      name: task.fileName || '',
      transferred: task.transferred || 0,
      total: task.total || 0,
      startedAt: task.startedAt || Date.now(),
      updatedAt: task.updatedAt || Date.now(),
      status: serverTaskStatusLabel(task.status),
      failed: task.status === 'failed' || task.status === 'canceled',
      running: task.status === 'running',
      retry: null,
    }));
  const localEntries = Array.from(transferState.values()).map(task => ({
    ...task,
    running: task.status === '上传中' || task.status === '续传中' || task.status === '等待中',
  }));
  const combined = [...localEntries, ...serverEntries].sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));

  for (const task of combined) {
    const row = document.createElement('div');
    row.className = 'transfer-row';
    const total = task.total || 0;
    const isDone = task.status === '完成';
    const percent = isDone ? 100 : total > 0 ? Math.min(100, Math.round((task.transferred / total) * 100)) : 0;
    const endTime = task.running ? Date.now() : (task.updatedAt || Date.now());
    const elapsed = Math.max(0.001, (endTime - (task.startedAt || endTime)) / 1000);
    const speed = task.transferred / elapsed;
    const eta = task.running && speed > 0 && total > task.transferred ? (total - task.transferred) / speed : 0;
    const statusClass = task.failed ? 'danger' : isDone ? 'success' : '';
    const progressClass = task.failed ? 'progress progress-danger' : isDone ? 'progress progress-success' : 'progress';
    const rightMeta = task.running
      ? `${percent}% · ${formatBytes(speed)}/s · 剩余 ${formatEta(eta)}`
      : `${percent}% · 耗时 ${formatEta(elapsed)}`;
    row.innerHTML = `
      <div class="transfer-top">
        <span class="transfer-name">${escapeHtml(task.direction)} · ${escapeHtml(task.name)}</span>
        <span class="${statusClass}">${escapeHtml(task.status)}</span>
      </div>
      <div class="${progressClass}"><div style="width:${percent}%"></div></div>
      <div class="transfer-meta">
        <span>${formatBytes(task.transferred)} / ${total ? formatBytes(total) : '-'}</span>
        <span>${rightMeta}</span>
      </div>`;
    if (task.failed && task.retry) {
      const actions = document.createElement('div');
      actions.className = 'transfer-actions';
      const retry = document.createElement('button');
      retry.className = 'button button-secondary';
      retry.textContent = '重试';
      retry.onclick = task.retry;
      actions.append(retry);
      row.append(actions);
    }
    transfersEl.append(row);
  }
}

function clearFinishedTransfers() {
  for (const [id, task] of transferState) {
    if (task.status === '完成' || task.status === '已跳过') transferState.delete(id);
  }
  for (const task of serverDownloadTasks) {
    if (task.status !== 'running') dismissedServerTasks.add(task.id);
  }
  renderTransfers();
}

async function fetchDownloadTasks() {
  if (!canRead) return;
  try {
    const res = await fetch('/api/tasks');
    if (!res.ok) return;
    serverDownloadTasks = await res.json();
    renderTransfers();
    const hasRunning = serverDownloadTasks.some(task => task.status === 'running');
    if (!hasRunning && downloadPollTimer) {
      window.clearInterval(downloadPollTimer);
      downloadPollTimer = null;
    }
  } catch {
    // 忽略瞬时网络抖动
  }
}

function trackBrowserDownload() {
  // 下载刚触发时稍等片刻让服务端登记任务，随后每秒同步进度直至全部结束。
  window.setTimeout(() => void fetchDownloadTasks(), 250);
  if (downloadPollTimer) return;
  downloadPollTimer = window.setInterval(() => {
    if (!document.hidden) void fetchDownloadTasks();
  }, 1000);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function showCompatibilityHints() {
  const hints = [];
  if (!window.File || !window.FormData) hints.push('当前浏览器的文件上传能力可能不完整，建议使用新版 Chrome、Edge、Safari 或 Firefox。');
  document.getElementById('compat').innerHTML = hints.map(hint => `<div class="notice">${escapeHtml(hint)}</div>`).join('');
}

function applyServerAppearanceIfChanged(status) {
  if (typeof status.appearanceVersion !== 'number') return;
  if (status.appearanceVersion === lastServerAppearanceVersion) return;
  lastServerAppearanceVersion = status.appearanceVersion;
  applyAppearance(status.theme || 'default', status.colorMode || 'light', false);
}

function startStatusPolling() {
  if (statusPollTimer) return;
  statusPollTimer = window.setInterval(() => {
    if (!document.hidden) void pollServerChanges();
  }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void pollServerChanges();
  });
}

async function pollServerChanges() {
  try {
    const response = await fetch('/api/status');
    if (!response.ok) return;
    const status = await response.json();
    applyServerAppearanceIfChanged(status);
    if (!status.authorized) return;
    const nextSharesVersion = typeof status.sharesVersion === 'number' ? status.sharesVersion : null;
    if (canRead && nextSharesVersion !== null && lastSharesVersion !== null && nextSharesVersion !== lastSharesVersion) {
      lastSharesVersion = nextSharesVersion;
      await syncSharesOnChange();
      void fetchDownloadTasks();
    }
  } catch {
    // 后台轮询静默忽略瞬时网络抖动，不覆盖当前页面内容。
  }
}

async function refreshStatus() {
  try {
    const response = await fetch('/api/status');
    if (!response.ok) throw new Error('status request failed');
    const status = await response.json();
    applyServerAppearanceIfChanged(status);
    if (typeof status.sharesVersion === 'number') {
      lastSharesVersion = status.sharesVersion;
    }
    canRead = status.canRead !== false;
    canUpload = status.canUpload !== false;
    document.getElementById('permission').textContent = permissionText(status.permission);
    document.getElementById('shares-panel').hidden = !canRead;
    document.getElementById('upload-panel').hidden = !canUpload;
    document.getElementById('transfers-panel').hidden = !canRead && !canUpload;
    const permissionMode = canRead && canUpload ? 'read-write' : canRead ? 'read-only' : 'upload-only';
    document.querySelector('.shell').dataset.permissionMode = permissionMode;
    startStatusPolling();
    if (!status.authorized) {
      if (status.authMode === 'confirm' || status.authMode === 'trusted') {
        await requestAccess();
      } else if (status.authMode === 'code') {
        const codeInput = document.getElementById('code');
        if (initialCodeFromUrl && !autoCodeAttempted) {
          autoCodeAttempted = true;
          if (codeInput) codeInput.value = initialCodeFromUrl;
          await authorize(initialCodeFromUrl, true);
          return;
        }
        setStatus('请输入确认码完成授权', 'warning');
      } else {
        setStatus('等待授权', 'warning');
      }
      return;
    }
    const authEl = document.getElementById('auth');
    if (authEl) authEl.innerHTML = '';
    setStatus('');
    if (canRead) {
      await load();
      void fetchDownloadTasks();
    }
  } catch (error) {
    setStatus('无法连接传输服务，请刷新页面重试', 'error');
  }
}

async function requestAccess() {
  if (!pendingAccessId) {
    const res = await fetch('/api/request-access?type=browser', {
      method: 'POST',
      headers: { 'X-Mftp-Request': '1' },
    });
    if (!res.ok) { setStatus('访问申请发送失败', 'error'); return; }
    const data = await res.json();
    pendingAccessId = data.id || '';
  }
  const authEl = document.getElementById('auth');
  if (authEl) authEl.innerHTML = '';
  setStatus('已发送访问申请，请在对方设备上确认授权', 'warning');
  pollAccessDecision();
}

async function pollAccessDecision() {
  if (!pendingAccessId) return;
  const res = await fetch('/api/access-decision?id=' + encodeURIComponent(pendingAccessId));
  if (!res.ok) return;
  const data = await res.json();
  if (data.status === 'approved') {
    pendingAccessId = '';
    const authEl = document.getElementById('auth');
    if (authEl) authEl.innerHTML = '';
    setStatus('授权成功', 'success');
    await refreshStatus();
    return;
  }
  if (data.status === 'rejected') {
    setStatus('访问已被对方设备拒绝', 'error');
    return;
  }
  if (data.status === 'expired') {
    pendingAccessId = '';
    setStatus('访问申请已过期，请刷新页面重试', 'warning');
    return;
  }
  window.setTimeout(pollAccessDecision, 1500);
}

function joinPath(base, name) {
  return base ? base + '/' + name : name;
}

async function authorize(overrideCode, isAuto = false) {
  try {
    const codeInput = document.getElementById('code');
    const code = typeof overrideCode === 'string' ? overrideCode.trim() : (codeInput?.value || '').trim();
    if (!code) { setStatus('请输入确认码', 'warning'); return; }
    const res = await fetch('/api/authorize?code=' + encodeURIComponent(code), {
      method: 'POST',
      headers: { 'X-Mftp-Request': '1' },
    });
    if (res.status === 429) { setStatus('错误次数过多，请稍后再试', 'error'); return; }
    if (!res.ok) {
      setStatus(isAuto ? '链接中的确认码已失效，请重新输入' : '确认码错误，请核对后重试', 'error');
      if (codeInput) { codeInput.value = ''; codeInput.focus(); }
      return;
    }
    const authEl = document.getElementById('auth');
    if (authEl) authEl.innerHTML = '';
    setStatus('');
    await refreshStatus();
  } catch (error) {
    setStatus('授权请求失败，请重试', 'error');
  }
}

async function uploadFromFileInput() {
  if (!canUpload) { setStatus('当前权限不允许上传', 'warning'); return; }
  const input = document.getElementById('file');
  if (!input.files.length) { setStatus('请选择文件', 'warning'); return; }
  const entries = Array.from(input.files).map(file => ({ file, name: file.name }));
  await uploadEntries(entries);
  input.value = '';
}

function validateFileName(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) return '文件名不能为空';
  if (/[\\/]/.test(trimmed) || trimmed === '.' || trimmed === '..') return '文件名不能包含斜杠或非法路径';
  return '';
}

function askConflictChoice(fileName, remainingCount) {
  return new Promise(resolve => {
    const dialog = document.getElementById('conflict-dialog');
    const nameEl = document.getElementById('conflict-filename');
    const nameInput = document.getElementById('conflict-name-input');
    const errorEl = document.getElementById('conflict-error');
    const applyWrap = document.getElementById('conflict-apply-wrap');
    const applyCheck = document.getElementById('conflict-apply-all');
    const btnRename = document.getElementById('conflict-rename');
    const btnOverwrite = document.getElementById('conflict-overwrite');
    const btnSkip = document.getElementById('conflict-skip');
    const btnCancel = document.getElementById('conflict-cancel');
    const btnClose = document.getElementById('conflict-close');
    if (!dialog || typeof dialog.showModal !== 'function') {
      resolve({ action: 'cancel', applyAll: false, customName: '' });
      return;
    }
    nameEl.textContent = fileName;
    nameInput.value = fileName;
    errorEl.textContent = '';
    errorEl.hidden = true;
    applyWrap.hidden = remainingCount <= 0;
    applyCheck.checked = false;
    let settled = false;
    const finish = (action, customName = '') => {
      if (settled) return;
      settled = true;
      cleanup();
      if (dialog.open) dialog.close();
      resolve({
        action,
        customName,
        applyAll: Boolean(applyCheck.checked && remainingCount > 0),
      });
    };
    const onRename = () => {
      const candidate = nameInput.value.trim();
      const err = validateFileName(candidate);
      if (err) {
        errorEl.textContent = err;
        errorEl.hidden = false;
        nameInput.focus();
        return;
      }
      finish('rename', candidate);
    };
    const onInput = () => {
      if (!errorEl.hidden) {
        errorEl.textContent = '';
        errorEl.hidden = true;
      }
    };
    const onKeydown = event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        onRename();
      }
    };
    const onOverwrite = () => finish('overwrite');
    const onSkip = () => finish('skip');
    const onCancel = () => finish('cancel');
    const onBackdrop = event => { if (event.target === dialog) finish('cancel'); };
    const onNativeCancel = event => { event.preventDefault(); finish('cancel'); };
    const cleanup = () => {
      btnRename.removeEventListener('click', onRename);
      btnOverwrite.removeEventListener('click', onOverwrite);
      btnSkip.removeEventListener('click', onSkip);
      btnCancel.removeEventListener('click', onCancel);
      btnClose.removeEventListener('click', onCancel);
      nameInput.removeEventListener('input', onInput);
      nameInput.removeEventListener('keydown', onKeydown);
      dialog.removeEventListener('click', onBackdrop);
      dialog.removeEventListener('cancel', onNativeCancel);
    };
    btnRename.addEventListener('click', onRename);
    btnOverwrite.addEventListener('click', onOverwrite);
    btnSkip.addEventListener('click', onSkip);
    btnCancel.addEventListener('click', onCancel);
    btnClose.addEventListener('click', onCancel);
    nameInput.addEventListener('input', onInput);
    nameInput.addEventListener('keydown', onKeydown);
    dialog.addEventListener('click', onBackdrop);
    dialog.addEventListener('cancel', onNativeCancel);
    dialog.showModal();
    nameInput.focus();
    const dot = fileName.lastIndexOf('.');
    nameInput.setSelectionRange(0, dot > 0 ? dot : fileName.length);
  });
}

async function uploadEntries(entries) {
  if (!canUpload) { setStatus('当前权限不允许上传', 'warning'); return; }
  if (!entries.length) { setStatus('请选择文件', 'warning'); return; }
  let done = 0;
  let skipped = 0;
  let batchChoice = '';
  for (let index = 0; index < entries.length; index += 1) {
    const remaining = entries.length - index - 1;
    const res = await uploadSingleEntry(entries[index], {
      batchChoice,
      remaining,
      onBatchChoice: next => { batchChoice = next; },
    });
    if (res === 'failed') return;
    if (res === 'cancelled') {
      setStatus(done > 0 ? `已取消上传（已完成 ${done} 个文件）` : '已取消上传', 'warning');
      return;
    }
    if (res === 'skipped') skipped += 1;
    else done += 1;
  }
  if (done === 0 && skipped > 0) setStatus(`已跳过 ${skipped} 个重名文件`, 'warning');
  else if (skipped > 0) setStatus(`上传完成：${done} 个文件，跳过 ${skipped} 个`, 'success');
  else setStatus(`上传完成：${done} 个文件`, 'success');
}

async function uploadSingleEntry(entry, opts = {}) {
  const file = entry.file;
  let uploadName = entry.name || file.name;
  const taskId = 'upload:' + uploadName + ':' + file.size + ':' + file.lastModified + ':' + Date.now();
  let conflict = 'resume';
  try {
    const existsRes = await fetch('/api/upload-offset?name=' + encodeURIComponent(uploadName) + '&size=' + file.size);
    if (existsRes.ok) {
      const existsData = await existsRes.json();
      if (existsData.complete) {
        let action = opts.batchChoice || '';
        let customName = '';
        if (!action) {
          const decision = await askConflictChoice(uploadName, opts.remaining || 0);
          action = decision.action;
          customName = decision.customName || '';
          if (decision.applyAll && action !== 'cancel') opts.onBatchChoice?.(action);
        }
        if (action === 'cancel') return 'cancelled';
        if (action === 'skip') {
          updateTransfer(taskId, { direction: '上传', name: uploadName, total: file.size, transferred: file.size, status: '已跳过' });
          return 'skipped';
        }
        if (action !== 'overwrite' && action !== 'rename') return 'cancelled';
        if (action === 'rename' && customName) uploadName = customName;
        conflict = action;
      }
    }
    await uploadFileWithResume(file, uploadName, conflict, taskId);
    return 'ok';
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    setStatus(`上传失败：${uploadName} ${message}`, 'error');
    updateTransfer(taskId, {
      direction: '上传',
      name: uploadName,
      total: file.size,
      status: '失败',
      failed: true,
      retry: () => uploadSingleEntry({ ...entry, name: uploadName }),
    });
    return 'failed';
  }
}

async function uploadFileWithResume(file, uploadName, conflict, taskId) {
  let offset = 0;
  if (conflict === 'resume') {
    const offsetRes = await fetch('/api/upload-offset?name=' + encodeURIComponent(uploadName) + '&size=' + file.size);
    if (offsetRes.ok) {
      const offsetData = await offsetRes.json();
      offset = Math.min(file.size, offsetData.offset || 0);
    }
  }
  updateTransfer(taskId, { direction: '上传', name: uploadName, total: file.size, transferred: offset, startedAt: Date.now(), status: offset > 0 ? '续传中' : '上传中', failed: false });
  const chunk = file.slice(offset);
  const headers = { 'X-Mftp-Total-Size': String(file.size) };
  if (file.size > 0) headers['Content-Range'] = `bytes ${offset}-${file.size - 1}/${file.size}`;
  const result = await xhrUpload('/api/upload?name=' + encodeURIComponent(uploadName) + '&conflict=' + encodeURIComponent(conflict), chunk, headers, loaded => {
    updateTransfer(taskId, { transferred: offset + loaded, status: offset > 0 ? '续传中' : '上传中' });
  });
  const savedName = (result && typeof result.name === 'string' && result.name) ? result.name : uploadName;
  updateTransfer(taskId, { name: savedName, transferred: file.size, status: '完成', failed: false });
}

function xhrUpload(url, body, headers, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('X-Mftp-Request', '1');
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    xhr.upload.onprogress = event => onProgress(event.loaded || 0);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(xhr.responseText ? JSON.parse(xhr.responseText) : {});
        } catch {
          resolve({});
        }
      } else {
        reject(new Error(xhr.responseText || xhr.statusText || 'upload failed'));
      }
    };
    xhr.onerror = () => reject(new Error('network error'));
    xhr.onabort = () => reject(new Error('aborted'));
    xhr.send(body);
  });
}

function setupDropzone() {
  const dropzone = document.getElementById('dropzone');
  if (!dropzone) return;
  const input = document.getElementById('file');
  dropzone.addEventListener('click', event => {
    if (event.target !== input) input.click();
  });
  dropzone.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    input.click();
  });
  input.addEventListener('change', () => void uploadFromFileInput());
  for (const eventName of ['dragenter', 'dragover']) {
    dropzone.addEventListener(eventName, event => {
      event.preventDefault();
      dropzone.classList.add('dragging');
    });
  }
  for (const eventName of ['dragleave', 'drop']) {
    dropzone.addEventListener(eventName, event => {
      event.preventDefault();
      dropzone.classList.remove('dragging');
    });
  }
  dropzone.addEventListener('drop', async event => {
    const entries = collectDroppedFiles(event.dataTransfer);
    if (!entries) return;
    await uploadEntries(entries);
  });
}

function collectDroppedFiles(dataTransfer) {
  const items = Array.from(dataTransfer.items || []);
  if (items.length) {
    for (const item of items) {
      const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
      if (entry && entry.isDirectory) {
        setStatus('浏览器端只支持上传文件，不能上传文件夹', 'warning');
        return null;
      }
    }
  }
  return Array.from(dataTransfer.files || []).map(file => ({ file, name: file.name }));
}

function bindPageActions() {
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const next = VALID_THEMES[(VALID_THEMES.indexOf(currentTheme) + 1) % VALID_THEMES.length];
    applyAppearance(next, currentMode, true);
  });
  document.getElementById('mode-toggle')?.addEventListener('click', () => {
    applyAppearance(currentTheme, isDarkEffective() ? 'light' : 'dark', true);
  });
  window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => {
    if (currentMode === 'system') applyAppearance(currentTheme, 'system', false);
  });
  document.getElementById('refresh-shares')?.addEventListener('click', () => {
    if (activeShareId) void browse(activeShareId, activePath);
    else void load();
  });
  document.getElementById('clear-transfers')?.addEventListener('click', clearFinishedTransfers);
  document.getElementById('authorize-access')?.addEventListener('click', () => void authorize());
  document.getElementById('request-access')?.addEventListener('click', () => void requestAccess());
  document.getElementById('code')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') void authorize();
  });
  document.getElementById('file-filter')?.addEventListener('input', event => {
    activeFilter = (event.target.value || '').trim().toLowerCase();
    renderEntries();
  });
}

function renderShareTabs() {
  const tabsEl = document.getElementById('share-tabs');
  if (!tabsEl) return;
  tabsEl.innerHTML = '';
  tabsEl.hidden = allShares.length <= 1;
  for (const share of allShares) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    btn.className = 'share-tab';
    btn.textContent = share.name;
    btn.setAttribute('aria-selected', String(share.id === activeShareId));
    btn.onclick = () => {
      if (share.id !== activeShareId) void browse(share.id, '');
    };
    tabsEl.append(btn);
  }
}

function renderDirectoryBar() {
  const bar = document.getElementById('directory-bar');
  const titleEl = document.getElementById('shares-title');
  if (!bar) return;
  const activeShare = allShares.find(item => item.id === activeShareId);
  if (titleEl) {
    titleEl.textContent = allShares.length === 1 && activeShare ? activeShare.name : '共享文件';
  }
  // 处于共享根目录时顶部标题/标签已表明当前目录，隐藏路径条避免与下方目录列表混淆。
  if (!activeShare || !activePath) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }
  bar.hidden = false;
  bar.innerHTML = '';

  const up = document.createElement('button');
  up.className = 'icon-button';
  up.type = 'button';
  up.title = '上级目录';
  up.setAttribute('aria-label', '上级目录');
  up.append(createIcon('arrowUp'));
  up.onclick = () => browse(activeShareId, activePath.split('/').slice(0, -1).join('/'));
  bar.append(up);

  const crumbs = document.createElement('nav');
  crumbs.className = 'breadcrumbs';
  crumbs.setAttribute('aria-label', '当前路径');

  const rootBtn = document.createElement('button');
  rootBtn.type = 'button';
  rootBtn.className = 'crumb-btn';
  rootBtn.textContent = activeShare.name;
  rootBtn.onclick = () => browse(activeShareId, '');
  crumbs.append(rootBtn);

  const parts = activePath.split('/').filter(Boolean);
  parts.forEach((part, index) => {
    const sep = document.createElement('span');
    sep.className = 'crumb-sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '/';
    const target = parts.slice(0, index + 1).join('/');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'crumb-btn';
    btn.textContent = part;
    btn.title = target;
    if (index === parts.length - 1) btn.setAttribute('aria-current', 'page');
    btn.onclick = () => browse(activeShareId, target);
    crumbs.append(sep, btn);
  });

  bar.append(crumbs);
  crumbs.scrollLeft = crumbs.scrollWidth;
}

function renderEntries() {
  const root = document.getElementById('shares');
  const countEl = document.getElementById('shares-count');
  root.innerHTML = '';
  const visible = activeFilter
    ? activeEntries.filter(entry => entry.name.toLowerCase().includes(activeFilter))
    : activeEntries;
  if (countEl) {
    countEl.hidden = false;
    countEl.textContent = activeFilter ? `${visible.length}/${activeEntries.length}` : String(activeEntries.length);
  }
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = activeFilter ? '当前筛选无匹配文件' : '目录为空';
    root.append(empty);
    return;
  }
  const list = document.createElement('div');
  list.className = 'entries';
  for (const entry of visible) {
    const itemPath = joinPath(activePath, entry.name);
    const row = document.createElement('div');
    row.className = 'entry ' + (entry.isDir ? 'entry-directory' : 'entry-file');
    const main = document.createElement(entry.isDir ? 'button' : 'div');
    main.className = 'entry-main';
    if (entry.isDir) {
      main.type = 'button';
      main.title = `打开 ${entry.name}`;
      main.onclick = () => browse(activeShareId, itemPath);
    }
    main.append(createIcon(entry.isDir ? 'folder' : 'file', 'entry-icon'));
    const details = document.createElement('span');
    details.className = 'entry-details';
    const name = document.createElement('div');
    name.className = 'entry-name';
    name.textContent = entry.name;
    details.append(name);
    if (!entry.isDir) {
      const size = document.createElement('span');
      size.className = 'entry-size';
      size.textContent = formatBytes(entry.size);
      details.append(size);
    }
    main.append(details);
    row.append(main);
    if (entry.isDir) {
      row.append(createIcon('chevronRight', 'entry-chevron'));
    } else {
      const button = document.createElement('button');
      button.className = 'icon-button entry-action';
      button.type = 'button';
      button.title = `下载 ${entry.name}`;
      button.setAttribute('aria-label', `下载 ${entry.name}`);
      button.append(createIcon('download'));
      button.onclick = () => startBrowserDownload(`/download?share=${encodeURIComponent(activeShareId)}&path=${encodeURIComponent(itemPath)}`, entry.name);
      row.append(button);
    }
    list.append(row);
  }
  root.append(list);
}

function applyEmptySharesView() {
  const root = document.getElementById('shares');
  const filterWrap = document.getElementById('filter-wrap');
  const countEl = document.getElementById('shares-count');
  activeShareId = '';
  activePath = '';
  activeEntries = [];
  renderShareTabs();
  renderDirectoryBar();
  if (filterWrap) filterWrap.hidden = true;
  if (countEl) countEl.hidden = true;
  root.innerHTML = '<div class="muted">暂无共享目录</div>';
}

async function syncSharesOnChange() {
  const res = await fetch('/api/shares');
  if (!res.ok) return;
  const nextShares = await res.json();
  const prevActiveId = activeShareId;
  allShares = nextShares;
  const filterWrap = document.getElementById('filter-wrap');

  if (!allShares.length) {
    applyEmptySharesView();
    if (prevActiveId) setStatus('当前浏览的共享目录已被移除', 'warning');
    return;
  }

  if (filterWrap) filterWrap.hidden = false;
  // 场景 1：之前为空，新增了共享目录 → 自动打开第一个。
  if (!prevActiveId) {
    await browse(allShares[0].id, '');
    setStatus('共享目录已更新', 'success', 3000);
    return;
  }
  // 场景 2：当前目录仍然有效 → 静默刷新标签与标题，不打断当前浏览路径与筛选。
  if (allShares.some(item => item.id === prevActiveId)) {
    renderShareTabs();
    renderDirectoryBar();
    setStatus('共享目录已更新', 'success', 3000);
    return;
  }
  // 场景 3：当前正在浏览的目录被移除 → 平滑切换至第一个剩余目录并清晰告知。
  await browse(allShares[0].id, '');
  setStatus('当前浏览的共享目录已被移除，已切换至其他目录', 'warning');
}

async function load() {
  if (!canRead) return;
  const res = await fetch('/api/shares');
  if (!res.ok) { setStatus('请先完成授权', 'warning'); return; }
  allShares = await res.json();
  const filterWrap = document.getElementById('filter-wrap');
  if (!allShares.length) {
    applyEmptySharesView();
    return;
  }
  if (filterWrap) filterWrap.hidden = false;
  const keepCurrent = allShares.some(item => item.id === activeShareId);
  const nextShareId = keepCurrent ? activeShareId : allShares[0].id;
  await browse(nextShareId, keepCurrent ? activePath : '');
}

async function browse(id, path = '') {
  activeShareId = id;
  activePath = path;
  activeFilter = '';
  const filterInput = document.getElementById('file-filter');
  if (filterInput) filterInput.value = '';
  renderShareTabs();
  renderDirectoryBar();
  const res = await fetch(`/api/browse?share=${encodeURIComponent(id)}&path=${encodeURIComponent(path)}`);
  if (!res.ok) {
    // 若在轮询间隙该共享目录刚被移除，核对共享列表并优雅切换，不报冷冰冰的错误。
    const checkRes = await fetch('/api/shares').catch(() => null);
    if (checkRes && checkRes.ok) {
      const latest = await checkRes.json();
      if (!latest.some(item => item.id === id)) {
        allShares = latest;
        if (!allShares.length) {
          applyEmptySharesView();
          setStatus('当前浏览的共享目录已被移除', 'warning');
        } else {
          await browse(allShares[0].id, '');
          setStatus('当前浏览的共享目录已被移除，已切换至其他目录', 'warning');
        }
        return;
      }
    }
    setStatus('读取目录失败，请重试', 'error');
    return;
  }
  const data = await res.json();
  activeEntries = (data.entries || []).sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
  renderEntries();
}

function startBrowserDownload(url, fileName) {
  // 让浏览器原生处理保存和断点续传，避免大文件经过 Blob 占用双倍内存。
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || '';
  link.rel = 'noopener';
  link.click();
  trackBrowserDownload();
}

showCompatibilityHints();
bindPageActions();
setupDropzone();
refreshStatus();
