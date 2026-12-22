/**
 * Unified Data Access Layer for BBI Cost Studio R&D
 * - Separated Master Materials loaded directly from 3 CSV files:
 *     1. DATA aksesories.csv
 *     2. DATA PIPA ALU-IRON-SS.csv
 *     3. DATA SYNTETIC - ROPE profil.csv
 * - Local Python Server persistence (/api/db, /api/materials/*, /api/upload)
 *   with automatic localStorage fallback if served statically.
 */

import {
  parseAccessoriesCsv,
  parsePipesCsv,
  parseWeavingCsv,
  serializeAccessoriesCsv,
  serializePipesCsv,
  serializeWeavingCsv,
} from './csv-parser.js';
import { createDefaultMasterSettings, snapshotRates } from './hpp-engine.js';
import { normalizeProjectBom } from './supabase-sync.js';

const LS_DB_KEY = 'bbi_cost_studio_db_v1';
const LS_CSV_PREFIX = 'bbi_cost_studio_csv_v1_';

export const DEFAULT_SUPABASE_CONFIG = {
  url: 'https://nfiyqkhwozxmuolmzuwg.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5maXlxa2h3b3p4bXVvbG16dXdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyOTk5MTAsImV4cCI6MjExMjg3NTkxMH0.CKXe7PXfFNHnfO4YK0eKMbrdeP9EPujdOr1B9wmPGhs',
  enabled: true,
  autoSync: true,
};

// Plaintext passwords are NEVER stored in frontend source code.
// Authentication is enforced per-user via Supabase Auth (/auth/v1).
export const DEFAULT_USERS = [
  { id: 'u_admin', email: 'wahyudidubali@gmail.com', name: 'Wahyu (Admin / Owner)', role: 'admin' },
  { id: 'u_rnd', email: 'rnd@bbi.local', name: 'Tim R&D & Designer', role: 'rnd' },
  { id: 'u_costing', email: 'costing@bbi.local', name: 'Costing Specialist', role: 'costing' },
  { id: 'u_sales', email: 'sales@bbi.local', name: 'Sales & Produksi', role: 'sales_guest' },
];

export const ROLE_META = {
  admin: {
    label: 'Admin / Owner',
    badgeClass: 'badge-emerald',
    canSeePrices: true,
    canEditBom: true,
    canEditCosting: true,
    canApprove: true,
    canEditMaster: true,
    canViewAudit: true,
    canManageTasks: true,
  },
  rnd: {
    label: 'Tim R&D & Designer',
    badgeClass: 'badge-blue',
    canSeePrices: false, // STRICT: Zero HPP / IDR / USD displayed!
    canEditBom: true,
    canEditCosting: false,
    canApprove: false,
    canEditMaster: false,
    canViewAudit: false,
    canManageTasks: true,
  },
  costing: {
    label: 'Costing',
    badgeClass: 'badge-amber',
    canSeePrices: true,
    canEditBom: true,
    canEditCosting: true,
    canApprove: false, // Owner signs physically, Admin clicks Approve
    canEditMaster: false,
    canViewAudit: false,
    canManageTasks: true,
  },
  sales_guest: {
    label: 'Sales / Produksi (Read-Only)',
    badgeClass: 'badge-slate',
    canSeePrices: false, // STRICT: HPP BBI is NEVER visible to Sales! Only specs & materials.
    canEditBom: false,
    canEditCosting: false,
    canApprove: false,
    canEditMaster: false,
    canViewAudit: false,
    canManageTasks: false,
  },
};

export function getEffectiveRoleMeta(user) {
  if (!user) return { ...ROLE_META.sales_guest, isReviewOnly: true };
  const base = ROLE_META[user.role] || ROLE_META.sales_guest;
  return {
    ...base,
    isReviewOnly: user.role === 'sales_guest',
  };
}

const SECURITY_TRACKING_TASKS = [
  {
    id: 'task_sec_sales_hpp',
    projectId: '',
    title: '[Keamanan] Sembunyikan HPP BBI dari peran Sales / Produksi',
    description: 'Peran sales_guest kini hanya melihat spesifikasi, dimensi, dan kebutuhan bahan pada kartu Approved (canSeePrices = false & RLS project_costing_summary ditutup untuk sales_guest).',
    priority: 'urgent',
    deadline: '',
    status: 'done',
    createdBy: 'Security Review',
  },
  {
    id: 'task_sec_login_per_user',
    projectId: '',
    title: '[Keamanan] Hapus akses review tanpa password & wajibkan login per orang',
    description: 'Tombol quick-login tanpa password dan seluruh PIN plaintext dihapus dari kode. Setiap pengguna wajib login dengan akun Supabase Auth masing-masing.',
    priority: 'urgent',
    deadline: '',
    status: 'done',
    createdBy: 'Security Review',
  },
  {
    id: 'task_sec_rls_signup',
    projectId: '',
    title: '[Keamanan] Aktifkan RLS ketat di semua tabel & matikan Sign Up di Supabase',
    description: 'Jalankan supabase/schema.sql terbaru di SQL Editor, lalu matikan "Enable Sign Ups" di Supabase Dashboard > Authentication > Providers > Email. Rotasi password Admin setelah selesai.',
    priority: 'urgent',
    deadline: '',
    status: 'in_progress',
    createdBy: 'Security Review',
  },
  {
    id: 'task_sec_audit_users',
    projectId: '',
    title: '[Screening] Audit Log & Pengaturan Pengguna/Peran',
    description: 'Audit Log kini append-only (Admin-only read, tanpa update/delete) dengan filter/pencarian. Panel Pengaturan Pengguna & Peran tersedia di menu Master Tarif & DB khusus Admin.',
    priority: 'high',
    deadline: '',
    status: 'done',
    createdBy: 'Security Review',
  },
];

function createSeedDatabase() {
  const settings = createDefaultMasterSettings();
  const now = new Date().toISOString();

  const sampleProjects = [
    {
      id: 'proj_seed_1',
      sku: 'CCH-072',
      productName: 'Arcare Dining Arm Chair',
      category: 'Synthetic Rattan',
      dimL: 62,
      dimW: 58,
      dimH: 84,
      rndStage: 4,
      status: 'approved',
      refImageUrl: '',
      redesignImageUrl: '',
      notes: 'Sampel lulus uji beban 120kg. Siap produksi massal.',
      rateSnapshot: snapshotRates(settings),
      createdBy: 'Tim R&D & Designer',
      approvedBy: 'Owner / Admin BBI',
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
      bom: {
        frameConstruction: 'full_weave',
        tyrusQty: 2,
        frames: [
          {
            id: 'f1',
            materialId: 'pipe_17_5010146K',
            code: '501 (0146K)',
            description: 'Aluminium Tube Ø19 tebal 1.5mm',
            metalGroup: 'Aluminium',
            kgPerBatang: 1.34,
            lengthCm: 540,
            wastePct: 8,
          },
          {
            id: 'f2',
            materialId: 'pipe_15_10900140J',
            code: '1090 (0140J)',
            description: 'Aluminium Tube Ø16 tebal 1.2mm',
            metalGroup: 'Aluminium',
            kgPerBatang: 0.91,
            lengthCm: 360,
            wastePct: 8,
          },
        ],
        weavingMaterials: [
          {
            id: 'w1',
            materialId: 'weav_6_SyntheticRattan6mm',
            category: 'SYNTHETIC RATTAN',
            name: 'Synthetic Rattan 6mm',
            weightKg: 2.4,
            wastePct: 5,
            areaM2: 1.35,
            layers: 1,
            unitPrice: 96000,
          },
        ],
        weavingLabors: [
          {
            id: 'wl1',
            motif: 'Std 1:1',
            laborType: 'Synthetic',
            qty: 1,
            manualTariff: 165000,
            notes: 'Anyam full body + sandaran',
          },
        ],
        accessories: [
          {
            id: 'a1',
            materialId: 'acc_GD-RNL1.9ht',
            code: 'GD-RNL1.9ht',
            description: 'Glider Bulat Lurus Ø1.9 hitam',
            unit: 'Pcs',
            qty: 4,
            unitPrice: 2000,
          },
          {
            id: 'a2',
            materialId: 'acc_SKR-JP8x1ss',
            code: 'SKR-JP8x1ss',
            description: 'Skrup JP 8*1 Stainless',
            unit: 'Pcs',
            qty: 8,
            unitPrice: 2000,
          },
        ],
        coating: {
          type: 'std_full_weaving',
          manualCost: 0,
          useGrossWeight: true,
        },
        teakItems: [],
        packing: {
          tierId: 'kursi',
          customCost: 0,
        },
      },
      costing: {
        targetMarginPct: 32,
        exchangeRateUsd: 16000,
        fobAddonUsd: 9.5,
      },
    },
    {
      id: 'proj_seed_2',
      sku: 'RPL-204',
      productName: 'Ubud Rope Teak Lounge',
      category: 'Rope',
      dimL: 78,
      dimW: 82,
      dimH: 76,
      rndStage: 4,
      status: 'waiting_owner_approval',
      refImageUrl: '',
      redesignImageUrl: '',
      notes: 'Kaki menggunakan Teak Frame. Menunggu tanda tangan fisik Owner.',
      rateSnapshot: snapshotRates(settings),
      createdBy: 'Tim R&D & Designer',
      approvedBy: null,
      approvedAt: null,
      createdAt: now,
      updatedAt: now,
      bom: {
        frameConstruction: 'exposed',
        tyrusQty: 2,
        frames: [
          {
            id: 'f1',
            materialId: 'pipe_22_10200168G',
            code: '1020 (0168G)',
            description: 'Aluminium Tube Ø25 tebal 2mm',
            metalGroup: 'Aluminium',
            kgPerBatang: 2.35,
            lengthCm: 720,
            wastePct: 10,
          },
        ],
        weavingMaterials: [
          {
            id: 'w1',
            materialId: 'weav_23_RopeRound6mm',
            category: 'ROPE',
            name: 'Rope Round 6mm',
            weightKg: 3.1,
            wastePct: 5,
            areaM2: 1.6,
            layers: 1,
            unitPrice: 135576,
          },
        ],
        weavingLabors: [
          {
            id: 'wl1',
            motif: 'Rope',
            laborType: 'Rope',
            qty: 1,
            manualTariff: 225000,
            notes: 'Anyam tali sandaran & arm',
          },
        ],
        accessories: [
          {
            id: 'a1',
            materialId: 'acc_BT-HEX8x40',
            code: 'BT-HEX8x40',
            description: 'Baut Hexa 8*40',
            unit: 'Pcs',
            qty: 6,
            unitPrice: 5000,
          },
          {
            id: 'a2',
            materialId: 'acc_GD-RNL2.5ht',
            code: 'GD-RNL2.5ht',
            description: 'Glider Bulat Lurus Ø2.5 hitam',
            unit: 'Pcs',
            qty: 4,
            unitPrice: 2000,
          },
        ],
        coating: {
          type: 'frame_exposed',
          manualCost: 95000,
          useGrossWeight: true,
        },
        teakItems: [
          {
            id: 't1',
            teakType: 'Teak Frame',
            description: 'Kaki & Armrest Jati Grade A',
            qty: 1,
            woodMaterialCost: 260000,
            laborCost: 110000,
            finishingMaterialCost: 45000,
          },
        ],
        packing: {
          tierId: 'sofa_kecil_s',
          customCost: 0,
        },
      },
      costing: {
        targetMarginPct: 30,
        exchangeRateUsd: 16000,
        fobAddonUsd: 12,
      },
    },
  ];

  const sampleTasks = [
    {
      id: 'task_1',
      projectId: 'proj_seed_2',
      title: 'Cetak Form Approval Ubud Rope Lounge',
      description: 'Siapkan lembar pengajuan HPP untuk tanda tangan Owner hari ini.',
      priority: 'high',
      deadline: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
      status: 'in_progress',
      requestImageUrl: '',
      redesignImageUrl: '',
      assignedTo: 'Costing Specialist',
      createdBy: 'Tim R&D & Designer',
      createdAt: now,
    },
  ];

  const sampleAudit = [
    {
      id: 'aud_1',
      actorName: 'System Seed',
      actorRole: 'admin',
      action: 'INIT_SYSTEM',
      entityType: 'master_settings',
      entityId: 'default',
      detail: 'Inisialisasi Master Tarif Standar & 3 dataset CSV material terpisah.',
      createdAt: now,
    },
  ];

  return {
    masterSettings: settings,
    projects: sampleProjects,
    tasks: sampleTasks,
    bugReports: [],
    auditLogs: sampleAudit,
    users: DEFAULT_USERS,
    pendingDeletes: [],
    supabaseConfig: { ...DEFAULT_SUPABASE_CONFIG },
  };
}

export class DataStore {
  constructor() {
    this.serverAvailable = false;
    this.materials = {
      accessories: [],
      pipes: [],
      weaving: [],
    };
    this.rawCsv = {
      accessories: '',
      pipes: '',
      weaving: '',
    };
    this.db = null;
  }

  async init() {
    // Check if local Python server is active
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        this.serverAvailable = true;
      }
    } catch {
      this.serverAvailable = false;
    }

    await this.loadAllMaterials();
    await this.loadDb();
  }

  async loadCsvText(key, staticRelPath) {
    if (this.serverAvailable) {
      const res = await fetch(`/api/materials/${key}`, { cache: 'no-store' });
      if (res.ok) return await res.text();
    }
    try {
      const res = await fetch(staticRelPath, { cache: 'no-store' });
      if (res.ok) return await res.text();
    } catch {
      // ignore (e.g. file:// protocol)
    }
    const cached = localStorage.getItem(LS_CSV_PREFIX + key);
    return cached || '';
  }

  async loadAllMaterials() {
    const [accText, pipesText, weavText] = await Promise.all([
      this.loadCsvText('accessories', './data/DATA aksesories.csv'),
      this.loadCsvText('pipes', './data/DATA PIPA ALU-IRON-SS.csv'),
      this.loadCsvText('weaving', './data/DATA SYNTETIC - ROPE profil.csv'),
    ]);

    this.rawCsv.accessories = accText;
    this.rawCsv.pipes = pipesText;
    this.rawCsv.weaving = weavText;

    this.materials.accessories = accText ? parseAccessoriesCsv(accText) : [];
    this.materials.pipes = pipesText ? parsePipesCsv(pipesText) : [];
    this.materials.weaving = weavText ? parseWeavingCsv(weavText) : [];
  }

  async saveMaterialDataset(key, items, options = {}) {
    this.materials[key] = items;
    let csvText = '';
    if (key === 'accessories') csvText = serializeAccessoriesCsv(items);
    else if (key === 'pipes') csvText = serializePipesCsv(items);
    else if (key === 'weaving') csvText = serializeWeavingCsv(items);

    this.rawCsv[key] = csvText;
    localStorage.setItem(LS_CSV_PREFIX + key, csvText);

    if (this.serverAvailable) {
      const res = await fetch(`/api/materials/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: csvText }),
      });
      if (!res.ok) {
        throw new Error(`Gagal menyimpan file CSV ${key} ke server.`);
      }
    }
    if (!options.skipSync) {
      this.onAfterSave?.();
    }
    return csvText;
  }

  async importRawCsv(key, csvText, mode = 'replace') {
    let parsed = [];
    if (key === 'accessories') parsed = parseAccessoriesCsv(csvText);
    else if (key === 'pipes') parsed = parsePipesCsv(csvText);
    else if (key === 'weaving') parsed = parseWeavingCsv(csvText);

    if (!parsed.length) {
      throw new Error('File CSV kosong atau format kolom tidak sesuai.');
    }

    let finalItems = parsed;
    if (mode === 'merge') {
      const existing = [...this.materials[key]];
      const mapKey = (it) => (key === 'weaving' ? it.name.toLowerCase() : `${it.code}::${it.description}`.toLowerCase());
      const indexMap = new Map(existing.map((it, idx) => [mapKey(it), idx]));
      for (const item of parsed) {
        const k = mapKey(item);
        if (indexMap.has(k)) {
          existing[indexMap.get(k)] = item;
        } else {
          existing.push(item);
        }
      }
      finalItems = existing;
    }

    await this.saveMaterialDataset(key, finalItems);
    return finalItems.length;
  }

  async loadDb() {
    if (this.serverAvailable) {
      try {
        const res = await fetch('/api/db', { cache: 'no-store' });
        if (res.ok) {
          const payload = await res.json();
          if (payload.initialized && payload.data) {
            this.db = payload.data;
            this.ensureDbShape();
            return;
          }
        }
      } catch {
        // fallback below
      }
    }

    const raw = localStorage.getItem(LS_DB_KEY);
    if (raw) {
      try {
        this.db = JSON.parse(raw);
        this.ensureDbShape();
        if (this.serverAvailable) await this.saveDb();
        return;
      } catch {
        // fallback to seed
      }
    }

    this.db = createSeedDatabase();
    await this.saveDb();
  }

  ensureDbShape() {
    const def = createDefaultMasterSettings();
    this.db.masterSettings = { ...def, ...(this.db.masterSettings || {}) };
    if (!Array.isArray(this.db.projects)) this.db.projects = [];
    this.db.projects = this.db.projects.map((p) => ({
      ...p,
      rndStage: Math.min(4, Math.max(1, Number(p.rndStage) || 1)),
      bom: normalizeProjectBom(p.bom),
    }));
    if (!Array.isArray(this.db.tasks)) this.db.tasks = [];
    // Ensure security review items are tracked inside Tasks menu
    const existingTaskIds = new Set(this.db.tasks.map((t) => t.id));
    for (const secTask of SECURITY_TRACKING_TASKS) {
      if (!existingTaskIds.has(secTask.id)) {
        this.db.tasks.unshift({ ...secTask, requestImageUrl: '', redesignImageUrl: '', createdAt: new Date().toISOString() });
      }
    }
    if (!Array.isArray(this.db.bugReports)) this.db.bugReports = [];
    if (!Array.isArray(this.db.auditLogs)) this.db.auditLogs = [];
    if (!Array.isArray(this.db.pendingDeletes)) this.db.pendingDeletes = [];
    // Strip any legacy plaintext PINs from stored users array
    if (!Array.isArray(this.db.users) || !this.db.users.length) {
      this.db.users = DEFAULT_USERS.map((u) => ({ ...u }));
    } else {
      this.db.users = this.db.users.map(({ pin, ...rest }) => rest);
    }
    if (!this.db.supabaseConfig) {
      this.db.supabaseConfig = { ...DEFAULT_SUPABASE_CONFIG };
    } else {
      if (!this.db.supabaseConfig.url) {
        this.db.supabaseConfig.url = DEFAULT_SUPABASE_CONFIG.url;
      }
      if (!this.db.supabaseConfig.anonKey) {
        this.db.supabaseConfig.anonKey = DEFAULT_SUPABASE_CONFIG.anonKey;
        this.db.supabaseConfig.enabled = true;
      }
      if (this.db.supabaseConfig.autoSync === undefined) {
        this.db.supabaseConfig.autoSync = true;
      }
    }
  }

  async saveDb(options = {}) {
    localStorage.setItem(LS_DB_KEY, JSON.stringify(this.db));
    if (this.serverAvailable) {
      await fetch('/api/db', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.db),
      });
    }
    if (!options.skipSync) {
      this.onAfterSave?.();
    }
  }

  async uploadImage(file) {
    const rawDataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    // Compress images to compact JPEG data URLs so photos sync seamlessly between PC & Smartphone
    const compressedDataUrl = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 960;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });

    if (this.serverAvailable && !this.db?.supabaseConfig?.enabled) {
      try {
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, dataUrl: compressedDataUrl }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.url) return json.url;
        }
      } catch {
        // fallback to compressed dataUrl
      }
    }
    return compressedDataUrl;
  }

  logAudit(user, action, entityType, entityId, detail) {
    this.db.auditLogs.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      actorName: user?.name || 'System',
      actorRole: user?.role || 'system',
      action,
      entityType,
      entityId,
      detail,
      createdAt: new Date().toISOString(),
    });
    if (this.db.auditLogs.length > 500) {
      this.db.auditLogs.length = 500;
    }
  }
}
