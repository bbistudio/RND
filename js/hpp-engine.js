/**
 * hpp-formula-guard: Locked HPP Calculation Engine
 * Implements PRD Section 4 (7 Cost Components, Production Overhead Tiers, Ex-Work, FOB)
 * and Forward-Only Rate Snapshotting (PRD Section 5A).
 */

export const STANDARD_PIPE_LENGTH_CM = 600;

export const WEAVING_MOTIFS = [
  'Chicken Eye',
  'Std 1:1',
  'V-Series',
  'Liris',
  'Half Liris',
  '3D',
  'Half 3D',
  '2:1 Weave',
  'Spider',
  'Rope',
  'Webbing/Custom',
];

export const WEAVING_LABOR_TYPES = [
  'Synthetic',
  'Rope',
  'Synthetic Loom',
  'Hyacinth',
];

export const TEAK_TYPES = [
  'Teak Frame',
  'Top Teak',
  'Komponen Teak',
];

export const RND_STAGES = [
  { stage: 1, title: 'Inisiasi & Desain Konsep', short: 'Inisiasi & Konsep' },
  { stage: 2, title: 'Pembuatan Sampel & BOM', short: 'Sampel & BOM' },
  { stage: 3, title: 'Uji Kualitas & Revisi', short: 'Uji & Revisi' },
  { stage: 4, title: 'Finalisasi HPP', short: 'Finalisasi HPP' },
];

export function createDefaultMasterSettings() {
  return {
    frameFullWeavingPrice: 121000,      // Rp/kg
    frameExposedPrice: 141000,          // Rp/kg
    frameLaborPrice: 30000,             // Ongkos exposed (Rp/kg)
    frameFullWeavingLaborPrice: 25000,  // Ongkos Rangka full weave (Rp/kg)
    tyrusPrice: 50000,                  // Rp/pcs
    coatingStdPrice: 15000,             // Rp/kg
    coatingWoodGrainPrice: 35000,       // Rp/kg
    exchangeRateUsd: 16000,             // Rp per 1 USD
    packingTiers: [
      { id: 'kursi', label: 'Kursi', price: 30000 },
      { id: 'kursi_bar', label: 'Kursi Bar', price: 30000 },
      { id: 'coffee_table', label: 'Coffee Table', price: 30000 },
      { id: 'side_table', label: 'Side Table', price: 24000 },
      { id: 'dining_table', label: 'Dining Table', price: 34000 },
      { id: 'sofa_kecil_s', label: 'Sofa Kecil (Ukuran S)', price: 35000 },
      { id: 'sofa_kecil_m', label: 'Sofa Kecil (Ukuran M)', price: 45000 },
      { id: 'sofa_kecil_l', label: 'Sofa Kecil (Ukuran L)', price: 55000 },
      { id: 'sofa_besar_s', label: 'Sofa Besar (Ukuran S)', price: 40000 },
      { id: 'sofa_besar_m', label: 'Sofa Besar (Ukuran M)', price: 50000 },
      { id: 'sofa_besar_l', label: 'Sofa Besar (Ukuran L)', price: 60000 },
      { id: 'sunbed', label: 'Sunbed', price: 50000 },
      { id: 'daybed_ml', label: 'Daybed M / L', price: 70000 },
    ],
    overheadTiers: [
      { id: 't1', label: 's/d Rp 350.000', min: 0, max: 350000, cost: 50000 },
      { id: 't2', label: 'Rp 351.000 – Rp 800.000', min: 350001, max: 800000, cost: 50000 },
      { id: 't3', label: 'Rp 801.000 – Rp 1.050.000', min: 800001, max: 1050000, cost: 100000 },
      { id: 't4', label: 'Rp 1.051.000 – Rp 2.000.000', min: 1050001, max: 2000000, cost: 100000 },
      { id: 't5', label: 'Rp 2.001.000 – Rp 3.000.000', min: 2000001, max: 3000000, cost: 200000 },
      { id: 't6', label: 'Di atas Rp 3.000.000', min: 3000001, max: null, cost: 400000 },
    ],
  };
}

/**
 * Creates an immutable deep snapshot of rates at project creation time (Forward-Only Versioning).
 */
export function snapshotRates(masterSettings) {
  return JSON.parse(JSON.stringify(masterSettings));
}

export function resolveOverheadTier(pureHpp, overheadTiers) {
  const tiers = Array.isArray(overheadTiers) && overheadTiers.length
    ? overheadTiers
    : createDefaultMasterSettings().overheadTiers;

  for (const tier of tiers) {
    const maxVal = tier.max === null || tier.max === undefined || tier.max === '' ? Infinity : Number(tier.max);
    if (pureHpp <= maxVal) {
      return { tierLabel: tier.label, overheadCost: Number(tier.cost) || 0 };
    }
  }
  const last = tiers[tiers.length - 1];
  return { tierLabel: last.label, overheadCost: Number(last.cost) || 0 };
}

/**
 * Pure deterministic calculation of all 7 components and total HPP/Ex-Work/FOB.
 * Does not mutate inputs.
 */
export function calculateProjectCosting(project, ratesOverride = null) {
  const rates = ratesOverride || project.rateSnapshot || createDefaultMasterSettings();
  const bom = project.bom || {};

  // 1. Rangka (Frame Alu/Iron/SS + Product-level Konstruksi & Tyrus)
  const rawFrames = bom.frames || [];
  const frameConstruction = bom.frameConstruction
    || (rawFrames.some((f) => f.isExposed) ? 'exposed' : 'full_weave');
  const isExposed = frameConstruction === 'exposed';
  const tyrusQty = bom.tyrusQty !== undefined && bom.tyrusQty !== null
    ? Math.max(0, Number(bom.tyrusQty) || 0)
    : rawFrames.reduce((s, f) => s + Math.max(0, Number(f.tyrusQty) || 0), 0);

  const materialRate = isExposed ? Number(rates.frameExposedPrice) : Number(rates.frameFullWeavingPrice);
  const laborRate = isExposed
    ? Number(rates.frameLaborPrice)
    : Number(rates.frameFullWeavingLaborPrice ?? rates.frameLaborPrice);

  const frameItems = rawFrames.map((item) => {
    const lengthCm = Math.max(0, Number(item.lengthCm) || 0);
    const batangCount = lengthCm / STANDARD_PIPE_LENGTH_CM;
    const kgPerBatang = item.kgPerBatang !== null && item.kgPerBatang !== undefined && item.kgPerBatang !== ''
      ? Number(item.kgPerBatang)
      : null;

    const netWeightKg = kgPerBatang !== null && kgPerBatang > 0
      ? batangCount * kgPerBatang
      : Math.max(0, Number(item.manualNetWeightKg) || 0);

    const wastePct = Math.max(0, Number(item.wastePct) || 0);
    const grossLengthCm = lengthCm * (1 + wastePct / 100);
    const wastePerBatangCm = STANDARD_PIPE_LENGTH_CM * (wastePct / 100);
    const grossLengthPerBatangCm = STANDARD_PIPE_LENGTH_CM + wastePerBatangCm;
    const grossWeightKg = netWeightKg * (1 + wastePct / 100);
    const materialCost = grossWeightKg * materialRate;
    // Ongkos rangka dihitung dari total berat bersih × tarif ongkos (Full Weave / Exposed)
    const laborCost = netWeightKg * laborRate;
    const subtotal = materialCost + laborCost;

    return {
      ...item,
      batangCount,
      netWeightKg,
      grossLengthCm,
      wastePerBatangCm,
      grossLengthPerBatangCm,
      grossWeightKg,
      materialRate,
      laborRate,
      materialCost,
      laborCost,
      subtotal,
    };
  });

  const totalPipeNetKg = frameItems.reduce((s, x) => s + x.netWeightKg, 0);
  const totalPipeGrossKg = frameItems.reduce((s, x) => s + x.grossWeightKg, 0);
  const totalPipeBatang = frameItems.reduce((s, x) => s + x.batangCount, 0);
  const aluNetKg = frameItems
    .filter((x) => (x.metalGroup || 'Aluminium') === 'Aluminium')
    .reduce((s, x) => s + x.netWeightKg, 0);
  const ironNetKg = frameItems
    .filter((x) => (x.metalGroup || 'Aluminium') !== 'Aluminium')
    .reduce((s, x) => s + x.netWeightKg, 0);
  const frameMaterialTotal = totalPipeGrossKg * materialRate;
  const frameLaborTotal = totalPipeNetKg * laborRate;
  const tyrusCost = tyrusQty * Number(rates.tyrusPrice);
  const comp1Total = frameMaterialTotal + frameLaborTotal + tyrusCost;

  // 2. Material Anyaman
  const weavingMatItems = (bom.weavingMaterials || []).map((item) => {
    const weightKg = Math.max(0, Number(item.weightKg) || 0);
    const wastePct = Math.max(0, Number(item.wastePct) || 0);
    const grossWeightKg = weightKg * (1 + wastePct / 100);
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
    const subtotal = grossWeightKg * unitPrice;
    return {
      ...item,
      grossWeightKg,
      subtotal,
    };
  });
  const totalWeavingNetKg = weavingMatItems.reduce((s, x) => s + (Number(x.weightKg) || 0), 0);
  const totalWeavingGrossKg = weavingMatItems.reduce((s, x) => s + x.grossWeightKg, 0);
  const comp2Total = weavingMatItems.reduce((s, x) => s + x.subtotal, 0);

  // 3. Ongkos Anyam (Manual per item)
  const weavingLaborItems = (bom.weavingLabors || []).map((item) => {
    const qty = Math.max(0, Number(item.qty) || 1);
    const manualTariff = Math.max(0, Number(item.manualTariff) || 0);
    const subtotal = qty * manualTariff;
    return { ...item, qty, subtotal };
  });
  const comp3Total = weavingLaborItems.reduce((s, x) => s + x.subtotal, 0);

  // 4. Aksesoris & Hardware
  const accessoryItems = (bom.accessories || []).map((item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
    const subtotal = qty * unitPrice;
    return { ...item, subtotal };
  });
  const comp4Total = accessoryItems.reduce((s, x) => s + x.subtotal, 0);

  // 5. Finishing / Powder Coating
  const coating = bom.coating || { type: 'none', manualCost: 0, useGrossWeight: true };
  const weightForCoating = coating.useGrossWeight === false ? totalPipeNetKg : totalPipeGrossKg;
  let comp5Total = 0;
  let coatingRateApplied = 0;
  if (coating.type === 'std_full_weaving') {
    coatingRateApplied = Number(rates.coatingStdPrice);
    comp5Total = weightForCoating * coatingRateApplied;
  } else if (coating.type === 'wood_grain') {
    coatingRateApplied = Number(rates.coatingWoodGrainPrice);
    comp5Total = weightForCoating * coatingRateApplied;
  } else if (coating.type === 'frame_exposed') {
    comp5Total = Math.max(0, Number(coating.manualCost) || 0);
  }

  // 6. Finishing / Teak Wood
  const teakItems = (bom.teakItems || []).map((item) => {
    const qty = Math.max(0, Number(item.qty) || 1);
    const woodMaterialCost = Math.max(0, Number(item.woodMaterialCost) || 0);
    const laborCost = Math.max(0, Number(item.laborCost) || 0);
    const finishingMaterialCost = Math.max(0, Number(item.finishingMaterialCost) || 0);
    const perUnit = woodMaterialCost + laborCost + finishingMaterialCost;
    const subtotal = qty * perUnit;
    return { ...item, qty, perUnit, subtotal };
  });
  const comp6Total = teakItems.reduce((s, x) => s + x.subtotal, 0);

  // 7. Packing (Selectable Tier)
  const packing = bom.packing || { tierId: '', customCost: 0 };
  const tierObj = (rates.packingTiers || []).find((t) => t.id === packing.tierId);
  const comp7Total = tierObj ? Number(tierObj.price) : Math.max(0, Number(packing.customCost) || 0);

  // Summary & Overhead
  const pureHpp = comp1Total + comp2Total + comp3Total + comp4Total + comp5Total + comp6Total + comp7Total;
  const { tierLabel: overheadTierLabel, overheadCost } = resolveOverheadTier(pureHpp, rates.overheadTiers);
  const totalHpp = pureHpp + overheadCost;

  const costingCfg = project.costing || {};
  const exchangeRateUsd = Math.max(1, Number(costingCfg.exchangeRateUsd ?? rates.exchangeRateUsd ?? 16000));
  const totalHppUsd = totalHpp / exchangeRateUsd;

  return {
    components: {
      1: {
        key: 'frame',
        label: '1. Rangka (Alu / Iron / SS + Tyrus)',
        total: comp1Total,
        items: frameItems,
        frameConstruction,
        materialRate,
        laborRate,
        frameMaterialTotal,
        frameLaborTotal,
        aluNetKg,
        ironNetKg,
        tyrusQty,
        tyrusCost,
      },
      2: { key: 'weaving_material', label: '2. Material Anyaman', total: comp2Total, items: weavingMatItems },
      3: { key: 'weaving_labor', label: '3. Ongkos Anyam', total: comp3Total, items: weavingLaborItems },
      4: { key: 'accessories', label: '4. Aksesoris & Hardware', total: comp4Total, items: accessoryItems },
      5: { key: 'coating', label: '5. Finishing / Powder Coating', total: comp5Total, coatingRateApplied, weightForCoating },
      6: { key: 'teak', label: '6. Finishing / Teak Wood', total: comp6Total, items: teakItems },
      7: { key: 'packing', label: '7. Packing', total: comp7Total, tierLabel: tierObj ? tierObj.label : 'Belum dipilih' },
    },
    quantities: {
      totalPipeBatang,
      totalPipeNetKg,
      totalPipeGrossKg,
      totalWeavingNetKg,
      totalWeavingGrossKg,
    },
    pureHpp,
    overheadTierLabel,
    overheadCost,
    totalHpp,
    exchangeRateUsd,
    totalHppUsd,
    // Legacy aliases without margin or FOB add-on
    targetMarginPct: 0,
    fobAddonUsd: 0,
    exworkIdr: totalHpp,
    exworkUsd: totalHppUsd,
    fobUsd: totalHppUsd,
    grossProfitIdr: 0,
  };
}

export function formatIDR(value) {
  const n = Math.round(Number(value) || 0);
  return 'Rp ' + n.toLocaleString('id-ID');
}

export function formatUSD(value) {
  const n = Number(value) || 0;
  return '$ ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatNum(value, decimals = 2) {
  const n = Number(value) || 0;
  return n.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
}
