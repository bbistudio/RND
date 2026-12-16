/**
 * Dedicated CSV Parser & Serializer for the 3 Separated BBI Material Master Files:
 *  1. DATA aksesories.csv
 *  2. DATA PIPA ALU-IRON-SS.csv
 *  3. DATA SYNTETIC - ROPE profil.csv
 */

export function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function escapeCsvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function parseNumericPrice(raw) {
  if (raw === null || raw === undefined) return 0;
  const cleaned = String(raw).replace(/IDR/gi, '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

// ---------------------------------------------------------------------------
// 1. DATA aksesories.csv
// Format: code,description,unit,price/pcs
// ---------------------------------------------------------------------------
export function parseAccessoriesCsv(csvText) {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const items = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    const cols = parseCsvLine(raw);
    if (i === 0 && cols[0].toLowerCase() === 'code') continue;
    const code = cols[0] || '';
    const description = cols[1] || '';
    if (!code && !description) continue;
    const unit = cols[2] || 'Pcs';
    const price = parseNumericPrice(cols[3]);

    items.push({
      id: `acc_${code || i}`,
      code,
      description,
      unit,
      price,
      missingPrice: !cols[3] || cols[3].trim() === '',
    });
  }
  return items;
}

export function serializeAccessoriesCsv(items) {
  const header = 'code,description,unit,price/pcs';
  const rows = items.map((item) =>
    [
      escapeCsvCell(item.code),
      escapeCsvCell(item.description),
      escapeCsvCell(item.unit || 'Pcs'),
      item.price > 0 ? String(Math.round(item.price)) : '',
    ].join(',')
  );
  return [header, ...rows].join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// 2. DATA PIPA ALU-IRON-SS.csv
// Multi-section CSV with Aluminium (Kg/Btg) and Iron/SS (Batang)
// ---------------------------------------------------------------------------
export function parsePipesCsv(csvText) {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const items = [];
  let metalGroup = 'Aluminium';
  let currentSection = 'Aluminium AS';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    const cols = parseCsvLine(raw);
    const c0 = cols[0] || '';
    const c1 = cols[1] || '';
    const c2 = cols[2] || '';

    // Main table headers
    if (c0.toLowerCase() === 'code' && c1.toUpperCase().includes('ALUMINIUM')) {
      metalGroup = 'Aluminium';
      currentSection = 'Aluminium AS';
      continue;
    }
    if (c0.toLowerCase() === 'code' && c1.toUpperCase().includes('IRON PIPE')) {
      metalGroup = 'Iron / SS';
      currentSection = 'Iron / SS Pipe';
      continue;
    }

    // Section subheader row (empty code, name in col 1, empty col 2)
    if (!c0 && c1 && !c2) {
      currentSection = c1;
      continue;
    }

    if (!c0 && !c1) continue;

    let kgPerBatang = null;
    let unit = 'Batang';
    if (metalGroup === 'Aluminium') {
      unit = 'Kg/Btg';
      const parsed = Number(c2.replace(',', '.'));
      if (Number.isFinite(parsed) && parsed > 0) {
        kgPerBatang = parsed;
      }
    } else {
      unit = c2 || 'Batang';
    }

    items.push({
      id: `pipe_${i}_${c0.replace(/[^a-zA-Z0-9]/g, '')}`,
      metalGroup,
      section: currentSection,
      code: c0,
      description: c1,
      kgPerBatang,
      unit,
    });
  }
  return items;
}

export function serializePipesCsv(items) {
  const lines = [];
  const aluItems = items.filter((it) => it.metalGroup === 'Aluminium');
  const ironItems = items.filter((it) => it.metalGroup !== 'Aluminium');

  // Aluminium block
  lines.push('Code,Aluminium AS Ø,Kg / Btg,');
  let lastSec = 'Aluminium AS';
  for (const it of aluItems) {
    if (it.section && it.section !== lastSec) {
      lines.push(`,${escapeCsvCell(it.section)},,`);
      lastSec = it.section;
    }
    lines.push(
      [
        escapeCsvCell(it.code),
        escapeCsvCell(it.description),
        it.kgPerBatang !== null && it.kgPerBatang !== undefined && it.kgPerBatang !== ''
          ? String(it.kgPerBatang)
          : '-',
        '',
      ].join(',')
    );
  }

  // Iron / SS block
  lines.push('Code,IRON PIPE Ø,Satuan,');
  lastSec = 'Iron / SS Pipe';
  for (const it of ironItems) {
    if (it.section && it.section !== lastSec) {
      lines.push(`,${escapeCsvCell(it.section)},,`);
      lastSec = it.section;
    }
    lines.push(
      [
        escapeCsvCell(it.code),
        escapeCsvCell(it.description),
        escapeCsvCell(it.unit || 'Batang'),
        '',
      ].join(',')
    );
  }

  return lines.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// 3. DATA SYNTETIC - ROPE profil.csv
// Multi-section CSV: SYNTHETIC RATTAN, ROPE, SHOCK
// ---------------------------------------------------------------------------
export function parseWeavingCsv(csvText) {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const items = [];
  let category = 'SYNTHETIC RATTAN';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    const cols = parseCsvLine(raw);
    const c0 = cols[0] || '';
    const c1 = cols[1] || '';

    if (!c0 && !c1) continue;

    const upper = c0.toUpperCase();
    if (upper === 'SYNTHETIC RATTAN' && c1.toUpperCase().includes('PRICE')) {
      category = 'SYNTHETIC RATTAN';
      continue;
    }
    if (upper === 'ROPE' && !c1) {
      category = 'ROPE';
      continue;
    }
    if (upper === 'SHOCK' && !c1) {
      category = 'SHOCK';
      continue;
    }

    const price = parseNumericPrice(c1);
    items.push({
      id: `weav_${i}_${c0.replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}`,
      category,
      name: c0,
      price,
      missingPrice: !c1 || c1.trim() === '',
    });
  }
  return items;
}

export function serializeWeavingCsv(items) {
  const lines = [];
  const formatIdrCell = (price) => {
    if (!price || price <= 0) return '';
    return `" IDR ${Math.round(price).toLocaleString('en-US')} "`;
  };

  const categories = ['SYNTHETIC RATTAN', 'ROPE', 'SHOCK'];
  categories.forEach((cat, idx) => {
    const group = items.filter((it) => it.category === cat);
    if (idx === 0) {
      lines.push('SYNTHETIC RATTAN,PRICE / Kg,');
    } else if (group.length > 0) {
      lines.push(`${cat},,`);
    }
    for (const it of group) {
      lines.push(`${escapeCsvCell(it.name)},${formatIdrCell(it.price)},`);
    }
  });

  return lines.join('\r\n') + '\r\n';
}
