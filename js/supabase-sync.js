/**
 * BBI Cost Studio R&D — Supabase REST & Auth Sync Engine
 * Zero-dependency client using Supabase Auth (/auth/v1) & PostgREST (/rest/v1).
 * Syncs Master Settings, 3 Separated Material Tables, Projects + BOM + Costing Summary,
 * Tasks, Bug Reports, and Audit Logs.
 */

import { calculateProjectCosting } from './hpp-engine.js';

const SUPA_SESSION_KEY = 'bbi_supabase_session_v1';

export class SupabaseSync {
  constructor() {
    this.session = this.loadSession();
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
    if (session) {
      localStorage.setItem(SUPA_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SUPA_SESSION_KEY);
    }
  }

  normalizeUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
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

  async request(cfg, path, options = {}) {
    const base = this.normalizeUrl(cfg.url);
    if (!base || !cfg.anonKey) {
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
    if (!res.ok) {
      const msg = json?.message || json?.error_description || json?.msg || json?.error || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return json;
  }

  async signIn(cfg, email, password) {
    const data = await this.request(cfg, '/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    let profile = null;
    try {
      const rows = await this.request(
        cfg,
        `/rest/v1/users_profile?id=eq.${encodeURIComponent(data.user.id)}&select=*`,
        {
          headers: { Authorization: `Bearer ${data.access_token}` },
        }
      );
      profile = Array.isArray(rows) ? rows[0] : null;
    } catch {
      // profile optional if RLS not yet seeded
    }
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      user: {
        id: data.user.id,
        email: data.user.email,
        name: profile?.full_name || data.user.email,
        role: profile?.role || 'admin',
      },
    };
    this.saveSession(session);
    return session;
  }

  async signUp(cfg, email, password) {
    const data = await this.request(cfg, '/auth/v1/signup', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        data: { full_name: email.split('@')[0], role: 'admin' },
      }),
    });
    if (data.access_token) {
      return await this.signIn(cfg, email, password);
    }
    return { needsEmailConfirm: true, user: data.user };
  }

  signOut() {
    this.saveSession(null);
  }

  async testConnection(cfg) {
    await this.request(cfg, '/rest/v1/master_settings?select=id&limit=1', { method: 'GET' });
    return {
      ok: true,
      authenticated: Boolean(this.session?.access_token),
      userEmail: this.session?.user?.email || null,
    };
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
    const pushItem = (compType, source, item, extras = {}) => {
      rows.push({
        id: `${project.id}_${compType}_${item.id || rows.length}`,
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

    for (const f of calc.components[1].items) pushItem(1, 'pipes', f);
    for (const w of calc.components[2].items) pushItem(2, 'weaving', w);
    for (const wl of calc.components[3].items) pushItem(3, 'manual', wl, { manualCostOverride: Number(wl.manualTariff) || 0 });
    for (const a of calc.components[4].items) pushItem(4, a.materialId === 'custom' ? 'manual' : 'accessories', a);
    pushItem(
      5,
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
    for (const t of calc.components[6].items) pushItem(6, 'manual', t);
    pushItem(7, 'manual', {
      id: 'packing',
      materialId: project.bom?.packing?.tierId || '',
      tierLabel: calc.components[7].tierLabel,
      qty: 1,
      subtotal: Number(calc.components[7].total) || 0,
    });

    return rows;
  }

  async deleteProject(cfg, projectId) {
    if (!this.session?.access_token || !cfg?.enabled) return;
    await this.request(cfg, `/rest/v1/projects?id=eq.${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    });
  }

  async pushAll(store) {
    if (!this.session?.access_token) {
      throw new Error('Silakan klik "Masuk Supabase" terlebih dahulu pada bagian Login Supabase Auth di bawah.');
    }
    const cfg = store.db.supabaseConfig;
    const ms = store.db.masterSettings;

    // 1. Master Settings
    await this.upsertRows(cfg, 'master_settings', [{
      id: 'default',
      frame_full_weaving_price: ms.frameFullWeavingPrice,
      frame_exposed_price: ms.frameExposedPrice,
      frame_labor_price: ms.frameLaborPrice,
      tyrus_price: ms.tyrusPrice,
      coating_std_price: ms.coatingStdPrice,
      coating_wood_grain_price: ms.coatingWoodGrainPrice,
      packing_tiers_json: ms.packingTiers,
      overhead_tiers_json: ms.overheadTiers,
      exchange_rate_usd: ms.exchangeRateUsd,
      default_margin_pct: ms.defaultMarginPct,
      default_fob_addon_usd: ms.defaultFobAddonUsd,
      updated_at: new Date().toISOString(),
    }], 'id');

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
    for (const p of store.db.projects) {
      const calc = calculateProjectCosting(p);
      projectRows.push({
        id: p.id,
        sku: p.sku,
        product_name: p.productName,
        category: p.category,
        dim_l: Number(p.dimL) || 0,
        dim_w: Number(p.dimW) || 0,
        dim_h: Number(p.dimH) || 0,
        rnd_stage: Number(p.rndStage) || 1,
        status: p.status || 'pending',
        frame_construction: calc.components[1].frameConstruction,
        tyrus_qty: calc.components[1].tyrusQty,
        ref_image_url: p.refImageUrl || '',
        redesign_image_url: p.redesignImageUrl || '',
        notes: p.notes || '',
        rate_snapshot_json: p.rateSnapshot || ms,
        bom_json: p.bom || {},
        costing_json: p.costing || {},
        created_by_name: p.createdBy || null,
        approved_by_name: p.approvedBy || null,
        approved_at: p.approvedAt || null,
        created_at: p.createdAt || new Date().toISOString(),
        updated_at: p.updatedAt || new Date().toISOString(),
      });

      costingRows.push({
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
      });
    }

    await this.upsertRows(cfg, 'projects', projectRows, 'sku');
    await this.upsertRows(cfg, 'project_costing_summary', costingRows, 'project_id');

    for (const p of store.db.projects) {
      const calc = calculateProjectCosting(p);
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

    return {
      projects: projectRows.length,
      accessories: store.materials.accessories.length,
      pipes: store.materials.pipes.length,
      weaving: store.materials.weaving.length,
      tasks: store.db.tasks.length,
    };
  }

  async pullAll(store) {
    if (!this.session?.access_token) {
      throw new Error('Silakan klik "Masuk Supabase" terlebih dahulu pada bagian Login Supabase Auth di bawah.');
    }
    const cfg = store.db.supabaseConfig;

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
      this.request(cfg, '/rest/v1/master_settings?select=*&limit=1'),
      this.request(cfg, '/rest/v1/materials_accessories?select=*&order=code.asc'),
      this.request(cfg, '/rest/v1/materials_pipes?select=*'),
      this.request(cfg, '/rest/v1/materials_weaving?select=*'),
      this.request(cfg, '/rest/v1/projects?select=*&order=updated_at.desc'),
      this.request(cfg, '/rest/v1/tasks?select=*&order=created_at.desc'),
      this.request(cfg, '/rest/v1/bug_reports?select=*&order=created_at.desc'),
      this.request(cfg, '/rest/v1/audit_logs?select=*&order=created_at.desc&limit=200'),
    ]);

    if (Array.isArray(msRows) && msRows[0]) {
      const m = msRows[0];
      store.db.masterSettings = {
        ...store.db.masterSettings,
        frameFullWeavingPrice: Number(m.frame_full_weaving_price),
        frameExposedPrice: Number(m.frame_exposed_price),
        frameLaborPrice: Number(m.frame_labor_price),
        tyrusPrice: Number(m.tyrus_price),
        coatingStdPrice: Number(m.coating_std_price),
        coatingWoodGrainPrice: Number(m.coating_wood_grain_price),
        packingTiers: m.packing_tiers_json || store.db.masterSettings.packingTiers,
        overheadTiers: m.overhead_tiers_json || store.db.masterSettings.overheadTiers,
        exchangeRateUsd: Number(m.exchange_rate_usd),
        defaultMarginPct: Number(m.default_margin_pct),
        defaultFobAddonUsd: Number(m.default_fob_addon_usd),
      };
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
      await store.saveMaterialDataset('accessories', mapped, { skipSync: true });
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
      await store.saveMaterialDataset('pipes', mapped, { skipSync: true });
    }

    if (Array.isArray(weavRows) && weavRows.length) {
      const mapped = weavRows.map((w) => ({
        id: w.id,
        category: w.category,
        name: w.name,
        price: Number(w.price_per_kg) || 0,
        missingPrice: Number(w.price_per_kg) <= 0,
      }));
      await store.saveMaterialDataset('weaving', mapped, { skipSync: true });
    }

    if (Array.isArray(projRows)) {
      store.db.projects = projRows.map((p) => ({
        id: p.id,
        sku: p.sku,
        productName: p.product_name,
        category: p.category,
        dimL: Number(p.dim_l) || 0,
        dimW: Number(p.dim_w) || 0,
        dimH: Number(p.dim_h) || 0,
        rndStage: Number(p.rnd_stage) || 1,
        status: p.status || 'pending',
        refImageUrl: p.ref_image_url || '',
        redesignImageUrl: p.redesign_image_url || '',
        notes: p.notes || '',
        rateSnapshot: p.rate_snapshot_json || store.db.masterSettings,
        createdBy: p.created_by_name || 'Supabase User',
        approvedBy: p.approved_by_name || null,
        approvedAt: p.approved_at || null,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        bom: {
          frameConstruction: p.frame_construction || 'full_weave',
          tyrusQty: Number(p.tyrus_qty) || 0,
          ...(p.bom_json || {}),
        },
        costing: p.costing_json || {
          targetMarginPct: store.db.masterSettings.defaultMarginPct,
          exchangeRateUsd: store.db.masterSettings.exchangeRateUsd,
          fobAddonUsd: store.db.masterSettings.defaultFobAddonUsd,
        },
      }));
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
        createdBy: t.created_by_name || 'Supabase User',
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
        reportedBy: b.reported_by_name || 'Supabase User',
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

    cfg.lastSyncAt = new Date().toISOString();
    cfg.lastSyncDirection = 'pull';
    await store.saveDb({ skipSync: true });

    return {
      projects: store.db.projects.length,
      accessories: store.materials.accessories.length,
      pipes: store.materials.pipes.length,
      weaving: store.materials.weaving.length,
      tasks: store.db.tasks.length,
    };
  }
}
