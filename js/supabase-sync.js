/**
 * BBI Cost Studio R&D — Supabase Authenticated REST & Realtime Sync Engine
 * STRICT SECURITY:
 *  - Per-user login via Supabase Auth (/auth/v1/token?grant_type=password).
 *  - NO public sign-up function in client code (disable Sign Ups in Supabase Dashboard).
 *  - NO hardcoded passwords or anon fallback writes.
 *  - Role-aware sync: R&D and Sales only pull zero-price views (never HPP or price tables).
 */

import { calculateProjectCosting } from './hpp-engine.js';

const SUPA_SESSION_KEY = 'bbi_supabase_session_v2';
const CLIENT_ID_KEY = 'bbi_sync_client_id_v1';

function getOrCreateClientId() {
  try {
    let id = sessionStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

function cloneJson(val, fallback) {
  try {
    return val !== undefined ? JSON.parse(JSON.stringify(val)) : fallback;
  } catch {
    return fallback;
  }
}

export function normalizeProjectBom(rawBom = {}) {
  const b = rawBom && typeof rawBom === 'object' ? rawBom : {};
  const defCoating = { type: 'std_full_weaving', manualCost: 0, useGrossWeight: true };
  const defPacking = { tierId: 'kursi', customCost: 0 };
  return {
    frameConstruction: b.frameConstruction || 'full_weave',
    tyrusQty: Math.max(0, Number(b.tyrusQty) || 0),
    frames: Array.isArray(b.frames) ? cloneJson(b.frames, []) : [],
    weavingMaterials: Array.isArray(b.weavingMaterials) ? cloneJson(b.weavingMaterials, []) : [],
    weavingLabors: Array.isArray(b.weavingLabors) ? cloneJson(b.weavingLabors, []) : [],
    accessories: Array.isArray(b.accessories) ? cloneJson(b.accessories, []) : [],
    coating: b.coating && typeof b.coating === 'object' ? { ...defCoating, ...b.coating } : { ...defCoating },
    teakItems: Array.isArray(b.teakItems) ? cloneJson(b.teakItems, []) : [],
    packing: b.packing && typeof b.packing === 'object' ? { ...defPacking, ...b.packing } : { ...defPacking },
    qcChecklist: b.qcChecklist && typeof b.qcChecklist === 'object' ? cloneJson(b.qcChecklist, {}) : {},
    qcNotes: typeof b.qcNotes === 'string' ? b.qcNotes : '',
    ...cloneJson(
      Object.fromEntries(
        Object.entries(b).filter(([k]) => ![
          'frameConstruction', 'tyrusQty', 'frames', 'weavingMaterials',
          'weavingLabors', 'accessories', 'coating', 'teakItems', 'packing',
          'qcChecklist', 'qcNotes',
        ].includes(k))
      ),
      {}
    ),
  };
}

export class SupabaseSync {
  constructor() {
    this.session = this.loadSession();
    this.clientId = getOrCreateClientId();
    this._queue = Promise.resolve();
    this._refreshPromise = null;
    this._ws = null;
    this._wsHeartbeat = null;
    this._wsReconnectTimer = null;
    this._wsReconnectAttempt = 0;
    this._wsRef = 1;
    this._realtimeCfg = null;
    this._realtimeCallbacks = null;
    this._realtimeShouldRun = false;
    this.realtimeConnected = false;
    this.onSessionChange = null;
    this.onSessionExpired = null;
    // Remove legacy v1 session key if present
    try { localStorage.removeItem('bbi_supabase_session_v1'); } catch {}
  }

  loadSession() {
    try {
      const raw = localStorage.getItem(SUPA_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  saveSession(session) {
    this.session = session;
    try {
      if (session) {
        localStorage.setItem(SUPA_SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SUPA_SESSION_KEY);
      }
    } catch {}
    this.onSessionChange?.(session);
  }

  normalizeUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  isConfigured(cfg) {
    return Boolean(cfg?.enabled && this.normalizeUrl(cfg?.url) && String(cfg?.anonKey || '').trim());
  }

  isReady(cfg) {
    return Boolean(this.isConfigured(cfg) && this.session?.access_token);
  }

  getUserRole() {
    return this.session?.user?.role || 'sales_guest';
  }

  headers(cfg, extra = {}) {
    const token = this.session?.access_token || cfg.anonKey;
    return {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  _getTokenExpiryMs(session) {
    if (!session?.access_token) return 0;
    try {
      const payloadPart = session.access_token.split('.')[1];
      if (payloadPart) {
        const b64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
        const parsed = JSON.parse(atob(b64));
        if (parsed?.exp) return Number(parsed.exp) * 1000;
      }
    } catch {}
    return Number(session.expires_at) || 0;
  }

  _runSingleFlightRefresh(fn) {
    if (this._refreshPromise) return this._refreshPromise;
    this._refreshPromise = Promise.resolve()
      .then(fn)
      .finally(() => {
        this._refreshPromise = null;
      });
    return this._refreshPromise;
  }

  async ensureValidSession(cfg, forceRefresh = false) {
    if (!this.session?.access_token) return null;
    const expiresAt = this._getTokenExpiryMs(this.session);
    const needsRefresh = forceRefresh || (expiresAt > 0 && Date.now() >= expiresAt - 60000);
    if (!needsRefresh) return this.session;
    if (!this.session.refresh_token) {
      this.saveSession(null);
      this.onSessionExpired?.();
      return null;
    }

    return this._runSingleFlightRefresh(async () => {
      if (!forceRefresh && this.session?.access_token) {
        const latestExp = this._getTokenExpiryMs(this.session);
        if (latestExp > 0 && Date.now() < latestExp - 60000) {
          return this.session;
        }
      }
      const base = this.normalizeUrl(cfg?.url);
      if (!base || !cfg?.anonKey) return null;
      try {
        const res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${cfg.anonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: this.session.refresh_token }),
        });
        if (!res.ok) {
          this.saveSession(null);
          this.onSessionExpired?.();
          return null;
        }
        const data = await res.json();
        const updated = {
          ...this.session,
          access_token: data.access_token,
          refresh_token: data.refresh_token || this.session.refresh_token,
          expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
        };
        this.saveSession(updated);
        this._sendRealtimeAccessToken(updated.access_token);
        return updated;
      } catch {
        return this.session;
      }
    });
  }

  runExclusive(fn) {
    const next = this._queue.then(() => fn(), () => fn());
    this._queue = next.catch(() => {});
    return next;
  }

  async request(cfg, path, options = {}, _retried = false) {
    const base = this.normalizeUrl(cfg?.url);
    if (!base || !cfg?.anonKey) {
      throw new Error('URL Project dan Anon Key Supabase belum diisi.');
    }
    if (!options.skipSessionCheck && this.session?.access_token) {
      await this.ensureValidSession(cfg, false);
    }
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers: this.headers(cfg, options.headers || {}),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    const errMsg = String(json?.message || json?.error_description || json?.msg || json?.error || '');
    const isJwtIssue = res.status === 401 || /jwt\s*expired|invalid\s*jwt/i.test(errMsg);
    if (isJwtIssue && !_retried && !options.skipSessionCheck && this.session?.refresh_token) {
      const refreshed = await this.ensureValidSession(cfg, true);
      if (refreshed?.access_token) {
        return this.request(cfg, path, options, true);
      }
    }
    if (!res.ok) {
      const msg = errMsg || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return json;
  }

  /**
   * Per-user authentication via Supabase Auth (NO public sign-up).
   */
  async signIn(cfg, email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const data = await this.request(cfg, '/auth/v1/token?grant_type=password', {
      method: 'POST',
      skipSessionCheck: true,
      body: JSON.stringify({ email: cleanEmail, password }),
    });
    let profile = null;
    try {
      const rows = await this.request(
        cfg,
        `/rest/v1/users_profile?id=eq.${encodeURIComponent(data.user.id)}&select=*`,
        {
          skipSessionCheck: true,
          headers: { Authorization: `Bearer ${data.access_token}` },
        }
      );
      profile = Array.isArray(rows) ? rows[0] : null;
    } catch {}

    // Least privilege: never default unknown accounts to admin!
    const validRoles = ['admin', 'rnd', 'costing', 'sales_guest'];
    const resolvedRole = validRoles.includes(profile?.role) ? profile.role : 'sales_guest';

    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      user: {
        id: data.user.id,
        email: data.user.email,
        name: profile?.full_name || data.user.email.split('@')[0],
        role: resolvedRole,
      },
    };
    this.saveSession(session);
    return session;
  }

  async signOut(cfg) {
    const token = this.session?.access_token;
    this.disconnectRealtime();
    this.saveSession(null);
    if (token && this.isConfigured(cfg)) {
      try {
        await fetch(`${this.normalizeUrl(cfg.url)}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {}
    }
  }

  async changeOwnPassword(cfg, newPassword) {
    if (!this.session?.access_token) {
      throw new Error('Sesi login tidak aktif. Silakan login ulang.');
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }
    await this.request(cfg, '/auth/v1/user', {
      method: 'PUT',
      body: JSON.stringify({ password: newPassword }),
    });
    return { ok: true };
  }

  async listProfiles(cfg) {
    if (!this.isReady(cfg)) return [];
    const rows = await this.request(cfg, '/rest/v1/users_profile?select=id,email,full_name,role,created_at&order=created_at.asc');
    return Array.isArray(rows) ? rows : [];
  }

  async updateUserRole(cfg, userId, newRole) {
    const allowed = ['admin', 'rnd', 'costing', 'sales_guest'];
    if (!allowed.includes(newRole)) throw new Error('Peran tidak valid.');
    await this.request(cfg, `/rest/v1/users_profile?id=eq.${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ role: newRole }),
    });
    return { ok: true };
  }

  async testConnection(cfg) {
    await this.request(cfg, '/rest/v1/materials_pipes?select=id&limit=1', { method: 'GET' });
    return { ok: true, userEmail: this.session?.user?.email || null, role: this.getUserRole() };
  }

  async upsertRows(cfg, table, rows, onConflict = 'id', preferResolution = 'merge-duplicates') {
    if (!rows.length) return;
    const chunkSize = 100;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const q = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
      await this.request(cfg, `/rest/v1/${table}${q}`, {
        method: 'POST',
        headers: {
          Prefer: `resolution=${preferResolution},return=minimal`,
        },
        body: JSON.stringify(chunk),
      });
    }
  }

  buildBomItemRows(project, calc) {
    const rows = [];
    const pushItem = (compType, idx, source, item, extras = {}) => {
      rows.push({
        id: `${project.id}_${compType}_${idx}_${item.id || 'row'}`,
        project_id: project.id,
        component_type: compType,
        material_source: source,
        material_id: item.materialId || null,
        spec_detail: item,
        length_cm: Number(item.lengthCm) || 0,
        qty: Number(item.qty) || 0,
        area_m2: Number(item.areaM2) || 0,
        layers: Number(item.layers) || 1,
        waste_pct: Number(item.wastePct) || 0,
        net_weight_kg: Number(item.netWeightKg) || Number(item.weightKg) || 0,
        gross_weight_kg: Number(item.grossWeightKg) || 0,
        unit_price_applied: Number(item.unitPrice) || Number(item.materialRate) || 0,
        manual_cost_override: extras.manualCostOverride ?? null,
        subtotal_cost: Number(item.subtotal) || 0,
      });
    };

    calc.components[1].items.forEach((f, idx) => pushItem(1, idx, 'pipes', f));
    calc.components[2].items.forEach((w, idx) => pushItem(2, idx, 'weaving', w));
    calc.components[3].items.forEach((wl, idx) => pushItem(3, idx, 'manual', wl, { manualCostOverride: Number(wl.manualTariff) || 0 }));
    calc.components[4].items.forEach((a, idx) => pushItem(4, idx, a.materialId === 'custom' ? 'manual' : 'accessories', a));
    pushItem(
      5,
      0,
      'manual',
      {
        id: 'coating',
        materialId: project.bom?.coating?.type || 'none',
        ...(project.bom?.coating || {}),
        grossWeightKg: Number(calc.components[5].weightForCoating) || 0,
        unitPrice: Number(calc.components[5].coatingRateApplied) || 0,
        subtotal: Number(calc.components[5].total) || 0,
      },
      {
        manualCostOverride: project.bom?.coating?.type === 'frame_exposed'
          ? Number(project.bom?.coating?.manualCost) || 0
          : null,
      }
    );
    calc.components[6].items.forEach((t, idx) => pushItem(6, idx, 'manual', t));
    pushItem(7, 0, 'manual', {
      id: 'packing',
      materialId: project.bom?.packing?.tierId || '',
      tierLabel: calc.components[7].tierLabel,
      qty: 1,
      subtotal: Number(calc.components[7].total) || 0,
    });

    return rows;
  }

  async deleteProject(cfg, projectId) {
    return this.runExclusive(async () => {
      if (!this.isReady(cfg) || this.getUserRole() !== 'admin') return false;
      await this.request(cfg, `/rest/v1/projects?id=eq.${encodeURIComponent(projectId)}`, {
        method: 'DELETE',
      });
      this.sendRealtimePing('delete_project', { projectId });
      return true;
    });
  }

  _mapRemoteProject(p, masterSettings) {
    const bom = normalizeProjectBom({
      frameConstruction: p.frame_construction || 'full_weave',
      tyrusQty: Number(p.tyrus_qty) || 0,
      ...(p.bom_json || {}),
    });
    return {
      id: p.id,
      sku: p.sku,
      productName: p.product_name,
      category: p.category,
      dimL: Number(p.dim_l) || 0,
      dimW: Number(p.dim_w) || 0,
      dimH: Number(p.dim_h) || 0,
      rndStage: Math.min(4, Math.max(1, Number(p.rnd_stage) || 1)),
      status: p.status || 'pending',
      refImageUrl: p.ref_image_url || '',
      redesignImageUrl: p.redesign_image_url || '',
      notes: p.notes || '',
      rateSnapshot: p.rate_snapshot_json || cloneJson(masterSettings, {}),
      createdBy: p.created_by_name || 'User',
      approvedBy: p.approved_by_name || null,
      approvedAt: p.approved_at || null,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      bom,
      costing: p.costing_json && Object.keys(p.costing_json).length ? p.costing_json : {
        exchangeRateUsd: masterSettings.exchangeRateUsd,
      },
    };
  }

  _buildLocalProjectRow(p, ms) {
    const bom = normalizeProjectBom(p.bom);
    p.bom = bom;
    const calc = calculateProjectCosting(p);
    return {
      projectRow: {
        id: p.id,
        sku: p.sku,
        product_name: p.productName,
        category: p.category,
        dim_l: Number(p.dimL) || 0,
        dim_w: Number(p.dimW) || 0,
        dim_h: Number(p.dimH) || 0,
        rnd_stage: Math.min(4, Math.max(1, Number(p.rndStage) || 1)),
        status: p.status || 'pending',
        frame_construction: calc.components[1].frameConstruction,
        tyrus_qty: calc.components[1].tyrusQty,
        ref_image_url: p.refImageUrl || '',
        redesign_image_url: p.redesignImageUrl || '',
        notes: p.notes || '',
        rate_snapshot_json: p.rateSnapshot || ms,
        bom_json: bom,
        costing_json: p.costing || {},
        created_by_name: p.createdBy || null,
        approved_by_name: p.approvedBy || null,
        approved_at: p.approvedAt || null,
        created_at: p.createdAt || new Date().toISOString(),
        updated_at: p.updatedAt || new Date().toISOString(),
      },
      costingRow: {
        project_id: p.id,
        pure_hpp: calc.pureHpp,
        overhead_cost: calc.overheadCost,
        total_hpp: calc.totalHpp,
        target_margin_pct: 0,
        exwork_idr: calc.totalHpp,
        exwork_usd: calc.totalHppUsd,
        fob_addon_usd: 0,
        fob_usd: calc.totalHppUsd,
        updated_at: new Date().toISOString(),
      },
      calc,
    };
  }

  async pushProject(store, project) {
    return this.runExclusive(async () => {
      const cfg = store.db.supabaseConfig;
      const role = this.getUserRole();
      if (!this.isReady(cfg) || !project || role === 'sales_guest') return false;
      const ms = store.db.masterSettings;
      const built = this._buildLocalProjectRow(project, ms);
      await this.upsertRows(cfg, 'projects', [built.projectRow], 'id');
      if (role === 'admin' || role === 'costing') {
        await this.upsertRows(cfg, 'project_costing_summary', [built.costingRow], 'project_id');
      }
      await this.request(cfg, `/rest/v1/project_bom_items?project_id=eq.${encodeURIComponent(project.id)}`, {
        method: 'DELETE',
      });
      const bomRows = this.buildBomItemRows(project, built.calc);
      await this.upsertRows(cfg, 'project_bom_items', bomRows, 'id');
      cfg.lastSyncAt = new Date().toISOString();
      cfg.lastSyncDirection = 'push';
      await store.saveDb({ skipSync: true });
      this.sendRealtimePing('project_update', { projectId: project.id });
      return true;
    });
  }

  async pushSingleTask(cfg, t) {
    if (!t || !this.isReady(cfg)) return false;
    const row = {
      id: t.id,
      project_id: t.projectId || null,
      title: t.title,
      description: t.description || '',
      priority: t.priority || 'medium',
      deadline: t.deadline || null,
      status: t.status || 'open',
      request_image_url: t.requestImageUrl || '',
      redesign_image_url: t.redesignImageUrl || '',
      created_by_name: t.createdBy || null,
      created_at: t.createdAt || new Date().toISOString(),
    };
    try {
      await this.upsertRows(cfg, 'tasks', [row], 'id');
    } catch (err) {
      // Fallback if DB still enforces tasks_project_id_fkey for an unsynced project
      if (row.project_id && /foreign key|23503/i.test(String(err?.message || ''))) {
        await this.upsertRows(cfg, 'tasks', [{ ...row, project_id: null }], 'id');
      } else {
        throw err;
      }
    }
    this.sendRealtimePing?.('tasks');
    return true;
  }

  async pushAll(store) {
    return this.runExclusive(() => this._pushAllInternal(store));
  }

  async _pushAllInternal(store) {
    const cfg = store.db.supabaseConfig;
    const role = this.getUserRole();
    if (!this.isReady(cfg)) {
      throw new Error('Silakan login terlebih dahulu untuk menyinkronkan data.');
    }
    if (role === 'sales_guest') {
      return { projects: store.db.projects.length, accessories: 0, pipes: 0, weaving: 0, tasks: 0 };
    }

    const ms = store.db.masterSettings;

    // Only Admin flushes deletions, master_settings & master CSV material tables
    if (role === 'admin') {
      const pendingDeletes = Array.isArray(store.db.pendingDeletes) ? [...store.db.pendingDeletes] : [];
      for (const delId of pendingDeletes) {
        try {
          await this.request(cfg, `/rest/v1/projects?id=eq.${encodeURIComponent(delId)}`, {
            method: 'DELETE',
          });
        } catch {}
      }
      store.db.pendingDeletes = [];

      const masterRow = {
        id: 'default',
        frame_full_weaving_price: ms.frameFullWeavingPrice,
        frame_exposed_price: ms.frameExposedPrice,
        frame_labor_price: ms.frameLaborPrice,
        frame_full_weaving_labor_price: ms.frameFullWeavingLaborPrice ?? 25000,
        tyrus_price: ms.tyrusPrice,
        coating_std_price: ms.coatingStdPrice,
        coating_wood_grain_price: ms.coatingWoodGrainPrice,
        packing_tiers_json: ms.packingTiers,
        overhead_tiers_json: ms.overheadTiers,
        exchange_rate_usd: ms.exchangeRateUsd,
        default_margin_pct: 0,
        default_fob_addon_usd: 0,
        show_selling_price_to_sales: Boolean(ms.showSellingPriceToSales),
        updated_at: new Date().toISOString(),
      };
      try {
        await this.upsertRows(cfg, 'master_settings', [masterRow], 'id');
      } catch (err) {
        const msg = String(err.message || '');
        if (msg.includes('frame_full_weaving_labor_price') || msg.includes('show_selling_price_to_sales')) {
          delete masterRow.frame_full_weaving_labor_price;
          delete masterRow.show_selling_price_to_sales;
          await this.upsertRows(cfg, 'master_settings', [masterRow], 'id');
        } else {
          throw err;
        }
      }

      await this.upsertRows(cfg, 'materials_accessories', store.materials.accessories.map((a) => ({
        id: a.id,
        code: a.code,
        description: a.description,
        unit: a.unit || 'Pcs',
        price_per_pcs: Number(a.price) || 0,
        updated_at: new Date().toISOString(),
      })), 'code');

      await this.upsertRows(cfg, 'materials_pipes', store.materials.pipes.map((p) => ({
        id: p.id,
        metal_group: p.metalGroup || 'Aluminium',
        section: p.section || 'Aluminium AS',
        code: p.code || '',
        description: p.description || '',
        kg_per_batang: p.kgPerBatang ?? null,
        unit: p.unit || 'Kg/Btg',
        updated_at: new Date().toISOString(),
      })), 'code,description');

      await this.upsertRows(cfg, 'materials_weaving', store.materials.weaving.map((w) => ({
        id: w.id,
        category: w.category || 'SYNTHETIC RATTAN',
        name: w.name,
        price_per_kg: Number(w.price) || 0,
        updated_at: new Date().toISOString(),
      })), 'name');
    }

    // Projects (Admin pushes all; R&D/Costing push unlocked projects only)
    const projectsToPush = role === 'admin'
      ? store.db.projects
      : store.db.projects.filter((p) => p.status !== 'approved');

    const projectRows = [];
    const costingRows = [];
    const calcsByProject = [];

    for (const p of projectsToPush) {
      const built = this._buildLocalProjectRow(p, ms);
      projectRows.push(built.projectRow);
      costingRows.push(built.costingRow);
      calcsByProject.push({ project: p, calc: built.calc });
    }

    if (projectRows.length) {
      await this.upsertRows(cfg, 'projects', projectRows, 'id');
      if (role === 'admin' || role === 'costing') {
        await this.upsertRows(cfg, 'project_costing_summary', costingRows, 'project_id');
      }
      for (const { project: p, calc } of calcsByProject) {
        await this.request(cfg, `/rest/v1/project_bom_items?project_id=eq.${encodeURIComponent(p.id)}`, {
          method: 'DELETE',
        });
        const bomRows = this.buildBomItemRows(p, calc);
        await this.upsertRows(cfg, 'project_bom_items', bomRows, 'id');
      }
    }

    // Tasks, Bug Reports & Audit Logs
    await this.upsertRows(cfg, 'tasks', store.db.tasks.map((t) => ({
      id: t.id,
      project_id: t.projectId || null,
      title: t.title,
      description: t.description || '',
      priority: t.priority || 'medium',
      deadline: t.deadline || null,
      status: t.status || 'open',
      request_image_url: t.requestImageUrl || '',
      redesign_image_url: t.redesignImageUrl || '',
      created_by_name: t.createdBy || null,
      created_at: t.createdAt || new Date().toISOString(),
    })), 'id');

    await this.upsertRows(cfg, 'bug_reports', store.db.bugReports.map((b) => ({
      id: b.id,
      title: b.title,
      module: b.module,
      severity: b.severity || 'medium',
      description: b.description || '',
      status: b.status || 'open',
      reported_by_name: b.reportedBy || null,
      created_at: b.createdAt || new Date().toISOString(),
    })), 'id', 'ignore-duplicates');

    await this.upsertRows(cfg, 'audit_logs', store.db.auditLogs.slice(0, 200).map((l) => ({
      id: l.id,
      actor_name: l.actorName || 'System',
      actor_role: l.actorRole || 'system',
      action: l.action,
      entity_type: l.entityType,
      entity_id: l.entityId || '',
      detail: typeof l.detail === 'string' ? { message: l.detail } : (l.detail || {}),
      created_at: l.createdAt || new Date().toISOString(),
    })), 'id', 'ignore-duplicates');

    cfg.lastSyncAt = new Date().toISOString();
    cfg.lastSyncDirection = 'push';
    await store.saveDb({ skipSync: true });

    this.sendRealtimePing('push');

    return {
      projects: projectRows.length,
      accessories: store.materials.accessories.length,
      pipes: store.materials.pipes.length,
      weaving: store.materials.weaving.length,
      tasks: store.db.tasks.length,
    };
  }

  async pullAll(store, options = { mergeLocalNewer: true }) {
    return this.runExclusive(() => this._pullAllInternal(store, options));
  }

  async _pullAllInternal(store, options = { mergeLocalNewer: true }) {
    const cfg = store.db.supabaseConfig;
    const role = this.getUserRole();
    if (!this.isReady(cfg)) {
      throw new Error('Silakan login terlebih dahulu.');
    }

    const canReadPrices = role === 'admin' || role === 'costing';
    const canReadAudit = role === 'admin';

    const prevSignature = JSON.stringify({
      projects: store.db.projects,
      tasks: store.db.tasks,
      bugs: store.db.bugReports,
      ms: store.db.masterSettings,
    });

    const accPath = canReadPrices
      ? '/rest/v1/materials_accessories?select=*&order=code.asc'
      : '/rest/v1/v_materials_accessories_rnd?select=*&order=code.asc';
    const weavPath = canReadPrices
      ? '/rest/v1/materials_weaving?select=*'
      : '/rest/v1/v_materials_weaving_rnd?select=*';

    const [
      msRows,
      accRows,
      pipeRows,
      weavRows,
      projRows,
      taskRows,
      bugRows,
      auditRows,
    ] = await Promise.all([
      canReadPrices ? this.request(cfg, '/rest/v1/master_settings?select=*&limit=1').catch(() => null) : Promise.resolve(null),
      this.request(cfg, accPath).catch(() => null),
      this.request(cfg, '/rest/v1/materials_pipes?select=*').catch(() => null),
      this.request(cfg, weavPath).catch(() => null),
      this.request(cfg, '/rest/v1/projects?select=*&order=updated_at.desc'),
      this.request(cfg, '/rest/v1/tasks?select=*&order=created_at.desc').catch(() => null),
      this.request(cfg, '/rest/v1/bug_reports?select=*&order=created_at.desc').catch(() => null),
      canReadAudit ? this.request(cfg, '/rest/v1/audit_logs?select=*&order=created_at.desc&limit=300').catch(() => null) : Promise.resolve(null),
    ]);

    if (canReadPrices && Array.isArray(msRows) && msRows[0]) {
      const m = msRows[0];
      store.db.masterSettings = {
        ...store.db.masterSettings,
        frameFullWeavingPrice: Number(m.frame_full_weaving_price),
        frameExposedPrice: Number(m.frame_exposed_price),
        frameLaborPrice: Number(m.frame_labor_price),
        frameFullWeavingLaborPrice: m.frame_full_weaving_labor_price !== undefined && m.frame_full_weaving_labor_price !== null
          ? Number(m.frame_full_weaving_labor_price)
          : (store.db.masterSettings.frameFullWeavingLaborPrice ?? 25000),
        tyrusPrice: Number(m.tyrus_price),
        coatingStdPrice: Number(m.coating_std_price),
        coatingWoodGrainPrice: Number(m.coating_wood_grain_price),
        packingTiers: m.packing_tiers_json || store.db.masterSettings.packingTiers,
        overheadTiers: m.overhead_tiers_json || store.db.masterSettings.overheadTiers,
        exchangeRateUsd: Number(m.exchange_rate_usd),
        showSellingPriceToSales: Boolean(m.show_selling_price_to_sales),
      };
    }

    if (Array.isArray(accRows) && accRows.length) {
      const mapped = accRows.map((a) => ({
        id: a.id,
        code: a.code,
        description: a.description,
        unit: a.unit || 'Pcs',
        price: canReadPrices ? (Number(a.price_per_pcs) || 0) : 0,
        missingPrice: canReadPrices ? (Number(a.price_per_pcs) <= 0) : false,
      }));
      if (JSON.stringify(mapped) !== JSON.stringify(store.materials.accessories)) {
        await store.saveMaterialDataset('accessories', mapped, { skipSync: true });
      }
    }

    if (Array.isArray(pipeRows) && pipeRows.length) {
      const mapped = pipeRows.map((p) => ({
        id: p.id,
        metalGroup: p.metal_group,
        section: p.section,
        code: p.code,
        description: p.description,
        kgPerBatang: p.kg_per_batang !== null ? Number(p.kg_per_batang) : null,
        unit: p.unit || 'Kg/Btg',
      }));
      if (JSON.stringify(mapped) !== JSON.stringify(store.materials.pipes)) {
        await store.saveMaterialDataset('pipes', mapped, { skipSync: true });
      }
    }

    if (Array.isArray(weavRows) && weavRows.length) {
      const mapped = weavRows.map((w) => ({
        id: w.id,
        category: w.category,
        name: w.name,
        price: canReadPrices ? (Number(w.price_per_kg) || 0) : 0,
        missingPrice: canReadPrices ? (Number(w.price_per_kg) <= 0) : false,
      }));
      if (JSON.stringify(mapped) !== JSON.stringify(store.materials.weaving)) {
        await store.saveMaterialDataset('weaving', mapped, { skipSync: true });
      }
    }

    const pendingDeletes = new Set(Array.isArray(store.db.pendingDeletes) ? store.db.pendingDeletes : []);

    if (Array.isArray(projRows)) {
      const remoteProjects = projRows
        .filter((p) => !pendingDeletes.has(p.id))
        .map((p) => this._mapRemoteProject(p, store.db.masterSettings));

      if (options.mergeLocalNewer !== false && role !== 'sales_guest') {
        const remoteMap = new Map(remoteProjects.map((rp) => [rp.id, rp]));
        for (const lp of store.db.projects) {
          const rp = remoteMap.get(lp.id);
          if (!rp) {
            if (!cfg.lastSyncAt || new Date(lp.updatedAt || lp.createdAt || 0) > new Date(cfg.lastSyncAt)) {
              remoteMap.set(lp.id, lp);
            }
          } else {
            const localTime = new Date(lp.updatedAt || lp.createdAt || 0).getTime();
            const remoteTime = new Date(rp.updatedAt || rp.createdAt || 0).getTime();
            if (localTime > remoteTime) {
              remoteMap.set(lp.id, lp);
            }
          }
        }
        store.db.projects = Array.from(remoteMap.values())
          .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
      } else {
        store.db.projects = remoteProjects;
      }
    }

    if (Array.isArray(taskRows)) {
      const remoteTasks = taskRows.map((t) => ({
        id: t.id,
        projectId: t.project_id || '',
        title: t.title || '(Tanpa Judul)',
        description: t.description || '',
        priority: t.priority || 'medium',
        deadline: t.deadline || '',
        status: t.status || 'open',
        requestImageUrl: t.request_image_url || '',
        redesignImageUrl: t.redesign_image_url || '',
        createdBy: t.created_by_name || 'User',
        createdAt: t.created_at || new Date().toISOString(),
      }));
      const mergedMap = new Map();
      // Start with existing local tasks so unsynced/recent activity tasks never vanish
      if (Array.isArray(store.db.tasks)) {
        for (const lt of store.db.tasks) {
          if (lt && lt.id) mergedMap.set(lt.id, lt);
        }
      }
      // Remote rows override matching IDs with authoritative DB state
      for (const rt of remoteTasks) {
        if (rt && rt.id) mergedMap.set(rt.id, rt);
      }
      store.db.tasks = Array.from(mergedMap.values())
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    if (Array.isArray(bugRows)) {
      const remoteBugs = bugRows.map((b) => ({
        id: b.id,
        title: b.title || '(Tanpa Judul)',
        module: b.module || '',
        severity: b.severity || 'medium',
        description: b.description || '',
        status: b.status || 'open',
        reportedBy: b.reported_by_name || 'User',
        createdAt: b.created_at || new Date().toISOString(),
      }));
      const bugMap = new Map();
      if (Array.isArray(store.db.bugReports)) {
        for (const lb of store.db.bugReports) {
          if (lb && lb.id) bugMap.set(lb.id, lb);
        }
      }
      for (const rb of remoteBugs) {
        if (rb && rb.id) bugMap.set(rb.id, rb);
      }
      store.db.bugReports = Array.from(bugMap.values())
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    if (canReadAudit && Array.isArray(auditRows)) {
      store.db.auditLogs = auditRows.map((l) => ({
        id: l.id,
        actorName: l.actor_name || 'System',
        actorRole: l.actor_role || 'system',
        action: l.action,
        entityType: l.entity_type,
        entityId: l.entity_id || '',
        detail: l.detail?.message || l.detail || '',
        createdAt: l.created_at,
      }));
    }

    const nextSignature = JSON.stringify({
      projects: store.db.projects,
      tasks: store.db.tasks,
      bugs: store.db.bugReports,
      ms: store.db.masterSettings,
    });
    const changed = prevSignature !== nextSignature;

    cfg.lastSyncAt = new Date().toISOString();
    cfg.lastSyncDirection = 'pull';
    await store.saveDb({ skipSync: true });

    return {
      changed,
      projects: store.db.projects.length,
      accessories: store.materials.accessories.length,
      pipes: store.materials.pipes.length,
      weaving: store.materials.weaving.length,
      tasks: store.db.tasks.length,
    };
  }

  async smartInitialSync(store) {
    const role = this.getUserRole();
    const res = await this.pullAll(store, { mergeLocalNewer: role !== 'sales_guest' });
    if (role !== 'sales_guest') {
      const cfg = store.db.supabaseConfig;
      const hasUnsyncedLocal = store.db.projects.some((p) => {
        const t = new Date(p.updatedAt || p.createdAt || 0).getTime();
        return !cfg.lastSyncAt || t > new Date(cfg.lastSyncAt).getTime();
      });
      if (hasUnsyncedLocal || (role === 'admin' && store.db.pendingDeletes?.length)) {
        await this.pushAll(store);
      }
    }
    return res;
  }

  // -------------------------------------------------------------------------
  // Supabase Realtime (Authenticated WebSocket Phoenix Channels)
  // -------------------------------------------------------------------------
  connectRealtime(cfg, callbacks = {}) {
    if (!this.isReady(cfg)) return;
    this._realtimeCfg = cfg;
    this._realtimeCallbacks = callbacks;
    this._realtimeShouldRun = true;

    if (this._ws && (this._ws.readyState === WebSocket.OPEN || this._ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this._openRealtimeSocket();
  }

  disconnectRealtime() {
    this._realtimeShouldRun = false;
    this.realtimeConnected = false;
    clearInterval(this._wsHeartbeat);
    clearTimeout(this._wsReconnectTimer);
    this._wsHeartbeat = null;
    this._wsReconnectTimer = null;
    if (this._ws) {
      try { this._ws.close(); } catch {}
      this._ws = null;
    }
    this._realtimeCallbacks?.onStatus?.(false);
  }

  _nextRef() {
    this._wsRef += 1;
    return String(this._wsRef);
  }

  _sendWs(msg) {
    if (this._ws && this._ws.readyState === WebSocket.OPEN) {
      try {
        this._ws.send(JSON.stringify(msg));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  _sendRealtimeAccessToken(token) {
    if (!token) return;
    this._sendWs({
      topic: 'realtime:bbi-studio-sync',
      event: 'access_token',
      payload: { access_token: token },
      ref: this._nextRef(),
    });
  }

  sendRealtimePing(reason = 'update', extra = {}) {
    this._sendWs({
      topic: 'realtime:bbi-studio-sync',
      event: 'broadcast',
      payload: {
        type: 'broadcast',
        event: 'sync_ping',
        payload: {
          senderId: this.clientId,
          reason,
          ts: Date.now(),
          ...extra,
        },
      },
      ref: this._nextRef(),
    });
  }

  _openRealtimeSocket() {
    if (!this._realtimeShouldRun || !this.isReady(this._realtimeCfg)) return;
    const base = this.normalizeUrl(this._realtimeCfg.url);
    const wsBase = base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(this._realtimeCfg.anonKey)}&vsn=1.0.0`;

    try {
      const ws = new WebSocket(wsUrl);
      this._ws = ws;

      ws.onopen = () => {
        this._wsReconnectAttempt = 0;
        this._sendWs({
          topic: 'realtime:bbi-studio-sync',
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { self: false, ack: false },
              presence: { key: this.clientId },
              postgres_changes: [
                { event: '*', schema: 'public', table: 'projects' },
                { event: '*', schema: 'public', table: 'tasks' },
                { event: '*', schema: 'public', table: 'bug_reports' },
                { event: '*', schema: 'public', table: 'master_settings' },
              ],
            },
            access_token: this.session.access_token,
          },
          ref: this._nextRef(),
        });

        clearInterval(this._wsHeartbeat);
        this._wsHeartbeat = setInterval(() => {
          this._sendWs({
            topic: 'phoenix',
            event: 'heartbeat',
            payload: {},
            ref: this._nextRef(),
          });
        }, 25000);
      };

      ws.onmessage = (evt) => {
        let msg = null;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (msg.event === 'phx_reply' && msg.topic === 'realtime:bbi-studio-sync') {
          if (msg.payload?.status === 'ok') {
            this.realtimeConnected = true;
            this._realtimeCallbacks?.onStatus?.(true);
          }
          return;
        }
        if (msg.event === 'broadcast' && msg.payload?.event === 'sync_ping') {
          const sender = msg.payload?.payload?.senderId;
          if (sender && sender === this.clientId) return;
          this._realtimeCallbacks?.onRemoteChange?.(msg.payload?.payload || { reason: 'broadcast' });
          return;
        }
        if (msg.event === 'postgres_changes') {
          this._realtimeCallbacks?.onRemoteChange?.({ reason: 'postgres_changes', table: msg.payload?.data?.table });
        }
      };

      ws.onclose = () => {
        this.realtimeConnected = false;
        clearInterval(this._wsHeartbeat);
        this._wsHeartbeat = null;
        this._realtimeCallbacks?.onStatus?.(false);
        if (this._realtimeShouldRun) {
          const delay = Math.min(15000, 1500 * Math.pow(1.5, this._wsReconnectAttempt));
          this._wsReconnectAttempt += 1;
          clearTimeout(this._wsReconnectTimer);
          this._wsReconnectTimer = setTimeout(() => {
            if (this._realtimeShouldRun) {
              this.ensureValidSession(this._realtimeCfg).then((s) => {
                if (s?.access_token) this._openRealtimeSocket();
              });
            }
          }, delay);
        }
      };

      ws.onerror = () => {};
    } catch {
      this.realtimeConnected = false;
      this._realtimeCallbacks?.onStatus?.(false);
    }
  }
}
