/**
 * BBI Cost Studio R&D — UI Renderers
 * Enforces strict RBAC view isolation (R&D zero-price mode vs Costing/Admin full costing).
 */

import {
  calculateProjectCosting,
  formatIDR,
  formatNum,
  formatUSD,
  RND_STAGES,
  STANDARD_PIPE_LENGTH_CM,
  TEAK_TYPES,
  WEAVING_LABOR_TYPES,
  WEAVING_MOTIFS,
} from './hpp-engine.js';
import { getEffectiveRoleMeta, ROLE_META } from './storage.js';

export function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ICONS = {
  dashboard: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>`,
  projects: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  costing: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9a2 2 0 0 0-1.8-1h-2a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-2a2 2 0 0 1-1.8-1"/><path d="M12 6v2m0 8v2"/></svg>`,
  materials: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3"/></svg>`,
  tasks: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/></svg>`,
  settings: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`,
  audit: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/></svg>`,
  logout: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  clock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>`,
  download: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  printer: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  plus: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  edit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  menu: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
  sun: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  moon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
};

export function statusBadge(status) {
  if (status === 'approved') return `<span class="badge badge-emerald">${ICONS.check} Approved / Terkunci</span>`;
  if (status === 'waiting_owner_approval') return `<span class="badge badge-amber">${ICONS.clock} Menunggu Approval Owner</span>`;
  return `<span class="badge badge-blue">${ICONS.edit} In Progress R&amp;D</span>`;
}

export function renderLogin(_users, serverAvailable) {
  return `
    <div class="login-shell">
      <div class="login-hero">
        <div>
          <div class="login-brand">
            <img src="./icons/bbi-logo.jpg" alt="Logo BBI" style="width:44px;height:44px;border-radius:12px;object-fit:cover;" />
            <span>BBI COST STUDIO R&amp;D</span>
          </div>
          <h1 style="margin-top: 40px;">Sistem Terpusat R&amp;D, BOM &amp; Kalkulasi HPP Furniture.</h1>
          <p>Menghilangkan human-error spreadsheet dengan formula terkunci (hpp-formula-guard), tarif maju (forward-only rate snapshot), serta 3 master data material CSV terpisah.</p>
          <div class="login-feature-list">
            <div class="login-feature-item"><strong>1. Login Per Orang &amp; RLS Ketat:</strong> Setiap pengguna masuk menggunakan akun masing-masing. Tidak ada akses review tanpa password.</div>
            <div class="login-feature-item"><strong>2. Isolasi Harga RBAC:</strong> HPP BBI hanya tampil untuk Admin &amp; Costing. Tim R&amp;D dan Sales/Produksi hanya melihat spesifikasi &amp; kebutuhan bahan.</div>
            <div class="login-feature-item"><strong>3. Alur 4 Langkah &amp; Approval Owner:</strong> Cetak form pengajuan HPP, kartu produk (.jpeg/.pdf), dan form workshop otomatis.</div>
          </div>
        </div>
        <div style="font-size: 12px; opacity: 0.72;">
          Status Penyimpanan: ${serverAvailable ? 'Terhubung ke Server Lokal Python &amp; Supabase Auth' : 'Terhubung ke Supabase Auth (RLS Aktif)'}
        </div>
      </div>
      <div class="login-panel">
        <div class="login-card">
          <h2>Login BBI Cost Studio</h2>
          <p class="card-subtitle">Masuk dengan Email &amp; Password akun Anda. Hak akses otomatis mengikuti peran yang ditetapkan Admin.</p>

          <form id="login-form" style="margin-top: 18px;" autocomplete="on">
            <div class="field" style="margin-bottom: 12px;">
              <label for="login-email">Email Akun</label>
              <input id="login-email" name="email" type="email" class="input" placeholder="nama@perusahaan.com" autocomplete="username" required />
            </div>
            <div class="field" style="margin-bottom: 18px;">
              <label for="login-pin">Password</label>
              <input id="login-pin" name="pin" type="password" class="input" placeholder="Masukkan password akun Anda" autocomplete="current-password" required />
            </div>
            <button type="submit" class="btn btn-primary" style="width: 100%;">Masuk</button>
          </form>

          <div style="margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 12px; color: var(--muted);">
            <strong>Belum punya akun?</strong> Pendaftaran publik dinonaktifkan demi keamanan. Hubungi Admin/Owner untuk dibuatkan akun di Supabase.
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderAppShell(state, store, bodyHtml, pageMeta) {
  const user = state.currentUser;
  const roleMeta = getEffectiveRoleMeta(user);
  const pendingCount = store.db.projects.filter((p) => p.status !== 'approved').length;
  const approvedCount = store.db.projects.filter((p) => p.status === 'approved').length;
  const openTasks = store.db.tasks.filter((t) => t.status !== 'done').length;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard, show: true, count: approvedCount },
    { id: 'projects', label: 'Proyek R&D & BOM', icon: ICONS.projects, show: user.role !== 'sales_guest', count: pendingCount },
    { id: 'costing', label: 'Kalkulasi Costing', icon: ICONS.costing, show: user.role === 'admin' || user.role === 'costing' },
    { id: 'materials', label: 'Master Material (CSV)', icon: ICONS.materials, show: true },
    { id: 'tasks', label: 'Tugas & Lapor Bug', icon: ICONS.tasks, show: user.role !== 'sales_guest', count: openTasks },
    { id: 'settings', label: 'Master Tarif & DB', icon: ICONS.settings, show: user.role === 'admin' || user.role === 'costing' },
    { id: 'audit', label: 'Audit Log', icon: ICONS.audit, show: user.role === 'admin' },
  ].filter((n) => n.show);

  return `
    <div class="app-shell ${state.mobileNavOpen ? 'nav-open' : ''}" data-role="${esc(user.role)}">
      <div class="mobile-nav-backdrop" data-action="close-mobile-nav"></div>
      <aside class="sidebar">
        <div class="sidebar-header">
          <div class="sidebar-logo">
            <img src="./icons/bbi-logo.jpg" alt="Logo BBI BaleBali International" />
          </div>
          <div>
            <div class="sidebar-title">BBI Cost Studio</div>
            <div class="sidebar-sub">R&amp;D &amp; HPP System</div>
          </div>
        </div>
        <nav class="sidebar-nav">
          <div class="nav-section-label">Menu Utama</div>
          ${navItems.map((n) => `
            <button type="button" class="nav-btn ${state.route === n.id ? 'active' : ''}" data-action="nav" data-route="${n.id}">
              ${n.icon}
              <span>${n.label}</span>
              ${n.count !== undefined ? `<span class="nav-count">${n.count}</span>` : ''}
            </button>
          `).join('')}

          <div class="nav-section-label" style="margin-top: 12px;">Dataset Terpisah</div>
          <div style="padding: 6px 12px; font-size: 11.5px; color: #849a91; display: grid; gap: 4px;">
            <div>&bull; Aksesoris: <strong style="color:#fff;">${store.materials.accessories.length}</strong> item</div>
            <div>&bull; Pipa Alu/Iron/SS: <strong style="color:#fff;">${store.materials.pipes.length}</strong> item</div>
            <div>&bull; Synthetic/Rope: <strong style="color:#fff;">${store.materials.weaving.length}</strong> item</div>
          </div>
        </nav>
        <div class="sidebar-footer">
          <div class="user-pill">
            <div>
              <div class="user-name">${esc(user.name)}</div>
              <div class="user-role">${esc(roleMeta.label)}</div>
            </div>
            <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.08);border-color:rgba(255,255,255,0.16);color:#fff;" data-action="logout" title="Keluar">
              ${ICONS.logout}
            </button>
          </div>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:12px;min-width:0;">
            <button type="button" class="mobile-menu-btn" data-action="toggle-mobile-nav" aria-label="Buka Menu">${ICONS.menu}</button>
            <div class="topbar-title">
              <h2>${state.route !== 'dashboard' ? `<span class="topbar-crumb">Dashboard /</span> ` : ''}${esc(pageMeta.title)}</h2>
              <p>${esc(pageMeta.subtitle)}</p>
            </div>
          </div>
          <div class="topbar-actions">
            ${roleMeta.canSeePrices ? `
              <span class="topbar-rate-pill num" title="Kurs Standar Master Tarif">
                <strong>$1 USD = ${formatIDR(store.db.masterSettings?.exchangeRateUsd || 16000)}</strong>
                <span>&bull; Master Tarif</span>
              </span>
            ` : ''}
            <button type="button" class="theme-toggle-btn" data-action="toggle-theme" title="Ganti Tema Gelap / Terang">
              ${state.theme === 'light' ? `${ICONS.moon} <span>Dark</span>` : `${ICONS.sun} <span>Light</span>`}
            </button>
            ${state.canInstallApp ? `
              <button type="button" class="btn btn-sm btn-emerald" data-action="install-pwa">${ICONS.download} Install App</button>
            ` : ''}
            ${store.db.supabaseConfig?.enabled
              ? `<span id="sync-status-badge" class="badge badge-emerald">${state.supaSyncing ? '<span class="sync-dot syncing"></span>Menyinkronkan...' : (state.supaRealtimeConnected ? '<span class="sync-dot live"></span>Realtime Aktif' : '<span class="sync-dot"></span>Supabase Terhubung')}</span>`
              : ''}
            <span class="badge ${esc(roleMeta.badgeClass)}">${esc(roleMeta.label)}</span>
            ${roleMeta.isReviewOnly ? '<span class="badge badge-slate">Read-Only</span>' : ''}
            ${!roleMeta.canSeePrices ? '<span class="badge badge-blue">Tanpa Harga HPP</span>' : ''}
            ${roleMeta.canEditBom && state.route !== 'project_detail' ? `
              <button type="button" class="btn btn-primary" data-action="open-new-project">${ICONS.plus} Proyek R&amp;D Baru</button>
            ` : ''}
          </div>
        </header>
        <main class="content">
          ${bodyHtml}
        </main>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Dashboard View (Approved vs Pending + RBAC Isolation)
// ---------------------------------------------------------------------------
export function renderDashboard(state, store) {
  const user = state.currentUser;
  const roleMeta = getEffectiveRoleMeta(user);
  const allProjects = store.db.projects;
  const approvedProjects = allProjects.filter((p) => p.status === 'approved');
  const pendingProjects = allProjects.filter((p) => p.status !== 'approved');
  const waitingApproval = allProjects.filter((p) => p.status === 'waiting_owner_approval');

  const avgHppUsd = approvedProjects.length
    ? approvedProjects.reduce((s, p) => s + calculateProjectCosting(p).totalHppUsd, 0) / approvedProjects.length
    : 0;

  const kpiTile = (label, value, sub, iconSvg) => `
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">${label}</div>
        <div class="kpi-icon">${iconSvg}</div>
      </div>
      <div class="kpi-value num">${value}</div>
      <div class="kpi-sub">${sub}</div>
    </div>
  `;

  const kpis = roleMeta.canSeePrices
    ? `
      <div class="kpi-grid">
        ${kpiTile('Kartu Approved (Produksi)', approvedProjects.length, 'Snapshot HPP terkunci untuk Sales &amp; Produksi', ICONS.tasks)}
        ${kpiTile('Menunggu Approval Owner', waitingApproval.length, 'Siap cetak form pengajuan HPP', ICONS.audit)}
        ${kpiTile('Proyek R&amp;D Pending', pendingProjects.length, 'Dalam proses workshop &amp; costing', ICONS.projects)}
        ${kpiTile('Rata-rata HPP Approved', formatUSD(avgHppUsd), 'Berdasarkan kurs snapshot masing-masing kartu', ICONS.costing)}
      </div>
    `
    : `
      <div class="kpi-grid">
        ${kpiTile('Proyek R&amp;D Aktif', pendingProjects.length, 'Dalam tahap desain, sampel &amp; revisi', ICONS.projects)}
        ${kpiTile('Serah Terima Produksi', approvedProjects.length, 'Kartu spesifikasi workshop terkunci', ICONS.tasks)}
        ${kpiTile('Tugas R&amp;D Terbuka', store.db.tasks.filter((t) => t.status !== 'done').length, 'Permintaan desain &amp; revisi sampel', ICONS.audit)}
        ${kpiTile('Master Material CSV', store.materials.accessories.length + store.materials.pipes.length + store.materials.weaving.length, 'Item aktif di 3 file CSV terpisah', ICONS.materials)}
      </div>
    `;

  const renderCard = (p) => {
    const calc = calculateProjectCosting(p);
    const stageNum = Math.min(4, Math.max(1, Number(p.rndStage) || 1));
    const stageObj = RND_STAGES.find((s) => s.stage === stageNum) || RND_STAGES[0];
    const statusClass = p.status === 'approved' ? 'is-approved' : p.status === 'waiting_owner_approval' ? 'is-waiting' : 'is-pending';
    const constrLabel = calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weave';

    return `
      <article class="project-card ${statusClass}">
        <div class="project-bento-top">
          <div class="project-thumb-row">
            <div class="project-thumb">
              ${p.refImageUrl ? `<img src="${esc(p.refImageUrl)}" alt="Referensi ${esc(p.sku)}" loading="lazy"/>` : '<span>Foto Ref</span>'}
              <span class="project-thumb-tag">Ref</span>
            </div>
            <div class="project-thumb">
              ${p.redesignImageUrl ? `<img src="${esc(p.redesignImageUrl)}" alt="Re-Design ${esc(p.sku)}" loading="lazy"/>` : '<span>Re-Design</span>'}
              <span class="project-thumb-tag">Redesign</span>
            </div>
          </div>

          <div class="project-head-info">
            <div>
              <div class="project-sku-line">
                <span class="project-sku-pill">${esc(p.sku)} &bull; ${esc(p.category)}</span>
                ${statusBadge(p.status)}
              </div>
              <h3 style="font-size:16px;margin-top:6px;line-height:1.25;">${esc(p.productName)}</h3>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:4px;">
                <span>${esc(stageObj.title)}</span>
                <strong class="num">${stageNum}/4</strong>
              </div>
              <div class="project-stage-track" aria-label="${esc(stageObj.title)} (${stageNum}/4)">
                ${[1, 2, 3, 4].map((n) => `<span class="project-stage-pip ${n <= stageNum ? 'active' : ''}"></span>`).join('')}
              </div>
            </div>
          </div>
        </div>

        <div class="project-bento-cells">
          <div class="bento-cell">
            <small>Dimensi (L×W×H)</small>
            <strong class="num">${p.dimL}×${p.dimW}×${p.dimH} cm</strong>
          </div>
          <div class="bento-cell">
            <small>Rangka (${constrLabel})</small>
            <strong class="num">${formatNum(calc.quantities.totalPipeBatang, 2)} btg &bull; ${formatNum(calc.quantities.totalPipeGrossKg, 2)} kg</strong>
          </div>
          <div class="bento-cell">
            <small>Anyaman &amp; Tyrus</small>
            <strong class="num">${formatNum(calc.quantities.totalWeavingGrossKg, 2)} kg &bull; ${calc.components[1].tyrusQty || 0} pcs</strong>
          </div>

          ${roleMeta.canSeePrices ? `
            <div class="bento-cell span-3 project-price-strip">
              <div>
                <small>HPP Murni</small>
                <strong class="num">${formatIDR(calc.pureHpp)}</strong>
              </div>
              <div>
                <small>Total HPP (IDR)</small>
                <strong class="num">${formatIDR(calc.totalHpp)}</strong>
              </div>
              <div>
                <small>Total HPP (USD)</small>
                <strong class="num" style="color:var(--accent);">${formatUSD(calc.totalHppUsd)}</strong>
              </div>
            </div>
          ` : `
            <div class="bento-cell span-3 project-price-strip" style="background:linear-gradient(135deg, rgba(239,246,255,0.88) 0%, rgba(255,255,255,0.88) 100%);border-color:rgba(147,197,253,0.65);">
              <div>
                <small>Profil Rangka</small>
                <strong class="num">${calc.components[1].items.length} jenis pipa</strong>
              </div>
              <div>
                <small>Anyaman</small>
                <strong class="num">${calc.components[2].items.length} profil</strong>
              </div>
              <div>
                <small>Aksesoris</small>
                <strong class="num">${calc.components[4].items.length} item</strong>
              </div>
            </div>
          `}
        </div>

        <div class="project-footer">
          <button type="button" class="btn btn-sm btn-primary" data-action="open-project" data-id="${esc(p.id)}">
            ${roleMeta.canEditBom && p.status !== 'approved' ? `${ICONS.edit} Buka BOM &amp; Detail` : 'Lihat Kartu'}
          </button>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm" data-action="export-jpeg" data-id="${esc(p.id)}" title="Download Kartu Produk .jpeg">${ICONS.download} JPEG</button>
            <button type="button" class="btn btn-sm" data-action="print-workshop" data-id="${esc(p.id)}" title="Cetak Spec Workshop">${ICONS.printer} Workshop</button>
            ${roleMeta.canSeePrices ? `
              <button type="button" class="btn btn-sm" data-action="print-approval" data-id="${esc(p.id)}" title="Cetak Form Approval Owner">${ICONS.printer} Approval</button>
            ` : ''}
          </div>
        </div>
      </article>
    `;
  };

  const singleLane = user.role === 'sales_guest';

  return `
    ${singleLane ? `
      <div class="alert alert-info">
        <div><strong>Mode Sales &amp; Produksi (Read-Only • Tanpa HPP):</strong> Anda hanya melihat spesifikasi teknis, foto, dan kebutuhan bahan bersih/kotor dari Kartu berstatus <strong>Approved</strong>. Nilai HPP BBI disembunyikan sesuai kebijakan akses.</div>
      </div>
    ` : ''}

    ${kpis}

    <div class="bento-workspace ${singleLane ? 'single-lane' : ''}">
      <section class="bento-lane bento-lane-approved">
        <div class="bento-lane-head">
          <div>
            <div class="bento-lane-title">
              <span class="bento-lane-dot"></span>
              <h3 class="card-title">Kartu Selesai / Approved (Single Source of Truth)</h3>
            </div>
            <p class="card-subtitle">Data terkunci hasil persetujuan Owner untuk acuan Tim Sales &amp; Produksi.</p>
          </div>
          <span class="badge badge-emerald num">${approvedProjects.length} Approved</span>
        </div>
        <div class="bento-cards-stack">
          ${approvedProjects.length
            ? approvedProjects.map(renderCard).join('')
            : `<div class="bento-cell"><p style="color:var(--muted);margin:0;">Belum ada kartu produk yang berstatus Approved.</p></div>`}
        </div>
      </section>

      ${!singleLane ? `
        <section class="bento-lane bento-lane-pending">
          <div class="bento-lane-head">
            <div>
              <div class="bento-lane-title">
                <span class="bento-lane-dot"></span>
                <h3 class="card-title">Proyek Pending / Dalam Proses R&amp;D &amp; Costing</h3>
              </div>
              <p class="card-subtitle">Dalam proses R&amp;D &amp; Costing hingga Finalisasi HPP.</p>
            </div>
            <span class="badge badge-amber num">${pendingProjects.length} Pending</span>
          </div>
          <div class="bento-cards-stack">
            ${pendingProjects.length
              ? pendingProjects.map(renderCard).join('')
              : `<div class="bento-cell"><p style="color:var(--muted);margin:0;">Tidak ada proyek pending.</p></div>`}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Projects List & Filter
// ---------------------------------------------------------------------------
export function renderProjectsList(state, store) {
  const roleMeta = getEffectiveRoleMeta(state.currentUser);
  const q = (state.projectSearch || '').toLowerCase();
  const stageFilter = state.projectStageFilter || 'all';

  const list = store.db.projects.filter((p) => {
    const matchText = !q || p.sku.toLowerCase().includes(q) || p.productName.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    const matchStage = stageFilter === 'all' || String(p.rndStage) === String(stageFilter);
    return matchText && matchStage;
  });

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Daftar Kartu Proyek R&amp;D</h3>
          <p class="card-subtitle">Buat kartu baru untuk langsung mengisi lembar BOM 7 komponen.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="search" class="input" style="width:220px;" placeholder="Cari SKU / Nama produk..." value="${esc(state.projectSearch || '')}" data-action="filter-projects-search" />
          <select class="select" style="width:190px;" data-action="filter-projects-stage">
            <option value="all" ${stageFilter === 'all' ? 'selected' : ''}>Semua Tahap (1–4)</option>
            ${RND_STAGES.map((s) => `<option value="${s.stage}" ${String(stageFilter) === String(s.stage) ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}
          </select>
          ${roleMeta.canEditBom ? `<button type="button" class="btn btn-primary" data-action="open-new-project">+ Proyek Baru</button>` : ''}
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>Nama Produk</th>
              <th>Kategori</th>
              <th>Dimensi (cm)</th>
              <th>Tahap R&amp;D</th>
              <th>Status</th>
              ${roleMeta.canSeePrices ? '<th class="num">Total HPP</th><th class="num">HPP (USD)</th>' : '<th class="num">Pipa (Btg)</th><th class="num">Anyaman (Kg)</th>'}
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((p) => {
              const calc = calculateProjectCosting(p);
              const clampedStage = Math.min(4, Math.max(1, Number(p.rndStage) || 1));
              const st = RND_STAGES.find((s) => s.stage === clampedStage) || RND_STAGES[0];
              return `
                <tr>
                  <td><strong>${esc(p.sku)}</strong></td>
                  <td>${esc(p.productName)}</td>
                  <td>${esc(p.category)}</td>
                  <td class="num">${p.dimL}×${p.dimW}×${p.dimH}</td>
                  <td>${esc(st.short)}</td>
                  <td>${statusBadge(p.status)}</td>
                  ${roleMeta.canSeePrices ? `
                    <td class="num"><strong>${formatIDR(calc.totalHpp)}</strong></td>
                    <td class="num"><strong>${formatUSD(calc.totalHppUsd)}</strong></td>
                  ` : `
                    <td class="num">${formatNum(calc.quantities.totalPipeBatang, 2)}</td>
                    <td class="num">${formatNum(calc.quantities.totalWeavingGrossKg, 2)}</td>
                  `}
                  <td style="white-space:nowrap;">
                    <div style="display:flex;gap:6px;align-items:center;">
                      <button type="button" class="btn btn-sm btn-primary" data-action="open-project" data-id="${esc(p.id)}">Buka</button>
                      ${state.currentUser.role === 'admin' ? `
                        <button type="button" class="btn btn-sm btn-danger" data-action="delete-project" data-id="${esc(p.id)}">Hapus</button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('') || `<tr><td colspan="9" style="text-align:center;color:var(--muted);">Tidak ada proyek yang sesuai filter.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Project Detail & 4-Stage R&D Workflow (Distinct Views + Back/Save/Next)
// ---------------------------------------------------------------------------
const QC_CHECKLIST_ITEMS = [
  { key: 'frameStrength', label: 'Kekuatan Konstruksi, Sambungan & Pengelasan Rangka' },
  { key: 'weavingQuality', label: 'Kerapihan, Motif & Ketegangan Anyaman / Rope' },
  { key: 'coatingFinishing', label: 'Kualitas Finishing (Powder Coating / Teak Wood)' },
  { key: 'dimensionAccuracy', label: 'Kesesuaian Dimensi (L×W×H) & Kelengkapan Aksesoris' },
  { key: 'loadTest', label: 'Uji Beban Fisik, Ergonomi & Stabilitas Produk' },
];

const STAGE_THEME_META = {
  1: {
    badge: 'Inisiasi & Desain Konsep',
    desc: 'Tentukan identitas SKU, dimensi target (L×W×H), foto referensi, sketsa re-design, dan catatan konsep awal.',
  },
  2: {
    badge: 'Pembuatan Sampel & BOM',
    desc: 'Susun Bill of Materials 7 komponen (Rangka, Anyaman, Ongkos Anyam, Aksesoris, Coating, Teak, Packing) dan simpan proyek.',
  },
  3: {
    badge: 'Uji Kualitas & Revisi',
    desc: 'Verifikasi sampel fisik workshop, centang checklist QC, dan catat revisi sebelum masuk ke Finalisasi HPP.',
  },
  4: {
    badge: 'Finalisasi HPP',
    desc: 'Tinjau struktur biaya 7 komponen, konversi kurs USD, cetak Form Approval / Spec Workshop, dan kunci persetujuan produksi.',
  },
};

export function renderProjectDetail(state, store) {
  const project = store.db.projects.find((p) => p.id === state.activeProjectId);
  if (!project) {
    return `<div class="card"><p>Proyek tidak ditemukan.</p><button class="btn" data-action="nav" data-route="projects">Kembali</button></div>`;
  }

  const user = state.currentUser;
  const roleMeta = getEffectiveRoleMeta(user);
  const isLocked = project.status === 'approved';
  const canEdit = roleMeta.canEditBom && !isLocked;
  const canEditCostingInStage4 = roleMeta.canEditCosting && !isLocked;
  const calc = calculateProjectCosting(project);
  const rates = project.rateSnapshot || store.db.masterSettings;

  const actualStage = Math.min(4, Math.max(1, Number(project.rndStage) || 1));
  const activeStage = canEdit
    ? actualStage
    : Math.min(4, Math.max(1, Number(state.projectViewStage || actualStage)));
  const stageObj = RND_STAGES.find((s) => s.stage === activeStage) || RND_STAGES[0];
  const stageMeta = STAGE_THEME_META[activeStage] || STAGE_THEME_META[1];

  const similarTeak = store.db.projects
    .filter((p) => p.id !== project.id && (p.bom?.teakItems?.length > 0 || p.category === 'Wooden'))
    .slice(0, 4);

  const qcChecklist = project.bom?.qcChecklist || {};
  const qcCheckedCount = QC_CHECKLIST_ITEMS.filter((it) => Boolean(qcChecklist[it.key])).length;

  const renderStageNavFooter = () => {
    const hasBack = activeStage > 1;
    const hasNext = activeStage < 4;
    const canAdvanceStage = canEdit && hasNext;
    const nextStageObj = RND_STAGES.find((s) => s.stage === activeStage + 1);
    const prevStageObj = RND_STAGES.find((s) => s.stage === activeStage - 1);

    return `
      <div class="stage-nav-bar">
        <div class="stage-nav-left">
          ${hasBack ? `
            <button type="button" class="btn" data-action="${canEdit ? 'stage-back' : 'preview-stage'}" data-id="${esc(project.id)}" data-stage="${activeStage - 1}">
              &larr; Kembali (${esc(prevStageObj?.short || '')})
            </button>
          ` : `
            <button type="button" class="btn" data-action="nav" data-route="projects">&larr; Daftar Proyek</button>
          `}
        </div>

        <div class="stage-nav-right">
          ${(canEdit || (canEditCostingInStage4 && activeStage === 4)) ? `
            <button type="button" class="btn ${activeStage === 2 ? 'btn-emerald' : ''}" data-action="save-project-detail" data-id="${esc(project.id)}">
              ${ICONS.check} Simpan Proyek
            </button>
          ` : ''}

          ${activeStage === 4 && !isLocked && roleMeta.canApprove ? `
            <button type="button" class="btn btn-emerald" data-action="approve-project" data-id="${esc(project.id)}">
              ${ICONS.check} Approve &amp; Kunci Proyek
            </button>
          ` : ''}

          ${activeStage === 4 && canEdit && !roleMeta.canApprove ? `
            <span class="badge badge-amber">Menunggu Approval &amp; Kunci oleh Admin / Owner</span>
          ` : ''}

          ${canAdvanceStage ? `
            <button type="button" class="btn btn-primary" data-action="stage-next" data-id="${esc(project.id)}">
              Simpan &amp; Lanjut (${esc(nextStageObj?.short || '')}) &rarr;
            </button>
          ` : (!canEdit && hasNext ? `
            <button type="button" class="btn btn-primary" data-action="preview-stage" data-id="${esc(project.id)}" data-stage="${activeStage + 1}">
              Lihat ${esc(nextStageObj?.short || '')} &rarr;
            </button>
          ` : '')}
        </div>
      </div>
    `;
  };

  // --- TAHAP 1 VIEW: Inisiasi & Desain Konsep ---
  const renderStage1 = () => {
    const volCbm = ((Number(project.dimL) || 0) * (Number(project.dimW) || 0) * (Number(project.dimH) || 0)) / 1000000;
    return `
      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Identitas &amp; Konsep Produk</h3>
              <p class="card-subtitle">Lengkapi SKU, nama produk, kategori material, dan dimensi awal.</p>
            </div>
            ${statusBadge(project.status)}
          </div>
          <div class="form-grid" style="margin-bottom:12px;">
            <div class="field">
              <label>SKU Produk *</label>
              <input class="input" value="${esc(project.sku)}" ${canEdit ? '' : 'disabled'} data-proj-field="sku" />
            </div>
            <div class="field">
              <label>Nama Produk *</label>
              <input class="input" value="${esc(project.productName)}" ${canEdit ? '' : 'disabled'} data-proj-field="productName" />
            </div>
            <div class="field">
              <label>Kategori Material Utama</label>
              <select class="select" ${canEdit ? '' : 'disabled'} data-proj-field="category">
                ${['Synthetic Rattan', 'Rope', 'Wooden'].map((c) => `<option value="${c}" ${project.category === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="form-grid" style="margin-bottom:12px;">
            <div class="field"><label>Panjang L (cm)</label><input type="number" class="input" value="${project.dimL}" ${canEdit ? '' : 'disabled'} data-proj-field="dimL" /></div>
            <div class="field"><label>Lebar W (cm)</label><input type="number" class="input" value="${project.dimW}" ${canEdit ? '' : 'disabled'} data-proj-field="dimW" /></div>
            <div class="field"><label>Tinggi H (cm)</label><input type="number" class="input" value="${project.dimH}" ${canEdit ? '' : 'disabled'} data-proj-field="dimH" /></div>
          </div>

          <div class="bento-cell" style="margin-bottom:12px;">
            <small>Estimasi Volume Dimensi (Box)</small>
            <strong class="num">${project.dimL} × ${project.dimW} × ${project.dimH} cm (${formatNum(volCbm, 3)} m³)</strong>
          </div>

          <div class="field">
            <label>Catatan Konsep Awal &amp; Arahan Desain</label>
            <textarea class="textarea" style="min-height:110px;" ${canEdit ? '' : 'disabled'} data-proj-field="notes" placeholder="Tuliskan konsep bentuk, ergonomi, referensi buyer, atau target konstruksi...">${esc(project.notes || '')}</textarea>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Studio Foto Referensi &amp; Re-Design</h3>
              <p class="card-subtitle">Foto otomatis dikompresi agar sinkron di PC dan Smartphone.</p>
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Foto Referensi (.jpeg/.jpg/.png)</label>
              <div class="project-thumb stage1-photo-box">
                ${project.refImageUrl ? `<img src="${esc(project.refImageUrl)}" alt="Referensi"/>` : '<span>Belum ada gambar referensi</span>'}
              </div>
              ${canEdit ? `<input type="file" accept="image/*" class="input" data-action="upload-proj-img" data-field="refImageUrl" data-id="${esc(project.id)}" />` : ''}
            </div>
            <div class="field">
              <label>Foto Hasil Re-Design (.jpg/.png)</label>
              <div class="project-thumb stage1-photo-box">
                ${project.redesignImageUrl ? `<img src="${esc(project.redesignImageUrl)}" alt="Re-Design"/>` : '<span>Belum ada gambar re-design</span>'}
              </div>
              ${canEdit ? `<input type="file" accept="image/*" class="input" data-action="upload-proj-img" data-field="redesignImageUrl" data-id="${esc(project.id)}" />` : ''}
            </div>
          </div>
        </div>
      </div>
    `;
  };

  // --- TAHAP 2 VIEW: Pembuatan Sampel & BOM (7 Komponen + Save Project) ---
  const renderStage2 = () => `
    <div class="card stage2-summary-strip" style="margin-bottom:16px;">
      <div class="stage2-summary-left">
        <div class="stage2-mini-photos">
          <div class="project-thumb">${project.refImageUrl ? `<img src="${esc(project.refImageUrl)}" alt="Ref"/>` : '<span>Ref</span>'}</div>
          <div class="project-thumb">${project.redesignImageUrl ? `<img src="${esc(project.redesignImageUrl)}" alt="Redesign"/>` : '<span>Redesign</span>'}</div>
        </div>
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:17px;">${esc(project.sku)} — ${esc(project.productName)}</strong>
            ${statusBadge(project.status)}
          </div>
          <div style="font-size:12.5px;color:var(--muted);margin-top:3px;">
            ${esc(project.category)} &bull; ${project.dimL}×${project.dimW}×${project.dimH} cm &bull;
            Rangka: <strong>${calc.components[1].items.length}</strong> &bull;
            Anyaman: <strong>${calc.components[2].items.length}</strong> &bull;
            Aksesoris: <strong>${calc.components[4].items.length}</strong> &bull;
            Packing: <strong>${esc(calc.components[7].tierLabel)}</strong>
          </div>
        </div>
      </div>
      ${canEdit ? `
        <button type="button" class="btn btn-emerald" data-action="save-project-detail" data-id="${esc(project.id)}">
          ${ICONS.check} Simpan Proyek
        </button>
      ` : ''}
    </div>

    ${roleMeta.canSeePrices ? `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">HPP Murni</div>
          <div class="kpi-value num">${formatIDR(calc.pureHpp)}</div>
          <div class="kpi-sub">Snapshot tarif saat proyek dibuat</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Beban Produksi</div>
          <div class="kpi-value num">${formatIDR(calc.overheadCost)}</div>
          <div class="kpi-sub">Tier: ${esc(calc.overheadTierLabel)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total HPP Produksi</div>
          <div class="kpi-value num">${formatIDR(calc.totalHpp)}</div>
          <div class="kpi-sub">HPP Murni + Beban Produksi</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total HPP (USD)</div>
          <div class="kpi-value num">${formatUSD(calc.totalHppUsd)}</div>
          <div class="kpi-sub">Kurs ${formatIDR(calc.exchangeRateUsd)} / USD</div>
        </div>
      </div>
    ` : `
      <div class="alert alert-info">
        <div><strong>Antarmuka R&amp;D (Tanpa Tampilan Harga):</strong> Anda menyusun spesifikasi teknis, dimensi, berat bersih/kotor, batang pipa (600cm), luas anyaman, dan kebutuhan aksesoris. Tekan <strong>Simpan Proyek</strong> setelah mengisi komponen.</div>
      </div>
    `}

    <!-- RANGKA -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Rangka Pipa (Alu / Iron / SS + Tyrus)</strong>
          <div style="font-size:12px;color:var(--muted);">Standar 1 Batang = ${STANDARD_PIPE_LENGTH_CM} cm &bull; Total: <strong>${formatNum(calc.quantities.totalPipeBatang, 2)} Btg</strong> (${formatNum(calc.quantities.totalPipeNetKg, 2)} kg bersih / ${formatNum(calc.quantities.totalPipeGrossKg, 2)} kg kotor)</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          ${roleMeta.canSeePrices ? `<span class="badge badge-emerald num">${formatIDR(calc.components[1].total)}</span>` : ''}
          ${canEdit ? `<button type="button" class="btn btn-sm btn-primary" data-action="add-bom-frame" data-id="${esc(project.id)}">+ Tambah Pipa</button>` : ''}
        </div>
      </div>
      <div class="bom-section-body">
        <div class="frame-meta-bar">
          <div class="field">
            <label>Jenis Pengerjaan / Konstruksi</label>
            <select class="select" ${canEdit ? '' : 'disabled'} data-bom-frame-meta="frameConstruction">
              <option value="full_weave" ${calc.components[1].frameConstruction === 'full_weave' ? 'selected' : ''}>Full Weaving</option>
              <option value="exposed" ${calc.components[1].frameConstruction === 'exposed' ? 'selected' : ''}>Exposed</option>
            </select>
          </div>
          <div class="field">
            <label>Tyrus (pcs)${roleMeta.canSeePrices ? ` — ${formatIDR(calc.components[1].tyrusCost)}` : ''}</label>
            <input type="number" min="0" step="1" class="input" value="${calc.components[1].tyrusQty || 0}" ${canEdit ? '' : 'disabled'} data-bom-frame-meta="tyrusQty" />
          </div>
        </div>

        <div class="project-bento-cells" style="padding:0;margin-bottom:12px;">
          <div class="bento-cell">
            <small>Jenis Pengerjaan</small>
            <strong>${calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weaving'}</strong>
          </div>
          <div class="bento-cell">
            <small>Berat Bersih Aluminium${calc.components[1].ironNetKg > 0 ? ' / Iron' : ''}</small>
            <strong class="num">Aluminium: ${formatNum(calc.components[1].aluNetKg, 2)} kg${calc.components[1].ironNetKg > 0 ? ` &bull; Iron/SS: ${formatNum(calc.components[1].ironNetKg, 2)} kg` : ''}</strong>
          </div>
          ${roleMeta.canSeePrices ? `
            <div class="bento-cell">
              <small>Ongkos Rangka (${calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weaving'})</small>
              <strong class="num">${formatNum(calc.quantities.totalPipeNetKg, 2)} kg &times; ${formatIDR(calc.components[1].laborRate)} = ${formatIDR(calc.components[1].frameLaborTotal)}</strong>
            </div>
          ` : `
            <div class="bento-cell">
              <small>Total Berat Bersih Rangka</small>
              <strong class="num">${formatNum(calc.quantities.totalPipeNetKg, 2)} kg</strong>
            </div>
          `}
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Pilihan Pipa (Ketik Kode / Nama — DATA PIPA ALU-IRON-SS.csv)</th>
                <th class="num">Panjang (cm)</th>
                <th class="num">Batang</th>
                <th class="num">Berat Bersih (kg)</th>
                <th class="num">Susut (%)</th>
                <th class="num">Panjang Kotor (cm)</th>
                <th class="num">Berat Kotor (kg)</th>
                ${roleMeta.canSeePrices ? '<th class="num">Subtotal Pipa</th>' : ''}
                ${canEdit ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${calc.components[1].items.map((f, idx) => {
                const pipeDisplay = f.code || f.description
                  ? `${f.code ? f.code + ' — ' : ''}${f.description}${f.kgPerBatang ? ` (${f.kgPerBatang} kg/btg)` : ''}`
                  : '';
                return `
                <tr>
                  <td style="min-width:290px;">
                    <div class="combo-wrap">
                      <input
                        type="text"
                        class="input combo-input"
                        placeholder="Ketik kode atau nama pipa..."
                        value="${esc(pipeDisplay)}"
                        ${canEdit ? '' : 'disabled'}
                        data-combo-type="pipe"
                        data-combo-idx="${idx}"
                        autocomplete="off"
                      />
                      <span class="combo-caret">&#9662;</span>
                    </div>
                  </td>
                  <td class="num"><input type="number" step="1" class="input" style="width:90px;text-align:right;" value="${f.lengthCm || 0}" ${canEdit ? '' : 'disabled'} data-bom-frame="${idx}" data-field="lengthCm" /></td>
                  <td class="num">${formatNum(f.batangCount, 2)}</td>
                  <td class="num">
                    ${f.kgPerBatang
                      ? `<strong>${formatNum(f.netWeightKg, 3)}</strong>`
                      : `<input type="number" step="0.01" class="input" style="width:86px;text-align:right;" value="${f.manualNetWeightKg || 0}" ${canEdit ? '' : 'disabled'} data-bom-frame="${idx}" data-field="manualNetWeightKg" title="Input kg manual untuk Iron/SS" />`
                    }
                  </td>
                  <td class="num"><input type="number" step="0.5" class="input" style="width:74px;text-align:right;" value="${f.wastePct || 0}" ${canEdit ? '' : 'disabled'} data-bom-frame="${idx}" data-field="wastePct" /></td>
                  <td class="num" style="white-space:nowrap;">
                    <strong>${formatNum(f.grossLengthCm, 1)}</strong>
                    <div style="font-size:10.5px;color:var(--muted);">1 btg (${STANDARD_PIPE_LENGTH_CM}): ${formatNum(f.grossLengthPerBatangCm, 1)} cm (+${formatNum(f.wastePerBatangCm, 1)})</div>
                  </td>
                  <td class="num"><strong>${formatNum(f.grossWeightKg, 3)}</strong></td>
                  ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(f.subtotal)}</strong></td>` : ''}
                  ${canEdit ? `<td><button type="button" class="btn btn-sm btn-danger" data-action="del-bom-item" data-group="frames" data-idx="${idx}">Hapus</button></td>` : ''}
                </tr>
              `;
              }).join('') || `<tr><td colspan="9" style="text-align:center;color:var(--muted);">Belum ada item rangka.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- MATERIAL ANYAMAN -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Material Anyaman (DATA SYNTETIC - ROPE profil.csv)</strong>
          <div style="font-size:12px;color:var(--muted);">Kebutuhan kg, luas (m²), lapis &amp; susut (%)</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          ${roleMeta.canSeePrices ? `<span class="badge badge-emerald num">${formatIDR(calc.components[2].total)}</span>` : ''}
          ${canEdit ? `<button type="button" class="btn btn-sm btn-primary" data-action="add-bom-weaving-mat" data-id="${esc(project.id)}">+ Tambah Anyaman</button>` : ''}
        </div>
      </div>
      <div class="bom-section-body">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Profil Anyaman</th>
                <th class="num">Berat Bersih (kg)</th>
                <th class="num">Susut (%)</th>
                <th class="num">Berat Kotor (kg)</th>
                <th class="num">Luas (m²)</th>
                <th class="num">Lapis</th>
                ${roleMeta.canSeePrices ? '<th class="num">Harga / Kg</th><th class="num">Subtotal</th>' : ''}
                ${canEdit ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${calc.components[2].items.map((w, idx) => `
                <tr>
                  <td style="min-width:240px;">
                    <select class="select" ${canEdit ? '' : 'disabled'} data-bom-weavmat="${idx}" data-field="materialId">
                      <option value="">-- Pilih Profil --</option>
                      ${store.materials.weaving.map((mw) => `
                        <option value="${esc(mw.id)}" ${w.materialId === mw.id ? 'selected' : ''}>
                          [${esc(mw.category)}] ${esc(mw.name)}${roleMeta.canSeePrices ? ` (${formatIDR(mw.price)}/kg)` : ''}
                        </option>
                      `).join('')}
                    </select>
                  </td>
                  <td class="num"><input type="number" step="0.05" class="input" style="width:82px;text-align:right;" value="${w.weightKg || 0}" ${canEdit ? '' : 'disabled'} data-bom-weavmat="${idx}" data-field="weightKg" /></td>
                  <td class="num"><input type="number" step="0.5" class="input" style="width:72px;text-align:right;" value="${w.wastePct || 0}" ${canEdit ? '' : 'disabled'} data-bom-weavmat="${idx}" data-field="wastePct" /></td>
                  <td class="num"><strong>${formatNum(w.grossWeightKg, 2)}</strong></td>
                  <td class="num"><input type="number" step="0.05" class="input" style="width:80px;text-align:right;" value="${w.areaM2 || 0}" ${canEdit ? '' : 'disabled'} data-bom-weavmat="${idx}" data-field="areaM2" /></td>
                  <td class="num"><input type="number" step="1" class="input" style="width:66px;text-align:right;" value="${w.layers || 1}" ${canEdit ? '' : 'disabled'} data-bom-weavmat="${idx}" data-field="layers" /></td>
                  ${roleMeta.canSeePrices ? `
                    <td class="num"><input type="number" step="500" class="input" style="width:110px;text-align:right;" value="${w.unitPrice || 0}" ${canEdit && user.role !== 'rnd' ? '' : 'disabled'} data-bom-weavmat="${idx}" data-field="unitPrice" /></td>
                    <td class="num"><strong>${formatIDR(w.subtotal)}</strong></td>
                  ` : ''}
                  ${canEdit ? `<td><button type="button" class="btn btn-sm btn-danger" data-action="del-bom-item" data-group="weavingMaterials" data-idx="${idx}">Hapus</button></td>` : ''}
                </tr>
              `).join('') || `<tr><td colspan="9" style="text-align:center;color:var(--muted);">Belum ada material anyaman.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- ONGKOS ANYAM -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Motif &amp; Ongkos Anyam</strong>
          <div style="font-size:12px;color:var(--muted);">Pilihan motif &amp; jenis anyaman (tarif manual diisi Costing/Admin)</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          ${roleMeta.canSeePrices ? `<span class="badge badge-emerald num">${formatIDR(calc.components[3].total)}</span>` : ''}
          ${canEdit ? `<button type="button" class="btn btn-sm btn-primary" data-action="add-bom-weaving-labor" data-id="${esc(project.id)}">+ Tambah Motif</button>` : ''}
        </div>
      </div>
      <div class="bom-section-body">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Motif Anyaman</th>
                <th>Kategori Anyam</th>
                <th class="num">Qty</th>
                <th>Catatan</th>
                ${roleMeta.canSeePrices ? '<th class="num">Tarif Manual (IDR)</th><th class="num">Subtotal</th>' : ''}
                ${canEdit ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${calc.components[3].items.map((wl, idx) => `
                <tr>
                  <td>
                    <select class="select" ${canEdit ? '' : 'disabled'} data-bom-weavlabor="${idx}" data-field="motif">
                      ${WEAVING_MOTIFS.map((m) => `<option value="${esc(m)}" ${wl.motif === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
                    </select>
                  </td>
                  <td>
                    <select class="select" ${canEdit ? '' : 'disabled'} data-bom-weavlabor="${idx}" data-field="laborType">
                      ${WEAVING_LABOR_TYPES.map((lt) => `<option value="${esc(lt)}" ${wl.laborType === lt ? 'selected' : ''}>${esc(lt)}</option>`).join('')}
                    </select>
                  </td>
                  <td class="num"><input type="number" step="1" class="input" style="width:72px;text-align:right;" value="${wl.qty || 1}" ${canEdit ? '' : 'disabled'} data-bom-weavlabor="${idx}" data-field="qty" /></td>
                  <td><input class="input" value="${esc(wl.notes || '')}" ${canEdit ? '' : 'disabled'} data-bom-weavlabor="${idx}" data-field="notes" placeholder="Bagian sandaran/dudukan" /></td>
                  ${roleMeta.canSeePrices ? `
                    <td class="num"><input type="number" step="1000" class="input" style="width:120px;text-align:right;" value="${wl.manualTariff || 0}" ${canEdit ? '' : 'disabled'} data-bom-weavlabor="${idx}" data-field="manualTariff" /></td>
                    <td class="num"><strong>${formatIDR(wl.subtotal)}</strong></td>
                  ` : ''}
                  ${canEdit ? `<td><button type="button" class="btn btn-sm btn-danger" data-action="del-bom-item" data-group="weavingLabors" data-idx="${idx}">Hapus</button></td>` : ''}
                </tr>
              `).join('') || `<tr><td colspan="7" style="text-align:center;color:var(--muted);">Belum ada item ongkos anyam.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- AKSESORIS & HARDWARE -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Aksesoris &amp; Hardware (DATA aksesories.csv)</strong>
          <div style="font-size:12px;color:var(--muted);">Pilih dari master (${store.materials.accessories.length} item) atau input custom</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          ${roleMeta.canSeePrices ? `<span class="badge badge-emerald num">${formatIDR(calc.components[4].total)}</span>` : ''}
          ${canEdit ? `<button type="button" class="btn btn-sm btn-primary" data-action="add-bom-acc" data-id="${esc(project.id)}">+ Tambah Aksesoris</button>` : ''}
        </div>
      </div>
      <div class="bom-section-body">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Pilihan Aksesoris (Ketik Kode / Nama)</th>
                <th>Deskripsi Custom</th>
                <th class="num">Qty</th>
                ${roleMeta.canSeePrices ? '<th class="num">Harga Satuan</th><th class="num">Subtotal</th>' : ''}
                ${canEdit ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${calc.components[4].items.map((a, idx) => {
                const accDisplay = a.materialId && a.materialId !== 'custom'
                  ? `${a.code ? a.code + ' — ' : ''}${a.description}`
                  : (a.code === 'CUSTOM' ? 'CUSTOM' : '');
                return `
                <tr>
                  <td style="min-width:280px;">
                    <div class="combo-wrap">
                      <input
                        type="text"
                        class="input combo-input"
                        placeholder="Ketik kode atau nama aksesoris..."
                        value="${esc(accDisplay)}"
                        ${canEdit ? '' : 'disabled'}
                        data-combo-type="acc"
                        data-combo-idx="${idx}"
                        autocomplete="off"
                      />
                      <span class="combo-caret">&#9662;</span>
                    </div>
                  </td>
                  <td><input class="input" value="${esc(a.description || '')}" ${canEdit ? '' : 'disabled'} data-bom-acc="${idx}" data-field="description" /></td>
                  <td class="num"><input type="number" step="1" class="input" style="width:76px;text-align:right;" value="${a.qty || 1}" ${canEdit ? '' : 'disabled'} data-bom-acc="${idx}" data-field="qty" /></td>
                  ${roleMeta.canSeePrices ? `
                    <td class="num"><input type="number" step="500" class="input" style="width:110px;text-align:right;" value="${a.unitPrice || 0}" ${canEdit ? '' : 'disabled'} data-bom-acc="${idx}" data-field="unitPrice" /></td>
                    <td class="num"><strong>${formatIDR(a.subtotal)}</strong></td>
                  ` : ''}
                  ${canEdit ? `<td><button type="button" class="btn btn-sm btn-danger" data-action="del-bom-item" data-group="accessories" data-idx="${idx}">Hapus</button></td>` : ''}
                </tr>
              `;
              }).join('') || `<tr><td colspan="6" style="text-align:center;color:var(--muted);">Belum ada item aksesoris.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- POWDER COATING & PACKING -->
    <div class="grid-2" style="margin-bottom:16px;">
      <div class="bom-section" style="margin-bottom:0;">
        <div class="bom-section-head">
          <strong>Powder Coating</strong>
          ${roleMeta.canSeePrices ? `<span class="badge badge-emerald num">${formatIDR(calc.components[5].total)}</span>` : ''}
        </div>
        <div class="bom-section-body">
          <div class="field" style="margin-bottom:10px;">
            <label>Jenis Coating</label>
            <select class="select" ${canEdit ? '' : 'disabled'} data-bom-coating="type">
              <option value="none" ${project.bom?.coating?.type === 'none' ? 'selected' : ''}>Tanpa Coating</option>
              <option value="std_full_weaving" ${project.bom?.coating?.type === 'std_full_weaving' ? 'selected' : ''}>Coating Standar Full Weaving (Auto Berat Pipa)</option>
              <option value="frame_exposed" ${project.bom?.coating?.type === 'frame_exposed' ? 'selected' : ''}>Coating Frame Exposed (Input Manual)</option>
              <option value="wood_grain" ${project.bom?.coating?.type === 'wood_grain' ? 'selected' : ''}>Coating Wood Grain Effect (Auto Berat Pipa)</option>
            </select>
          </div>
          ${roleMeta.canSeePrices && project.bom?.coating?.type === 'frame_exposed' ? `
            <div class="field">
              <label>Nominal Biaya Coating Exposed (IDR)</label>
              <input type="number" step="1000" class="input" value="${project.bom?.coating?.manualCost || 0}" ${canEdit ? '' : 'disabled'} data-bom-coating="manualCost" />
            </div>
          ` : ''}
          <p style="font-size:12px;color:var(--muted);margin:8px 0 0;">
            Dasar berat total pipa: <strong>${formatNum(calc.components[5].weightForCoating, 2)} kg</strong>
            ${roleMeta.canSeePrices && calc.components[5].coatingRateApplied ? ` × ${formatIDR(calc.components[5].coatingRateApplied)}/kg` : ''}
          </p>
        </div>
      </div>

      <div class="bom-section" style="margin-bottom:0;">
        <div class="bom-section-head">
          <strong>Packing (Selectable Tier)</strong>
          ${roleMeta.canSeePrices ? `<span class="badge badge-emerald num">${formatIDR(calc.components[7].total)}</span>` : ''}
        </div>
        <div class="bom-section-body">
          <div class="field">
            <label>Pilih Tier Packing Produk</label>
            <select class="select" ${canEdit ? '' : 'disabled'} data-bom-packing="tierId">
              <option value="">-- Pilih Tier Packing --</option>
              ${(rates.packingTiers || []).map((t) => `
                <option value="${esc(t.id)}" ${project.bom?.packing?.tierId === t.id ? 'selected' : ''}>
                  ${esc(t.label)}${roleMeta.canSeePrices ? ` — ${formatIDR(t.price)}` : ''}
                </option>
              `).join('')}
            </select>
          </div>
        </div>
      </div>
    </div>

    <!-- WOODEN / TEAK + SIMILAR PRODUCT COMPARATOR -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Wooden / Teak Wood</strong>
          <div style="font-size:12px;color:var(--muted);">Teak Frame, Top Teak, Komponen Teak + Pembanding Produk Sejenis</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          ${roleMeta.canSeePrices ? `<span class="badge badge-emerald num">${formatIDR(calc.components[6].total)}</span>` : ''}
          ${canEdit ? `<button type="button" class="btn btn-sm btn-primary" data-action="add-bom-teak" data-id="${esc(project.id)}">+ Tambah Komponen Kayu</button>` : ''}
        </div>
      </div>
      <div class="bom-section-body">
        <div class="table-wrap" style="margin-bottom:14px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Jenis Teak</th>
                <th>Keterangan Bagian</th>
                <th class="num">Qty</th>
                ${roleMeta.canSeePrices ? '<th class="num">Material Kayu</th><th class="num">Ongkos Kerja</th><th class="num">Bahan Finishing</th><th class="num">Subtotal</th>' : ''}
                ${canEdit ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${calc.components[6].items.map((t, idx) => `
                <tr>
                  <td>
                    <select class="select" ${canEdit ? '' : 'disabled'} data-bom-teak="${idx}" data-field="teakType">
                      ${TEAK_TYPES.map((tt) => `<option value="${esc(tt)}" ${t.teakType === tt ? 'selected' : ''}>${esc(tt)}</option>`).join('')}
                    </select>
                  </td>
                  <td><input class="input" value="${esc(t.description || '')}" ${canEdit ? '' : 'disabled'} data-bom-teak="${idx}" data-field="description" /></td>
                  <td class="num"><input type="number" step="1" class="input" style="width:68px;text-align:right;" value="${t.qty || 1}" ${canEdit ? '' : 'disabled'} data-bom-teak="${idx}" data-field="qty" /></td>
                  ${roleMeta.canSeePrices ? `
                    <td class="num"><input type="number" step="5000" class="input" style="width:110px;text-align:right;" value="${t.woodMaterialCost || 0}" ${canEdit ? '' : 'disabled'} data-bom-teak="${idx}" data-field="woodMaterialCost" /></td>
                    <td class="num"><input type="number" step="5000" class="input" style="width:110px;text-align:right;" value="${t.laborCost || 0}" ${canEdit ? '' : 'disabled'} data-bom-teak="${idx}" data-field="laborCost" /></td>
                    <td class="num"><input type="number" step="5000" class="input" style="width:110px;text-align:right;" value="${t.finishingMaterialCost || 0}" ${canEdit ? '' : 'disabled'} data-bom-teak="${idx}" data-field="finishingMaterialCost" /></td>
                    <td class="num"><strong>${formatIDR(t.subtotal)}</strong></td>
                  ` : ''}
                  ${canEdit ? `<td><button type="button" class="btn btn-sm btn-danger" data-action="del-bom-item" data-group="teakItems" data-idx="${idx}">Hapus</button></td>` : ''}
                </tr>
              `).join('') || `<tr><td colspan="8" style="text-align:center;color:var(--muted);">Tidak ada komponen kayu / teak.</td></tr>`}
            </tbody>
          </table>
        </div>

        <div style="background:var(--surface-soft);border:1px solid var(--line);border-radius:10px;padding:12px 14px;">
          <strong style="font-size:12.5px;">Pembanding Produk Kayu/Teak Sejenis di Database:</strong>
          ${similarTeak.length ? `
            <div style="display:grid;gap:6px;margin-top:8px;">
              ${similarTeak.map((sp) => {
                const sc = calculateProjectCosting(sp);
                return `
                  <div style="display:flex;justify-content:space-between;font-size:12px;border-bottom:1px dashed var(--line);padding-bottom:4px;">
                    <span><strong>${esc(sp.sku)}</strong> — ${esc(sp.productName)} (${sp.dimL}×${sp.dimW}×${sp.dimH} cm)</span>
                    <span>${(sp.bom?.teakItems || []).map((x) => `${esc(x.teakType)}: ${esc(x.description)}`).join(', ')} ${roleMeta.canSeePrices ? ` &bull; <strong>${formatIDR(sc.components[6].total)}</strong>` : ''}</span>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<p style="font-size:12px;color:var(--muted);margin:4px 0 0;">Belum ada proyek kayu sejenis lainnya sebagai pembanding.</p>`}
        </div>
      </div>
    </div>
  `;

  // --- TAHAP 3 VIEW: Uji Kualitas & Revisi Workshop ---
  const renderStage3 = () => `
    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Checklist Uji Kualitas Sampel (QC)</h3>
            <p class="card-subtitle">Pastikan seluruh poin uji fisik &amp; dimensi telah diverifikasi sebelum finalisasi HPP.</p>
          </div>
          <span class="badge ${qcCheckedCount === QC_CHECKLIST_ITEMS.length ? 'badge-emerald' : 'badge-amber'} num">${qcCheckedCount} / ${QC_CHECKLIST_ITEMS.length} Lulus</span>
        </div>

        <div class="qc-checklist">
          ${QC_CHECKLIST_ITEMS.map((item) => `
            <label class="qc-item ${qcChecklist[item.key] ? 'checked' : ''}">
              <input type="checkbox" ${qcChecklist[item.key] ? 'checked' : ''} ${canEdit ? '' : 'disabled'} data-qc-check="${esc(item.key)}" />
              <span>${esc(item.label)}</span>
            </label>
          `).join('')}
        </div>

        <div class="field" style="margin-top:14px;">
          <label>Catatan Uji Kualitas &amp; Revisi Workshop</label>
          <textarea class="textarea" style="min-height:96px;" ${canEdit ? '' : 'disabled'} data-qc-notes="true" placeholder="Catat hasil uji beban, perubahan ukuran pipa, atau revisi anyaman...">${esc(project.bom?.qcNotes || '')}</textarea>
        </div>

        <div class="field" style="margin-top:10px;">
          <label>Catatan Umum Produk</label>
          <textarea class="textarea" ${canEdit ? '' : 'disabled'} data-proj-field="notes">${esc(project.notes || '')}</textarea>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Ringkasan Spesifikasi Workshop &amp; Sampel</h3>
            <p class="card-subtitle">Verifikasi kebutuhan bahan hasil Tahap 2 &amp; dokumentasi foto.</p>
          </div>
          ${canEdit ? `<button type="button" class="btn btn-sm" data-action="stage-back" data-id="${esc(project.id)}" data-stage="2">Edit BOM</button>` : ''}
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div class="project-thumb" style="height:130px;border:1px dashed #cbd5e1;border-radius:10px;">
            ${project.refImageUrl ? `<img src="${esc(project.refImageUrl)}" alt="Referensi"/>` : '<span>Foto Referensi</span>'}
          </div>
          <div class="project-thumb" style="height:130px;border:1px dashed #cbd5e1;border-radius:10px;">
            ${project.redesignImageUrl ? `<img src="${esc(project.redesignImageUrl)}" alt="Re-Design"/>` : '<span>Foto Re-Design</span>'}
          </div>
        </div>

        <div class="project-bento-cells" style="padding:0;margin-bottom:14px;">
          <div class="bento-cell">
            <small>Total Pipa Rangka</small>
            <strong class="num">${formatNum(calc.quantities.totalPipeBatang, 2)} Btg (${formatNum(calc.quantities.totalPipeGrossKg, 2)} kg)</strong>
          </div>
          <div class="bento-cell">
            <small>Total Anyaman</small>
            <strong class="num">${formatNum(calc.quantities.totalWeavingGrossKg, 2)} kg kotor</strong>
          </div>
          <div class="bento-cell">
            <small>Konstruksi &amp; Tyrus</small>
            <strong>${calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weave'} &bull; ${calc.components[1].tyrusQty} pcs</strong>
          </div>
          <div class="bento-cell">
            <small>Motif Anyaman</small>
            <strong>${calc.components[3].items.map((x) => esc(x.motif)).join(', ') || '-'}</strong>
          </div>
          <div class="bento-cell">
            <small>Aksesoris</small>
            <strong class="num">${calc.components[4].items.length} jenis</strong>
          </div>
          <div class="bento-cell">
            <small>Tier Packing</small>
            <strong>${esc(calc.components[7].tierLabel)}</strong>
          </div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" data-action="print-workshop" data-id="${esc(project.id)}">${ICONS.printer} Cetak Spec Workshop (.PDF)</button>
          <button type="button" class="btn btn-sm" data-action="export-jpeg" data-id="${esc(project.id)}">${ICONS.download} Download Kartu (.JPEG)</button>
        </div>
      </div>
    </div>
  `;

  // --- FINALISASI HPP VIEW (Gabungan Finalisasi HPP, Approval & Serah Terima Produksi) ---
  const renderStage4 = () => {
    const maxComp = Math.max(1, ...Object.values(calc.components).map((c) => c.total));
    return `
      ${roleMeta.canSeePrices ? `
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">HPP Murni (1–7)</div>
            <div class="kpi-value num">${formatIDR(calc.pureHpp)}</div>
            <div class="kpi-sub">Total komponen material &amp; kerja</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Beban Produksi</div>
            <div class="kpi-value num">${formatIDR(calc.overheadCost)}</div>
            <div class="kpi-sub">Tier: ${esc(calc.overheadTierLabel)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total HPP Produksi</div>
            <div class="kpi-value num">${formatIDR(calc.totalHpp)}</div>
            <div class="kpi-sub">HPP Murni + Beban Produksi</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total HPP (USD)</div>
            <div class="kpi-value num" style="color:var(--accent);">${formatUSD(calc.totalHppUsd)}</div>
            <div class="kpi-sub">Kurs ${formatIDR(calc.exchangeRateUsd)} / USD</div>
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:16px;">
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Struktur Biaya 7 Komponen</h3>
                <p class="card-subtitle">Distribusi komponen pembentuk HPP dengan tarif snapshot proyek.</p>
              </div>
              ${!isLocked && canEditCostingInStage4 ? `
                <button type="button" class="btn btn-sm" data-action="sync-project-snapshot" data-id="${esc(project.id)}">Tarik Tarif Terbaru</button>
              ` : ''}
            </div>
            ${Object.values(calc.components).map((c) => {
              const pct = Math.round((c.total / maxComp) * 100);
              return `
                <div class="cost-bar-row">
                  <span>${esc(c.label)}</span>
                  <div class="cost-bar-track"><div class="cost-bar-fill" style="width:${pct}%"></div></div>
                  <strong class="num" style="text-align:right;">${formatIDR(c.total)}</strong>
                </div>
              `;
            }).join('')}
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Finalisasi Kurs &amp; Pengajuan Owner</h3>
                <p class="card-subtitle">Atur kurs final lalu cetak form tanda tangan fisik Owner.</p>
              </div>
              ${statusBadge(project.status)}
            </div>

            <div class="form-grid" style="margin-bottom:14px;">
              <div class="field">
                <label>Kurs Standar (IDR / USD)</label>
                <input type="number" step="100" min="1000" class="input" value="${calc.exchangeRateUsd}" ${canEditCostingInStage4 ? '' : 'disabled'} data-costing-id="${esc(project.id)}" data-costing-field="exchangeRateUsd" />
              </div>
            </div>

            <div class="project-price-strip" style="grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
              <div><small>Total HPP (IDR)</small><strong class="num">${formatIDR(calc.totalHpp)}</strong></div>
              <div><small>Total HPP (USD)</small><strong class="num" style="color:var(--accent);">${formatUSD(calc.totalHppUsd)}</strong></div>
            </div>

            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn" data-action="print-approval" data-id="${esc(project.id)}">${ICONS.printer} Cetak Form Approval Owner</button>
              ${!isLocked && roleMeta.canApprove ? `
                <button type="button" class="btn btn-emerald" data-action="approve-project" data-id="${esc(project.id)}">${ICONS.check} Approve &amp; Kunci Proyek</button>
              ` : ''}
              ${isLocked && user.role === 'admin' ? `
                <button type="button" class="btn btn-danger" data-action="unlock-project" data-id="${esc(project.id)}">Buka Kunci (Admin)</button>
              ` : ''}
            </div>
          </div>
        </div>
      ` : ''}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">Ringkasan Finalisasi &amp; Serah Terima Produksi — ${esc(project.sku)}</h3>
            <p class="card-subtitle">
              ${isLocked
                ? `Resmi disetujui oleh <strong>${esc(project.approvedBy || 'Owner / Admin')}</strong>${project.approvedAt ? ` pada ${new Date(project.approvedAt).toLocaleString('id-ID')}` : ''}.`
                : 'Dossier spesifikasi teknis 7 komponen siap cetak, ekspor JPEG, dan persetujuan produksi.'}
            </p>
          </div>
          ${statusBadge(project.status)}
        </div>

        <div class="grid-2" style="margin-bottom:16px;">
          <div>
            <div class="project-bento-cells" style="padding:0;">
              <div class="bento-cell"><small>SKU / Kategori</small><strong>${esc(project.sku)} &bull; ${esc(project.category)}</strong></div>
              <div class="bento-cell"><small>Nama Produk</small><strong>${esc(project.productName)}</strong></div>
              <div class="bento-cell"><small>Dimensi (L×W×H)</small><strong class="num">${project.dimL} × ${project.dimW} × ${project.dimH} cm</strong></div>
              <div class="bento-cell"><small>Konstruksi Rangka</small><strong>${calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weave'} (Tyrus ${calc.components[1].tyrusQty} pcs)</strong></div>
              <div class="bento-cell"><small>Total Pipa</small><strong class="num">${formatNum(calc.quantities.totalPipeBatang, 2)} Btg (${formatNum(calc.quantities.totalPipeGrossKg, 2)} kg)</strong></div>
              <div class="bento-cell"><small>Total Anyaman</small><strong class="num">${formatNum(calc.quantities.totalWeavingGrossKg, 2)} kg kotor</strong></div>
            </div>
          </div>

          <div class="grid-2">
            <div class="project-thumb" style="height:170px;border:1px solid var(--line);border-radius:12px;">
              ${project.refImageUrl ? `<img src="${esc(project.refImageUrl)}" alt="Referensi"/>` : '<span>Foto Referensi</span>'}
            </div>
            <div class="project-thumb" style="height:170px;border:1px solid var(--line);border-radius:12px;">
              ${project.redesignImageUrl ? `<img src="${esc(project.redesignImageUrl)}" alt="Re-Design"/>` : '<span>Foto Re-Design</span>'}
            </div>
          </div>
        </div>

        <div class="table-wrap" style="margin-bottom:14px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Komponen</th>
                <th>Ringkasan Spesifikasi Bahan</th>
                ${roleMeta.canSeePrices ? '<th class="num">Total Biaya</th>' : ''}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Rangka Pipa</strong></td>
                <td>${calc.components[1].items.map((f) => `${esc(f.code || f.description)} (${f.lengthCm} cm / ${formatNum(f.grossWeightKg, 2)} kg)`).join(', ') || '-'}</td>
                ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(calc.components[1].total)}</strong></td>` : ''}
              </tr>
              <tr>
                <td><strong>Material Anyaman</strong></td>
                <td>${calc.components[2].items.map((w) => `${esc(w.name)} (${formatNum(w.grossWeightKg, 2)} kg, ${w.areaM2 || 0} m²)`).join(', ') || '-'}</td>
                ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(calc.components[2].total)}</strong></td>` : ''}
              </tr>
              <tr>
                <td><strong>Motif &amp; Ongkos Anyam</strong></td>
                <td>${calc.components[3].items.map((wl) => `${esc(wl.motif)} (${esc(wl.laborType)}, qty ${wl.qty})`).join(', ') || '-'}</td>
                ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(calc.components[3].total)}</strong></td>` : ''}
              </tr>
              <tr>
                <td><strong>Aksesoris &amp; Hardware</strong></td>
                <td>${calc.components[4].items.map((a) => `${esc(a.description || a.code)} (${a.qty} ${esc(a.unit || 'Pcs')})`).join(', ') || '-'}</td>
                ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(calc.components[4].total)}</strong></td>` : ''}
              </tr>
              <tr>
                <td><strong>Powder Coating</strong></td>
                <td>${esc(project.bom?.coating?.type || 'none')} (${formatNum(calc.components[5].weightForCoating, 2)} kg)</td>
                ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(calc.components[5].total)}</strong></td>` : ''}
              </tr>
              <tr>
                <td><strong>Wooden / Teak</strong></td>
                <td>${calc.components[6].items.map((t) => `${esc(t.teakType)} — ${esc(t.description)} (qty ${t.qty})`).join(', ') || '-'}</td>
                ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(calc.components[6].total)}</strong></td>` : ''}
              </tr>
              <tr>
                <td><strong>Packing</strong></td>
                <td>${esc(calc.components[7].tierLabel)}</td>
                ${roleMeta.canSeePrices ? `<td class="num"><strong>${formatIDR(calc.components[7].total)}</strong></td>` : ''}
              </tr>
            </tbody>
          </table>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" data-action="export-jpeg" data-id="${esc(project.id)}">${ICONS.download} Download Kartu (.JPEG)</button>
          <button type="button" class="btn" data-action="print-workshop" data-id="${esc(project.id)}">${ICONS.printer} Cetak Spec Workshop (.PDF)</button>
          ${roleMeta.canSeePrices ? `<button type="button" class="btn" data-action="print-approval" data-id="${esc(project.id)}">${ICONS.printer} Cetak Form Approval Owner</button>` : ''}
        </div>
      </div>
    `;
  };

  let stageContent = '';
  if (activeStage === 1) stageContent = renderStage1();
  else if (activeStage === 2) stageContent = renderStage2();
  else if (activeStage === 3) stageContent = renderStage3();
  else stageContent = renderStage4();

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap;">
      <button type="button" class="btn" data-action="nav" data-route="projects">&larr; Daftar Proyek</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn" data-action="export-jpeg" data-id="${esc(project.id)}">${ICONS.download} Kartu (.JPEG)</button>
        <button type="button" class="btn" data-action="print-workshop" data-id="${esc(project.id)}">${ICONS.printer} Spec Workshop</button>
        ${roleMeta.canSeePrices ? `
          <button type="button" class="btn" data-action="print-approval" data-id="${esc(project.id)}">${ICONS.printer} Form Approval</button>
        ` : ''}
        ${isLocked && user.role === 'admin' ? `
          <button type="button" class="btn btn-danger" data-action="unlock-project" data-id="${esc(project.id)}">Buka Kunci (Admin)</button>
        ` : ''}
      </div>
    </div>

    ${isLocked ? `
      <div class="alert alert-success">
        <div><strong>Proyek Approved &amp; Terkunci:</strong> Disetujui oleh <strong>${esc(project.approvedBy || 'Admin')}</strong>. Snapshot tarif &amp; BOM terkunci sebagai single source of truth bagi Sales &amp; Produksi.</div>
      </div>
    ` : ''}

    <!-- Connected Visual Workflow Stepper (Title Only) -->
    <div class="stage-stepper-panel">
      <div class="stage-stepper">
        ${RND_STAGES.map((st, idx) => {
          const isDone = activeStage > st.stage;
          const isCurr = activeStage === st.stage;
          const cls = isDone ? 'done' : isCurr ? 'current' : '';
          const statusText = isDone ? 'Selesai' : isCurr ? 'Aktif / Sedang Dikerjakan' : 'Berikutnya';
          return `
            <button type="button" class="stage-step ${cls}" data-action="${canEdit ? 'set-stage' : 'preview-stage'}" data-id="${esc(project.id)}" data-stage="${st.stage}">
              <span class="stage-node-row">
                <span class="stage-node">${isDone ? ICONS.check : `<span class="stage-node-num">${idx + 1}</span>`}</span>
                ${idx < RND_STAGES.length - 1 ? `<span class="stage-connector ${isDone ? 'done' : ''}"></span>` : ''}
              </span>
              <strong>${esc(st.title)}</strong>
              <small>${statusText}</small>
            </button>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Distinct Stage Hero Banner -->
    <div class="stage-banner stage-theme-${activeStage}">
      <div>
        <span class="stage-banner-pill">${esc(stageMeta.badge)}</span>
        <h3 style="margin-top:6px;">${esc(stageObj.title)}</h3>
        <p>${esc(stageMeta.desc)}</p>
      </div>
      <div class="stage-banner-meta">
        <div><strong>${esc(project.sku)}</strong> &bull; ${esc(project.productName)}</div>
        <small>${canEdit ? 'Mode Edit Aktif' : 'Mode Review (Read-Only)'}</small>
      </div>
    </div>

    ${stageContent}

    ${renderStageNavFooter()}
  `;
}

// ---------------------------------------------------------------------------
// Costing & Margin Simulator (Costing & Admin Only)
// ---------------------------------------------------------------------------
export function renderCostingModule(state, store) {
  const projects = store.db.projects;
  const selectedId = state.costingProjectId || projects[0]?.id;
  const project = projects.find((p) => p.id === selectedId);
  if (!project) {
    return `<div class="card"><p>Belum ada proyek untuk dikalkulasi.</p></div>`;
  }

  const calc = calculateProjectCosting(project);
  const roleMeta = getEffectiveRoleMeta(state.currentUser);
  const isLocked = project.status === 'approved';
  const canEdit = roleMeta.canEditCosting && (!isLocked || state.currentUser.role === 'admin');
  const maxComp = Math.max(1, ...Object.values(calc.components).map((c) => c.total));

  return `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">Kalkulasi Costing &amp; Konversi Kurs HPP</h3>
          <p class="card-subtitle">Menggunakan formula terkunci <code>hpp-formula-guard</code> dan tarif snapshot masing-masing proyek.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <select class="select" style="width:280px;" data-action="select-costing-project">
            ${projects.map((p) => `<option value="${esc(p.id)}" ${p.id === project.id ? 'selected' : ''}>${esc(p.sku)} — ${esc(p.productName)} (${p.status})</option>`).join('')}
          </select>
          <button type="button" class="btn" data-action="open-project" data-id="${esc(project.id)}">Edit BOM</button>
          <button type="button" class="btn btn-primary" data-action="print-approval" data-id="${esc(project.id)}">Cetak Form Approval Owner</button>
        </div>
      </div>

      <div class="grid-2">
        <div>
          <h4 style="margin-bottom:12px;">Distribusi 7 Komponen Biaya + Overhead</h4>
          ${Object.values(calc.components).map((c) => {
            const pct = Math.round((c.total / maxComp) * 100);
            return `
              <div class="cost-bar-row">
                <span>${esc(c.label)}</span>
                <div class="cost-bar-track"><div class="cost-bar-fill" style="width:${pct}%"></div></div>
                <strong class="num" style="text-align:right;">${formatIDR(c.total)}</strong>
              </div>
            `;
          }).join('')}
          <div class="cost-bar-row" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line);">
            <span><strong>HPP Murni (1–7)</strong></span>
            <span></span>
            <strong class="num" style="text-align:right;">${formatIDR(calc.pureHpp)}</strong>
          </div>
          <div class="cost-bar-row">
            <span>Beban Produksi (${esc(calc.overheadTierLabel)})</span>
            <span></span>
            <strong class="num" style="text-align:right;">${formatIDR(calc.overheadCost)}</strong>
          </div>
          <div class="cost-bar-row" style="font-size:15px;color:var(--accent);">
            <span><strong>TOTAL HPP PRODUKSI</strong></span>
            <span></span>
            <strong class="num" style="text-align:right;">${formatIDR(calc.totalHpp)}</strong>
          </div>
        </div>

        <div style="background:var(--surface-soft);border:1px solid var(--line);border-radius:14px;padding:18px;">
          <h4 style="margin-bottom:12px;">Parameter Kurs HPP</h4>
          <div class="form-grid" style="margin-bottom:16px;">
            <div class="field">
              <label>Kurs Standar R&amp;D (IDR / USD)</label>
              <input type="number" step="100" min="1000" class="input" value="${calc.exchangeRateUsd}" ${canEdit ? '' : 'disabled'} data-costing-id="${esc(project.id)}" data-costing-field="exchangeRateUsd" />
            </div>
          </div>

          <div class="project-price-strip" style="grid-template-columns:1fr 1fr;gap:12px;padding:14px;">
            <div>
              <small>Total HPP (IDR)</small>
              <strong class="num" style="font-size:16px;">${formatIDR(calc.totalHpp)}</strong>
            </div>
            <div>
              <small>Total HPP (USD)</small>
              <strong class="num" style="font-size:18px;color:var(--accent);">${formatUSD(calc.totalHppUsd)}</strong>
            </div>
          </div>

          ${!isLocked ? `
            <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
              <span style="font-size:12px;color:var(--muted);">Tarif snapshot proyek ini: Full Weaving ${formatIDR(project.rateSnapshot?.frameFullWeavingPrice)}/kg</span>
              <button type="button" class="btn btn-sm" data-action="sync-project-snapshot" data-id="${esc(project.id)}">Tarik Tarif Master Terbaru</button>
            </div>
          ` : `<p style="font-size:12px;color:var(--muted);margin-top:12px;">Proyek terkunci (Approved). Snapshot tarif tidak terpengaruh oleh pembaruan Master Tarif.</p>`}
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Separated Master Material CSV Manager (3 Tabs)
// ---------------------------------------------------------------------------
export function renderMaterialsManager(state, store) {
  const user = state.currentUser;
  const roleMeta = getEffectiveRoleMeta(user);
  const activeTab = state.materialTab || 'accessories';
  const q = (state.materialSearch || '').toLowerCase();

  const tabsMeta = [
    { id: 'accessories', label: '1. Aksesoris & Hardware', file: 'DATA aksesories.csv', count: store.materials.accessories.length },
    { id: 'pipes', label: '2. Pipa Alu / Iron / SS', file: 'DATA PIPA ALU-IRON-SS.csv', count: store.materials.pipes.length },
    { id: 'weaving', label: '3. Synthetic Rattan & Rope', file: 'DATA SYNTETIC - ROPE profil.csv', count: store.materials.weaving.length },
  ];

  const currentTabInfo = tabsMeta.find((t) => t.id === activeTab) || tabsMeta[0];

  let tableHtml = '';
  if (activeTab === 'accessories') {
    const rows = store.materials.accessories.filter((it) =>
      !q || it.code.toLowerCase().includes(q) || it.description.toLowerCase().includes(q)
    );
    tableHtml = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Kode</th>
            <th>Deskripsi Aksesoris</th>
            <th>Satuan</th>
            ${roleMeta.canSeePrices ? '<th class="num">Harga / Pcs (IDR)</th>' : ''}
            ${roleMeta.canEditMaster ? '<th>Aksi</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${rows.map((it) => `
            <tr>
              <td><strong>${esc(it.code)}</strong></td>
              <td>${esc(it.description)}</td>
              <td>${esc(it.unit)}</td>
              ${roleMeta.canSeePrices ? `
                <td class="num">
                  ${roleMeta.canEditMaster
                    ? `<input type="number" step="500" class="input" style="width:120px;text-align:right;" value="${it.price}" data-mat-edit="accessories" data-id="${esc(it.id)}" data-field="price" />`
                    : `${it.missingPrice ? '<span class="badge badge-amber">Belum ada harga</span>' : formatIDR(it.price)}`
                  }
                </td>
              ` : ''}
              ${roleMeta.canEditMaster ? `<td style="white-space:nowrap;">
                <button type="button" class="btn btn-sm" data-action="open-edit-material" data-tab="accessories" data-id="${esc(it.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger" data-action="del-material" data-tab="accessories" data-id="${esc(it.id)}">Hapus</button>
              </td>` : ''}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else if (activeTab === 'pipes') {
    const rows = store.materials.pipes.filter((it) =>
      !q || it.code.toLowerCase().includes(q) || it.description.toLowerCase().includes(q) || it.section.toLowerCase().includes(q)
    );
    tableHtml = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Logam</th>
            <th>Kategori Profil</th>
            <th>Kode</th>
            <th>Deskripsi Pipa / Besi</th>
            <th class="num">Kg / Batang (600cm)</th>
            <th>Satuan</th>
            ${roleMeta.canEditMaster ? '<th>Aksi</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${rows.map((it) => `
            <tr>
              <td><span class="badge ${it.metalGroup === 'Aluminium' ? 'badge-blue' : 'badge-slate'}">${esc(it.metalGroup)}</span></td>
              <td>${esc(it.section)}</td>
              <td><strong>${esc(it.code)}</strong></td>
              <td>${esc(it.description)}</td>
              <td class="num">
                ${roleMeta.canEditMaster
                  ? `<input type="number" step="0.01" class="input" style="width:96px;text-align:right;" value="${it.kgPerBatang ?? ''}" placeholder="-" data-mat-edit="pipes" data-id="${esc(it.id)}" data-field="kgPerBatang" />`
                  : (it.kgPerBatang ? formatNum(it.kgPerBatang, 2) : '-')
                }
              </td>
              <td>${esc(it.unit)}</td>
              ${roleMeta.canEditMaster ? `<td style="white-space:nowrap;">
                <button type="button" class="btn btn-sm" data-action="open-edit-material" data-tab="pipes" data-id="${esc(it.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger" data-action="del-material" data-tab="pipes" data-id="${esc(it.id)}">Hapus</button>
              </td>` : ''}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else {
    const rows = store.materials.weaving.filter((it) =>
      !q || it.name.toLowerCase().includes(q) || it.category.toLowerCase().includes(q)
    );
    tableHtml = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Kategori</th>
            <th>Nama Profil Anyaman / Rope</th>
            ${roleMeta.canSeePrices ? '<th class="num">Harga / Kg (IDR)</th>' : ''}
            ${roleMeta.canEditMaster ? '<th>Aksi</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${rows.map((it) => `
            <tr>
              <td><span class="badge badge-emerald">${esc(it.category)}</span></td>
              <td><strong>${esc(it.name)}</strong></td>
              ${roleMeta.canSeePrices ? `
                <td class="num">
                  ${roleMeta.canEditMaster
                    ? `<input type="number" step="500" class="input" style="width:130px;text-align:right;" value="${it.price}" data-mat-edit="weaving" data-id="${esc(it.id)}" data-field="price" />`
                    : `${it.missingPrice ? '<span class="badge badge-amber">Belum ada harga</span>' : formatIDR(it.price)}`
                  }
                </td>
              ` : ''}
              ${roleMeta.canEditMaster ? `<td style="white-space:nowrap;">
                <button type="button" class="btn btn-sm" data-action="open-edit-material" data-tab="weaving" data-id="${esc(it.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger" data-action="del-material" data-tab="weaving" data-id="${esc(it.id)}">Hapus</button>
              </td>` : ''}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  return `
    <div class="alert alert-info">
      <div>
        <strong>Data Material Terpisah per Kategori CSV:</strong> Masing-masing dataset dimuat dan disimpan terpisah ke <code>data/${esc(currentTabInfo.file)}</code>.
        ${roleMeta.canEditMaster ? 'Perubahan tarif atau hasil Import CSV bersifat <strong>Forward-Only</strong> (tidak mengubah HPP proyek yang sudah berjalan/Approved).' : ''}
      </div>
    </div>

    <div class="card">
      <div class="tabs">
        ${tabsMeta.map((t) => `
          <button type="button" class="tab-btn ${activeTab === t.id ? 'active' : ''}" data-action="switch-mat-tab" data-tab="${t.id}">
            ${esc(t.label)} <span class="badge badge-slate" style="margin-left:6px;">${t.count}</span>
          </button>
        `).join('')}
      </div>

      <div class="card-header">
        <div>
          <h3 class="card-title">File Sumber: <code>${esc(currentTabInfo.file)}</code></h3>
          <p class="card-subtitle">${roleMeta.canSeePrices ? 'Menampilkan spesifikasi &amp; harga standar.' : 'Mode R&amp;D: Kolom harga disembunyikan sesuai kebijakan RBAC.'}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input type="search" class="input" style="width:220px;" placeholder="Cari kode / nama material..." value="${esc(state.materialSearch || '')}" data-action="search-material" />
          <button type="button" class="btn" data-action="export-csv" data-tab="${activeTab}">Export CSV</button>
          ${roleMeta.canEditMaster ? `
            <label class="btn" style="cursor:pointer;">
              Import CSV
              <input type="file" accept=".csv" style="display:none;" data-action="import-csv" data-tab="${activeTab}" />
            </label>
            <button type="button" class="btn btn-primary" data-action="open-add-material" data-tab="${activeTab}">+ Tambah Item</button>
          ` : ''}
        </div>
      </div>

      <div class="table-wrap" style="max-height:580px;overflow:auto;">
        ${tableHtml}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Tasks & Bug Reports
// ---------------------------------------------------------------------------
export function renderTasksAndBugs(state, store) {
  const roleMeta = getEffectiveRoleMeta(state.currentUser);
  const tasks = store.db.tasks;
  const bugs = store.db.bugReports;
  const projects = store.db.projects;

  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Task Management R&amp;D &amp; Costing</h3>
            <p class="card-subtitle">Unggah gambar permintaan &amp; re-design, prioritas, serta deadline.</p>
          </div>
          ${roleMeta.canManageTasks ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-new-task">+ Tambah Tugas</button>` : ''}
        </div>
        <div style="display:grid;gap:12px;">
          ${tasks.map((t) => {
            const proj = projects.find((p) => p.id === t.projectId);
            return `
              <div style="border:1px solid var(--line);border-radius:12px;padding:14px;background:var(--surface-soft);">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                  <div>
                    <strong>${esc(t.title)}</strong>
                    <div style="font-size:12px;color:var(--muted);">${proj ? `${esc(proj.sku)} — ${esc(proj.productName)}` : 'Tugas Umum'} &bull; Deadline: <strong>${esc(t.deadline || '-')}</strong></div>
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <span class="badge ${t.priority === 'urgent' || t.priority === 'high' ? 'badge-red' : 'badge-slate'}">${esc(t.priority)}</span>
                    ${roleMeta.canManageTasks ? `
                      <button type="button" class="btn btn-sm ${t.status === 'done' ? 'btn-emerald' : ''}" data-action="toggle-task-done" data-id="${esc(t.id)}">
                        ${t.status === 'done' ? 'Selesai' : 'Tandai Selesai'}
                      </button>
                    ` : `<span class="badge ${t.status === 'done' ? 'badge-emerald' : 'badge-slate'}">${t.status === 'done' ? 'Selesai' : 'Aktif'}</span>`}
                  </div>
                </div>
                <p style="font-size:12.5px;margin:8px 0 0;color:var(--ink-secondary);">${esc(t.description || '')}</p>
                ${(t.requestImageUrl || t.redesignImageUrl) ? `
                  <div style="display:flex;gap:8px;margin-top:8px;">
                    ${t.requestImageUrl ? `<img src="${esc(t.requestImageUrl)}" style="height:64px;border-radius:6px;border:1px solid var(--line);" alt="Request" />` : ''}
                    ${t.redesignImageUrl ? `<img src="${esc(t.redesignImageUrl)}" style="height:64px;border-radius:6px;border:1px solid var(--line);" alt="Redesign" />` : ''}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') || `<p style="color:var(--muted);">Belum ada tugas.</p>`}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Pelaporan Bug Internal</h3>
            <p class="card-subtitle">Laporkan kendala rumus, tampilan, atau data material.</p>
          </div>
        </div>
        <form id="bug-report-form" style="margin-bottom:16px;">
          <div class="form-grid" style="margin-bottom:10px;">
            <div class="field">
              <label>Judul Kendala</label>
              <input name="title" class="input" required placeholder="Misal: Berat pipa tidak muncul" />
            </div>
            <div class="field">
              <label>Modul Terkait</label>
              <select name="module" class="select">
                <option value="BOM Builder">BOM Builder</option>
                <option value="Costing & HPP">Costing &amp; HPP</option>
                <option value="Master CSV">Master CSV</option>
                <option value="Cetak / Export">Cetak / Export</option>
              </select>
            </div>
            <div class="field">
              <label>Prioritas</label>
              <select name="severity" class="select">
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          <div class="field" style="margin-bottom:10px;">
            <label>Detail Kejadian</label>
            <textarea name="description" class="textarea" required placeholder="Jelaskan langkah untuk mereproduksi kendala..."></textarea>
          </div>
          <button type="submit" class="btn btn-primary">Kirim Laporan Bug</button>
        </form>

        <div style="display:grid;gap:8px;">
          ${bugs.map((b) => `
            <div style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${esc(b.title)}</strong>
                <span class="badge ${b.status === 'resolved' ? 'badge-emerald' : 'badge-amber'}">${esc(b.status)}</span>
              </div>
              <div style="font-size:11.5px;color:var(--muted);">${esc(b.module)} &bull; ${esc(b.severity)} &bull; Oleh ${esc(b.reportedBy)}</div>
              <p style="font-size:12.5px;margin:4px 0 0;">${esc(b.description)}</p>
            </div>
          `).join('') || `<p style="color:var(--muted);font-size:12.5px;">Belum ada laporan bug internal.</p>`}
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Master Tarif Standar & Supabase Config
// ---------------------------------------------------------------------------
export function renderMasterSettings(state, store) {
  const s = store.db.masterSettings;
  const canEdit = state.currentUser.role === 'admin';
  const supa = store.db.supabaseConfig || { url: '', anonKey: '', enabled: false };

  return `
    <div class="alert alert-warn">
      <div><strong>Kebijakan Tarif Maju (Forward-Only Versioning):</strong> Perubahan pada Master Tarif Standar hanya berlaku untuk <strong>proyek baru</strong> atau proyek yang belum terkunci dan secara eksplisit ditarik ulang snapshot-nya. Proyek berstatus <code>Approved</code> tidak pernah berubah.</div>
    </div>

    <form id="master-settings-form" class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Tarif Standar Mesin HPP (<code>hpp-formula-guard</code>)</h3>
          <p class="card-subtitle">Konfigurasi tarif pipa rangka, tyrus, powder coating &amp; kurs USD.</p>
        </div>
        ${canEdit ? `<button type="submit" class="btn btn-primary">Simpan Master Tarif</button>` : '<span class="badge badge-slate">Read-Only (Hanya Admin)</span>'}
      </div>

      <div class="form-grid" style="margin-bottom:18px;">
        <div class="field"><label>Rangka Full Weaving (Rp/kg)</label><input type="number" name="frameFullWeavingPrice" class="input" value="${s.frameFullWeavingPrice}" ${canEdit ? '' : 'disabled'} /></div>
        <div class="field"><label>Rangka Exposed (Rp/kg)</label><input type="number" name="frameExposedPrice" class="input" value="${s.frameExposedPrice}" ${canEdit ? '' : 'disabled'} /></div>
        <div class="field"><label>Ongkos exposed (Rp/kg)</label><input type="number" name="frameLaborPrice" class="input" value="${s.frameLaborPrice}" ${canEdit ? '' : 'disabled'} /></div>
        <div class="field"><label>Ongkos Rangka full weave (Rp/kg)</label><input type="number" name="frameFullWeavingLaborPrice" class="input" value="${s.frameFullWeavingLaborPrice ?? 25000}" ${canEdit ? '' : 'disabled'} /></div>
        <div class="field"><label>Ongkos Tyrus (Rp/pcs)</label><input type="number" name="tyrusPrice" class="input" value="${s.tyrusPrice}" ${canEdit ? '' : 'disabled'} /></div>
        <div class="field"><label>Coating Std Full Weaving (Rp/kg)</label><input type="number" name="coatingStdPrice" class="input" value="${s.coatingStdPrice}" ${canEdit ? '' : 'disabled'} /></div>
        <div class="field"><label>Coating Wood Grain (Rp/kg)</label><input type="number" name="coatingWoodGrainPrice" class="input" value="${s.coatingWoodGrainPrice}" ${canEdit ? '' : 'disabled'} /></div>
        <div class="field"><label>Kurs Standar R&amp;D (Rp/USD)</label><input type="number" name="exchangeRateUsd" class="input" value="${s.exchangeRateUsd}" ${canEdit ? '' : 'disabled'} /></div>
      </div>

      <div class="grid-2">
        <div>
          <h4 style="margin-bottom:8px;">Tier Packing</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Kategori Produk</th><th class="num">Tarif Packing (IDR)</th></tr></thead>
              <tbody>
                ${s.packingTiers.map((pt, idx) => `
                  <tr>
                    <td>${esc(pt.label)}</td>
                    <td class="num"><input type="number" step="1000" class="input" style="width:120px;text-align:right;" value="${pt.price}" ${canEdit ? '' : 'disabled'} data-packing-tier="${idx}" /></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h4 style="margin-bottom:8px;">Tier Beban Produksi (Overhead / Unit)</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Rentang HPP Murni</th><th class="num">Beban Produksi (IDR)</th></tr></thead>
              <tbody>
                ${s.overheadTiers.map((ot, idx) => `
                  <tr>
                    <td>${esc(ot.label)}</td>
                    <td class="num"><input type="number" step="5000" class="input" style="width:130px;text-align:right;" value="${ot.cost}" ${canEdit ? '' : 'disabled'} data-overhead-tier="${idx}" /></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </form>

    <div class="card" style="margin-top:18px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">Sinkronisasi Database Supabase (RLS Aktif)</h3>
          <p class="card-subtitle">
            ${supa.enabled
              ? `Terhubung menggunakan sesi login <strong>${esc(state.currentUser?.email || '')}</strong> (${esc(ROLE_META[state.currentUser?.role]?.label || '')}). Akses database dikunci ketat oleh Row-Level Security (RLS).`
              : 'Hubungkan Project URL &amp; Anon Key sekali saja untuk mengaktifkan sinkronisasi realtime.'}
          </p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="badge ${supa.enabled ? 'badge-emerald' : 'badge-slate'}">
            ${supa.enabled ? (state.supaRealtimeConnected ? 'Realtime Aktif' : 'Terhubung (RLS)') : 'Belum Dikonfigurasi'}
          </span>
          ${canEdit && supa.enabled ? `
            <button type="button" class="btn btn-sm" data-action="toggle-supa-setup">
              ${state.showSupaSetup ? 'Tutup Pengaturan' : 'Ubah Pengaturan URL/Key'}
            </button>
          ` : ''}
        </div>
      </div>

      ${canEdit && (!supa.enabled || state.showSupaSetup) ? `
        <div class="form-grid" style="margin-bottom:14px;">
          <div class="field"><label>Supabase Project URL</label><input id="supa-url" class="input" value="${esc(supa.url || '')}" placeholder="https://xxxx.supabase.co" /></div>
          <div class="field"><label>Supabase Anon Key</label><input id="supa-key" type="password" class="input" value="${esc(supa.anonKey || '')}" placeholder="eyJhbGciOi..." /></div>
          <div class="field" style="justify-content:flex-end;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:20px;">
              <input type="checkbox" id="supa-autosync" ${supa.autoSync !== false ? 'checked' : ''} />
              <span>Auto-Sync realtime saat menyimpan</span>
            </label>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
          <button type="button" class="btn btn-primary" data-action="save-supabase-cfg">Simpan Konfigurasi</button>
          <button type="button" class="btn" data-action="test-supabase">Uji Koneksi</button>
        </div>
      ` : ''}

      ${canEdit && supa.enabled ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-emerald" data-action="sync-push-supabase" ${state.supaSyncing ? 'disabled' : ''}>${ICONS.download} Push Lokal &rarr; Supabase</button>
          <button type="button" class="btn" data-action="sync-pull-supabase" ${state.supaSyncing ? 'disabled' : ''}>Pull Supabase &rarr; Lokal</button>
          ${supa.lastSyncAt ? `
            <span style="font-size:12px;color:var(--muted);margin-left:auto;">
              Sinkronisasi terakhir (${esc(supa.lastSyncDirection || 'sync')}): <strong>${new Date(supa.lastSyncAt).toLocaleString('id-ID')}</strong>
            </span>
          ` : ''}
        </div>
      ` : ''}
    </div>

    ${canEdit ? `
      <div class="card" style="margin-top:18px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">Pengaturan Pengguna &amp; Peran</h3>
            <p class="card-subtitle">Atur peran setiap akun dari <code>users_profile</code>. Penambahan/hapus akun dilakukan di <strong>Supabase Dashboard &rarr; Authentication &rarr; Users</strong> (pendaftaran publik dimatikan).</p>
          </div>
          <button type="button" class="btn btn-sm" data-action="refresh-user-profiles">Muat Daftar Pengguna</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Nama</th><th>Email</th><th>Peran</th><th>Aksi</th></tr>
            </thead>
            <tbody>
              ${(state.userProfiles || []).map((u) => `
                <tr>
                  <td><strong>${esc(u.full_name || '-')}</strong></td>
                  <td>${esc(u.email)}</td>
                  <td>
                    <select class="select" style="width:auto;min-width:190px;" data-user-role-select="${esc(u.id)}">
                      <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin / Owner</option>
                      <option value="costing" ${u.role === 'costing' ? 'selected' : ''}>Costing</option>
                      <option value="rnd" ${u.role === 'rnd' ? 'selected' : ''}>Tim R&amp;D &amp; Designer</option>
                      <option value="sales_guest" ${u.role === 'sales_guest' ? 'selected' : ''}>Sales / Produksi (Tanpa HPP)</option>
                    </select>
                  </td>
                  <td>
                    <button type="button" class="btn btn-sm btn-primary" data-action="save-user-role" data-user-id="${esc(u.id)}">Simpan Peran</button>
                  </td>
                </tr>
              `).join('') || `<tr><td colspan="4" style="text-align:center;color:var(--muted);">Klik "Muat Daftar Pengguna" untuk menampilkan akun terdaftar.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    ` : ''}

    <form id="change-admin-password-form" class="card" style="margin-top:18px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">Keamanan &amp; Ganti Password Akun Saya</h3>
          <p class="card-subtitle">Memperbarui password akun <strong>${esc(state.currentUser?.email || '')}</strong> langsung di Supabase Auth.</p>
        </div>
        <button type="submit" class="btn btn-primary">Simpan Password Baru</button>
      </div>
      <div class="form-grid">
        <div class="field">
          <label>Password Baru *</label>
          <input type="password" name="newPin" class="input" required minlength="6" placeholder="Minimal 6 karakter" autocomplete="new-password" />
        </div>
        <div class="field">
          <label>Konfirmasi Password Baru *</label>
          <input type="password" name="confirmPin" class="input" required minlength="6" placeholder="Ulangi password baru" autocomplete="new-password" />
        </div>
      </div>
    </form>
  `;
}

// ---------------------------------------------------------------------------
// Audit Log (Admin Only — Append-Only, Filterable)
// ---------------------------------------------------------------------------
export function renderAuditLogs(store, state = {}) {
  const q = (state.auditSearch || '').toLowerCase();
  const actionFilter = state.auditActionFilter || 'all';
  const allLogs = store.db.auditLogs || [];
  const actionTypes = [...new Set(allLogs.map((l) => l.action).filter(Boolean))].sort();
  const rows = allLogs.filter((l) => {
    const matchAction = actionFilter === 'all' || l.action === actionFilter;
    const text = `${l.actorName || ''} ${l.actorRole || ''} ${l.action || ''} ${l.entityType || ''} ${l.entityId || ''} ${typeof l.detail === 'string' ? l.detail : JSON.stringify(l.detail || {})}`.toLowerCase();
    return matchAction && (!q || text.includes(q));
  });

  return `
    <div class="alert alert-info">
      <div><strong>Audit Log Append-Only (Tamper-Evident):</strong> Sesuai RLS di <code>schema.sql</code>, hanya Admin yang dapat membaca Audit Log, dan tidak ada peran yang dapat mengubah atau menghapus catatan yang sudah tercatat.</div>
    </div>
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Audit Log Aktivitas Sistem</h3>
          <p class="card-subtitle">Mencatat login/logout, perubahan peran, Master Tarif, Import/Edit CSV Material, dan Approval Proyek.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input type="search" class="input" style="width:210px;" placeholder="Cari aktor / SKU / detail..." value="${esc(state.auditSearch || '')}" data-action="search-audit" />
          <select class="select" style="width:200px;" data-action="filter-audit-action">
            <option value="all" ${actionFilter === 'all' ? 'selected' : ''}>Semua Aksi (${allLogs.length})</option>
            ${actionTypes.map((a) => `<option value="${esc(a)}" ${actionFilter === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}
          </select>
          <span class="badge badge-slate">${rows.length} Ditampilkan</span>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Waktu</th><th>Pengguna</th><th>Peran</th><th>Aksi</th><th>Entitas</th><th>Detail</th></tr>
          </thead>
          <tbody>
            ${rows.map((l) => `
              <tr>
                <td style="white-space:nowrap;">${new Date(l.createdAt).toLocaleString('id-ID')}</td>
                <td><strong>${esc(l.actorName)}</strong></td>
                <td><span class="badge badge-slate">${esc(l.actorRole)}</span></td>
                <td><code>${esc(l.action)}</code></td>
                <td>${esc(l.entityType)} (${esc(l.entityId)})</td>
                <td>${esc(typeof l.detail === 'string' ? l.detail : JSON.stringify(l.detail))}</td>
              </tr>
            `).join('') || `<tr><td colspan="6" style="text-align:center;color:var(--muted);">Tidak ada log yang cocok dengan filter.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
