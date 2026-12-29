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
  dashboard: `<svg class="anim-icon icon-dashboard" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect class="ic-tile ic-t1" x="3" y="3" width="8" height="9" rx="2" fill="currentColor" fill-opacity="0.14"/><rect class="ic-tile ic-t2" x="13.5" y="3" width="7.5" height="5.5" rx="1.8"/><rect class="ic-tile ic-t3" x="13.5" y="11" width="7.5" height="10" rx="2" fill="currentColor" fill-opacity="0.14"/><rect class="ic-tile ic-t4" x="3" y="14.5" width="8" height="6.5" rx="1.8"/></svg>`,
  projects: `<svg class="anim-icon icon-projects" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="ic-box" d="M21 8.5a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8.5v7a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.73Z" fill="currentColor" fill-opacity="0.10"/><path class="ic-lid" d="m3.3 7.3 8.7 5 8.7-5"/><path d="M12 22V12.3"/></svg>`,
  costing: `<svg class="anim-icon icon-costing" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle class="ic-coin" cx="12" cy="12" r="9.2" fill="currentColor" fill-opacity="0.12"/><path class="ic-dollar" d="M14.8 9.2a2.2 2.2 0 0 0-2-1.2h-1.6a2 2 0 0 0 0 4h1.6a2 2 0 0 1 0 4h-1.6a2.2 2.2 0 0 1-2-1.2"/><path d="M12 6.2v1.8m0 8v1.8"/></svg>`,
  materials: `<svg class="anim-icon icon-materials" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse class="ic-layer ic-l1" cx="12" cy="5.5" rx="8.5" ry="3" fill="currentColor" fill-opacity="0.15"/><path class="ic-layer ic-l2" d="M3.5 5.5v6.5c0 1.66 3.8 3 8.5 3s8.5-1.34 8.5-3V5.5"/><path class="ic-layer ic-l3" d="M3.5 12v6.5c0 1.66 3.8 3 8.5 3s8.5-1.34 8.5-3V12"/></svg>`,
  tasks: `<svg class="anim-icon icon-tasks" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="6.5" height="6.5" rx="1.6" fill="currentColor" fill-opacity="0.14"/><path class="ic-check" d="m3.5 17 2 2 4.2-4.2"/><path d="M13 6.5h8"/><path d="M13 12h8"/><path d="M13 17.5h8"/></svg>`,
  settings: `<svg class="anim-icon icon-settings" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="ic-gear"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" fill="currentColor" fill-opacity="0.10"/><circle cx="12" cy="12" r="3"/></g></svg>`,
  audit: `<svg class="anim-icon icon-audit" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="currentColor" fill-opacity="0.10"/><path d="M14 2v6h6"/><path class="ic-line ic-line1" d="M16 13H8"/><path class="ic-line ic-line2" d="M16 17H8"/><path d="M10 9H8"/></svg>`,
  logout: `<svg class="anim-icon icon-logout" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><g class="ic-arrow"><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></g></svg>`,
  check: `<svg class="anim-icon icon-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  clock: `<svg class="anim-icon icon-clock" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline class="ic-hand" points="12 7 12 12 15.5 14"/></svg>`,
  download: `<svg class="anim-icon icon-download" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><g class="ic-dl-arrow"><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></g></svg>`,
  printer: `<svg class="anim-icon icon-printer" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect class="ic-paper" x="6" y="14" width="12" height="8" fill="currentColor" fill-opacity="0.14"/></svg>`,
  plus: `<svg class="anim-icon icon-plus" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  edit: `<svg class="anim-icon icon-edit" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path class="ic-pen" d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  menu: `<svg class="anim-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
  sun: `<svg class="anim-icon icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity="0.2"/><g class="ic-rays"><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></g></svg>`,
  moon: `<svg class="anim-icon icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="currentColor" fill-opacity="0.18"/></svg>`,
  railToggle: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
  userAvatar: `<svg class="anim-icon icon-avatar" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" fill-opacity="0.12"/><circle cx="12" cy="9.5" r="3"/><path d="M7 20.2a6.5 6.5 0 0 1 10 0"/></svg>`,
};

export function statusBadge(status) {
  if (status === 'approved') return `<span class="badge badge-emerald">${ICONS.check} Approved / Terkunci</span>`;
  if (status === 'waiting_owner_approval') return `<span class="badge badge-amber">${ICONS.clock} Menunggu Approval</span>`;
  return `<span class="badge badge-blue">${ICONS.edit} In Progress R&amp;D</span>`;
}

const LOGIN_ROLE_TABS = [
  { id: 'admin', label: 'Admin', desc: 'Akses penuh, Master Tarif, Approval & Audit Log' },
  { id: 'costing', label: 'Costing', desc: 'Kalkulasi HPP, BOM & Finalisasi Harga' },
  { id: 'rnd', label: 'Tim R&D', desc: 'Spesifikasi teknis & BOM (tanpa harga HPP)' },
  { id: 'sales_guest', label: 'Sales / Produksi', desc: 'Kartu Approved read-only (tanpa harga HPP)' },
];

export function renderLogin(state, serverAvailable) {
  const activeTabId = state?.loginRoleTab || 'admin';
  const activeTab = LOGIN_ROLE_TABS.find((t) => t.id === activeTabId) || LOGIN_ROLE_TABS[0];

  return `
    <div class="login-shell" data-login-role="${esc(activeTab.id)}">
      <div class="login-center">
        <div class="login-center-brand">
          <div class="login-logo-box">
            <img src="./icons/bbi-logo.jpg" alt="Logo BBI BaleBali International" />
          </div>
          <h1>BBI COST STUDIO R&amp;D</h1>
          <p class="login-center-sub">Sistem Manajemen R&amp;D, BOM &amp; HPP Furniture</p>
        </div>

        <div class="login-card">
          <div class="login-role-tabs" role="tablist" aria-label="Pilih Peran Login">
            ${LOGIN_ROLE_TABS.map((t) => `
              <button
                type="button"
                role="tab"
                aria-selected="${t.id === activeTab.id}"
                class="login-role-tab ${t.id === activeTab.id ? 'active' : ''}"
                data-action="select-login-role"
                data-role="${t.id}"
              >${esc(t.label)}</button>
            `).join('')}
          </div>

          <div class="login-role-hint">
            <strong>Login ${esc(activeTab.label)}</strong>
            <span>${esc(activeTab.desc)}</span>
          </div>

          <form id="login-form" autocomplete="on">
            <div class="field" style="margin-bottom: 12px;">
              <label for="login-email">Email Akun</label>
              <input id="login-email" name="email" type="email" class="input" placeholder="Masukkan email akun ${esc(activeTab.label)}" autocomplete="username" required />
            </div>
            <div class="field" style="margin-bottom: 18px;">
              <label for="login-pin">Password</label>
              <input id="login-pin" name="pin" type="password" class="input" placeholder="Masukkan password akun Anda" autocomplete="current-password" required />
            </div>
            <button type="submit" class="btn btn-primary" style="width: 100%;">Masuk sebagai ${esc(activeTab.label)}</button>
          </form>

          <div class="login-foot-note">
            Hak akses selalu diverifikasi oleh <strong>Supabase Auth &amp; RLS</strong> sesuai peran akun Anda.
            ${serverAvailable ? '<br/><span>Mode Server Lokal &amp; Supabase Auth Aktif.</span>' : ''}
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
    { id: 'materials', label: 'Master Material (CSV)', icon: ICONS.materials, show: user.role === 'admin' },
    { id: 'tasks', label: 'Tugas & Lapor Bug', icon: ICONS.tasks, show: user.role === 'admin', count: openTasks },
    { id: 'settings', label: 'Master Tarif & DB', icon: ICONS.settings, show: user.role === 'admin' },
    { id: 'audit', label: 'Audit Log', icon: ICONS.audit, show: user.role === 'admin' },
  ].filter((n) => n.show);

  return `
    <div class="app-shell ${state.mobileNavOpen ? 'nav-open' : ''} ${state.sidebarCollapsed ? 'sidebar-collapsed' : ''}" data-role="${esc(user.role)}">
      <div class="mobile-nav-backdrop" data-action="close-mobile-nav"></div>
      <aside class="sidebar">
        <div class="sidebar-header">
          <div class="sidebar-logo">
            <img src="./icons/bbi-logo.jpg" alt="Logo BBI BaleBali International" />
          </div>
          <div class="sidebar-brand-text">
            <div class="sidebar-title">BBI Cost Studio</div>
            <div class="sidebar-sub">R&amp;D &amp; HPP System</div>
          </div>
        </div>
        <div class="sidebar-user-top" title="${esc(user.name)} (${esc(roleMeta.label)})">
          <span class="nav-btn-icon sidebar-avatar-icon">${ICONS.userAvatar}</span>
          <div class="sidebar-user-meta">
            <div class="sidebar-user-name">${esc(user.name)}</div>
            <div class="sidebar-user-handle">${esc(roleMeta.label)}</div>
          </div>
        </div>
        <nav class="sidebar-nav">
          ${navItems.map((n) => `
            <button type="button" class="nav-btn ${state.route === n.id ? 'active' : ''}" data-action="nav" data-route="${n.id}" data-tooltip="${esc(n.label)}" title="${esc(n.label)}">
              <span class="nav-btn-icon">${n.icon}</span>
              <span class="nav-btn-label">${n.label}</span>
              ${n.count !== undefined ? `<span class="nav-count">${n.count}</span>` : ''}
            </button>
          `).join('')}

          ${user.role === 'admin' ? `
            <div class="nav-section-label" style="margin-top: 10px;">Dataset Terpisah</div>
            <div class="sidebar-dataset-card">
              <div class="sidebar-dataset-row"><span>Aksesoris</span><strong>${store.materials.accessories.length}</strong></div>
              <div class="sidebar-dataset-row"><span>Pipa Alu/Iron/SS</span><strong>${store.materials.pipes.length}</strong></div>
              <div class="sidebar-dataset-row"><span>Synthetic/Rope</span><strong>${store.materials.weaving.length}</strong></div>
            </div>
          ` : ''}
        </nav>
        <div class="sidebar-footer">
          <button type="button" class="nav-btn sidebar-theme-btn" data-action="toggle-theme" data-tooltip="${state.theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}" title="Ganti Tema Gelap / Terang">
            <span class="nav-btn-icon">${state.theme === 'light' ? ICONS.moon : ICONS.sun}</span>
            <span class="nav-btn-label">${state.theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}</span>
          </button>
          <button type="button" class="nav-btn sidebar-logout-item" data-action="logout" data-tooltip="Keluar" title="Keluar">
            <span class="nav-btn-icon">${ICONS.logout}</span>
            <span class="nav-btn-label">Log out</span>
          </button>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="mobile-menu-btn" data-action="toggle-mobile-nav" aria-label="Buka Menu">${ICONS.menu}</button>
            <div class="topbar-brand">
              <div class="topbar-logo">
                <img src="./icons/bbi-logo.jpg" alt="Logo BBI BaleBali International" />
              </div>
              <div class="topbar-brand-text">
                <div class="topbar-brand-title">BBI Cost Studio</div>
                <div class="topbar-brand-sub">R&amp;D &amp; HPP System</div>
              </div>
            </div>
            <span class="topbar-brand-divider" aria-hidden="true"></span>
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
function buildSparklineSvg(points, uid, formatType = 'int', variant = 'blue') {
  const pts = Array.isArray(points) && points.length ? points : [{ label: 'Hari Ini', value: 0 }];
  const w = 220;
  const h = 64;
  const padX = 8;
  const padY = 12;
  const values = pts.map((p) => Number(p.value) || 0);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1;

  const coords = pts.map((p, idx) => {
    const x = pts.length === 1 ? w / 2 : padX + (idx / (pts.length - 1)) * (w - padX * 2);
    const y = maxVal === minVal
      ? h * 0.55
      : h - padY - ((Number(p.value) - minVal) / range) * (h - padY * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), label: p.label, value: Number(p.value) || 0 };
  });

  const linePath = coords.reduce((acc, c, i) => {
    if (i === 0) return `M${c.x},${c.y}`;
    const prev = coords[i - 1];
    const cx = ((prev.x + c.x) / 2).toFixed(1);
    return `${acc} C${cx},${prev.y} ${cx},${c.y} ${c.x},${c.y}`;
  }, '');
  const areaPath = `${linePath} L${coords[coords.length - 1].x},${h} L${coords[0].x},${h} Z`;
  const gradId = `sparkGrad-${uid}`;
  const last = coords[coords.length - 1];
  const encodedPts = esc(JSON.stringify(coords.map((c) => ({
    x: c.x,
    y: c.y,
    label: c.label,
    display: formatType === 'usd'
      ? formatUSD(c.value)
      : formatType === 'idr'
        ? formatIDR(c.value)
        : String(Math.round(c.value)),
  }))));

  return `
    <div class="kpi-sparkline-wrap kpi-variant-${esc(variant)}">
      <div class="kpi-sparkline" data-sparkline-points="${encodedPts}" tabindex="0" aria-label="Tren grafik KPI">
        <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="currentColor" stop-opacity="0.28" />
              <stop offset="100%" stop-color="currentColor" stop-opacity="0.0" />
            </linearGradient>
          </defs>
          <path class="sparkline-area" d="${areaPath}" fill="url(#${gradId})" />
          <path class="sparkline-line" d="${linePath}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
          <line class="sparkline-guide" x1="${last.x}" y1="${last.y}" x2="${last.x}" y2="${h}" />
          <circle class="sparkline-halo-dot" cx="${last.x}" cy="${last.y}" r="7" />
          <circle class="sparkline-active-dot" cx="${last.x}" cy="${last.y}" r="3.8" />
        </svg>
        <div class="sparkline-tooltip" role="tooltip" aria-hidden="true"></div>
      </div>
    </div>
  `;
}

function buildActivityHeatmap(store, state = {}) {
  const activeTab = state.activityChartTab || 'all';
  const countsByDay = new Map();
  const addStamp = (ts) => {
    if (!ts) return;
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    countsByDay.set(key, (countsByDay.get(key) || 0) + 1);
  };

  if (activeTab === 'all' || activeTab === 'projects') {
    (store.db.projects || []).forEach((p) => {
      addStamp(p.createdAt);
      addStamp(p.updatedAt);
      addStamp(p.approvedAt);
    });
  }
  if (activeTab === 'all' || activeTab === 'tasks') {
    (store.db.tasks || []).forEach((t) => addStamp(t.createdAt));
  }
  if (activeTab === 'all') {
    (store.db.auditLogs || []).forEach((l) => addStamp(l.createdAt));
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysCount = 10;
  const days = [];
  let totalActivities = 0;
  let maxCount = 1;

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const count = countsByDay.get(key) || 0;
    totalActivities += count;
    if (count > maxCount) maxCount = count;
    days.push({
      key,
      count,
      isToday: i === 0,
      shortDate: d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }),
      dateLabel: d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
    });
  }

  // Pick default highlighted index (day with peak activity or today)
  let defaultIdx = days.length - 1;
  let peakVal = -1;
  days.forEach((d, i) => {
    if (d.count >= peakVal) {
      peakVal = d.count;
      defaultIdx = i;
    }
  });

  const svgW = 760;
  const svgH = 165;
  const padX = 28;
  const padTop = 34;
  const padBottom = 16;
  const usableH = svgH - padTop - padBottom;

  const pts = days.map((d, idx) => {
    const x = padX + (idx / Math.max(1, days.length - 1)) * (svgW - padX * 2);
    const ratio = maxCount > 0 ? d.count / maxCount : 0;
    const y = svgH - padBottom - ratio * usableH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), idx, ...d };
  });

  const linePath = pts.reduce((acc, p, i) => {
    if (i === 0) return `M${p.x},${p.y}`;
    const prev = pts[i - 1];
    const cx = ((prev.x + p.x) / 2).toFixed(1);
    return `${acc} C${cx},${prev.y} ${cx},${p.y} ${p.x},${p.y}`;
  }, '');
  const areaPath = `${linePath} L${pts[pts.length - 1].x},${svgH} L${pts[0].x},${svgH} Z`;
  const activePt = pts[defaultIdx] || pts[pts.length - 1];

  return `
    <section class="card activity-chart-card">
      <div class="activity-card-ambient" aria-hidden="true"></div>
      <div class="activity-card-top">
        <div>
          <div class="activity-seg-tabs" role="tablist" aria-label="Filter Grafik Aktivitas">
            <button type="button" class="activity-seg-btn ${activeTab === 'all' ? 'active' : ''}" data-action="set-activity-tab" data-tab="all">Semua</button>
            <button type="button" class="activity-seg-btn ${activeTab === 'projects' ? 'active' : ''}" data-action="set-activity-tab" data-tab="projects">Proyek</button>
            <button type="button" class="activity-seg-btn ${activeTab === 'tasks' ? 'active' : ''}" data-action="set-activity-tab" data-tab="tasks">Tugas</button>
          </div>
          <h3 class="activity-card-heading">Aktivitas R&amp;D &amp; Costing</h3>
          <p class="activity-card-sub">Pantau pergerakan proyek, tugas &amp; log 10 hari terakhir</p>
        </div>
        <div class="activity-total-box">
          <div class="activity-total-num num" data-kpi-count data-kpi-key="activity_total_${esc(activeTab)}" data-kpi-target="${totalActivities}" data-kpi-format="int">${totalActivities}</div>
          <div class="activity-total-label">Total Aktivitas</div>
        </div>
      </div>

      <div class="activity-curve-wrap" data-activity-points="${esc(JSON.stringify(pts.map((p) => ({ x: p.x, y: p.y, count: p.count, shortDate: p.shortDate, dateLabel: p.dateLabel, idx: p.idx }))))}">
        <svg class="activity-curve-svg" viewBox="0 0 ${svgW} ${svgH}" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="activitySpectrumStroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#f97316" />
              <stop offset="38%" stop-color="#ef4444" />
              <stop offset="70%" stop-color="#d946ef" />
              <stop offset="100%" stop-color="#3b82f6" />
            </linearGradient>
            <linearGradient id="activitySpectrumFill" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#f97316" stop-opacity="0.16" />
              <stop offset="40%" stop-color="#ec4899" stop-opacity="0.18" />
              <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.18" />
            </linearGradient>
          </defs>
          <path class="activity-chart-area" d="${areaPath}" fill="url(#activitySpectrumFill)" />
          <path class="activity-chart-line" d="${linePath}" fill="none" stroke="url(#activitySpectrumStroke)" stroke-width="3.2" stroke-linecap="round" />
          <line class="activity-drop-line" x1="${activePt.x}" y1="${activePt.y}" x2="${activePt.x}" y2="${svgH}" />
          <circle class="activity-node-ring" cx="${activePt.x}" cy="${activePt.y}" r="8" />
          <circle class="activity-node-dot" cx="${activePt.x}" cy="${activePt.y}" r="4.5" />
        </svg>

        <div class="activity-pill-tip" style="left:${((activePt.x / svgW) * 100).toFixed(2)}%; top:${Math.max(6, ((activePt.y / svgH) * 100) - 24).toFixed(2)}%;">
          <strong class="num">${activePt.count}</strong>
        </div>

        <div class="activity-x-axis" style="grid-template-columns: repeat(${daysCount}, minmax(0, 1fr));">
          ${pts.map((p) => `
            <button
              type="button"
              class="activity-x-btn ${p.idx === defaultIdx ? 'active' : ''}"
              data-activity-idx="${p.idx}"
              title="${esc(p.dateLabel)}: ${p.count} aktivitas"
            >${esc(p.shortDate)}</button>
          `).join('')}
        </div>
      </div>
    </section>
  `;
}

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

  // Build 7-point sparkline series from real project/task/stage distributions
  const last7DaysSeries = (predicate) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - i));
      const label = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
      return { label, value: predicate(d) };
    });
  };

  const approvedSeries = last7DaysSeries((d) =>
    approvedProjects.filter((p) => new Date(p.approvedAt || p.updatedAt || p.createdAt || 0) <= new Date(d.getTime() + 86399999)).length
  );
  const waitingSeries = RND_STAGES.map((s) => ({
    label: s.short,
    value: waitingApproval.filter((p) => (Number(p.rndStage) || 1) === s.stage).length,
  }));
  const pendingSeries = RND_STAGES.map((s) => ({
    label: s.short,
    value: pendingProjects.filter((p) => (Number(p.rndStage) || 1) === s.stage).length,
  }));
  const hppSeries = approvedProjects.slice(0, 8).map((p) => ({
    label: p.sku || p.productName,
    value: calculateProjectCosting(p).totalHppUsd,
  }));
  const openTasksSeries = last7DaysSeries((d) =>
    store.db.tasks.filter((t) => t.status !== 'done' && new Date(t.createdAt || 0) <= new Date(d.getTime() + 86399999)).length
  );
  const materialsSeries = [
    { label: 'Aksesoris', value: store.materials.accessories.length },
    { label: 'Pipa', value: store.materials.pipes.length },
    { label: 'Anyaman', value: store.materials.weaving.length },
  ];

  const kpiTile = (key, label, rawTarget, formattedValue, sub, sparkPoints, formatType = 'int', variant = 'blue', openTarget = '') => `
    <button type="button" class="kpi-card kpi-card-v2 kpi-variant-${esc(variant)}" data-action="kpi-open" data-kpi-target-view="${esc(openTarget)}">
      <div class="kpi-v2-head">
        <span class="kpi-label">${label}</span>
        <span class="kpi-v2-pill">Live</span>
      </div>
      <div class="kpi-v2-num-row">
        <span class="kpi-value num" data-kpi-count data-kpi-key="${esc(key)}" data-kpi-target="${Number(rawTarget) || 0}" data-kpi-format="${formatType}">${formattedValue}</span>
        <span class="kpi-v2-trend" aria-hidden="true">&#8599;</span>
      </div>
      ${buildSparklineSvg(sparkPoints, key, formatType, variant)}
      <div class="kpi-v2-foot">
        <span class="kpi-sub">${sub}</span>
        <span class="kpi-v2-go" aria-hidden="true">&#8594;</span>
      </div>
    </button>
  `;

  const totalMaterials = store.materials.accessories.length + store.materials.pipes.length + store.materials.weaving.length;
  const openTasksCount = store.db.tasks.filter((t) => t.status !== 'done').length;

  const kpis = roleMeta.canSeePrices
    ? `
      <div class="kpi-grid">
        ${kpiTile('approved', 'Kartu Approved (Produksi)', approvedProjects.length, approvedProjects.length, 'Snapshot HPP terkunci untuk Sales &amp; Produksi', approvedSeries, 'int', 'emerald', 'projects')}
        ${kpiTile('waiting', 'Menunggu Approval', waitingApproval.length, waitingApproval.length, 'Siap cetak form pengajuan HPP', waitingSeries, 'int', 'orange', 'projects')}
        ${kpiTile('pending', 'Proyek R&amp;D Pending', pendingProjects.length, pendingProjects.length, 'Dalam proses workshop &amp; costing', pendingSeries, 'int', 'purple', 'projects')}
        ${kpiTile('avg_hpp', 'Rata-rata HPP Approved', avgHppUsd, formatUSD(avgHppUsd), 'Berdasarkan kurs snapshot masing-masing kartu', hppSeries, 'usd', 'blue', 'costing')}
      </div>
    `
    : `
      <div class="kpi-grid">
        ${kpiTile('rnd_active', 'Proyek R&amp;D Aktif', pendingProjects.length, pendingProjects.length, 'Dalam tahap desain, sampel &amp; revisi', pendingSeries, 'int', 'purple', 'rnd_active')}
        ${kpiTile('rnd_approved', 'Serah Terima Produksi', approvedProjects.length, approvedProjects.length, 'Kartu spesifikasi workshop terkunci', approvedSeries, 'int', 'blue', 'rnd_approved')}
        ${kpiTile('rnd_tasks', 'Tugas R&amp;D Terbuka', openTasksCount, openTasksCount, 'Permintaan desain &amp; revisi sampel', openTasksSeries, 'int', 'orange', 'rnd_tasks')}
        ${kpiTile('rnd_materials', 'Master Material CSV', totalMaterials, totalMaterials, 'Item aktif di 3 file CSV terpisah', materialsSeries, 'int', 'emerald', 'rnd_materials')}
      </div>
    `;

  const heatmapHtml = buildActivityHeatmap(store, state);

  const singleLane = user.role === 'sales_guest';
  const dashStage = state.dashboardStageFilter || 'all';
  const matchDashStage = (p) => dashStage === 'all' || String(p.rndStage || 1) === String(dashStage);
  const filteredApproved = approvedProjects.filter(matchDashStage);
  const filteredPending = pendingProjects.filter(matchDashStage);
  const visiblePool = singleLane ? approvedProjects : allProjects;
  const dashStageCounts = RND_STAGES.reduce((acc, s) => {
    acc[s.stage] = visiblePool.filter((p) => String(p.rndStage || 1) === String(s.stage)).length;
    return acc;
  }, {});

  const renderCard = (p, idx = 0) => {
    const calc = calculateProjectCosting(p);
    const stageNum = Math.min(4, Math.max(1, Number(p.rndStage) || 1));
    const stageObj = RND_STAGES.find((s) => s.stage === stageNum) || RND_STAGES[0];
    const statusClass = p.status === 'approved' ? 'is-approved' : p.status === 'waiting_owner_approval' ? 'is-waiting' : 'is-pending';
    const constrLabel = calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weave';

    return `
      <article class="project-card ${statusClass} filter-item-enter" style="--row-i:${Math.min(idx, 12)};">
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
              <button type="button" class="btn btn-sm" data-action="print-approval" data-id="${esc(p.id)}" title="Cetak Form Approval">${ICONS.printer} Approval</button>
            ` : ''}
          </div>
        </div>
      </article>
    `;
  };

  return `
    ${singleLane ? `
      <div class="alert alert-info">
        <div><strong>Mode Sales &amp; Produksi (Read-Only • Tanpa HPP):</strong> Anda hanya melihat spesifikasi teknis, foto, dan kebutuhan bahan bersih/kotor dari Kartu berstatus <strong>Approved</strong>. Nilai HPP BBI disembunyikan sesuai kebijakan akses.</div>
      </div>
    ` : ''}

    ${kpis}

    ${heatmapHtml}

    <div class="filter-chip-bar" role="tablist" aria-label="Filter Tahap Proyek Dashboard">
      <button type="button" class="filter-chip ${dashStage === 'all' ? 'active' : ''}" data-action="filter-dashboard-stage-chip" data-stage="all">
        <span>Semua Tahap</span>
        <span class="filter-chip-count num">${visiblePool.length}</span>
      </button>
      ${RND_STAGES.map((s) => `
        <button type="button" class="filter-chip ${String(dashStage) === String(s.stage) ? 'active' : ''}" data-action="filter-dashboard-stage-chip" data-stage="${s.stage}">
          <span>${esc(s.short)}</span>
          <span class="filter-chip-count num">${dashStageCounts[s.stage] || 0}</span>
        </button>
      `).join('')}
    </div>

    <div class="bento-workspace ${singleLane ? 'single-lane' : ''}">
      <section class="bento-lane bento-lane-approved">
        <div class="bento-lane-head">
          <div>
            <div class="bento-lane-title">
              <span class="bento-lane-dot"></span>
              <h3 class="card-title">Kartu Selesai / Approved (Single Source of Truth)</h3>
            </div>
            <p class="card-subtitle">Data terkunci hasil persetujuan Admin untuk acuan Tim Sales &amp; Produksi.</p>
          </div>
          <span class="badge badge-emerald num">${filteredApproved.length} Approved</span>
        </div>
        <div class="bento-cards-stack">
          ${filteredApproved.length
            ? filteredApproved.map((p, i) => renderCard(p, i)).join('')
            : `<div class="bento-cell"><p style="color:var(--muted);margin:0;">Tidak ada kartu produk Approved pada filter ini.</p></div>`}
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
            <span class="badge badge-amber num">${filteredPending.length} Pending</span>
          </div>
          <div class="bento-cards-stack">
            ${filteredPending.length
              ? filteredPending.map((p, i) => renderCard(p, i)).join('')
              : `<div class="bento-cell"><p style="color:var(--muted);margin:0;">Tidak ada proyek pending pada filter ini.</p></div>`}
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

  const stageCounts = RND_STAGES.reduce((acc, s) => {
    acc[s.stage] = store.db.projects.filter((p) => String(p.rndStage || 1) === String(s.stage)).length;
    return acc;
  }, {});

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Daftar Kartu Proyek R&amp;D</h3>
          <p class="card-subtitle">Buat kartu baru untuk langsung mengisi lembar BOM 7 komponen.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="search" class="input" style="width:220px;" placeholder="Cari SKU / Nama produk..." value="${esc(state.projectSearch || '')}" data-action="filter-projects-search" />
          ${roleMeta.canEditBom ? `<button type="button" class="btn btn-primary" data-action="open-new-project">+ Proyek Baru</button>` : ''}
        </div>
      </div>

      <div class="filter-chip-bar" role="tablist" aria-label="Filter Tahap R&amp;D">
        <button type="button" class="filter-chip ${stageFilter === 'all' ? 'active' : ''}" data-action="filter-projects-stage-chip" data-stage="all">
          <span>Semua Tahap</span>
          <span class="filter-chip-count num">${store.db.projects.length}</span>
        </button>
        ${RND_STAGES.map((s) => `
          <button type="button" class="filter-chip ${String(stageFilter) === String(s.stage) ? 'active' : ''}" data-action="filter-projects-stage-chip" data-stage="${s.stage}">
            <span>${esc(s.short)}</span>
            <span class="filter-chip-count num">${stageCounts[s.stage] || 0}</span>
          </button>
        `).join('')}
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
            ${list.map((p, idx) => {
              const calc = calculateProjectCosting(p);
              const clampedStage = Math.min(4, Math.max(1, Number(p.rndStage) || 1));
              const st = RND_STAGES.find((s) => s.stage === clampedStage) || RND_STAGES[0];
              return `
                <tr class="filter-item-enter" style="--row-i:${Math.min(idx, 12)};">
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

function renderBomKpiGrid(calc, project, isFinalStage = false) {
  const compSeries = Object.values(calc.components).map((c) => ({
    label: c.label.replace(/^\d+\.\s*/, ''),
    value: Number(c.total) || 0,
  }));
  const hppTotalSeries = [
    { label: 'HPP Murni', value: calc.pureHpp },
    { label: 'Beban', value: calc.overheadCost },
    { label: 'Total HPP', value: calc.totalHpp },
  ];
  const usdSeries = Object.values(calc.components).map((c) => ({
    label: c.label.replace(/^\d+\.\s*/, ''),
    value: calc.exchangeRateUsd ? (Number(c.total) || 0) / calc.exchangeRateUsd : 0,
  }));

  const tile = (key, label, rawVal, formattedVal, sub, sparkPts, fmt) => `
    <div class="kpi-card filter-item-enter">
      <div class="kpi-label">${label}</div>
      <div class="kpi-main-row">
        <div class="kpi-value num" data-kpi-count data-kpi-key="${esc(`${project.id}_${key}`)}" data-kpi-target="${Number(rawVal) || 0}" data-kpi-format="${fmt}">${formattedVal}</div>
        ${buildSparklineSvg(sparkPts, `${project.id}_${key}`, fmt)}
      </div>
      <div class="kpi-sub">${sub}</div>
    </div>
  `;

  return `
    <div class="kpi-grid">
      ${tile('pure', isFinalStage ? 'HPP Murni (1–7)' : 'HPP Murni', calc.pureHpp, formatIDR(calc.pureHpp), isFinalStage ? 'Total komponen material &amp; kerja' : 'Snapshot tarif saat proyek dibuat', compSeries, 'idr')}
      ${tile('overhead', 'Beban Produksi', calc.overheadCost, formatIDR(calc.overheadCost), `Tier: ${esc(calc.overheadTierLabel)}`, hppTotalSeries, 'idr')}
      ${tile('total_idr', 'Total HPP Produksi', calc.totalHpp, formatIDR(calc.totalHpp), 'HPP Murni + Beban Produksi', hppTotalSeries, 'idr')}
      ${tile('total_usd', 'Total HPP (USD)', calc.totalHppUsd, formatUSD(calc.totalHppUsd), `Kurs ${formatIDR(calc.exchangeRateUsd)} / USD`, usdSeries, 'usd')}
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
            <span class="badge badge-amber">Menunggu Approval &amp; Kunci oleh Admin</span>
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

    ${roleMeta.canSeePrices ? renderBomKpiGrid(calc, project, false) : `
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
        ${roleMeta.canSeePrices ? `<div class="bom-total-amount num">${formatIDR(calc.components[1].total)}</div>` : ''}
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
        ${canEdit ? `<div class="bom-section-foot"><button type="button" class="btn btn-sm btn-primary" data-action="add-bom-frame" data-id="${esc(project.id)}">+ Tambah Pipa</button></div>` : ''}
      </div>
    </div>

    <!-- MATERIAL ANYAMAN -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Material Anyaman (DATA SYNTETIC - ROPE profil.csv)</strong>
          <div style="font-size:12px;color:var(--muted);">Kebutuhan kg, luas (m²), lapis &amp; susut (%)</div>
        </div>
        ${roleMeta.canSeePrices ? `<div class="bom-total-amount num">${formatIDR(calc.components[2].total)}</div>` : ''}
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
        ${canEdit ? `<div class="bom-section-foot"><button type="button" class="btn btn-sm btn-primary" data-action="add-bom-weaving-mat" data-id="${esc(project.id)}">+ Tambah Anyaman</button></div>` : ''}
      </div>
    </div>

    <!-- ONGKOS ANYAM -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Motif &amp; Ongkos Anyam</strong>
          <div style="font-size:12px;color:var(--muted);">Pilihan motif &amp; jenis anyaman (tarif manual diisi Costing/Admin)</div>
        </div>
        ${roleMeta.canSeePrices ? `<div class="bom-total-amount num">${formatIDR(calc.components[3].total)}</div>` : ''}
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
        ${canEdit ? `<div class="bom-section-foot"><button type="button" class="btn btn-sm btn-primary" data-action="add-bom-weaving-labor" data-id="${esc(project.id)}">+ Tambah Motif</button></div>` : ''}
      </div>
    </div>

    <!-- AKSESORIS & HARDWARE -->
    <div class="bom-section">
      <div class="bom-section-head">
        <div>
          <strong>Aksesoris &amp; Hardware (DATA aksesories.csv)</strong>
          <div style="font-size:12px;color:var(--muted);">Pilih dari master (${store.materials.accessories.length} item) atau input custom</div>
        </div>
        ${roleMeta.canSeePrices ? `<div class="bom-total-amount num">${formatIDR(calc.components[4].total)}</div>` : ''}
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
        ${canEdit ? `<div class="bom-section-foot"><button type="button" class="btn btn-sm btn-primary" data-action="add-bom-acc" data-id="${esc(project.id)}">+ Tambah Aksesoris</button></div>` : ''}
      </div>
    </div>

    <!-- POWDER COATING & PACKING -->
    <div class="grid-2" style="margin-bottom:16px;">
      <div class="bom-section" style="margin-bottom:0;">
        <div class="bom-section-head">
          <strong>Powder Coating</strong>
          ${roleMeta.canSeePrices ? `<div class="bom-total-amount num">${formatIDR(calc.components[5].total)}</div>` : ''}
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
          ${roleMeta.canSeePrices ? `<div class="bom-total-amount num">${formatIDR(calc.components[7].total)}</div>` : ''}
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
        ${roleMeta.canSeePrices ? `<div class="bom-total-amount num">${formatIDR(calc.components[6].total)}</div>` : ''}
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
        ${canEdit ? `<div class="bom-section-foot"><button type="button" class="btn btn-sm btn-primary" data-action="add-bom-teak" data-id="${esc(project.id)}">+ Tambah Komponen Kayu</button></div>` : ''}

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
        ${renderBomKpiGrid(calc, project, true)}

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
                <h3 class="card-title">Finalisasi Kurs &amp; Pengajuan</h3>
                <p class="card-subtitle">Atur kurs final lalu cetak form tanda tangan persetujuan.</p>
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
            <h3 class="card-title">Finalisasi Harga HPP — ${esc(project.sku)}</h3>
            <p class="card-subtitle">
              ${isLocked
                ? `Resmi disetujui oleh <strong>${esc(project.approvedBy || 'Admin')}</strong>${project.approvedAt ? ` pada ${new Date(project.approvedAt).toLocaleString('id-ID')}` : ''}.`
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

        <div class="export-dropdown">
          <button type="button" class="btn btn-primary export-dropdown-trigger" data-action="toggle-export-menu" aria-haspopup="menu" aria-expanded="false">
            ${ICONS.download} Export &amp; Cetak <span class="export-caret" aria-hidden="true">&#9662;</span>
          </button>
          <div class="export-dropdown-menu" role="menu">
            <button type="button" class="export-dropdown-item" role="menuitem" data-action="export-jpeg" data-id="${esc(project.id)}">
              ${ICONS.download} <span>Download Kartu (.JPEG)</span>
            </button>
            <button type="button" class="export-dropdown-item" role="menuitem" data-action="print-workshop" data-id="${esc(project.id)}">
              ${ICONS.printer} <span>Cetak Spec Workshop (.PDF)</span>
            </button>
            ${roleMeta.canSeePrices ? `
              <button type="button" class="export-dropdown-item" role="menuitem" data-action="print-approval" data-id="${esc(project.id)}">
                ${ICONS.printer} <span>Cetak Form Approval</span>
              </button>
            ` : ''}
          </div>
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
          <button type="button" class="btn btn-primary" data-action="print-approval" data-id="${esc(project.id)}">Cetak Form Approval</button>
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
  const tasks = Array.isArray(store.db.tasks) ? store.db.tasks.filter(Boolean) : [];
  const bugs = Array.isArray(store.db.bugReports) ? store.db.bugReports.filter(Boolean) : [];
  const projects = Array.isArray(store.db.projects) ? store.db.projects : [];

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
                      <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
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
      <div class="filter-chip-bar" role="tablist" aria-label="Filter Cepat Aksi Audit">
        <button type="button" class="filter-chip ${actionFilter === 'all' ? 'active' : ''}" data-action="filter-audit-action-chip" data-filter-action="all">
          <span>Semua</span>
          <span class="filter-chip-count num">${allLogs.length}</span>
        </button>
        ${actionTypes.slice(0, 6).map((a) => {
          const cnt = allLogs.filter((l) => l.action === a).length;
          return `
            <button type="button" class="filter-chip ${actionFilter === a ? 'active' : ''}" data-action="filter-audit-action-chip" data-filter-action="${esc(a)}">
              <span>${esc(a)}</span>
              <span class="filter-chip-count num">${cnt}</span>
            </button>
          `;
        }).join('')}
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Waktu</th><th>Pengguna</th><th>Peran</th><th>Aksi</th><th>Entitas</th><th>Detail</th></tr>
          </thead>
          <tbody>
            ${rows.map((l, idx) => `
              <tr class="filter-item-enter" style="--row-i:${Math.min(idx, 12)};">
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
