/**
 * Export & Print Utilities:
 *  - Kartu Produk (.jpeg download via Canvas + printable .pdf)
 *  - Form Approval Harga Owner (Print-ready A4 with signature lines)
 *  - Form Spesifikasi Workshop (Technical specs only — zero prices)
 */

import { calculateProjectCosting, formatIDR, formatNum, formatUSD, RND_STAGES } from './hpp-engine.js';

function loadImageSafe(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

export async function downloadProductCardJpeg(project, showPrices = false) {
  const calc = calculateProjectCosting(project);
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 980;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#f3f6f4';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header Banner
  ctx.fillStyle = '#0c1a16';
  ctx.fillRect(0, 0, canvas.width, 118);

  ctx.fillStyle = '#14b8a6';
  ctx.font = '700 18px Inter, Arial, sans-serif';
  ctx.fillText('BBI COST STUDIO R&D  •  KARTU PRODUK & SPESIFIKASI', 44, 42);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px Inter, Arial, sans-serif';
  ctx.fillText(`${project.sku || 'NO-SKU'} — ${project.productName || 'Produk Baru'}`, 44, 88);

  // Status Pill
  const statusText = project.status === 'approved'
    ? 'APPROVED / LOCKED'
    : project.status === 'waiting_owner_approval'
      ? 'MENUNGGU APPROVAL'
      : 'IN PROGRESS R&D';
  const statusBg = project.status === 'approved' ? '#10b981' : project.status === 'waiting_owner_approval' ? '#f59e0b' : '#3b82f6';
  drawRoundedRect(ctx, 1080, 36, 276, 46, 23, statusBg, null);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(statusText, 1218, 65);
  ctx.textAlign = 'left';

  // Left Card: Photos (Reference & Re-design)
  drawRoundedRect(ctx, 44, 148, 560, 780, 16, '#ffffff', '#dce8e3');
  ctx.fillStyle = '#0f1f1a';
  ctx.font = '700 18px Inter, Arial, sans-serif';
  ctx.fillText('REFERENSI & HASIL RE-DESIGN', 72, 190);

  const [refImg, redImg] = await Promise.all([
    loadImageSafe(project.refImageUrl),
    loadImageSafe(project.redesignImageUrl),
  ]);

  const drawPhotoBox = (img, x, y, w, h, label) => {
    drawRoundedRect(ctx, x, y, w, h, 12, '#f8faf9', '#cbd5e1');
    if (img) {
      const ratio = Math.min(w / img.width, h / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 15px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Belum ada foto ${label}`, x + w / 2, y + h / 2);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#475569';
    ctx.font = '700 13px Inter, Arial, sans-serif';
    ctx.fillText(label.toUpperCase(), x, y - 10);
  };

  drawPhotoBox(refImg, 72, 234, 504, 300, 'Foto Referensi');
  drawPhotoBox(redImg, 72, 586, 504, 300, 'Foto Re-Design');

  // Right Card: Technical Specs & Optional Pricing
  drawRoundedRect(ctx, 628, 148, 728, 780, 16, '#ffffff', '#dce8e3');
  ctx.fillStyle = '#0f1f1a';
  ctx.font = '700 18px Inter, Arial, sans-serif';
  ctx.fillText('DATA TEKNIS & MATERIAL UTAMA', 660, 190);

  const stageObj = RND_STAGES.find((s) => s.stage === Number(project.rndStage)) || RND_STAGES[0];
  const metaRows = [
    ['Kategori', project.category || '-'],
    ['Dimensi (L × W × H)', `${project.dimL || 0} × ${project.dimW || 0} × ${project.dimH || 0} cm`],
    ['Tahap R&D', stageObj.title],
    ['Total Pipa Rangka', `${formatNum(calc.quantities.totalPipeBatang, 2)} Batang  (${formatNum(calc.quantities.totalPipeNetKg, 2)} kg bersih / ${formatNum(calc.quantities.totalPipeGrossKg, 2)} kg kotor)`],
    ['Total Anyaman', `${formatNum(calc.quantities.totalWeavingNetKg, 2)} kg bersih / ${formatNum(calc.quantities.totalWeavingGrossKg, 2)} kg kotor`],
    ['Packing Tier', calc.components[7].tierLabel],
  ];

  let y = 232;
  for (const [k, v] of metaRows) {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 14px Inter, Arial, sans-serif';
    ctx.fillText(k, 660, y);
    ctx.fillStyle = '#0f1f1a';
    ctx.font = '700 15px Inter, Arial, sans-serif';
    ctx.fillText(String(v).slice(0, 62), 850, y);
    ctx.strokeStyle = '#eef2f0';
    ctx.beginPath();
    ctx.moveTo(660, y + 12);
    ctx.lineTo(1324, y + 12);
    ctx.stroke();
    y += 40;
  }

  // BOM Highlight List
  y += 14;
  ctx.fillStyle = '#0f1f1a';
  ctx.font = '700 16px Inter, Arial, sans-serif';
  ctx.fillText('RINGKASAN BILL OF MATERIALS (BOM)', 660, y);
  y += 26;

  const lines = [];
  const constrLabel = calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weave';
  lines.push(`• Konstruksi Frame: ${constrLabel} | Tyrus: ${calc.components[1].tyrusQty || 0} pcs`);
  for (const f of calc.components[1].items) {
    lines.push(`• Rangka: ${f.code || '-'} — ${f.description} (${f.lengthCm} cm / ${formatNum(f.batangCount, 2)} btg)`);
  }
  for (const w of calc.components[2].items) {
    lines.push(`• Anyaman: ${w.name} — ${w.weightKg} kg | ${w.areaM2 || 0} m² | ${w.layers || 1} lapis`);
  }
  for (const a of calc.components[4].items.slice(0, 4)) {
    lines.push(`• Aksesoris: ${a.code || ''} ${a.description} — Qty ${a.qty} ${a.unit || 'Pcs'}`);
  }
  if ((calc.components[4].items || []).length > 4) {
    lines.push(`  (+ ${calc.components[4].items.length - 4} item aksesoris lainnya)`);
  }

  ctx.fillStyle = '#334155';
  ctx.font = '500 13px Inter, Arial, sans-serif';
  for (const ln of lines.slice(0, 8)) {
    ctx.fillText(ln.slice(0, 88), 660, y);
    y += 23;
  }

  // Price Box ONLY when authorized (RBAC enforced!)
  if (showPrices) {
    const boxY = 724;
    const boxH = 154;

    // 1. Dark Navy Card with Gold Left Accent: HPP Murni
    drawRoundedRect(ctx, 660, boxY, 224, boxH, 12, '#0b1320', '#1e293b');
    drawRoundedRect(ctx, 660, boxY + 8, 6, boxH - 16, 3, '#f59e0b', null);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 11px Inter, Arial, sans-serif';
    ctx.fillText('HPP MURNI (BELUM BEBAN,', 680, boxY + 30);
    ctx.fillText('PACKING & OVERHEAD)', 680, boxY + 46);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 28px Inter, Arial, sans-serif';
    ctx.fillText(formatIDR(calc.pureHpp), 680, boxY + 102);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px Inter, Arial, sans-serif';
    ctx.fillText('Komponen Material & Jasa 1–6', 680, boxY + 132);

    // 2. Warm Cream Card: Total HPP Produksi
    drawRoundedRect(ctx, 896, boxY, 264, boxH, 12, '#fffbeb', '#f59e0b');
    ctx.fillStyle = '#92400e';
    ctx.font = '700 11px Inter, Arial, sans-serif';
    ctx.fillText('TOTAL HPP PRODUKSI', 914, boxY + 30);
    ctx.fillText(`(${calc.overheadTierLabel || 'Overhead'} + Packing)`, 914, boxY + 46);
    ctx.fillStyle = '#b45309';
    ctx.font = '800 28px Inter, Arial, sans-serif';
    ctx.fillText(formatIDR(calc.totalHpp), 914, boxY + 102);
    ctx.fillStyle = '#78350f';
    ctx.font = '700 12px Inter, Arial, sans-serif';
    ctx.fillText(`${formatUSD(calc.totalHppUsd)}  •  Kurs ${formatIDR(calc.exchangeRateUsd)}`, 914, boxY + 132);

    // 3. Dashed Signature Box: Disetujui Oleh
    ctx.save();
    ctx.setLineDash([5, 4]);
    drawRoundedRect(ctx, 1172, boxY, 152, boxH, 12, '#ffffff', '#94a3b8');
    ctx.restore();
    ctx.fillStyle = '#64748b';
    ctx.font = '600 12px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Disetujui Oleh,', 1248, boxY + 34);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(1196, boxY + 104);
    ctx.lineTo(1300, boxY + 104);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 12px Inter, Arial, sans-serif';
    ctx.fillText('Owner / Manajemen', 1248, boxY + 128);
    ctx.textAlign = 'left';
  } else {
    drawRoundedRect(ctx, 660, 760, 664, 110, 12, '#eff6ff', '#3b82f6');
    ctx.fillStyle = '#1d4ed8';
    ctx.font = '700 16px Inter, Arial, sans-serif';
    ctx.fillText('MODE R&D & WORKSHOP (TANPA NOMINAL HARGA)', 684, 804);
    ctx.fillStyle = '#475569';
    ctx.font = '500 13px Inter, Arial, sans-serif';
    ctx.fillText('Dokumen ini hanya memuat spesifikasi teknis & kebutuhan material sesuai RBAC BBI.', 684, 834);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const link = document.createElement('a');
  link.download = `Kartu_Produk_${(project.sku || 'BBI').replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`;
  link.href = dataUrl;
  link.click();
}

export function buildPrintableHtml(project, docType, canSeePrices) {
  const calc = calculateProjectCosting(project);
  const clampedStage = Math.min(4, Math.max(1, Number(project.rndStage) || 1));
  const stageObj = RND_STAGES.find((s) => s.stage === clampedStage) || RND_STAGES[0];
  const today = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });

  const renderImg = (url, label) =>
    url
      ? `<div class="print-photo"><img src="${url}" alt="${label}"/><span>${label}</span></div>`
      : `<div class="print-photo empty"><span>Belum ada ${label}</span></div>`;

  if (docType === 'approval' && canSeePrices) {
    return `
      <div class="print-sheet">
        <div class="print-header">
          <div>
            <div class="print-brand">BBI COST STUDIO R&D — FORM PENGAJUAN & APPROVAL HPP</div>
            <h1>${project.sku || '-'} — ${project.productName || '-'}</h1>
            <p>Kategori: <strong>${project.category}</strong> &bull; Dimensi: <strong>${project.dimL} × ${project.dimW} × ${project.dimH} cm</strong> &bull; Tanggal Cetak: <strong>${today}</strong></p>
          </div>
          <div class="print-status">${project.status.toUpperCase()}</div>
        </div>

        <div class="print-photos-row">
          ${renderImg(project.refImageUrl, 'Foto Referensi')}
          ${renderImg(project.redesignImageUrl, 'Foto Re-Design')}
        </div>

        <h3>Rincian 7 Komponen Biaya Produksi (Rate Snapshot Terkunci)</h3>
        <table class="print-table">
          <thead>
            <tr><th>Komponen</th><th>Ringkasan Spesifikasi</th><th class="num">Subtotal (IDR)</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>1. Rangka (Frame + Tyrus)</td>
              <td>${calc.components[1].items.length} item pipa (${formatNum(calc.quantities.totalPipeBatang, 2)} btg / ${formatNum(calc.quantities.totalPipeGrossKg, 2)} kg kotor)</td>
              <td class="num">${formatIDR(calc.components[1].total)}</td>
            </tr>
            <tr>
              <td>2. Material Anyaman</td>
              <td>${calc.components[2].items.map((x) => `${x.name} (${x.weightKg} kg, ${x.areaM2 || 0} m²)`).join('; ') || '-'}</td>
              <td class="num">${formatIDR(calc.components[2].total)}</td>
            </tr>
            <tr>
              <td>3. Ongkos Anyam</td>
              <td>${calc.components[3].items.map((x) => `${x.motif} (${x.laborType})`).join('; ') || '-'}</td>
              <td class="num">${formatIDR(calc.components[3].total)}</td>
            </tr>
            <tr>
              <td>4. Aksesoris & Hardware</td>
              <td>${calc.components[4].items.length} item hardware</td>
              <td class="num">${formatIDR(calc.components[4].total)}</td>
            </tr>
            <tr>
              <td>5. Powder Coating</td>
              <td>${project.bom?.coating?.type || 'none'}</td>
              <td class="num">${formatIDR(calc.components[5].total)}</td>
            </tr>
            <tr>
              <td>6. Finishing / Teak Wood</td>
              <td>${calc.components[6].items.map((x) => `${x.teakType}`).join('; ') || '-'}</td>
              <td class="num">${formatIDR(calc.components[6].total)}</td>
            </tr>
            <tr>
              <td>7. Packing</td>
              <td>Tier: ${calc.components[7].tierLabel}</td>
              <td class="num">${formatIDR(calc.components[7].total)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr><td colspan="2"><strong>HPP Murni per Unit (Komponen 1–7)</strong></td><td class="num"><strong>${formatIDR(calc.pureHpp)}</strong></td></tr>
            <tr><td colspan="2">Beban Produksi / Overhead (${calc.overheadTierLabel})</td><td class="num">${formatIDR(calc.overheadCost)}</td></tr>
            <tr class="highlight-row"><td colspan="2"><strong>TOTAL HPP PRODUKSI (IDR)</strong></td><td class="num"><strong>${formatIDR(calc.totalHpp)}</strong></td></tr>
            <tr><td colspan="2">Kurs Standar R&amp;D</td><td class="num"><strong>${formatIDR(calc.exchangeRateUsd)} / USD</strong></td></tr>
            <tr class="highlight-row"><td colspan="2"><strong>TOTAL HPP PRODUKSI (USD)</strong></td><td class="num"><strong>${formatUSD(calc.totalHppUsd)}</strong></td></tr>
          </tfoot>
        </table>

        <div class="signature-grid">
          <div class="sig-box">
            <div class="sig-title">Disusun Oleh (R&D)</div>
            <div class="sig-space"></div>
            <div class="sig-line">${project.createdBy || 'Tim R&D'}</div>
          </div>
          <div class="sig-box">
            <div class="sig-title">Diverifikasi Oleh (Costing)</div>
            <div class="sig-space"></div>
            <div class="sig-line">Divisi Costing</div>
          </div>
          <div class="sig-box">
            <div class="sig-title">Disetujui Oleh (Admin)</div>
            <div class="sig-space"></div>
            <div class="sig-line">Tanda Tangan & Tanggal</div>
          </div>
        </div>
      </div>
    `;
  }

  // Workshop Spec Sheet (NO PRICES!)
  return `
    <div class="print-sheet">
      <div class="print-header">
        <div>
          <div class="print-brand">BBI COST STUDIO R&D — FORM SPESIFIKASI WORKSHOP & KARTU SAMPEL</div>
          <h1>${project.sku || '-'} — ${project.productName || '-'}</h1>
          <p>Kategori: <strong>${project.category}</strong> &bull; Dimensi: <strong>${project.dimL} × ${project.dimW} × ${project.dimH} cm</strong> &bull; Status: <strong>${stageObj.title}</strong></p>
        </div>
        <div class="print-status">${project.status.toUpperCase()}</div>
      </div>

      <div class="print-photos-row">
        ${renderImg(project.refImageUrl, 'Foto Referensi')}
        ${renderImg(project.redesignImageUrl, 'Foto Re-Design')}
      </div>

      <h3>1. Kebutuhan Rangka Pipa &amp; Konstruksi</h3>
      <p style="margin:4px 0 8px;font-size:12px;">
        <strong>Konstruksi:</strong> ${calc.components[1].frameConstruction === 'exposed' ? 'Exposed' : 'Full Weave'} &bull;
        <strong>Tyrus:</strong> ${calc.components[1].tyrusQty || 0} pcs
      </p>
      <table class="print-table">
        <thead><tr><th>Kode</th><th>Spesifikasi Pipa</th><th class="num">Panjang (cm)</th><th class="num">Batang (600cm)</th><th class="num">Berat Bersih</th><th class="num">Susut %</th><th class="num">Berat Kotor</th></tr></thead>
        <tbody>
          ${calc.components[1].items.map((f) => `
            <tr>
              <td>${f.code || '-'}</td><td>${f.description}</td>
              <td class="num">${f.lengthCm}</td><td class="num">${formatNum(f.batangCount, 2)}</td>
              <td class="num">${formatNum(f.netWeightKg, 2)} kg</td><td class="num">${f.wastePct || 0}%</td>
              <td class="num">${formatNum(f.grossWeightKg, 2)} kg</td>
            </tr>
          `).join('') || '<tr><td colspan="7">Tidak ada item rangka.</td></tr>'}
        </tbody>
      </table>

      <h3>2. Kebutuhan Material Anyaman & Motif</h3>
      <table class="print-table">
        <thead><tr><th>Kategori</th><th>Material Profil</th><th class="num">Berat Bersih (kg)</th><th class="num">Berat Kotor (kg)</th><th class="num">Luas (m²)</th><th class="num">Lapis</th></tr></thead>
        <tbody>
          ${calc.components[2].items.map((w) => `
            <tr>
              <td>${w.category}</td><td>${w.name}</td>
              <td class="num">${w.weightKg} kg</td><td class="num">${formatNum(w.grossWeightKg, 2)} kg</td>
              <td class="num">${w.areaM2 || 0} m²</td><td class="num">${w.layers || 1}</td>
            </tr>
          `).join('') || '<tr><td colspan="6">Tidak ada material anyaman.</td></tr>'}
        </tbody>
      </table>
      <p style="margin:6px 0 12px;font-size:12px;"><strong>Motif Anyam:</strong> ${calc.components[3].items.map((x) => `${x.motif} (${x.laborType})`).join(', ') || '-'} &bull; <strong>Coating:</strong> ${project.bom?.coating?.type || '-'} &bull; <strong>Packing:</strong> ${calc.components[7].tierLabel}</p>

      <h3>3. Daftar Aksesoris & Hardware</h3>
      <table class="print-table">
        <thead><tr><th>Kode</th><th>Nama Aksesoris</th><th>Satuan</th><th class="num">Qty</th></tr></thead>
        <tbody>
          ${calc.components[4].items.map((a) => `
            <tr><td>${a.code || '-'}</td><td>${a.description}</td><td>${a.unit || 'Pcs'}</td><td class="num">${a.qty}</td></tr>
          `).join('') || '<tr><td colspan="4">Tidak ada aksesoris.</td></tr>'}
        </tbody>
      </table>
      <p style="margin-top:10px;font-size:11px;color:#475569;">Catatan Workshop: ${project.notes || '-'}</p>
    </div>
  `;
}
