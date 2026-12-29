/**
 * BBI Cost Studio R&D — Application Controller
 */

import { buildPrintableHtml, downloadProductCardJpeg } from './card-exporter.js';
import { serializeAccessoriesCsv, serializePipesCsv, serializeWeavingCsv } from './csv-parser.js';
import { formatIDR, formatUSD, snapshotRates, WEAVING_LABOR_TYPES, WEAVING_MOTIFS } from './hpp-engine.js';
import { getEffectiveRoleMeta, DataStore, ROLE_META } from './storage.js';
import { SupabaseSync } from './supabase-sync.js';
import {
  esc,
  renderAppShell,
  renderAuditLogs,
  renderCostingModule,
  renderDashboard,
  renderLogin,
  renderMasterSettings,
  renderMaterialsManager,
  renderProjectDetail,
  renderProjectsList,
  renderTasksAndBugs,
} from './ui-renderers.js';

const SESSION_KEY = 'bbi_cost_studio_session_v1';
const THEME_KEY = 'bbi_ui_theme_v1';
const SIDEBAR_RAIL_KEY = 'bbi_sidebar_collapsed_v1';

const initialTheme = (() => {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
})();
const initialSidebarCollapsed = (() => {
  try {
    const saved = localStorage.getItem(SIDEBAR_RAIL_KEY);
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
})();
document.documentElement.dataset.theme = initialTheme;

const store = new DataStore();
const supaSync = new SupabaseSync();
let autoSyncTimer = null;
let localSaveTimer = null;
let realtimePullTimer = null;
let fallbackPollTimer = null;
let pendingRealtimeRender = false;
let autoSyncPending = false;

const state = {
  currentUser: null,
  adminUnlocked: false,
  route: 'dashboard',
  activeProjectId: null,
  projectViewStage: null,
  costingProjectId: null,
  projectSearch: '',
  projectStageFilter: 'all',
  dashboardStageFilter: 'all',
  activityChartTab: 'all',
  materialTab: 'accessories',
  materialSearch: '',
  auditSearch: '',
  auditActionFilter: 'all',
  userProfiles: [],
  supaSyncing: false,
  supaRealtimeConnected: false,
  showSupaSetup: false,
  mobileNavOpen: false,
  canInstallApp: false,
  theme: initialTheme,
  sidebarCollapsed: initialSidebarCollapsed,
  loginRoleTab: 'admin',
};

let deferredInstallPrompt = null;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  state.canInstallApp = true;
  if (state.currentUser) render();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  state.canInstallApp = false;
  if (state.currentUser) render();
  showToast('BBI Cost Studio berhasil diinstal!', 'success');
});

function updateSyncBadge() {
  const badge = document.getElementById('sync-status-badge');
  if (!badge) return;
  badge.className = 'badge badge-emerald';
  if (state.supaSyncing) {
    badge.innerHTML = '<span class="sync-dot syncing"></span>Menyinkronkan...';
  } else if (state.supaRealtimeConnected) {
    badge.innerHTML = '<span class="sync-dot live"></span>Realtime Aktif';
  } else {
    badge.innerHTML = '<span class="sync-dot"></span>Supabase Terhubung';
  }
}

function isUserTypingInForm() {
  const active = document.activeElement;
  if (!active) return false;
  if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return false;
  if (active.dataset?.action === 'filter-projects-search' || active.dataset?.action === 'search-material') return false;
  return Boolean(active.closest('#app'));
}

function scheduleAutoSync(projectOnly = null) {
  const cfg = store.db?.supabaseConfig;
  if (!supaSync.isReady(cfg) || !cfg?.autoSync) return;
  autoSyncPending = true;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(async () => {
    try {
      state.supaSyncing = true;
      updateSyncBadge();
      if (projectOnly) {
        await supaSync.pushProject(store, projectOnly);
      } else {
        await supaSync.pushAll(store);
      }
      autoSyncPending = false;
      state.supaSyncing = false;
      updateSyncBadge();
    } catch (err) {
      autoSyncPending = false;
      state.supaSyncing = false;
      updateSyncBadge();
      console.warn('Auto-sync Supabase gagal:', err.message);
    }
  }, 600);
}

async function pullRealtimeUpdate(showNotice = false) {
  const cfg = store.db?.supabaseConfig;
  if (!supaSync.isReady(cfg)) return;
  if (state.supaSyncing || autoSyncPending) return;
  try {
    state.supaSyncing = true;
    updateSyncBadge();
    const res = await supaSync.pullAll(store, { mergeLocalNewer: true });
    state.supaSyncing = false;
    updateSyncBadge();
    if (res.changed) {
      if (isUserTypingInForm()) {
        pendingRealtimeRender = true;
      } else {
        render();
      }
      if (showNotice) {
        showToast('Data tersinkronisasi realtime.', 'info');
      }
    }
  } catch (err) {
    state.supaSyncing = false;
    updateSyncBadge();
    console.warn('Realtime pull gagal:', err.message);
  }
}

function startRealtimeSync() {
  const cfg = store.db?.supabaseConfig;
  if (!supaSync.isReady(cfg)) {
    supaSync.disconnectRealtime();
    state.supaRealtimeConnected = false;
    updateSyncBadge();
    return;
  }

  supaSync.connectRealtime(cfg, {
    onStatus: (connected) => {
      state.supaRealtimeConnected = connected;
      updateSyncBadge();
    },
    onRemoteChange: () => {
      clearTimeout(realtimePullTimer);
      realtimePullTimer = setTimeout(() => {
        pullRealtimeUpdate(true);
      }, 250);
    },
  });

  if (!fallbackPollTimer) {
    fallbackPollTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && supaSync.isReady(store.db?.supabaseConfig)) {
        pullRealtimeUpdate(false);
      }
    }, 15000);
  }
}

function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

function setBBIStatus(statusText, subText) {
  const s = document.getElementById('bbi-loader-status');
  const sub = document.getElementById('bbi-loader-sub');
  if (s && statusText !== undefined) s.textContent = statusText;
  if (sub && subText !== undefined) sub.textContent = subText;
}

function showBBILoader(statusText = 'Sedang masuk...', subText = 'Memverifikasi akun BBI Anda') {
  const el = document.getElementById('bbi-signin-loader');
  if (!el) return;
  setBBIStatus(statusText, subText);
  el.setAttribute('aria-hidden', 'false');
  el.classList.add('is-visible');
}

function hideBBILoader() {
  const el = document.getElementById('bbi-signin-loader');
  if (!el) return;
  el.classList.remove('is-visible');
  el.setAttribute('aria-hidden', 'true');
}

function closeModal() {
  document.getElementById('modal-root').innerHTML = '';
}

function openModal(title, bodyHtml, footHtml = '') {
  document.getElementById('modal-root').innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-box" role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3>${esc(title)}</h3>
          <button type="button" class="btn btn-sm" data-action="close-modal">&times;</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
      </div>
    </div>
  `;
}

function getPageMeta(route) {
  switch (route) {
    case 'dashboard':
      return { title: 'Dashboard Terpusat', subtitle: 'Ringkasan Kartu Approved, Proyek R&D Pending, dan kebutuhan material.' };
    case 'projects':
      return { title: 'Proyek R&D & BOM Builder', subtitle: 'Alur 5 tahap pengembangan produk & pengisian komponen material.' };
    case 'project_detail':
      return { title: 'Lembar Kerja Proyek & BOM', subtitle: 'Pengisian spesifikasi teknis, susut, gambar referensi & approval.' };
    case 'costing':
      return { title: 'Kalkulasi Costing & HPP', subtitle: 'Rincian 7 komponen HPP, Beban Produksi & konversi Kurs USD.' };
    case 'materials':
      return { title: 'Master Data Material (3 CSV Terpisah)', subtitle: 'Aksesoris, Pipa Alu/Iron/SS, dan Profil Synthetic Rattan / Rope.' };
    case 'tasks':
      return { title: 'Task Management & Pelaporan Bug', subtitle: 'Koordinasi tugas desain/revisi dan pelaporan kendala internal.' };
    case 'settings':
      return { title: 'Master Tarif Standar & Database', subtitle: 'Tarif maju (Forward-Only), tier packing/overhead & integrasi Supabase.' };
    case 'audit':
      return { title: 'Audit Log Sistem', subtitle: 'Jejak perubahan tarif, import CSV, dan persetujuan proyek.' };
    default:
      return { title: 'BBI Cost Studio R&D', subtitle: '' };
  }
}

function enforceRouteAccess() {
  if (!state.currentUser) return;
  const role = state.currentUser.role;
  if (role === 'sales_guest' && !['dashboard', 'project_detail'].includes(state.route)) {
    state.route = 'dashboard';
  }
  if (role === 'rnd' && !['dashboard', 'projects', 'project_detail'].includes(state.route)) {
    state.route = 'dashboard';
  }
  if (role === 'costing' && !['dashboard', 'projects', 'project_detail', 'costing'].includes(state.route)) {
    state.route = 'dashboard';
  }
}

let lastActivitySig = '';
let lastActivityAt = 0;

/**
 * Records non-admin project creation and material changes into the Admin's
 * "Tugas & Lapor Bug" feed (and audit log), then immediately syncs the task
 * to Supabase so Admin sees every activity in realtime.
 */
function recordNonAdminActivity(proj, title, description) {
  const user = state.currentUser;
  if (!user || user.role === 'admin') return;
  const sig = `${user.id || user.email}|${proj?.id || ''}|${title}|${description}`;
  const now = Date.now();
  if (sig === lastActivitySig && now - lastActivityAt < 1800) return;
  lastActivitySig = sig;
  lastActivityAt = now;

  const roleLabel = ROLE_META[user.role]?.label || user.role;
  const newTask = {
    id: `task_act_${now}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: proj?.id || '',
    title: `[Aktivitas ${roleLabel}] ${title}`,
    description: `${description} (Oleh: ${user.name})`,
    priority: 'medium',
    deadline: new Date().toISOString().slice(0, 10),
    status: 'open',
    requestImageUrl: '',
    redesignImageUrl: '',
    createdBy: user.name,
    createdAt: new Date().toISOString(),
  };
  store.db.tasks.unshift(newTask);
  store.logAudit(user, 'USER_ACTIVITY', 'project', proj?.sku || '', `${title} — ${description}`);
  if (supaSync.isReady(store.db?.supabaseConfig)) {
    supaSync.pushSingleTask(store.db.supabaseConfig, newTask).catch((err) => {
      console.warn('Gagal kirim aktivitas non-admin ke Supabase:', err.message);
    });
  }
}

function render() {
  const app = document.getElementById('app');
  if (!state.currentUser) {
    app.innerHTML = renderLogin(state, store.serverAvailable);
    return;
  }

  enforceRouteAccess();
  let bodyHtml = '';
  switch (state.route) {
    case 'dashboard':
      bodyHtml = renderDashboard(state, store);
      break;
    case 'projects':
      bodyHtml = renderProjectsList(state, store);
      break;
    case 'project_detail':
      bodyHtml = renderProjectDetail(state, store);
      break;
    case 'costing':
      bodyHtml = renderCostingModule(state, store);
      break;
    case 'materials':
      bodyHtml = renderMaterialsManager(state, store);
      break;
    case 'tasks':
      bodyHtml = renderTasksAndBugs(state, store);
      break;
    case 'settings':
      bodyHtml = renderMasterSettings(state, store);
      break;
    case 'audit':
      bodyHtml = renderAuditLogs(store, state);
      break;
    default:
      bodyHtml = renderDashboard(state, store);
  }

  app.innerHTML = renderAppShell(state, store, bodyHtml, getPageMeta(state.route));
  runPostRenderEffects();
}

const prevKpiValues = new Map();
let lastRenderedRoute = null;
let lastKpiRouteAnimTime = 0;

function animateKpiCounters() {
  const els = document.querySelectorAll('[data-kpi-count]');
  const nowTs = Date.now();
  const routeChanged = lastRenderedRoute !== state.route || (nowTs - lastKpiRouteAnimTime < 800 && prevKpiValues.size === 0);
  if (lastRenderedRoute !== state.route) {
    lastKpiRouteAnimTime = nowTs;
  }
  lastRenderedRoute = state.route;
  if (!els.length) return;

  const formatVal = (val, fmt) => (
    fmt === 'usd'
      ? formatUSD(val)
      : fmt === 'idr'
        ? formatIDR(val)
        : String(Math.round(val))
  );

  els.forEach((el) => {
    const key = el.dataset.kpiKey || '';
    const target = Number(el.dataset.kpiTarget) || 0;
    const fmt = el.dataset.kpiFormat || 'int';
    const startVal = routeChanged ? 0 : (prevKpiValues.has(key) ? prevKpiValues.get(key) : 0);
    prevKpiValues.set(key, target);

    if (Math.abs(target - startVal) < 0.001) {
      el.textContent = formatVal(target, fmt);
      return;
    }

    const duration = 680;
    const startTime = performance.now();
    el.classList.add('is-counting');

    const step = (now) => {
      if (!document.body.contains(el)) return;
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 4); // easeOutQuart
      const current = startVal + (target - startVal) * eased;
      el.textContent = formatVal(current, fmt);
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = formatVal(target, fmt);
        el.classList.remove('is-counting');
      }
    };
    requestAnimationFrame(step);
  });
}

function runPostRenderEffects() {
  animateKpiCounters();
}

function getActiveProject() {
  return store.db.projects.find((p) => p.id === state.activeProjectId);
}

// ---------------------------------------------------------------------------
// Modal Builders
// ---------------------------------------------------------------------------
function showNewProjectModal() {
  openModal(
    'Buat Kartu Proyek R&D Baru',
    `
      <form id="new-project-form">
        <div class="form-grid" style="margin-bottom:12px;">
          <div class="field">
            <label>SKU Produk *</label>
            <input name="sku" class="input" required placeholder="Contoh: CCH-088" />
          </div>
          <div class="field">
            <label>Nama Produk *</label>
            <input name="productName" class="input" required placeholder="Contoh: Nusa Dining Chair" />
          </div>
          <div class="field">
            <label>Kategori Material Utama *</label>
            <select name="category" class="select">
              <option value="Synthetic Rattan">Synthetic Rattan</option>
              <option value="Rope">Rope</option>
              <option value="Wooden">Wooden</option>
            </select>
          </div>
        </div>
        <div class="form-grid" style="margin-bottom:12px;">
          <div class="field"><label>Panjang L (cm)</label><input type="number" name="dimL" class="input" value="60" required /></div>
          <div class="field"><label>Lebar W (cm)</label><input type="number" name="dimW" class="input" value="58" required /></div>
          <div class="field"><label>Tinggi H (cm)</label><input type="number" name="dimH" class="input" value="82" required /></div>
        </div>
        <div class="grid-2" style="margin-bottom:12px;">
          <div class="field">
            <label>Upload Foto Referensi (.jpeg/.jpg/.png)</label>
            <input type="file" name="refFile" accept="image/*" class="input" />
          </div>
          <div class="field">
            <label>Upload Foto Re-Design (.jpg/.png)</label>
            <input type="file" name="redesignFile" accept="image/*" class="input" />
          </div>
        </div>
        <div class="field">
          <label>Catatan Awal Konsep</label>
          <textarea name="notes" class="textarea" placeholder="Target konstruksi, ergonomi, atau referensi buyer..."></textarea>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn" data-action="close-modal">Batal</button>
          <button type="submit" class="btn btn-primary">Buat &amp; Buka Lembar BOM &rarr;</button>
        </div>
      </form>
    `
  );
}

function showAddMaterialModal(tab) {
  let fieldsHtml = '';
  if (tab === 'accessories') {
    fieldsHtml = `
      <div class="form-grid">
        <div class="field"><label>Kode Item *</label><input name="code" class="input" required /></div>
        <div class="field"><label>Deskripsi Aksesoris *</label><input name="description" class="input" required /></div>
        <div class="field"><label>Satuan</label><input name="unit" class="input" value="Pcs" required /></div>
        <div class="field"><label>Harga / Pcs (IDR)</label><input type="number" name="price" class="input" value="0" required /></div>
      </div>
    `;
  } else if (tab === 'pipes') {
    fieldsHtml = `
      <div class="form-grid">
        <div class="field">
          <label>Kelompok Logam</label>
          <select name="metalGroup" class="select">
            <option value="Aluminium">Aluminium</option>
            <option value="Iron / SS">Iron / SS</option>
          </select>
        </div>
        <div class="field"><label>Kategori Profil (Section) *</label><input name="section" class="input" placeholder="Misal: Aluminium Tube / Hollow SHS" required /></div>
        <div class="field"><label>Kode Pipa *</label><input name="code" class="input" required /></div>
        <div class="field"><label>Deskripsi Dimensi *</label><input name="description" class="input" required /></div>
        <div class="field"><label>Kg / Batang (600cm, kosongkan jika Iron)</label><input type="number" step="0.01" name="kgPerBatang" class="input" placeholder="1.34" /></div>
        <div class="field"><label>Satuan</label><input name="unit" class="input" value="Kg/Btg" /></div>
      </div>
    `;
  } else {
    fieldsHtml = `
      <div class="form-grid">
        <div class="field">
          <label>Kategori</label>
          <select name="category" class="select">
            <option value="SYNTHETIC RATTAN">SYNTHETIC RATTAN</option>
            <option value="ROPE">ROPE</option>
            <option value="SHOCK">SHOCK</option>
          </select>
        </div>
        <div class="field"><label>Nama Profil *</label><input name="name" class="input" required placeholder="Contoh: Synthetic Rattan 8 mm" /></div>
        <div class="field"><label>Harga / Kg (IDR)</label><input type="number" name="price" class="input" value="96000" required /></div>
      </div>
    `;
  }

  openModal(
    `Tambah Item Master (${tab})`,
    `
      <form id="add-material-form" data-tab="${esc(tab)}">
        ${fieldsHtml}
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn" data-action="close-modal">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan ke CSV</button>
        </div>
      </form>
    `
  );
}

function showEditMaterialModal(tab, itemId) {
  const item = store.materials[tab]?.find((m) => m.id === itemId);
  if (!item) return;

  let fieldsHtml = '';
  if (tab === 'accessories') {
    fieldsHtml = `
      <div class="form-grid">
        <div class="field"><label>Kode Item *</label><input name="code" class="input" value="${esc(item.code)}" required /></div>
        <div class="field"><label>Deskripsi Aksesoris *</label><input name="description" class="input" value="${esc(item.description)}" required /></div>
        <div class="field"><label>Satuan</label><input name="unit" class="input" value="${esc(item.unit || 'Pcs')}" required /></div>
        <div class="field"><label>Harga / Pcs (IDR)</label><input type="number" name="price" class="input" value="${item.price || 0}" required /></div>
      </div>
    `;
  } else if (tab === 'pipes') {
    fieldsHtml = `
      <div class="form-grid">
        <div class="field">
          <label>Kelompok Logam</label>
          <select name="metalGroup" class="select">
            <option value="Aluminium" ${item.metalGroup === 'Aluminium' ? 'selected' : ''}>Aluminium</option>
            <option value="Iron / SS" ${item.metalGroup !== 'Aluminium' ? 'selected' : ''}>Iron / SS</option>
          </select>
        </div>
        <div class="field"><label>Kategori Profil (Section) *</label><input name="section" class="input" value="${esc(item.section)}" required /></div>
        <div class="field"><label>Kode Pipa *</label><input name="code" class="input" value="${esc(item.code)}" required /></div>
        <div class="field"><label>Deskripsi Dimensi *</label><input name="description" class="input" value="${esc(item.description)}" required /></div>
        <div class="field"><label>Kg / Batang (600cm)</label><input type="number" step="0.01" name="kgPerBatang" class="input" value="${item.kgPerBatang ?? ''}" placeholder="Kosongkan jika manual" /></div>
        <div class="field"><label>Satuan</label><input name="unit" class="input" value="${esc(item.unit || 'Kg/Btg')}" /></div>
      </div>
    `;
  } else {
    fieldsHtml = `
      <div class="form-grid">
        <div class="field">
          <label>Kategori</label>
          <select name="category" class="select">
            <option value="SYNTHETIC RATTAN" ${item.category === 'SYNTHETIC RATTAN' ? 'selected' : ''}>SYNTHETIC RATTAN</option>
            <option value="ROPE" ${item.category === 'ROPE' ? 'selected' : ''}>ROPE</option>
            <option value="SHOCK" ${item.category === 'SHOCK' ? 'selected' : ''}>SHOCK</option>
          </select>
        </div>
        <div class="field"><label>Nama Profil *</label><input name="name" class="input" value="${esc(item.name)}" required /></div>
        <div class="field"><label>Harga / Kg (IDR)</label><input type="number" name="price" class="input" value="${item.price || 0}" required /></div>
      </div>
    `;
  }

  openModal(
    `Edit Item Master (${tab})`,
    `
      <form id="edit-material-form" data-tab="${esc(tab)}" data-id="${esc(item.id)}">
        ${fieldsHtml}
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn" data-action="close-modal">Batal</button>
          <button type="submit" class="btn btn-primary">Update ke CSV</button>
        </div>
      </form>
    `
  );
}

// ---------------------------------------------------------------------------
// Searchable Type-Ahead Combobox Portal (Pipe & Accessory Pickers)
// ---------------------------------------------------------------------------
let activeCombo = null; // { inputEl, type, idx, matches, activeIdx }

function closeComboDropdown() {
  const existing = document.getElementById('combo-dropdown-portal');
  if (existing) existing.remove();
  activeCombo = null;
}

function getComboMatches(type, query) {
  const q = String(query || '').trim().toLowerCase();
  const canSeePrices = ROLE_META[state.currentUser?.role]?.canSeePrices;

  if (type === 'pipe') {
    const scored = store.materials.pipes.map((mp) => {
      const code = (mp.code || '').toLowerCase();
      const desc = (mp.description || '').toLowerCase();
      const sec = (mp.section || '').toLowerCase();
      const grp = (mp.metalGroup || '').toLowerCase();
      let score = 99;
      if (!q) score = 10;
      else if (code.startsWith(q)) score = 0;
      else if (code.includes(q)) score = 1;
      else if (desc.includes(q)) score = 2;
      else if (sec.includes(q) || grp.includes(q)) score = 3;
      else return null;
      return {
        score,
        id: mp.id,
        title: `${mp.code || '(Tanpa Kode)'} — ${mp.description}`,
        subtitle: `${mp.metalGroup} • ${mp.section} • ${mp.kgPerBatang ? `${mp.kgPerBatang} kg/btg` : 'Berat input manual'}`,
        item: mp,
      };
    }).filter(Boolean);
    scored.sort((a, b) => a.score - b.score);
    return scored.slice(0, 40);
  }

  // Accessories
  const customOpt = {
    score: -1,
    id: 'custom',
    title: 'CUSTOM — Input Aksesoris Manual',
    subtitle: 'Isi deskripsi dan harga satuan secara manual',
    item: null,
  };
  const scored = store.materials.accessories.map((ma) => {
    const code = (ma.code || '').toLowerCase();
    const desc = (ma.description || '').toLowerCase();
    let score = 99;
    if (!q) score = 10;
    else if (code.startsWith(q)) score = 0;
    else if (code.includes(q)) score = 1;
    else if (desc.includes(q)) score = 2;
    else return null;
    return {
      score,
      id: ma.id,
      title: `${ma.code} — ${ma.description}`,
      subtitle: canSeePrices ? `Satuan: ${ma.unit} • Rp ${(ma.price || 0).toLocaleString('id-ID')}` : `Satuan: ${ma.unit}`,
      item: ma,
    };
  }).filter(Boolean);
  scored.sort((a, b) => a.score - b.score);
  return [customOpt, ...scored.slice(0, 40)];
}

async function applyComboSelection(type, idx, match) {
  const proj = getActiveProject();
  if (!proj) return;
  if (type === 'pipe') {
    const item = proj.bom.frames[idx];
    if (!item || !match.item) return;
    const prevName = item.code || item.description || '(kosong)';
    item.materialId = match.item.id;
    item.code = match.item.code;
    item.description = match.item.description;
    item.metalGroup = match.item.metalGroup;
    item.kgPerBatang = match.item.kgPerBatang;
    recordNonAdminActivity(proj, `Ganti Pipa (${proj.sku})`, `Mengganti pipa dari "${prevName}" ke "${match.item.code} — ${match.item.description}".`);
  } else if (type === 'acc') {
    const item = proj.bom.accessories[idx];
    if (!item) return;
    const prevName = item.code || item.description || '(kosong)';
    if (match.id === 'custom') {
      item.materialId = 'custom';
      item.code = 'CUSTOM';
      recordNonAdminActivity(proj, `Ganti Aksesoris (${proj.sku})`, `Mengganti aksesoris dari "${prevName}" ke CUSTOM.`);
    } else if (match.item) {
      item.materialId = match.item.id;
      item.code = match.item.code;
      item.description = match.item.description;
      item.unit = match.item.unit;
      item.unitPrice = match.item.price;
      recordNonAdminActivity(proj, `Ganti Aksesoris (${proj.sku})`, `Mengganti aksesoris dari "${prevName}" ke "${match.item.code} — ${match.item.description}".`);
    }
  }
  proj.updatedAt = new Date().toISOString();
  closeComboDropdown();
  await store.saveDb();
  render();
}

function renderComboDropdown(inputEl, query = '') {
  const type = inputEl.dataset.comboType;
  const idx = Number(inputEl.dataset.comboIdx);
  const matches = getComboMatches(type, query);
  const rect = inputEl.getBoundingClientRect();

  let portal = document.getElementById('combo-dropdown-portal');
  if (!portal) {
    portal = document.createElement('div');
    portal.id = 'combo-dropdown-portal';
    portal.className = 'combo-dropdown';
    document.body.appendChild(portal);
  }

  portal.style.left = `${Math.max(8, rect.left)}px`;
  portal.style.top = `${rect.bottom + 4}px`;
  portal.style.width = `${Math.max(320, rect.width)}px`;

  activeCombo = { inputEl, type, idx, matches, activeIdx: 0 };

  if (!matches.length) {
    portal.innerHTML = `<div style="padding:10px;font-size:12.5px;color:var(--muted);">Tidak ada kode/nama yang cocok.</div>`;
    return;
  }

  portal.innerHTML = matches.map((m, i) => `
    <button type="button" class="combo-option ${i === 0 ? 'active' : ''}" data-combo-pick="${i}">
      <strong>${esc(m.title)}</strong>
      <small>${esc(m.subtitle)}</small>
    </button>
  `).join('');
}

function showNewTaskModal() {
  openModal(
    'Buat Tugas R&D / Costing Baru',
    `
      <form id="new-task-form">
        <div class="form-grid" style="margin-bottom:12px;">
          <div class="field">
            <label>Judul Tugas *</label>
            <input name="title" class="input" required placeholder="Contoh: Revisi sudut sandaran CCH-072" />
          </div>
          <div class="field">
            <label>Terkait Proyek</label>
            <select name="projectId" class="select">
              <option value="">-- Umum / Non-Proyek --</option>
              ${store.db.projects.map((p) => `<option value="${esc(p.id)}">${esc(p.sku)} — ${esc(p.productName)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Prioritas</label>
            <select name="priority" class="select">
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div class="field">
            <label>Deadline</label>
            <input type="date" name="deadline" class="input" />
          </div>
        </div>
        <div class="grid-2" style="margin-bottom:12px;">
          <div class="field"><label>Gambar Permintaan</label><input type="file" name="requestFile" accept="image/*" class="input" /></div>
          <div class="field"><label>Gambar Hasil Re-Design</label><input type="file" name="redesignFile" accept="image/*" class="input" /></div>
        </div>
        <div class="field">
          <label>Deskripsi Tugas</label>
          <textarea name="description" class="textarea" required></textarea>
        </div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn" data-action="close-modal">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Tugas</button>
        </div>
      </form>
    `
  );
}

function applyFieldToProject(proj, el) {
  if (!proj || !el || !el.dataset) return false;
  if (!proj.bom || typeof proj.bom !== 'object') proj.bom = {};

  if (el.dataset.projField) {
    const f = el.dataset.projField;
    proj[f] = ['dimL', 'dimW', 'dimH'].includes(f) ? Number(el.value) || 0 : el.value;
    return true;
  }
  if (el.dataset.bomFrameMeta) {
    const field = el.dataset.bomFrameMeta;
    proj.bom[field] = field === 'tyrusQty' ? Math.max(0, Number(el.value) || 0) : el.value;
    return true;
  }
  if (el.dataset.bomFrame !== undefined) {
    const idx = Number(el.dataset.bomFrame);
    const item = proj.bom.frames?.[idx];
    if (item) item[el.dataset.field] = Number(el.value) || 0;
    return true;
  }
  if (el.dataset.bomWeavmat !== undefined) {
    const idx = Number(el.dataset.bomWeavmat);
    const item = proj.bom.weavingMaterials?.[idx];
    const field = el.dataset.field;
    if (item) {
      if (field === 'materialId') {
        const master = store.materials.weaving.find((w) => w.id === el.value);
        const prevName = item.name || '(kosong)';
        item.materialId = el.value;
        if (master) {
          item.category = master.category;
          item.name = master.name;
          item.unitPrice = master.price;
          recordNonAdminActivity(proj, `Ganti Material Anyaman (${proj.sku})`, `Mengganti anyaman dari "${prevName}" ke "${master.name}".`);
        }
      } else {
        item[field] = Number(el.value) || 0;
      }
    }
    return true;
  }
  if (el.dataset.bomWeavlabor !== undefined) {
    const idx = Number(el.dataset.bomWeavlabor);
    const item = proj.bom.weavingLabors?.[idx];
    const field = el.dataset.field;
    if (item) {
      item[field] = ['qty', 'manualTariff'].includes(field) ? Number(el.value) || 0 : el.value;
    }
    return true;
  }
  if (el.dataset.bomAcc !== undefined) {
    const idx = Number(el.dataset.bomAcc);
    const item = proj.bom.accessories?.[idx];
    const field = el.dataset.field;
    if (item) {
      if (field === 'materialId') {
        item.materialId = el.value;
        if (el.value !== 'custom') {
          const master = store.materials.accessories.find((a) => a.id === el.value);
          if (master) {
            item.code = master.code;
            item.description = master.description;
            item.unit = master.unit;
            item.unitPrice = master.price;
          }
        } else {
          item.code = 'CUSTOM';
        }
      } else if (field === 'description') {
        item.description = el.value;
      } else {
        item[field] = Number(el.value) || 0;
      }
    }
    return true;
  }
  if (el.dataset.bomCoating) {
    const f = el.dataset.bomCoating;
    if (!proj.bom.coating) proj.bom.coating = { type: 'std_full_weaving', manualCost: 0, useGrossWeight: true };
    proj.bom.coating[f] = f === 'manualCost' ? Number(el.value) || 0 : el.value;
    return true;
  }
  if (el.dataset.bomPacking) {
    if (!proj.bom.packing) proj.bom.packing = { tierId: 'kursi', customCost: 0 };
    proj.bom.packing.tierId = el.value;
    return true;
  }
  if (el.dataset.bomTeak !== undefined) {
    const idx = Number(el.dataset.bomTeak);
    const item = proj.bom.teakItems?.[idx];
    const field = el.dataset.field;
    if (item) {
      item[field] = ['qty', 'woodMaterialCost', 'laborCost', 'finishingMaterialCost'].includes(field)
        ? Number(el.value) || 0
        : el.value;
    }
    return true;
  }
  if (el.dataset.qcCheck) {
    if (!proj.bom.qcChecklist) proj.bom.qcChecklist = {};
    proj.bom.qcChecklist[el.dataset.qcCheck] = Boolean(el.checked);
    return true;
  }
  if (el.dataset.qcNotes) {
    proj.bom.qcNotes = el.value;
    return true;
  }
  if (el.dataset.costingField) {
    if (!proj.costing) proj.costing = {};
    proj.costing[el.dataset.costingField] = Number(el.value) || 0;
    return true;
  }
  return false;
}

function flushActiveProjectInputs() {
  const proj = getActiveProject();
  if (!proj) return null;
  const app = document.getElementById('app');
  if (!app) return proj;
  const fields = app.querySelectorAll(
    '[data-proj-field], [data-bom-frame-meta], [data-bom-frame], [data-bom-weavmat], [data-bom-weavlabor], [data-bom-acc], [data-bom-coating], [data-bom-packing], [data-bom-teak], [data-qc-check], [data-qc-notes], [data-costing-field]'
  );
  fields.forEach((el) => {
    if (el.dataset.costingId && el.dataset.costingId !== proj.id) return;
    applyFieldToProject(proj, el);
  });
  return proj;
}

async function saveProjectAndSyncNow(proj, auditAction = null, auditMsg = null, options = {}) {
  if (!proj) return { synced: false };
  proj.sku = String(proj.sku || '').trim() || `SKU-${Date.now().toString().slice(-5)}`;
  proj.updatedAt = new Date().toISOString();
  if (auditAction) {
    store.logAudit(state.currentUser, auditAction, 'project', proj.sku, auditMsg || '');
  }
  clearTimeout(localSaveTimer);
  clearTimeout(autoSyncTimer);
  await store.saveDb({ skipSync: true });

  const cfg = store.db?.supabaseConfig;
  if (!supaSync.isReady(cfg)) return { synced: false };

  const runRemotePush = async () => {
    try {
      state.supaSyncing = true;
      updateSyncBadge();
      await supaSync.pushProject(store, proj);
      state.supaSyncing = false;
      updateSyncBadge();
      return { synced: true };
    } catch (err) {
      state.supaSyncing = false;
      updateSyncBadge();
      console.warn('Sync Supabase saat simpan gagal:', err.message);
      return { synced: false, error: err.message };
    }
  };

  if (options.background) {
    runRemotePush();
    return { synced: true, background: true };
  }
  return await runRemotePush();
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------
function bindEvents() {
  const app = document.getElementById('app');

  app.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'select-login-role') {
      const nextRole = btn.dataset.role;
      if (['admin', 'costing', 'rnd', 'sales_guest'].includes(nextRole)) {
        const emailVal = document.getElementById('login-email')?.value || '';
        state.loginRoleTab = nextRole;
        render();
        const emailEl = document.getElementById('login-email');
        if (emailEl) {
          emailEl.value = emailVal;
          emailEl.focus();
        }
      }
      return;
    }

    if (action === 'logout') {
      if (state.currentUser) {
        store.logAudit(state.currentUser, 'LOGOUT', 'auth', state.currentUser.email, 'Keluar dari aplikasi.');
        await store.saveDb({ skipSync: true }).catch(() => {});
      }
      await supaSync.signOut(store.db.supabaseConfig);
      supaSync.disconnectRealtime();
      if (fallbackPollTimer) {
        clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
      state.supaRealtimeConnected = false;
      state.currentUser = null;
      state.adminUnlocked = false;
      state.userProfiles = [];
      state.activeProjectId = null;
      state.projectViewStage = null;
      localStorage.removeItem(SESSION_KEY);
      render();
      showToast('Anda telah keluar.', 'info');
      return;
    }

    if (action === 'refresh-user-profiles') {
      if (state.currentUser?.role !== 'admin') return;
      try {
        state.userProfiles = await supaSync.listProfiles(store.db.supabaseConfig);
        render();
        showToast(`Daftar pengguna dimuat (${state.userProfiles.length} akun).`, 'success');
      } catch (err) {
        showToast(`Gagal memuat pengguna: ${err.message}`, 'error');
      }
      return;
    }

    if (action === 'save-user-role') {
      if (state.currentUser?.role !== 'admin') return;
      const userId = btn.dataset.userId;
      const sel = app.querySelector(`[data-user-role-select="${CSS.escape(userId)}"]`);
      const newRole = sel?.value;
      if (!userId || !newRole) return;
      try {
        await supaSync.updateUserRole(store.db.supabaseConfig, userId, newRole);
        const target = (state.userProfiles || []).find((u) => u.id === userId);
        if (target) target.role = newRole;
        store.logAudit(state.currentUser, 'CHANGE_USER_ROLE', 'users_profile', target?.email || userId, `Peran diubah menjadi ${newRole}.`);
        await store.saveDb();
        render();
        showToast(`Peran pengguna diperbarui ke ${ROLE_META[newRole]?.label || newRole}.`, 'success');
      } catch (err) {
        showToast(`Gagal mengubah peran: ${err.message}`, 'error');
      }
      return;
    }

    if (action === 'toggle-mobile-nav') {
      state.mobileNavOpen = !state.mobileNavOpen;
      render();
      return;
    }

    if (action === 'close-mobile-nav') {
      state.mobileNavOpen = false;
      render();
      return;
    }

    if (action === 'toggle-theme') {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = state.theme;
      try { localStorage.setItem(THEME_KEY, state.theme); } catch {}
      render();
      return;
    }

    if (action === 'toggle-sidebar-rail') {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      try { localStorage.setItem(SIDEBAR_RAIL_KEY, state.sidebarCollapsed ? '1' : '0'); } catch {}
      const shell = app.querySelector('.app-shell');
      if (shell) {
        shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
        btn.setAttribute('aria-expanded', state.sidebarCollapsed ? 'false' : 'true');
        const label = state.sidebarCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar (Rail)';
        btn.setAttribute('title', label);
        btn.setAttribute('aria-label', label);
      } else {
        render();
      }
      return;
    }

    if (action === 'toggle-export-menu') {
      const dd = btn.closest('.export-dropdown');
      if (!dd) return;
      const isOpen = dd.classList.toggle('open');
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      return;
    }

    if (action === 'set-activity-tab') {
      state.activityChartTab = btn.dataset.tab || 'all';
      render();
      return;
    }

    if (action === 'kpi-open') {
      const target = btn.dataset.kpiTargetView || '';
      if (target === 'costing' && (state.currentUser?.role === 'admin' || state.currentUser?.role === 'costing')) {
        state.route = 'costing';
        render();
        return;
      }
      if (target === 'projects' || target === 'rnd_active' || target === 'rnd_approved') {
        if (state.currentUser?.role === 'sales_guest') {
          document.querySelector('.bento-lane-approved')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        state.route = 'projects';
        state.projectStageFilter = 'all';
        render();
        return;
      }
      if (target === 'rnd_tasks') {
        if (state.currentUser?.role === 'admin') {
          state.route = 'tasks';
          render();
          return;
        }
        const openTasks = (store.db.tasks || []).filter((t) => t.status !== 'done');
        openModal(
          `Tugas R&D Terbuka (${openTasks.length})`,
          openTasks.length
            ? `
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Judul Tugas</th><th>Prioritas</th><th>Status</th><th>Keterangan</th></tr></thead>
                  <tbody>
                    ${openTasks.map((t) => `
                      <tr>
                        <td><strong>${esc(t.title || '-')}</strong></td>
                        <td><span class="badge badge-amber">${esc(t.priority || 'normal')}</span></td>
                        <td><span class="badge badge-blue">${esc(t.status || 'open')}</span></td>
                        <td>${esc(t.description || '-')}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `
            : `<p style="color:var(--muted);margin:0;">Tidak ada tugas R&amp;D yang terbuka saat ini.</p>`,
          `<button type="button" class="btn btn-primary" data-action="close-modal">Tutup</button>`
        );
        return;
      }
      if (target === 'rnd_materials') {
        if (state.currentUser?.role === 'admin') {
          state.route = 'materials';
          render();
          return;
        }
        const acc = store.materials.accessories || [];
        const pipes = store.materials.pipes || [];
        const weave = store.materials.weaving || [];
        openModal(
          `Master Material CSV (Mode R&D — Tanpa Harga)`,
          `
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:14px;">
              <div class="bento-cell"><small>Aksesoris</small><strong class="num">${acc.length} item</strong></div>
              <div class="bento-cell"><small>Pipa Alu/Iron/SS</small><strong class="num">${pipes.length} item</strong></div>
              <div class="bento-cell"><small>Synthetic / Rope</small><strong class="num">${weave.length} item</strong></div>
            </div>
            <div class="table-wrap" style="max-height:360px;overflow:auto;">
              <table class="data-table">
                <thead><tr><th>Kategori</th><th>Kode</th><th>Nama / Spesifikasi</th><th>Satuan</th></tr></thead>
                <tbody>
                  ${pipes.slice(0, 25).map((m) => `<tr><td>Pipa</td><td><code>${esc(m.code || '-')}</code></td><td>${esc(m.name || m.description || '-')}</td><td>Batang (600cm)</td></tr>`).join('')}
                  ${weave.slice(0, 25).map((m) => `<tr><td>Anyaman</td><td><code>${esc(m.code || '-')}</code></td><td>${esc(m.name || '-')}</td><td>Kg</td></tr>`).join('')}
                  ${acc.slice(0, 25).map((m) => `<tr><td>Aksesoris</td><td><code>${esc(m.code || '-')}</code></td><td>${esc(m.name || m.description || '-')}</td><td>${esc(m.unit || 'Pcs')}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
          `,
          `<button type="button" class="btn btn-primary" data-action="close-modal">Tutup</button>`
        );
        return;
      }
      return;
    }

    if (action === 'filter-dashboard-stage-chip') {
      state.dashboardStageFilter = btn.dataset.stage || 'all';
      render();
      return;
    }

    if (action === 'filter-projects-stage-chip') {
      state.projectStageFilter = btn.dataset.stage || 'all';
      render();
      return;
    }

    if (action === 'filter-audit-action-chip') {
      state.auditActionFilter = btn.dataset.filterAction || 'all';
      render();
      return;
    }

    if (action === 'install-pwa') {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        deferredInstallPrompt = null;
        state.canInstallApp = false;
        render();
      }
      return;
    }

    if (action === 'nav') {
      if (state.route === 'project_detail') {
        const activeProj = flushActiveProjectInputs();
        if (activeProj) {
          saveProjectAndSyncNow(activeProj, null, null, { background: true });
        }
      }
      state.route = btn.dataset.route;
      state.mobileNavOpen = false;
      render();
      return;
    }

    if (action === 'open-project') {
      if (state.route === 'project_detail') {
        const activeProj = flushActiveProjectInputs();
        if (activeProj) {
          saveProjectAndSyncNow(activeProj, null, null, { background: true });
        }
      }
      state.activeProjectId = btn.dataset.id;
      state.projectViewStage = null;
      state.route = 'project_detail';
      render();
      return;
    }

    if (action === 'delete-project') {
      if (state.currentUser.role !== 'admin') return;
      const proj = store.db.projects.find((p) => p.id === btn.dataset.id);
      if (!proj) return;
      const ok = window.confirm(`Hapus proyek "${proj.sku} — ${proj.productName}"? Tindakan ini tidak dapat dibatalkan.`);
      if (!ok) return;

      clearTimeout(autoSyncTimer);
      clearTimeout(localSaveTimer);
      store.db.projects = store.db.projects.filter((p) => p.id !== proj.id);
      if (!Array.isArray(store.db.pendingDeletes)) store.db.pendingDeletes = [];
      if (!store.db.pendingDeletes.includes(proj.id)) {
        store.db.pendingDeletes.push(proj.id);
      }
      if (state.activeProjectId === proj.id) {
        state.activeProjectId = null;
        state.projectViewStage = null;
        state.route = 'projects';
      }
      if (state.costingProjectId === proj.id) {
        state.costingProjectId = store.db.projects[0]?.id || null;
      }
      store.logAudit(state.currentUser, 'DELETE_PROJECT', 'project', proj.sku, `Menghapus kartu proyek ${proj.productName}`);
      await store.saveDb({ skipSync: true });

      if (supaSync.isReady(store.db.supabaseConfig)) {
        try {
          state.supaSyncing = true;
          updateSyncBadge();
          await supaSync.deleteProject(store.db.supabaseConfig, proj.id);
          store.db.pendingDeletes = store.db.pendingDeletes.filter((id) => id !== proj.id);
          await store.saveDb({ skipSync: true });
          state.supaSyncing = false;
          updateSyncBadge();
        } catch (err) {
          state.supaSyncing = false;
          updateSyncBadge();
          console.warn('Hapus proyek di Supabase gagal:', err.message);
        }
      }
      render();
      showToast(`Proyek ${proj.sku} berhasil dihapus.`, 'info');
      return;
    }

    if (action === 'open-new-project') {
      showNewProjectModal();
      return;
    }

    if (action === 'preview-stage') {
      state.projectViewStage = Math.min(4, Math.max(1, Number(btn.dataset.stage) || 1));
      render();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    if (action === 'set-stage') {
      const proj = flushActiveProjectInputs() || store.db.projects.find((p) => p.id === btn.dataset.id);
      if (proj) {
        const nextStage = Math.min(4, Math.max(1, Number(btn.dataset.stage) || 1));
        proj.rndStage = nextStage;
        if (nextStage === 4 && proj.status === 'pending') {
          proj.status = 'waiting_owner_approval';
        }
        render();
        window.scrollTo({ top: 0, behavior: 'auto' });
        saveProjectAndSyncNow(proj, null, null, { background: true });
      }
      return;
    }

    if (action === 'save-project-detail') {
      const proj = flushActiveProjectInputs() || store.db.projects.find((p) => p.id === btn.dataset.id);
      if (!proj) return;
      render();
      const syncRes = await saveProjectAndSyncNow(proj, 'SAVE_PROJECT', `Menyimpan data proyek & BOM (${proj.sku}).`);
      showToast(
        syncRes.synced
          ? `Proyek ${proj.sku} berhasil disimpan & tersinkronisasi realtime!`
          : `Proyek ${proj.sku} berhasil disimpan.`,
        'success'
      );
      return;
    }

    if (action === 'stage-back') {
      const proj = flushActiveProjectInputs() || store.db.projects.find((p) => p.id === btn.dataset.id);
      if (!proj) return;
      const target = Math.max(1, (Number(btn.dataset.stage) || (Number(proj.rndStage) - 1)));
      proj.rndStage = target;
      if (target < 4 && proj.status === 'waiting_owner_approval') {
        proj.status = 'pending';
      }
      render();
      window.scrollTo({ top: 0, behavior: 'auto' });
      saveProjectAndSyncNow(proj, null, null, { background: true });
      return;
    }

    if (action === 'stage-next') {
      const proj = flushActiveProjectInputs() || store.db.projects.find((p) => p.id === btn.dataset.id);
      if (!proj) return;
      const current = Math.min(4, Math.max(1, Number(proj.rndStage) || 1));
      const next = Math.min(4, current + 1);
      proj.rndStage = next;
      if (next === 4 && proj.status === 'pending') {
        proj.status = 'waiting_owner_approval';
      }
      render();
      window.scrollTo({ top: 0, behavior: 'auto' });
      saveProjectAndSyncNow(proj, 'ADVANCE_STAGE', `Lanjut ke langkah ${next}.`, { background: true });
      return;
    }

    if (action === 'submit-for-approval') {
      const proj = flushActiveProjectInputs() || store.db.projects.find((p) => p.id === btn.dataset.id);
      if (proj) {
        proj.rndStage = 4;
        proj.status = 'waiting_owner_approval';
        render();
        await saveProjectAndSyncNow(proj, 'SUBMIT_APPROVAL', 'Diajukan ke Finalisasi HPP (Menunggu Approval).', { background: true });
        showToast('Proyek diajukan ke Finalisasi HPP (Menunggu Approval).', 'success');
      }
      return;
    }

    if (action === 'approve-project') {
      if (state.currentUser.role !== 'admin') return;
      const proj = flushActiveProjectInputs() || store.db.projects.find((p) => p.id === btn.dataset.id);
      if (proj) {
        proj.rndStage = 4;
        proj.status = 'approved';
        proj.approvedBy = state.currentUser.name;
        proj.approvedAt = new Date().toISOString();
        render();
        await saveProjectAndSyncNow(proj, 'APPROVE_PROJECT', 'Admin menyetujui & mengunci status Approved.');
        showToast(`Proyek ${proj.sku} resmi Approved & terkunci untuk Produksi/Sales!`, 'success');
      }
      return;
    }

    if (action === 'unlock-project') {
      if (state.currentUser.role !== 'admin') return;
      const proj = store.db.projects.find((p) => p.id === btn.dataset.id);
      if (proj) {
        proj.status = 'waiting_owner_approval';
        proj.rndStage = 4;
        render();
        await saveProjectAndSyncNow(proj, 'UNLOCK_PROJECT', 'Kunci proyek dibuka kembali oleh Admin.');
        showToast(`Proyek ${proj.sku} dibuka kembali untuk revisi.`, 'info');
      }
      return;
    }

    if (action === 'sync-project-snapshot') {
      const proj = store.db.projects.find((p) => p.id === btn.dataset.id);
      if (proj && proj.status !== 'approved') {
        proj.rateSnapshot = snapshotRates(store.db.masterSettings);
        proj.updatedAt = new Date().toISOString();
        store.logAudit(state.currentUser, 'SYNC_RATE_SNAPSHOT', 'project', proj.sku, 'Menarik snapshot Master Tarif terbaru.');
        await store.saveDb();
        render();
        showToast('Snapshot tarif proyek diperbarui ke tarif master terbaru.', 'success');
      }
      return;
    }

    // BOM Add/Delete actions
    if (action === 'add-bom-frame') {
      const proj = flushActiveProjectInputs() || getActiveProject();
      if (!proj) return;
      proj.bom.frames.push({
        id: `f_${Date.now()}`,
        materialId: '',
        code: '',
        description: '',
        metalGroup: 'Aluminium',
        kgPerBatang: null,
        lengthCm: 0,
        manualNetWeightKg: 0,
        wastePct: 8,
      });
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    if (action === 'add-bom-weaving-mat') {
      const proj = flushActiveProjectInputs() || getActiveProject();
      if (!proj) return;
      proj.bom.weavingMaterials.push({
        id: `wm_${Date.now()}`,
        materialId: '',
        category: 'SYNTHETIC RATTAN',
        name: '',
        weightKg: 0,
        wastePct: 5,
        areaM2: 0,
        layers: 1,
        unitPrice: 0,
      });
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    if (action === 'add-bom-weaving-labor') {
      const proj = flushActiveProjectInputs() || getActiveProject();
      if (!proj) return;
      proj.bom.weavingLabors.push({
        id: `wl_${Date.now()}`,
        motif: WEAVING_MOTIFS[1],
        laborType: WEAVING_LABOR_TYPES[0],
        qty: 1,
        manualTariff: 0,
        notes: '',
      });
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    if (action === 'add-bom-acc') {
      const proj = flushActiveProjectInputs() || getActiveProject();
      if (!proj) return;
      proj.bom.accessories.push({
        id: `acc_${Date.now()}`,
        materialId: 'custom',
        code: 'CUSTOM',
        description: '',
        unit: 'Pcs',
        qty: 1,
        unitPrice: 0,
      });
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    if (action === 'add-bom-teak') {
      const proj = flushActiveProjectInputs() || getActiveProject();
      if (!proj) return;
      proj.bom.teakItems.push({
        id: `tk_${Date.now()}`,
        teakType: 'Teak Frame',
        description: '',
        qty: 1,
        woodMaterialCost: 0,
        laborCost: 0,
        finishingMaterialCost: 0,
      });
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    if (action === 'del-bom-item') {
      const proj = flushActiveProjectInputs() || getActiveProject();
      if (!proj) return;
      const group = btn.dataset.group;
      const idx = Number(btn.dataset.idx);
      if (Array.isArray(proj.bom[group])) {
        const [removed] = proj.bom[group].splice(idx, 1);
        recordNonAdminActivity(proj, `Hapus Item BOM (${proj.sku})`, `Menghapus "${removed?.code || removed?.name || removed?.description || removed?.teakType || group}" dari ${group}.`);
        proj.updatedAt = new Date().toISOString();
        await store.saveDb();
        render();
      }
      return;
    }

    // Exports & Prints
    if (action === 'export-jpeg') {
      const proj = store.db.projects.find((p) => p.id === btn.dataset.id);
      if (!proj) return;
      const canSeePrices = ROLE_META[state.currentUser.role].canSeePrices;
      await downloadProductCardJpeg(proj, canSeePrices);
      showToast(`Kartu Produk ${proj.sku}.jpg berhasil diunduh.`, 'success');
      return;
    }

    if (action === 'print-workshop' || action === 'print-approval') {
      const proj = store.db.projects.find((p) => p.id === btn.dataset.id);
      if (!proj) return;
      const canSeePrices = ROLE_META[state.currentUser.role].canSeePrices;
      const docType = action === 'print-approval' ? 'approval' : 'workshop';
      if (docType === 'approval' && !canSeePrices) return;
      document.getElementById('print-root').innerHTML = buildPrintableHtml(proj, docType, canSeePrices);
      window.print();
      return;
    }

    // Master Materials CSV actions
    if (action === 'switch-mat-tab') {
      state.materialTab = btn.dataset.tab;
      state.materialSearch = '';
      render();
      return;
    }

    if (action === 'open-add-material') {
      showAddMaterialModal(btn.dataset.tab);
      return;
    }

    if (action === 'open-edit-material') {
      if (!ROLE_META[state.currentUser.role].canEditMaster) return;
      showEditMaterialModal(btn.dataset.tab, btn.dataset.id);
      return;
    }

    if (action === 'del-material') {
      if (!ROLE_META[state.currentUser.role].canEditMaster) return;
      const tab = btn.dataset.tab;
      const filtered = store.materials[tab].filter((it) => it.id !== btn.dataset.id);
      await store.saveMaterialDataset(tab, filtered);
      store.logAudit(state.currentUser, 'DELETE_MATERIAL', tab, btn.dataset.id, 'Menghapus item dari CSV terpisah.');
      await store.saveDb();
      render();
      showToast('Item material dihapus & CSV diperbarui.', 'info');
      return;
    }

    if (action === 'export-csv') {
      const tab = btn.dataset.tab;
      let csv = '';
      let filename = '';
      if (tab === 'accessories') {
        csv = serializeAccessoriesCsv(store.materials.accessories);
        filename = 'DATA aksesories.csv';
      } else if (tab === 'pipes') {
        csv = serializePipesCsv(store.materials.pipes);
        filename = 'DATA PIPA ALU-IRON-SS.csv';
      } else {
        csv = serializeWeavingCsv(store.materials.weaving);
        filename = 'DATA SYNTETIC - ROPE profil.csv';
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Export ${filename} berhasil.`, 'success');
      return;
    }

    // Tasks
    if (action === 'open-new-task') {
      showNewTaskModal();
      return;
    }

    if (action === 'toggle-task-done') {
      const t = store.db.tasks.find((x) => x.id === btn.dataset.id);
      if (t) {
        t.status = t.status === 'done' ? 'in_progress' : 'done';
        await store.saveDb();
        if (supaSync.isReady(store.db?.supabaseConfig)) {
          supaSync.pushSingleTask(store.db.supabaseConfig, t).catch((err) => {
            console.warn('Gagal update status tugas ke Supabase:', err.message);
          });
        }
        render();
      }
      return;
    }

    if (action === 'toggle-supa-setup') {
      if (state.currentUser.role !== 'admin') return;
      state.showSupaSetup = !state.showSupaSetup;
      render();
      return;
    }

    if (action === 'save-supabase-cfg') {
      if (state.currentUser.role !== 'admin') return;
      const url = document.getElementById('supa-url')?.value.trim() || '';
      const anonKey = document.getElementById('supa-key')?.value.trim() || '';
      const autoSync = Boolean(document.getElementById('supa-autosync')?.checked);
      store.db.supabaseConfig = {
        ...(store.db.supabaseConfig || {}),
        url,
        anonKey,
        autoSync,
        enabled: Boolean(url && anonKey),
      };
      state.showSupaSetup = false;
      store.logAudit(state.currentUser, 'UPDATE_SUPABASE_CFG', 'settings', 'supabase', { enabled: Boolean(url && anonKey), autoSync });
      await store.saveDb();
      startRealtimeSync();
      render();
      showToast('Konfigurasi Supabase disimpan.', 'success');
      return;
    }

    if (action === 'test-supabase') {
      if (state.currentUser.role !== 'admin') return;
      try {
        await supaSync.testConnection(store.db.supabaseConfig);
        showToast('Koneksi Supabase Live OK & siap sinkronisasi!', 'success');
      } catch (err) {
        showToast(`Uji koneksi gagal: ${err.message}`, 'error');
      }
      return;
    }

    if (action === 'sync-push-supabase') {
      if (state.currentUser.role !== 'admin') return;
      state.supaSyncing = true;
      updateSyncBadge();
      try {
        const stats = await supaSync.pushAll(store);
        store.logAudit(state.currentUser, 'SUPABASE_PUSH', 'database', 'all', stats);
        await store.saveDb({ skipSync: true });
        state.supaSyncing = false;
        render();
        showToast(`Push ke Supabase berhasil (${stats.projects} proyek, ${stats.accessories + stats.pipes + stats.weaving} material).`, 'success');
      } catch (err) {
        state.supaSyncing = false;
        render();
        showToast(`Push Supabase gagal: ${err.message}`, 'error');
      }
      return;
    }

    if (action === 'sync-pull-supabase') {
      if (state.currentUser.role !== 'admin') return;
      state.supaSyncing = true;
      updateSyncBadge();
      try {
        const stats = await supaSync.pullAll(store, { mergeLocalNewer: false });
        store.logAudit(state.currentUser, 'SUPABASE_PULL', 'database', 'all', stats);
        await store.saveDb({ skipSync: true });
        state.supaSyncing = false;
        render();
        showToast(`Pull dari Supabase berhasil (${stats.projects} proyek & 3 CSV lokal diperbarui).`, 'success');
      } catch (err) {
        state.supaSyncing = false;
        render();
        showToast(`Pull Supabase gagal: ${err.message}`, 'error');
      }
    }
  });

  // Handle change & input events
  app.addEventListener('change', async (e) => {
    const el = e.target;

    // Audit Log Action Filter
    if (el.dataset.action === 'filter-audit-action') {
      state.auditActionFilter = el.value;
      render();
      return;
    }

    // Project filter
    if (el.dataset.action === 'filter-projects-stage') {
      state.projectStageFilter = el.value;
      render();
      return;
    }

    if (el.dataset.action === 'select-costing-project') {
      state.costingProjectId = el.value;
      render();
      return;
    }

    // Project metadata fields
    if (el.dataset.projField) {
      const proj = getActiveProject();
      if (!proj) return;
      const f = el.dataset.projField;
      proj[f] = ['dimL', 'dimW', 'dimH'].includes(f) ? Number(el.value) || 0 : el.value;
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // Upload project image
    if (el.dataset.action === 'upload-proj-img' && el.files?.[0]) {
      const proj = store.db.projects.find((p) => p.id === el.dataset.id);
      if (!proj) return;
      const url = await store.uploadImage(el.files[0]);
      proj[el.dataset.field] = url;
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      showToast('Gambar berhasil diunggah.', 'success');
      return;
    }

    // BOM Frame product-level Konstruksi & Tyrus
    if (el.dataset.bomFrameMeta) {
      const proj = getActiveProject();
      if (!proj) return;
      const field = el.dataset.bomFrameMeta;
      proj.bom[field] = field === 'tyrusQty' ? Math.max(0, Number(el.value) || 0) : el.value;
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // BOM Frame edits
    if (el.dataset.bomFrame !== undefined) {
      const proj = getActiveProject();
      if (!proj) return;
      const idx = Number(el.dataset.bomFrame);
      const item = proj.bom.frames[idx];
      const field = el.dataset.field;
      item[field] = Number(el.value) || 0;
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // BOM Weaving Material edits
    if (el.dataset.bomWeavmat !== undefined) {
      const proj = getActiveProject();
      if (!proj) return;
      const idx = Number(el.dataset.bomWeavmat);
      const item = proj.bom.weavingMaterials[idx];
      const field = el.dataset.field;
      if (field === 'materialId') {
        const master = store.materials.weaving.find((w) => w.id === el.value);
        const prevName = item.name || '(kosong)';
        item.materialId = el.value;
        if (master) {
          item.category = master.category;
          item.name = master.name;
          item.unitPrice = master.price;
          recordNonAdminActivity(proj, `Ganti Material Anyaman (${proj.sku})`, `Mengganti anyaman dari "${prevName}" ke "${master.name}".`);
        }
      } else {
        item[field] = Number(el.value) || 0;
      }
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // BOM Weaving Labor edits
    if (el.dataset.bomWeavlabor !== undefined) {
      const proj = getActiveProject();
      if (!proj) return;
      const idx = Number(el.dataset.bomWeavlabor);
      const item = proj.bom.weavingLabors[idx];
      const field = el.dataset.field;
      item[field] = ['qty', 'manualTariff'].includes(field) ? Number(el.value) || 0 : el.value;
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // BOM Accessories edits
    if (el.dataset.bomAcc !== undefined) {
      const proj = getActiveProject();
      if (!proj) return;
      const idx = Number(el.dataset.bomAcc);
      const item = proj.bom.accessories[idx];
      const field = el.dataset.field;
      if (field === 'materialId') {
        item.materialId = el.value;
        if (el.value !== 'custom') {
          const master = store.materials.accessories.find((a) => a.id === el.value);
          if (master) {
            item.code = master.code;
            item.description = master.description;
            item.unit = master.unit;
            item.unitPrice = master.price;
          }
        } else {
          item.code = 'CUSTOM';
        }
      } else if (field === 'description') {
        item.description = el.value;
      } else {
        item[field] = Number(el.value) || 0;
      }
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // BOM Coating & Packing
    if (el.dataset.bomCoating) {
      const proj = getActiveProject();
      if (!proj) return;
      const f = el.dataset.bomCoating;
      const prevVal = proj.bom.coating[f];
      proj.bom.coating[f] = f === 'manualCost' ? Number(el.value) || 0 : el.value;
      if (f !== 'manualCost' && String(prevVal || '') !== String(el.value || '')) {
        recordNonAdminActivity(proj, `Ganti Coating (${proj.sku})`, `Mengganti ${f} coating dari "${prevVal || '-'}" ke "${el.value || '-'}".`);
      }
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    if (el.dataset.bomPacking) {
      const proj = getActiveProject();
      if (!proj) return;
      const prevTier = proj.bom.packing.tierId;
      proj.bom.packing.tierId = el.value;
      if (prevTier !== el.value) {
        recordNonAdminActivity(proj, `Ganti Packing (${proj.sku})`, `Mengganti tier packing dari "${prevTier || '-'}" ke "${el.value || '-'}".`);
      }
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // BOM Teak
    if (el.dataset.bomTeak !== undefined) {
      const proj = getActiveProject();
      if (!proj) return;
      const idx = Number(el.dataset.bomTeak);
      const item = proj.bom.teakItems[idx];
      const field = el.dataset.field;
      const prevVal = item[field];
      item[field] = ['qty', 'woodMaterialCost', 'laborCost', 'finishingMaterialCost'].includes(field)
        ? Number(el.value) || 0
        : el.value;
      if (field === 'description' && String(prevVal || '').trim() !== String(el.value || '').trim()) {
        recordNonAdminActivity(proj, `Ganti Material Kayu (${proj.sku})`, `Mengubah material kayu dari "${prevVal || '(kosong)'}" ke "${el.value || '(kosong)'}".`);
      }
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // Costing Simulator inputs
    if (el.dataset.costingField) {
      const proj = store.db.projects.find((p) => p.id === el.dataset.costingId);
      if (!proj) return;
      applyFieldToProject(proj, el);
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // Stage 3 QC Checklist & Notes
    if (el.dataset.qcCheck || el.dataset.qcNotes) {
      const proj = getActiveProject();
      if (!proj) return;
      applyFieldToProject(proj, el);
      proj.updatedAt = new Date().toISOString();
      await store.saveDb();
      render();
      return;
    }

    // Inline Master Material Edit
    if (el.dataset.matEdit) {
      if (!ROLE_META[state.currentUser.role].canEditMaster) return;
      const tab = el.dataset.matEdit;
      const item = store.materials[tab].find((m) => m.id === el.dataset.id);
      if (!item) return;
      const field = el.dataset.field;
      if (field === 'kgPerBatang') {
        item.kgPerBatang = el.value === '' ? null : Number(el.value);
      } else {
        item[field] = Number(el.value) || 0;
        item.missingPrice = item[field] <= 0;
      }
      await store.saveMaterialDataset(tab, store.materials[tab]);
      store.logAudit(state.currentUser, 'EDIT_MATERIAL_CSV', tab, item.code || item.name, { [field]: item[field] });
      await store.saveDb();
      showToast('Master CSV tersimpan (Forward-Only untuk proyek baru).', 'success');
      return;
    }

    // CSV Import
    if (el.dataset.action === 'import-csv' && el.files?.[0]) {
      const tab = el.dataset.tab;
      const text = await el.files[0].text();
      try {
        const count = await store.importRawCsv(tab, text, 'replace');
        store.logAudit(state.currentUser, 'IMPORT_CSV', tab, el.files[0].name, `Berhasil import ${count} baris.`);
        await store.saveDb();
        render();
        showToast(`Import ${el.files[0].name} berhasil (${count} item).`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }
  });

  // Search inputs & type-ahead comboboxes
  app.addEventListener('focusin', (e) => {
    const el = e.target;
    if (el.dataset?.comboType && !el.disabled) {
      el.select();
      renderComboDropdown(el, '');
    }
  });

  app.addEventListener('focusout', () => {
    if (pendingRealtimeRender) {
      setTimeout(() => {
        if (pendingRealtimeRender && !isUserTypingInForm()) {
          pendingRealtimeRender = false;
          render();
        }
      }, 150);
    }
  });

  app.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset?.comboType && !el.disabled) {
      renderComboDropdown(el, el.value);
      return;
    }
    if (el.dataset.action === 'filter-projects-search') {
      state.projectSearch = el.value;
      render();
      const restored = app.querySelector('[data-action="filter-projects-search"]');
      if (restored) { restored.focus(); restored.setSelectionRange(el.value.length, el.value.length); }
      return;
    }
    if (el.dataset.action === 'search-material') {
      state.materialSearch = el.value;
      render();
      const restored = app.querySelector('[data-action="search-material"]');
      if (restored) { restored.focus(); restored.setSelectionRange(el.value.length, el.value.length); }
      return;
    }
    if (el.dataset.action === 'search-audit') {
      state.auditSearch = el.value;
      render();
      const restored = app.querySelector('[data-action="search-audit"]');
      if (restored) { restored.focus(); restored.setSelectionRange(el.value.length, el.value.length); }
      return;
    }
    // Live in-memory + fast local & realtime sync on input without wiping focus
    const proj = el.dataset?.costingId
      ? store.db.projects.find((p) => p.id === el.dataset.costingId)
      : getActiveProject();
    if (proj && applyFieldToProject(proj, el)) {
      proj.updatedAt = new Date().toISOString();
      clearTimeout(localSaveTimer);
      localSaveTimer = setTimeout(() => {
        store.saveDb({ skipSync: true });
        scheduleAutoSync(proj);
      }, 250);
    }
  });

  app.addEventListener('keydown', async (e) => {
    if (!activeCombo) return;
    if (e.target !== activeCombo.inputEl) return;
    const portal = document.getElementById('combo-dropdown-portal');
    if (!portal) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeCombo.activeIdx = Math.min(activeCombo.matches.length - 1, activeCombo.activeIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeCombo.activeIdx = Math.max(0, activeCombo.activeIdx - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = activeCombo.matches[activeCombo.activeIdx];
      if (pick) await applyComboSelection(activeCombo.type, activeCombo.idx, pick);
      return;
    } else if (e.key === 'Escape') {
      closeComboDropdown();
      return;
    } else {
      return;
    }

    portal.querySelectorAll('.combo-option').forEach((opt, i) => {
      opt.classList.toggle('active', i === activeCombo.activeIdx);
      if (i === activeCombo.activeIdx) opt.scrollIntoView({ block: 'nearest' });
    });
  });

  // Sparkline & Activity Heatmap Interactive Tooltips
  const showSparklinePoint = (sparkEl, clientX = null) => {
    let pts = [];
    try { pts = JSON.parse(sparkEl.dataset.sparklinePoints || '[]'); } catch { return; }
    if (!pts.length) return;
    const svg = sparkEl.querySelector('svg');
    const tip = sparkEl.querySelector('.sparkline-tooltip');
    const guide = sparkEl.querySelector('.sparkline-guide');
    const dot = sparkEl.querySelector('.sparkline-active-dot');
    if (!svg || !tip || !guide || !dot) return;

    const rect = svg.getBoundingClientRect();
    let closest = pts[pts.length - 1];
    if (clientX !== null && rect.width > 0) {
      const relX = ((clientX - rect.left) / rect.width) * 220;
      let minDist = Infinity;
      for (const p of pts) {
        const d = Math.abs(p.x - relX);
        if (d < minDist) {
          minDist = d;
          closest = p;
        }
      }
    }

    guide.setAttribute('x1', String(closest.x));
    guide.setAttribute('x2', String(closest.x));
    guide.setAttribute('y1', String(closest.y));
    dot.setAttribute('cx', String(closest.x));
    dot.setAttribute('cy', String(closest.y));
    const halo = sparkEl.querySelector('.sparkline-halo-dot');
    if (halo) {
      halo.setAttribute('cx', String(closest.x));
      halo.setAttribute('cy', String(closest.y));
    }

    tip.innerHTML = `<strong>${esc(closest.display)}</strong><span>${esc(closest.label)}</span>`;
    const pct = Math.min(86, Math.max(14, (closest.x / 220) * 100));
    tip.style.left = `${pct}%`;
    sparkEl.classList.add('is-hovering');
  };

  const updateActivityPoint = (wrap, idx) => {
    let pts = [];
    try { pts = JSON.parse(wrap.dataset.activityPoints || '[]'); } catch { return; }
    const pt = pts.find((p) => p.idx === idx);
    if (!pt) return;
    const drop = wrap.querySelector('.activity-drop-line');
    const ring = wrap.querySelector('.activity-node-ring');
    const dot = wrap.querySelector('.activity-node-dot');
    const pill = wrap.querySelector('.activity-pill-tip');
    if (drop) {
      drop.setAttribute('x1', String(pt.x));
      drop.setAttribute('x2', String(pt.x));
      drop.setAttribute('y1', String(pt.y));
    }
    if (ring) {
      ring.setAttribute('cx', String(pt.x));
      ring.setAttribute('cy', String(pt.y));
    }
    if (dot) {
      dot.setAttribute('cx', String(pt.x));
      dot.setAttribute('cy', String(pt.y));
    }
    if (pill) {
      pill.style.left = `${((pt.x / 760) * 100).toFixed(2)}%`;
      pill.style.top = `${Math.max(6, ((pt.y / 165) * 100) - 24).toFixed(2)}%`;
      pill.innerHTML = `<strong class="num">${pt.count}</strong>`;
    }
    wrap.querySelectorAll('.activity-x-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.activityIdx) === idx);
    });
  };

  const showHeatmapTip = (cell) => {
    const wrap = cell.closest('.heatmap-wrap');
    const tip = wrap?.querySelector('.heatmap-tooltip');
    if (!wrap || !tip) return;
    const dateLabel = cell.dataset.date || '';
    const count = Number(cell.dataset.count) || 0;
    tip.innerHTML = `<strong>${count} aktivitas</strong><span>${esc(dateLabel)}</span>`;
    const wrapRect = wrap.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    const left = cellRect.left - wrapRect.left + cellRect.width / 2;
    const top = cellRect.top - wrapRect.top;
    tip.style.left = `${Math.max(48, Math.min(wrapRect.width - 48, left))}px`;
    tip.style.top = `${Math.max(0, top)}px`;
    tip.classList.add('visible');
  };

  app.addEventListener('mousemove', (e) => {
    const sparkEl = e.target.closest('.kpi-sparkline');
    if (sparkEl) {
      showSparklinePoint(sparkEl, e.clientX);
    }
    const actBtn = e.target.closest('.activity-x-btn[data-activity-idx]');
    if (actBtn) {
      const wrap = actBtn.closest('.activity-curve-wrap');
      if (wrap) updateActivityPoint(wrap, Number(actBtn.dataset.activityIdx));
    }
  });

  app.addEventListener('mouseleave', (e) => {
    if (e.target.classList?.contains('kpi-sparkline')) {
      e.target.classList.remove('is-hovering');
    }
    if (e.target.classList?.contains('heatmap-grid') || e.target.classList?.contains('activity-chart-bars')) {
      const tip = e.target.closest('.heatmap-wrap')?.querySelector('.heatmap-tooltip');
      if (tip) tip.classList.remove('visible');
    }
  }, true);

  app.addEventListener('focusin', (e) => {
    const sparkEl = e.target.closest('.kpi-sparkline');
    if (sparkEl) showSparklinePoint(sparkEl, null);
    const heatCell = e.target.closest('.heatmap-cell[data-date]');
    if (heatCell) showHeatmapTip(heatCell);
  });

  app.addEventListener('focusout', (e) => {
    const sparkEl = e.target.closest('.kpi-sparkline');
    if (sparkEl) sparkEl.classList.remove('is-hovering');
    const heatCell = e.target.closest('.heatmap-cell[data-date]');
    if (heatCell) {
      const tip = heatCell.closest('.heatmap-wrap')?.querySelector('.heatmap-tooltip');
      if (tip) tip.classList.remove('visible');
    }
  });

  document.addEventListener('mousedown', async (e) => {
    if (!e.target.closest('.export-dropdown')) {
      document.querySelectorAll('.export-dropdown.open').forEach((dd) => {
        dd.classList.remove('open');
        dd.querySelector('.export-dropdown-trigger')?.setAttribute('aria-expanded', 'false');
      });
    }
    if (!activeCombo) return;
    const pickBtn = e.target.closest('[data-combo-pick]');
    if (pickBtn) {
      e.preventDefault();
      const match = activeCombo.matches[Number(pickBtn.dataset.comboPick)];
      if (match) await applyComboSelection(activeCombo.type, activeCombo.idx, match);
      return;
    }
    if (!e.target.closest('#combo-dropdown-portal') && e.target !== activeCombo.inputEl) {
      closeComboDropdown();
    }
  });

  // Form Submissions inside app
  app.addEventListener('submit', async (e) => {
    const form = e.target;
    if (form.id === 'login-form') {
      e.preventDefault();
      const fd = new FormData(form);
      const email = String(fd.get('email') || '').trim().toLowerCase();
      const password = String(fd.get('pin') || '');
      if (!email || !password) {
        showToast('Isi email dan password.', 'error');
        return;
      }
      if (!supaSync.isConfigured(store.db.supabaseConfig)) {
        showToast('Konfigurasi Supabase belum diisi.', 'error');
        return;
      }
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      showBBILoader('Sedang masuk...', 'Memverifikasi akun BBI Anda');
      try {
        const selectedRole = state.loginRoleTab || 'admin';
        const session = await supaSync.signIn(store.db.supabaseConfig, email, password);
        if (session.user.role !== selectedRole) {
          await supaSync.signOut(store.db.supabaseConfig).catch(() => {});
          hideBBILoader();
          if (submitBtn) submitBtn.disabled = false;
          const actualLabel = ROLE_META[session.user.role]?.label || session.user.role;
          const selectedLabel = ROLE_META[selectedRole]?.label || selectedRole;
          showToast(
            `Akses ditolak: email "${email}" terdaftar sebagai ${actualLabel}, bukan ${selectedLabel}. Silakan login lewat tab ${actualLabel}.`,
            'error'
          );
          return;
        }
        setBBIStatus('Menyinkronkan data...', 'Memuat proyek & master material');
        state.currentUser = session.user;
        state.adminUnlocked = session.user.role === 'admin';
        state.route = 'dashboard';
        store.logAudit(session.user, 'LOGIN', 'auth', session.user.email, `Login berhasil (${ROLE_META[session.user.role]?.label || session.user.role}).`);
        await supaSync.smartInitialSync(store);
        if (session.user.role !== 'admin') {
          const loginTime = new Date().toLocaleString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });
          recordNonAdminActivity(
            null,
            `Login Akun (${session.user.email})`,
            `Berhasil login pada ${loginTime} melalui tab ${ROLE_META[session.user.role]?.label || session.user.role}.`
          );
        }
        if (session.user.role === 'admin') {
          state.userProfiles = await supaSync.listProfiles(store.db.supabaseConfig).catch(() => []);
        }
        startRealtimeSync();
        render();
        setBBIStatus('Berhasil masuk!', `Selamat datang, ${session.user.name}`);
        await new Promise((r) => setTimeout(r, 420));
        hideBBILoader();
        showToast(`Selamat datang, ${session.user.name} (${ROLE_META[session.user.role]?.label || session.user.role}).`, 'success');
      } catch (err) {
        hideBBILoader();
        if (submitBtn) submitBtn.disabled = false;
        showToast(`Login gagal: ${err.message}`, 'error');
      }
      return;
    }

    if (form.id === 'bug-report-form') {
      e.preventDefault();
      const fd = new FormData(form);
      store.db.bugReports.unshift({
        id: `bug_${Date.now()}`,
        title: fd.get('title'),
        module: fd.get('module'),
        severity: fd.get('severity'),
        description: fd.get('description'),
        status: 'open',
        reportedBy: state.currentUser.name,
        createdAt: new Date().toISOString(),
      });
      await store.saveDb();
      render();
      showToast('Laporan bug terkirim.', 'success');
      return;
    }

    if (form.id === 'master-settings-form') {
      e.preventDefault();
      if (state.currentUser.role !== 'admin') return;
      const fd = new FormData(form);
      const ms = store.db.masterSettings;
      ms.frameFullWeavingPrice = Number(fd.get('frameFullWeavingPrice')) || 0;
      ms.frameExposedPrice = Number(fd.get('frameExposedPrice')) || 0;
      ms.frameLaborPrice = Number(fd.get('frameLaborPrice')) || 0;
      ms.frameFullWeavingLaborPrice = Number(fd.get('frameFullWeavingLaborPrice')) || 0;
      ms.tyrusPrice = Number(fd.get('tyrusPrice')) || 0;
      ms.coatingStdPrice = Number(fd.get('coatingStdPrice')) || 0;
      ms.coatingWoodGrainPrice = Number(fd.get('coatingWoodGrainPrice')) || 0;
      ms.exchangeRateUsd = Number(fd.get('exchangeRateUsd')) || 16000;

      form.querySelectorAll('[data-packing-tier]').forEach((inp) => {
        const i = Number(inp.dataset.packingTier);
        if (ms.packingTiers[i]) ms.packingTiers[i].price = Number(inp.value) || 0;
      });
      form.querySelectorAll('[data-overhead-tier]').forEach((inp) => {
        const i = Number(inp.dataset.overheadTier);
        if (ms.overheadTiers[i]) ms.overheadTiers[i].cost = Number(inp.value) || 0;
      });

      store.logAudit(state.currentUser, 'UPDATE_MASTER_RATES', 'master_settings', 'global', 'Pembaruan tarif standar (Forward-Only).');
      await store.saveDb();
      render();
      showToast('Master Tarif Standar disimpan (berlaku untuk proyek baru).', 'success');
      return;
    }

    if (form.id === 'change-admin-password-form') {
      e.preventDefault();
      if (!state.currentUser) return;
      const fd = new FormData(form);
      const newPin = String(fd.get('newPin') || '');
      const confirmPin = String(fd.get('confirmPin') || '');

      if (newPin.length < 6) {
        showToast('Password baru minimal 6 karakter.', 'error');
        return;
      }
      if (newPin !== confirmPin) {
        showToast('Konfirmasi password baru tidak sama.', 'error');
        return;
      }

      try {
        await supaSync.changeOwnPassword(store.db.supabaseConfig, newPin);
        store.logAudit(state.currentUser, 'CHANGE_PASSWORD', 'auth', state.currentUser.email, 'Password akun diperbarui di Supabase Auth.');
        await store.saveDb();
        form.reset();
        showToast('Password akun Anda berhasil diperbarui di Supabase Auth!', 'success');
      } catch (err) {
        showToast(`Gagal mengubah password: ${err.message}`, 'error');
      }
    }
  });

  // Modal Events
  const modalRoot = document.getElementById('modal-root');
  modalRoot.addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop' || e.target.closest('[data-action="close-modal"]')) {
      closeModal();
    }
  });

  modalRoot.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;

    if (form.id === 'new-project-form') {
      const fd = new FormData(form);
      const refFile = form.refFile?.files?.[0];
      const redFile = form.redesignFile?.files?.[0];
      const refImageUrl = refFile ? await store.uploadImage(refFile) : '';
      const redesignImageUrl = redFile ? await store.uploadImage(redFile) : '';
      const now = new Date().toISOString();
      const newProj = {
        id: `proj_${Date.now()}`,
        sku: String(fd.get('sku')).trim(),
        productName: String(fd.get('productName')).trim(),
        category: String(fd.get('category')),
        dimL: Number(fd.get('dimL')) || 0,
        dimW: Number(fd.get('dimW')) || 0,
        dimH: Number(fd.get('dimH')) || 0,
        rndStage: 2,
        status: 'pending',
        refImageUrl,
        redesignImageUrl,
        notes: String(fd.get('notes') || ''),
        rateSnapshot: snapshotRates(store.db.masterSettings),
        createdBy: state.currentUser.name,
        approvedBy: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
        bom: {
          frameConstruction: 'full_weave',
          tyrusQty: 0,
          frames: [],
          weavingMaterials: [],
          weavingLabors: [],
          accessories: [],
          coating: { type: 'std_full_weaving', manualCost: 0, useGrossWeight: true },
          teakItems: [],
          packing: { tierId: 'kursi', customCost: 0 },
          qcChecklist: {},
          qcNotes: '',
        },
        costing: {
          exchangeRateUsd: store.db.masterSettings.exchangeRateUsd,
        },
      };

      store.db.projects.unshift(newProj);
      store.logAudit(state.currentUser, 'CREATE_PROJECT', 'project', newProj.sku, `Membuat kartu proyek ${newProj.productName}`);
      recordNonAdminActivity(newProj, `Proyek Baru: ${newProj.sku}`, `Membuat proyek baru "${newProj.productName}" (${newProj.category}, ${newProj.dimL}×${newProj.dimW}×${newProj.dimH} cm).`);
      await store.saveDb();
      closeModal();
      // Auto-open BOM Builder per PRD Section 3B!
      state.activeProjectId = newProj.id;
      state.projectViewStage = null;
      state.route = 'project_detail';
      render();
      showToast(`Kartu ${newProj.sku} dibuat. Lembar BOM dibuka otomatis.`, 'success');
      return;
    }

    if (form.id === 'add-material-form') {
      const tab = form.dataset.tab;
      const fd = new FormData(form);
      if (tab === 'accessories') {
        store.materials.accessories.push({
          id: `acc_${Date.now()}`,
          code: String(fd.get('code')).trim(),
          description: String(fd.get('description')).trim(),
          unit: String(fd.get('unit') || 'Pcs').trim(),
          price: Number(fd.get('price')) || 0,
          missingPrice: Number(fd.get('price')) <= 0,
        });
      } else if (tab === 'pipes') {
        const kgRaw = String(fd.get('kgPerBatang') || '').trim();
        store.materials.pipes.push({
          id: `pipe_${Date.now()}`,
          metalGroup: String(fd.get('metalGroup')),
          section: String(fd.get('section')).trim(),
          code: String(fd.get('code')).trim(),
          description: String(fd.get('description')).trim(),
          kgPerBatang: kgRaw ? Number(kgRaw) : null,
          unit: String(fd.get('unit') || 'Kg/Btg').trim(),
        });
      } else {
        store.materials.weaving.push({
          id: `weav_${Date.now()}`,
          category: String(fd.get('category')),
          name: String(fd.get('name')).trim(),
          price: Number(fd.get('price')) || 0,
          missingPrice: Number(fd.get('price')) <= 0,
        });
      }
      await store.saveMaterialDataset(tab, store.materials[tab]);
      store.logAudit(state.currentUser, 'ADD_MATERIAL_CSV', tab, String(fd.get('code') || fd.get('name')), 'Menambah item ke CSV terpisah.');
      await store.saveDb();
      closeModal();
      render();
      showToast('Item berhasil ditambahkan & disimpan ke CSV terpisah.', 'success');
      return;
    }

    if (form.id === 'edit-material-form') {
      const tab = form.dataset.tab;
      const itemId = form.dataset.id;
      const item = store.materials[tab]?.find((m) => m.id === itemId);
      if (!item) return;
      const fd = new FormData(form);
      if (tab === 'accessories') {
        item.code = String(fd.get('code')).trim();
        item.description = String(fd.get('description')).trim();
        item.unit = String(fd.get('unit') || 'Pcs').trim();
        item.price = Number(fd.get('price')) || 0;
        item.missingPrice = item.price <= 0;
      } else if (tab === 'pipes') {
        const kgRaw = String(fd.get('kgPerBatang') || '').trim();
        item.metalGroup = String(fd.get('metalGroup'));
        item.section = String(fd.get('section')).trim();
        item.code = String(fd.get('code')).trim();
        item.description = String(fd.get('description')).trim();
        item.kgPerBatang = kgRaw ? Number(kgRaw) : null;
        item.unit = String(fd.get('unit') || 'Kg/Btg').trim();
      } else {
        item.category = String(fd.get('category'));
        item.name = String(fd.get('name')).trim();
        item.price = Number(fd.get('price')) || 0;
        item.missingPrice = item.price <= 0;
      }
      await store.saveMaterialDataset(tab, store.materials[tab]);
      store.logAudit(state.currentUser, 'EDIT_MATERIAL_CSV', tab, String(item.code || item.name), 'Memperbarui item di CSV terpisah.');
      await store.saveDb();
      closeModal();
      render();
      showToast('Data material diperbarui & disimpan ke CSV terpisah.', 'success');
      return;
    }

    if (form.id === 'new-task-form') {
      const fd = new FormData(form);
      const reqFile = form.requestFile?.files?.[0];
      const redFile = form.redesignFile?.files?.[0];
      const newTask = {
        id: `task_${Date.now()}`,
        projectId: String(fd.get('projectId') || ''),
        title: String(fd.get('title')).trim(),
        description: String(fd.get('description') || '').trim(),
        priority: String(fd.get('priority') || 'medium'),
        deadline: String(fd.get('deadline') || ''),
        status: 'open',
        requestImageUrl: reqFile ? await store.uploadImage(reqFile) : '',
        redesignImageUrl: redFile ? await store.uploadImage(redFile) : '',
        createdBy: state.currentUser.name,
        createdAt: new Date().toISOString(),
      };
      store.db.tasks.unshift(newTask);
      await store.saveDb();
      if (supaSync.isReady(store.db?.supabaseConfig)) {
        supaSync.pushSingleTask(store.db.supabaseConfig, newTask).catch((err) => {
          console.warn('Gagal kirim tugas baru ke Supabase:', err.message);
        });
      }
      closeModal();
      render();
      showToast('Tugas baru berhasil ditambahkan.', 'success');
    }
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function bootstrap() {
  await store.init();
  store.onAfterSave = scheduleAutoSync;
  // Remove legacy spoofable SESSION_KEY
  try { localStorage.removeItem(SESSION_KEY); } catch {}

  supaSync.onSessionExpired = () => {
    state.currentUser = null;
    state.adminUnlocked = false;
    state.userProfiles = [];
    render();
    showToast('Sesi login Anda berakhir. Silakan login kembali.', 'info');
  };

  if (supaSync.session?.access_token && supaSync.isConfigured(store.db.supabaseConfig)) {
    const valid = await supaSync.ensureValidSession(store.db.supabaseConfig);
    if (valid?.user) {
      state.currentUser = valid.user;
      state.adminUnlocked = valid.user.role === 'admin';
    } else {
      state.currentUser = null;
      state.adminUnlocked = false;
    }
  } else {
    state.currentUser = null;
    state.adminUnlocked = false;
  }

  bindEvents();
  render();

  const flushOnExit = () => {
    if (state.route === 'project_detail' && state.currentUser?.role !== 'sales_guest') {
      const activeProj = flushActiveProjectInputs();
      if (activeProj) {
        activeProj.updatedAt = new Date().toISOString();
        try {
          localStorage.setItem('bbi_cost_studio_db_v1', JSON.stringify(store.db));
        } catch {}
      }
    }
  };
  window.addEventListener('beforeunload', flushOnExit);
  window.addEventListener('pagehide', flushOnExit);

  if (supaSync.isReady(store.db.supabaseConfig)) {
    try {
      await supaSync.smartInitialSync(store);
      if (state.currentUser?.role === 'admin') {
        state.userProfiles = await supaSync.listProfiles(store.db.supabaseConfig).catch(() => []);
      }
      startRealtimeSync();
      render();
    } catch (err) {
      console.warn('Bootstrap Supabase sync gagal:', err.message);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && supaSync.isReady(store.db.supabaseConfig)) {
      startRealtimeSync();
      pullRealtimeUpdate(false);
    }
  });

  window.addEventListener('online', () => {
    if (supaSync.isReady(store.db.supabaseConfig)) {
      startRealtimeSync();
      supaSync.smartInitialSync(store).then(() => render()).catch(() => {});
    }
  });
}

bootstrap().catch((err) => {
  console.error(err);
  document.getElementById('app').innerHTML = `<div class="card" style="margin:40px auto;max-width:600px;"><h3>Gagal Memuat Aplikasi</h3><p>${esc(err.message)}</p></div>`;
});
