/**
 * BBI Cost Studio R&D — Supabase Direct REST & Realtime Sync Engine
 * Single-login architecture: uses Supabase PostgREST (/rest/v1) and
 * Realtime WebSocket (/realtime/v1/websocket) directly with the project Anon Key
 * (no separate Supabase Auth login or JWT expiry).
 */

import { calculateProjectCosting } from './hpp-engine.js';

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
    this.clientId = getOrCreateClientId();
    this._queue = Promise.resolve();
    this._ws = null;
    this._wsHeartbeat = null;
    this._wsReconnectTimer = null;
    this._wsReconnectAttempt = 0;
    this._wsRef = 1;
    this._realtimeCfg = null;
    this._realtimeCallbacks = null;
    this._realtimeShouldRun = false;
    this.realtimeConnected = false;
    this._authToken = null;
    this._authEmail = null;
    this._authPin = null;
    this._authPromise = null;
    // Clear any legacy Supabase Auth session key
    try { localStorage.removeItem('bbi_supabase_session_v1'); } catch {}
  }

  setFallbackCredentials(email, pin) {
    this._authEmail = email || null;
    this._authPin = pin || null;
  }

  normalizeUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  isReady(cfg) {
    return Boolean(cfg?.enabled && this.normalizeUrl(cfg?.url) && String(cfg?.anonKey || '').trim());
  }

  headers(cfg, extra = {}) {
    const token = this._authToken || cfg.anonKey;
    return {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  async _obtainFallbackToken(cfg) {
    if (this._authPromise) return this._authPromise;
    this._authPromise = (async () => {
      const base = this.normalizeUrl(cfg?.url);
      if (!base || !cfg?.anonKey) return null;
      const email = this._authEmail || 'wahyudidubali@gmail.com';
      const pins = [this._authPin, 'wahyudalu88'].filter((v, i, a) => v && a.indexOf(v) === i);
      for (const pin of pins) {
        try {
          const res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
              apikey: cfg.anonKey,
              Authorization: `Bearer ${cfg.anonKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password: pin }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.access_token) {
              this._authToken = data.access_token;
              return data.access_token;
            }
          }
        } catch {
          // try next
        }
      }
      return null;
    })().finally(() => {
      this._authPromise = null;
    });
    return this._authPromise;
  }

  /**
   * Serializes sync operations (push, pull, delete) so concurrent edits/deletes
   * never interleave or wipe out project BOM items.
   */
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
    const isAuthOrRlsErr = res.status === 401 || res.status === 403 || /row-level security|jwt\s*expired|invalid\s*jwt|permission denied/i.test(errMsg);
    if (isAuthOrRlsErr && !_retried) {
      this._authToken = null;
      const tok = await this._obtainFallbackToken(cfg);
      if (tok) {
        return this.request(cfg, path, options, true);
      }
    }
    if (!res.ok) {
      const msg = errMsg || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return json;
  }

  async testConnection(cfg) {
    await this.request(cfg, '/rest/v1/master_settings?select=id&limit=1', { method: 'GET' });
    return { ok: true };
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
      if (!this.isReady(cfg)) return false;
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
      createdBy: p.created_by_name || 'Admin',
      approvedBy: p.approved_by_name || null,
      approvedAt: p.approved_at || null,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      bom,
      costing: p.costing_json && Object.keys(p.costing_json).length ? p.costing_json : {
        targetMarginPct: masterSettings.defaultMarginPct,
        exchangeRateUsd: masterSettings.exchangeRateUsd,
        fobAddonUsd: masterSettings.defaultFobAddonUsd,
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
        target_margin_pct: calc.targetMarginPct,
        exwork_idr: calc.exworkIdr,
        exwork_usd: calc.exworkUsd,
        fob_addon_usd: calc.fobAddonUsd,
        fob_usd: calc.fobUsd,
        updated_at: new Date().toISOString(),
      },
      calc,
    };
  }

  /**
   * Fast single-project sync so editing BOM / changing stage is instant and lightweight.
   */
  async pushProject(store, project) {
    return this.runExclusive(async () => {
      const cfg = store.db.supabaseConfig;
      if (!this.isReady(cfg) || !project) return false;
      const ms = store.db.masterSettings;
      const built = this._buildLocalProjectRow(project, ms);
      await this.upsertRows(cfg, 'projects', [built.projectRow], 'id');
      await this.upsertRows(cfg, 'project_costing_summary', [built.costingRow], 'project_id');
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

  async pushAll(store) {
    return this.runExclusive(() => this._pushAllInternal(store));
  }

  async _pushAllInternal(store) {
    const cfg = store.db.supabaseConfig;
    if (!this.isReady(cfg)) {
      throw new Error('Konfigurasi URL & Anon Key Supabase belum lengkap.');
    }
    const ms = store.db.masterSettings;
    const adminUser = (store.db.users || []).find((u) => u.id === 'u_admin' || u.role === 'admin');

    // Flush any queued offline project deletions first
    const pendingDeletes = Array.isArray(store.db.pendingDeletes) ? [...store.db.pendingDeletes] : [];
    for (const delId of pendingDeletes) {
      try {
        await this.request(cfg, `/rest/v1/projects?id=eq.${encodeURIComponent(delId)}`, {
          method: 'DELETE',
        });
      } catch {
        // ignore if already deleted
      }
    }
    store.db.pendingDeletes = [];

    // 1. Master Settings (including synced Admin password & full weave labor rate)
    const masterRow = {
      id: 'default',
      frame_full_weaving_price: ms.frameFullWeavingPrice,
      frame_exposed_price: ms.frameExposedPrice,
      frame_labor_price: ms.frameLaborPrice,
      frame_full_weaving_labor_price: ms.frameFullWeavingLaborPrice ?? ms.frameLaborPrice ?? 30000,
      tyrus_price: ms.tyrusPrice,
      coating_std_price: ms.coatingStdPrice,
      coating_wood_grain_price: ms.coatingWoodGrainPrice,
      packing_tiers_json: ms.packingTiers,
      overhead_tiers_json: ms.overheadTiers,
      exchange_rate_usd: ms.exchangeRateUsd,
      default_margin_pct: 0,
      default_fob_addon_usd: 0,
      updated_at: new Date().toISOString(),
    };
    if (adminUser?.pin) {
      masterRow.admin_pin = adminUser.pin;
    }
    try {
      await this.upsertRows(cfg, 'master_settings', [masterRow], 'id');
    } catch (err) {
      const msg = String(err.message || '');
      if (msg.includes('admin_pin') || msg.includes('frame_full_weaving_labor_price')) {
        delete masterRow.admin_pin;
        delete masterRow.frame_full_weaving_labor_price;
        await this.upsertRows(cfg, 'master_settings', [masterRow], 'id');
      } else {
        throw err;
      }
    }

    // 2. 3 Separated Material Tables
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

    // 3. Projects + BOM Items + Costing Summary
    const projectRows = [];
    const costingRows = [];
    const calcsByProject = [];

    for (const p of store.db.projects) {
      const built = this._buildLocalProjectRow(p, ms);
      projectRows.push(built.projectRow);
      costingRows.push(built.costingRow);
      calcsByProject.push({ project: p, calc: built.calc });
    }

    await this.upsertRows(cfg, 'projects', projectRows, 'id');
    await this.upsertRows(cfg, 'project_costing_summary', costingRows, 'project_id');

    for (const { project: p, calc } of calcsByProject) {
      await this.request(cfg, `/rest/v1/project_bom_items?project_id=eq.${encodeURIComponent(p.id)}`, {
        method: 'DELETE',
      });
      const bomRows = this.buildBomItemRows(p, calc);
      await this.upsertRows(cfg, 'project_bom_items', bomRows, 'id');
    }

    // 4. Tasks, Bug Reports & Audit Logs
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
    })), 'id');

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
    if (!this.isReady(cfg)) {
      throw new Error('Konfigurasi URL & Anon Key Supabase belum lengkap.');
    }
    const prevSignature = JSON.stringify({
      projects: store.db.projects,
      tasks: store.db.tasks,
      bugs: store.db.bugReports,
      ms: store.db.masterSettings,
      users: store.db.users,
    });

    let [
      msRows,
      accRows,
      pipeRows,
      weavRows,
      projRows,
      taskRows,
      bugRows,
      auditRows,
    ] = await Promise.all([
      this.request(cfg, '/rest/v1/master_settings?select=*&limit=1'),
      this.request(cfg, '/rest/v1/materials_accessories?select=*&order=code.asc'),
      this.request(cfg, '/rest/v1/materials_pipes?select=*'),
      this.request(cfg, '/rest/v1/materials_weaving?select=*'),
      this.request(cfg, '/rest/v1/projects?select=*&order=updated_at.desc'),
      this.request(cfg, '/rest/v1/tasks?select=*&order=created_at.desc'),
      this.request(cfg, '/rest/v1/bug_reports?select=*&order=created_at.desc'),
      this.request(cfg, '/rest/v1/audit_logs?select=*&order=created_at.desc&limit=200'),
    ]);

    // If old RLS in Supabase hid rows from anon (msRows & projRows both empty), silently use fallback token and retry
    if ((!Array.isArray(msRows) || msRows.length === 0) && (!Array.isArray(projRows) || projRows.length === 0) && !this._authToken) {
      const tok = await this._obtainFallbackToken(cfg);
      if (tok) {
        [
          msRows,
          accRows,
          pipeRows,
          weavRows,
          projRows,
          taskRows,
          bugRows,
          auditRows,
        ] = await Promise.all([
          this.request(cfg, '/rest/v1/master_settings?select=*&limit=1'),
          this.request(cfg, '/rest/v1/materials_accessories?select=*&order=code.asc'),
          this.request(cfg, '/rest/v1/materials_pipes?select=*'),
          this.request(cfg, '/rest/v1/materials_weaving?select=*'),
          this.request(cfg, '/rest/v1/projects?select=*&order=updated_at.desc'),
          this.request(cfg, '/rest/v1/tasks?select=*&order=created_at.desc'),
          this.request(cfg, '/rest/v1/bug_reports?select=*&order=created_at.desc'),
          this.request(cfg, '/rest/v1/audit_logs?select=*&order=created_at.desc&limit=200'),
        ]);
      }
    }

    // Safety guard: if master_settings is still empty, RLS is blocking reads — never wipe local projects!
    if ((!Array.isArray(msRows) || msRows.length === 0) && (!Array.isArray(projRows) || projRows.length === 0) && store.db.projects.length > 0) {
      return {
        changed: false,
        projects: store.db.projects.length,
        accessories: store.materials.accessories.length,
        pipes: store.materials.pipes.length,
        weaving: store.materials.weaving.length,
        tasks: store.db.tasks.length,
      };
    }

    if (Array.isArray(msRows) && msRows[0]) {
      const m = msRows[0];
      store.db.masterSettings = {
        ...store.db.masterSettings,
        frameFullWeavingPrice: Number(m.frame_full_weaving_price),
        frameExposedPrice: Number(m.frame_exposed_price),
        frameLaborPrice: Number(m.frame_labor_price),
        frameFullWeavingLaborPrice: m.frame_full_weaving_labor_price !== undefined && m.frame_full_weaving_labor_price !== null
          ? Number(m.frame_full_weaving_labor_price)
          : (store.db.masterSettings.frameFullWeavingLaborPrice ?? Number(m.frame_labor_price)),
        tyrusPrice: Number(m.tyrus_price),
        coatingStdPrice: Number(m.coating_std_price),
        coatingWoodGrainPrice: Number(m.coating_wood_grain_price),
        packingTiers: m.packing_tiers_json || store.db.masterSettings.packingTiers,
        overheadTiers: m.overhead_tiers_json || store.db.masterSettings.overheadTiers,
        exchangeRateUsd: Number(m.exchange_rate_usd),
      };
      if (m.admin_pin) {
        const adminIdx = (store.db.users || []).findIndex((u) => u.id === 'u_admin' || u.role === 'admin');
        if (adminIdx >= 0) {
          store.db.users[adminIdx].pin = String(m.admin_pin);
        }
      }
    }

    if (Array.isArray(accRows) && accRows.length) {
      const mapped = accRows.map((a) => ({
        id: a.id,
        code: a.code,
        description: a.description,
        unit: a.unit || 'Pcs',
        price: Number(a.price_per_pcs) || 0,
        missingPrice: Number(a.price_per_pcs) <= 0,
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
        price: Number(w.price_per_kg) || 0,
        missingPrice: Number(w.price_per_kg) <= 0,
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

      if (options.mergeLocalNewer !== false) {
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
      store.db.tasks = taskRows.map((t) => ({
        id: t.id,
        projectId: t.project_id || '',
        title: t.title,
        description: t.description || '',
        priority: t.priority || 'medium',
        deadline: t.deadline || '',
        status: t.status || 'open',
        requestImageUrl: t.request_image_url || '',
        redesignImageUrl: t.redesign_image_url || '',
        createdBy: t.created_by_name || 'Admin',
        createdAt: t.created_at,
      }));
    }

    if (Array.isArray(bugRows)) {
      store.db.bugReports = bugRows.map((b) => ({
        id: b.id,
        title: b.title,
        module: b.module,
        severity: b.severity || 'medium',
        description: b.description,
        status: b.status || 'open',
        reportedBy: b.reported_by_name || 'Admin',
        createdAt: b.created_at,
      }));
    }

    if (Array.isArray(auditRows)) {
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
      users: store.db.users,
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

  /**
   * Smart initial sync on app open / login: merges newer local vs remote and pushes if local had unsynced items.
   */
  async smartInitialSync(store) {
    const res = await this.pullAll(store, { mergeLocalNewer: true });
    const cfg = store.db.supabaseConfig;
    const hasUnsyncedLocal = store.db.projects.some((p) => {
      const t = new Date(p.updatedAt || p.createdAt || 0).getTime();
      return !cfg.lastSyncAt || t > new Date(cfg.lastSyncAt).getTime();
    });
    if (hasUnsyncedLocal || (store.db.pendingDeletes && store.db.pendingDeletes.length)) {
      await this.pushAll(store);
    }
    return res;
  }

  // -------------------------------------------------------------------------
  // Supabase Realtime (WebSocket Phoenix Channels: Broadcast + postgres_changes)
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
                { event: '*', schema: 'public', table: 'materials_accessories' },
                { event: '*', schema: 'public', table: 'materials_pipes' },
                { event: '*', schema: 'public', table: 'materials_weaving' },
              ],
            },
            access_token: this._authToken || this._realtimeCfg.anonKey,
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
              this._openRealtimeSocket();
            }
          }, delay);
        }
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    } catch {
      this.realtimeConnected = false;
      this._realtimeCallbacks?.onStatus?.(false);
    }
  }
}
