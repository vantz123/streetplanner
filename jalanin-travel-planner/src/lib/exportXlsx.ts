import { INTERCITY_ROUTES, WHOOSH_INFO } from '../data/transits';
import {
  BudgetSummary,
  Destination,
  FormulaLocale,
  Hotel,
  PlannedDay,
  TripSettings,
  TripStopSelection,
} from '../types';
import { GOOGLE_APPS_SCRIPT_V2 } from './appsScript';
import { fetchImageAsDataBuffer, getCachedPhotoUrl } from './images';
import {
  googleMapsDayRouteChunks,
  googleMapsSearchUrl,
  travelokaHotelUrl,
} from './links';
import {
  CAR_ACCESS_LABEL,
  CATEGORY_LIST,
  ROAD_SPEED_KMPH,
  downloadBlob,
  formatMinToTime,
  slugifyFilename,
} from './utils';

// Sunset Lagoon ARGB colors (no '#')
const C = {
  coral: 'FFF2493D',
  coralDark: 'FFD9382C',
  coralSoft: 'FFFFE4E0',
  teal: 'FF0B8F90',
  tealDark: 'FF087071',
  tealSoft: 'FFD8F1F0',
  sun: 'FFF5A524',
  sunSoft: 'FFFFEFCF',
  cream: 'FFFDF7F2',
  sand: 'FFF5ECE3',
  white: 'FFFFFFFF',
  ink: 'FF1B2B34',
  muted: 'FF5E7480',
  inputBg: 'FFEFF6FF',
  inputTx: 'FF1D4ED8',
  warnBg: 'FFF2493D',
  okBg: 'FFD8F1F0',
  okTx: 'FF07595A',
  lineSoft: 'FFEBE1D6',
  lineMed: 'FFD5C7B8',
};

const FONT_TITLE = 'Bricolage Grotesque';
const FONT_BODY = 'Plus Jakarta Sans';

function dayFillColor(day: number): string {
  const m = Math.max(0, day) % 3;
  if (m === 1) return C.coralSoft;
  if (m === 2) return C.tealSoft;
  return C.sunSoft;
}

function categoryBadgeColor(cat: string): { bg: string; fg: string } {
  switch (cat) {
    case 'Sejarah':
      return { bg: 'FFF2E8DC', fg: 'FF6B4226' };
    case 'Alam':
      return { bg: 'FFDCF0E5', fg: 'FF1C5E3C' };
    case 'Keluarga':
      return { bg: 'FFE3ECFA', fg: 'FF244A86' };
    case 'Belanja':
      return { bg: 'FFFBE5EC', fg: 'FF8E2D4C' };
    case 'Kafe':
      return { bg: 'FFEFE6DC', fg: 'FF5D3C26' };
    case 'Kuliner':
      return { bg: 'FFFFE4E0', fg: 'FFA82A22' };
    case 'Transit':
      return { bg: 'FFFFEFCF', fg: 'FF8A5600' };
    default:
      return { bg: 'FFD8F1F0', fg: 'FF0B6364' };
  }
}

export interface ExportXlsxOptions {
  settings: TripSettings;
  days: PlannedDay[];
  budget: BudgetSummary;
  stops: TripStopSelection[];
  destinations: Destination[];
  hotels: Hotel[];
  imageScope: 'none' | 'selected' | 'all';
  formulaLocale: FormulaLocale;
  onProgress?: (label: string) => void;
}

export function buildSpreadsheetCopyTSV(
  settings: TripSettings,
  days: PlannedDay[],
  budget: BudgetSummary
): string {
  const rows: (string | number)[][] = [
    [
      'Hari',
      'Tanggal',
      'Tiba',
      'Selesai',
      'Tempat / Transit',
      'Kota',
      'Kategori',
      'Biaya/orang (Rp)',
      'Jarak (km)',
      'Akses mobil',
      'Plan B',
    ],
  ];

  days.forEach((day) => {
    day.transits.forEach((t) => {
      rows.push([
        `Hari ${day.day}`,
        day.dateLabel ?? '',
        formatMinToTime(t.departMin),
        formatMinToTime(t.arriveMin),
        `[TRANSIT] ${t.option.label} (${t.route.fromCity} ↔ ${t.route.toCity})`,
        `${t.route.fromCity}-${t.route.toCity}`,
        'Transit',
        Math.round(t.unitCost),
        t.route.distanceKm,
        'Antar-kota',
        t.option.bookingUrl,
      ]);
    });
    day.stops.forEach((s) => {
      rows.push([
        `Hari ${day.day}`,
        day.dateLabel ?? '',
        formatMinToTime(s.arrivalMin),
        formatMinToTime(s.endMin),
        s.destination.name,
        s.destination.city,
        s.destination.category,
        s.destination.costPerPerson,
        s.legKm,
        CAR_ACCESS_LABEL[s.destination.carAccess],
        s.destination.planB,
      ]);
    });
  });

  rows.push([]);
  rows.push(['RINGKASAN BUDGET', settings.tripTitle, `${settings.people} orang`, `${settings.days} hari`, `${settings.nights} malam`]);
  rows.push(['Komponen', 'Estimasi (Rp)', 'Hemat (Rp)', 'Mewah / Peak (Rp)']);
  budget.rows.forEach((r) => {
    rows.push([r.label, Math.round(r.estimate), Math.round(r.low), Math.round(r.high)]);
  });
  rows.push([
    `Dana darurat (${settings.emergencyPct}%)`,
    Math.round(budget.emergencyAmount),
    Math.round(budget.totalLow - budget.totalLow / (1 + settings.emergencyPct / 100)),
    Math.round(budget.totalHigh - budget.totalHigh / (1 + settings.emergencyPct / 100)),
  ]);
  rows.push(['TOTAL', Math.round(budget.total), Math.round(budget.totalLow), Math.round(budget.totalHigh)]);
  rows.push([
    'PER ORANG',
    Math.round(budget.perPerson),
    Math.round(budget.perPersonLow),
    Math.round(budget.perPersonHigh),
  ]);

  return rows.map((r) => r.join('\t')).join('\n');
}

/**
 * Generates a beautifully styled 8-tab Sunset Lagoon .xlsx workbook (lazy-loaded ExcelJS).
 */
export async function exportSunsetLagoonXlsx(opts: ExportXlsxOptions): Promise<{
  filename: string;
  embeddedImageCount: number;
}> {
  const {
    settings,
    days,
    budget,
    stops,
    destinations,
    hotels,
    imageScope,
    formulaLocale,
    onProgress,
  } = opts;

  onProgress?.('Menyiapkan mesin Excel...');
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Jalanin Smart Travel Planner';
  wb.created = new Date();
  wb.modified = new Date();
  wb.properties.date1904 = false;

  const sep = formulaLocale === 'id' ? ';' : ',';
  const stopMap = new Map(stops.map((s) => [s.destinationId, s]));
  const totalStopsCount = days.reduce((s, d) => s + d.stops.length, 0);
  const totalKm = days.reduce((s, d) => s + d.totalKm, 0);
  const uniqueCities = Array.from(new Set(destinations.map((d) => d.city)));

  // Helper to paint a clean sheet background & title banner
  const styleBanner = (
    ws: import('exceljs').Worksheet,
    lastColLetter: string,
    title: string,
    subtitle: string,
    bgArgb = C.coral
  ) => {
    ws.views = [{ showGridLines: false }];
    ws.pageSetup = {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    };

    ws.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = ws.getCell('A1');
    titleCell.value = title;
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    titleCell.font = { name: FONT_TITLE, size: 20, bold: true, color: { argb: C.white } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 44;

    ws.mergeCells(`A2:${lastColLetter}2`);
    const subCell = ws.getCell('A2');
    subCell.value = subtitle;
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.cream } };
    subCell.font = { name: FONT_BODY, size: 10, italic: true, color: { argb: C.muted } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(2).height = 24;
  };

  const styleTableHeader = (row: import('exceljs').Row, bgArgb = C.teal) => {
    row.height = 30;
    row.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
      cell.font = { name: FONT_BODY, size: 10, bold: true, color: { argb: C.white } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        bottom: { style: 'medium', color: { argb: C.tealDark } },
      };
    });
  };

  const fillCreamCanvas = (ws: import('exceljs').Worksheet, rows: number, cols: number) => {
    for (let r = 3; r <= rows; r++) {
      const row = ws.getRow(r);
      for (let c = 1; c <= cols; c++) {
        const cell = row.getCell(c);
        if (!cell.fill) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.cream } };
        }
      }
    }
  };

  let embeddedImageCount = 0;

  // =========================================================================
  // 1. DASHBOARD
  // =========================================================================
  const wsDash = wb.addWorksheet('Dashboard', {
    properties: { tabColor: { argb: C.coral } },
  });
  wsDash.columns = [
    { width: 32 },
    { width: 24 },
    { width: 24 },
    { width: 24 },
    { width: 24 },
    { width: 24 },
  ];
  styleBanner(
    wsDash,
    'F',
    `Jalanin · ${settings.tripTitle}`,
    `Smart Travel Planner Pulau Jawa · Tema Sunset Lagoon · Dibuat ${new Date().toLocaleDateString('id-ID')}`
  );

  // KPI cards row (rows 4–6)
  wsDash.getRow(3).height = 14;
  const kpis = [
    { col: 'A', label: 'TOTAL ESTIMASI', val: budget.total, fmt: '"Rp "#,##0', bg: C.coralSoft, fg: C.coralDark },
    { col: 'B', label: 'PER ORANG', val: budget.perPerson, fmt: '"Rp "#,##0', bg: C.tealSoft, fg: C.tealDark },
    { col: 'C', label: 'DESTINASI TERPILIH', val: totalStopsCount, fmt: '0" spot"', bg: C.sunSoft, fg: 'FF9A5B00' },
    { col: 'D', label: 'ESTIMASI JARAK LOKAL', val: totalKm, fmt: '0.0" km"', bg: C.tealSoft, fg: C.tealDark },
    { col: 'E', label: 'TRANSIT ANTAR-KOTA', val: budget.transitTotal, fmt: '"Rp "#,##0', bg: C.sunSoft, fg: 'FF9A5B00' },
    { col: 'F', label: 'RENTANG HEMAT–MEWAH', val: `${Math.round(budget.totalLow / 1e5) / 10}–${Math.round(budget.totalHigh / 1e5) / 10} jt`, fmt: '@', bg: C.coralSoft, fg: C.coralDark },
  ];
  wsDash.getRow(4).height = 20;
  wsDash.getRow(5).height = 34;
  wsDash.getRow(6).height = 14;
  kpis.forEach((k) => {
    const lbl = wsDash.getCell(`${k.col}4`);
    lbl.value = k.label;
    lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
    lbl.font = { name: FONT_BODY, size: 8.5, bold: true, color: { argb: C.muted } };
    lbl.alignment = { vertical: 'bottom', horizontal: 'center' };

    const vCell = wsDash.getCell(`${k.col}5`);
    vCell.value = k.val;
    vCell.numFmt = k.fmt;
    vCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
    vCell.font = { name: FONT_TITLE, size: 15, bold: true, color: { argb: k.fg } };
    vCell.alignment = { vertical: 'middle', horizontal: 'center' };

    const spacer = wsDash.getCell(`${k.col}6`);
    spacer.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
  });
  // Point live formulas to Budget sheet totals!
  wsDash.getCell('A5').value = { formula: 'Budget!B10', result: budget.total };
  wsDash.getCell('B5').value = { formula: 'Budget!B11', result: budget.perPerson };

  wsDash.getRow(7).height = 16;

  // Settings Table (Left A:B) + Quick Guide (Right D:F)
  wsDash.mergeCells('A8:B8');
  wsDash.getCell('A8').value = 'Setelan Perjalanan (sel biru = bisa diedit)';
  styleTableHeader(wsDash.getRow(8), C.teal);
  wsDash.getCell('D8').value = 'Cara Pakai di Google Sheets / Excel';
  wsDash.mergeCells('D8:F8');
  wsDash.getCell('D8').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.ink } };
  wsDash.getCell('D8').font = { name: FONT_BODY, size: 10, bold: true, color: { argb: C.white } };
  wsDash.getCell('D8').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const dashSettings: [string, string | number | { formula: string; result: number }, string, boolean][] = [
    ['Judul Perjalanan', settings.tripTitle, '@', true],
    ['Tanggal Berangkat', settings.startDate || '(fleksibel)', '@', true],
    ['Jumlah Hari', settings.days, '0', true],
    ['Jumlah Orang', settings.people, '0', true],
    ['Jam Mulai', settings.startTime, '@', true],
    ['Kondisi Jalan', settings.roadCondition, '@', true],
    ['Spare Time (%)', settings.spareTimePct / 100, '0%', true],
    [
      'Kecepatan Rata-rata (km/jam)',
      { formula: "IFERROR(INDEX('Config & Script'!E4:E6,MATCH(B14,'Config & Script'!D4:D6,0)),22)", result: ROAD_SPEED_KMPH[settings.roadCondition] },
      '0',
      false,
    ],
    ['Jumlah Malam', settings.nights, '0', true],
    ['Jumlah Kamar', settings.rooms, '0', true],
    ['Makan di luar jadwal (Rp/org/hr)', settings.dailyExtraFood, '"Rp "#,##0', true],
    ['Mode Hitung Makan', settings.foodBudgetMode === 'auto' ? 'Otomatis (anti double-count)' : 'Buffer penuh', '@', true],
    ['Faktor Tarif Liburan (x)', settings.seasonMultiplier, '0.0"x"', true],
    ['Dana Darurat (%)', settings.emergencyPct / 100, '0%', true],
  ];

  dashSettings.forEach(([label, val, fmt, editable], idx) => {
    const r = 9 + idx;
    const row = wsDash.getRow(r);
    row.height = 25;
    const cLabel = row.getCell(1);
    cLabel.value = label;
    cLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? C.white : C.sand } };
    cLabel.font = { name: FONT_BODY, size: 10, color: { argb: C.ink } };
    cLabel.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const cVal = row.getCell(2);
    cVal.value = val;
    cVal.numFmt = fmt;
    cVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: editable ? C.inputBg : C.tealSoft } };
    cVal.font = { name: FONT_BODY, size: 10, bold: true, color: { argb: editable ? C.inputTx : C.tealDark } };
    cVal.alignment = { vertical: 'middle', horizontal: 'right' };
  });

  const guideLines = [
    '1. Semua angka di tab Budget sudah memakai rumus aktif Excel/Sheets — ubah jumlah orang/malam di kiri, angka langsung menyesuaikan.',
    '2. Upload file .xlsx ini ke Google Drive → klik kanan → Buka dengan Google Sheets untuk kolaborasi bareng teman.',
    '3. Tab Bank berisi kolom "Kota" (multi-kota Jakarta, Bandung, Surabaya, Jogja, Malang) + "URL Gambar" + link Google Maps.',
    `4. Untuk menampilkan foto langsung di Google Sheets, kolom Preview memakai rumus =IMAGE() sesuai locale (${formulaLocale === 'id' ? 'Indonesia ";"' : 'English ","'}).`,
    '5. Tab Config & Script berisi kode Google Apps Script v2 (support multi-kota & Hari 10+) tinggal copy-paste.',
    '6. Info Whoosh: Halim ↔ Padalarang ±30 mnt rel (+ KA Feeder ±18 mnt ke Stasiun Bandung). Tiba 25–30 mnt sebelum berangkat.',
    '7. Semua tarif hotel, tiket, dan Whoosh adalah estimasi referensi. Klik link Traveloka / KCIC / KAI sebelum booking.',
  ];
  guideLines.forEach((txt, idx) => {
    const r = 9 + idx * 2;
    wsDash.mergeCells(`D${r}:F${r + 1}`);
    const cell = wsDash.getCell(`D${r}`);
    cell.value = txt;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? C.white : C.sunSoft } };
    cell.font = { name: FONT_BODY, size: 9.5, color: { argb: C.ink } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
    wsDash.getRow(r).height = 22;
    wsDash.getRow(r + 1).height = 22;
  });

  fillCreamCanvas(wsDash, 25, 6);

  // =========================================================================
  // 2. BANK DESTINASI (with optional embedded thumbnails + =IMAGE() formula)
  // =========================================================================
  const wsBank = wb.addWorksheet('Bank', {
    properties: { tabColor: { argb: C.teal } },
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  wsBank.columns = [
    { header: 'ID', key: 'id', width: 15 },
    { header: 'Nama Tempat', key: 'name', width: 32 },
    { header: 'Kota', key: 'city', width: 13 },
    { header: 'Area', key: 'area', width: 19 },
    { header: 'Kategori', key: 'category', width: 12 },
    { header: 'Lat', key: 'lat', width: 10 },
    { header: 'Lng', key: 'lng', width: 10 },
    { header: 'Biaya / org', key: 'cost', width: 14 },
    { header: 'Durasi (mnt)', key: 'dur', width: 11 },
    { header: 'Jam Buka', key: 'open', width: 14 },
    { header: 'Aman Hujan', key: 'rain', width: 11 },
    { header: 'Akses Mobil', key: 'car', width: 18 },
    { header: 'Plan B', key: 'planB', width: 25 },
    { header: 'Hari', key: 'day', width: 11 },
    { header: 'Urutan', key: 'order', width: 8 },
    { header: 'URL Gambar', key: 'imgUrl', width: 28 },
    { header: 'Preview Foto', key: 'preview', width: 18 },
    { header: 'Google Maps', key: 'maps', width: 14 },
  ];
  styleBanner(
    wsBank,
    'R',
    'Bank Destinasi Pulau Jawa',
    'Multi-kota: Jakarta, Bandung (+ Stasiun Whoosh), Surabaya, Yogyakarta, Malang & Batu · plus destinasi custom kamu',
    C.teal
  );

  // Set header row manually at row 3
  const bankHeaders = wsBank.columns.map((c) => c.header as string);
  const bankHeaderRow = wsBank.getRow(3);
  bankHeaders.forEach((h, i) => {
    bankHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeader(bankHeaderRow, C.teal);

  const selectedIds = new Set(stops.map((s) => s.destinationId));
  const sortedDestinations = [...destinations].sort((a, b) => {
    const sa = stopMap.get(a.id);
    const sb = stopMap.get(b.id);
    if (sa && !sb) return -1;
    if (!sa && sb) return 1;
    if (sa && sb) return sa.day - sb.day || sa.order - sb.order;
    return a.city.localeCompare(b.city) || a.name.localeCompare(b.name);
  });

  // Pre-fetch images in parallel (capped for fast snappy export)
  const imageTargets = sortedDestinations.filter((d) => {
    if (imageScope === 'none') return false;
    if (imageScope === 'selected') return selectedIds.has(d.id);
    return true;
  });

  const fetchedImgs = new Map<string, { buffer: ArrayBuffer; extension: 'jpeg' | 'png' }>();
  if (imageTargets.length > 0) {
    onProgress?.(`Mengambil ${imageTargets.length} foto mini...`);
    const maxConcurrent = 6;
    for (let i = 0; i < imageTargets.length; i += maxConcurrent) {
      const batch = imageTargets.slice(i, i + maxConcurrent);
      await Promise.all(
        batch.map(async (d) => {
          const url = d.imageUrl || getCachedPhotoUrl(d.id);
          if (!url) return;
          const res = await fetchImageAsDataBuffer(url);
          if (res) fetchedImgs.set(d.id, res);
        })
      );
    }
  }

  sortedDestinations.forEach((d, idx) => {
    const rowIdx = 4 + idx;
    const row = wsBank.getRow(rowIdx);
    const sel = stopMap.get(d.id);
    const hasImgBytes = fetchedImgs.has(d.id);
    const cachedUrl = d.imageUrl || getCachedPhotoUrl(d.id) || '';
    row.height = hasImgBytes ? 62 : 28;

    const rowBg = sel ? dayFillColor(sel.day) : idx % 2 === 0 ? C.white : C.sand;
    const vals = [
      d.id,
      d.name,
      d.city,
      d.area,
      d.category,
      d.lat,
      d.lng,
      d.costPerPerson,
      d.durationMin,
      d.is24h ? '24 Jam' : `${d.openTime}–${d.closeTime}`,
      d.rainSafe ? 'Ya' : 'Tidak',
      CAR_ACCESS_LABEL[d.carAccess],
      d.planB,
      sel ? `Hari ${sel.day}` : 'Belum',
      sel ? sel.order : '',
      cachedUrl,
      '', // Preview slot
      'Buka Maps',
    ];
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cell.font = { name: FONT_BODY, size: 9.5, color: { argb: C.ink } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: cIdx === 7 || cIdx === 8 || cIdx === 14 ? 'right' : cIdx === 4 || cIdx === 10 || cIdx === 13 ? 'center' : 'left',
        wrapText: true,
      };
    });

    // Category badge styling
    const catStyle = categoryBadgeColor(d.category);
    const catCell = row.getCell(5);
    catCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: catStyle.bg } };
    catCell.font = { name: FONT_BODY, size: 9, bold: true, color: { argb: catStyle.fg } };

    // Cost format
    row.getCell(8).numFmt = '"Rp "#,##0';
    row.getCell(6).numFmt = '0.0000';
    row.getCell(7).numFmt = '0.0000';

    // Hyperlink Google Maps
    const mapCell = row.getCell(18);
    mapCell.value = { text: 'Buka Maps ↗', hyperlink: googleMapsSearchUrl(d.name, d.city) };
    mapCell.font = { name: FONT_BODY, size: 9.5, bold: true, color: { argb: C.teal }, underline: true };
    mapCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Image embedding or Google Sheets =IMAGE() note
    const imgCell = row.getCell(17);
    if (hasImgBytes) {
      const data = fetchedImgs.get(d.id)!;
      const imageId = wb.addImage({
        buffer: data.buffer,
        extension: data.extension,
      });
      wsBank.addImage(imageId, {
        tl: { col: 16.08, row: rowIdx - 0.92 },
        ext: { width: 102, height: 54 },
      });
      embeddedImageCount += 1;
      imgCell.value = '';
    } else if (cachedUrl) {
      imgCell.value = {
        formula: `IF(P${rowIdx}="","",IMAGE(P${rowIdx},4,58,98))`,
      };
      imgCell.font = { name: FONT_BODY, size: 8, italic: true, color: { argb: C.muted } };
      imgCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    } else {
      imgCell.value = '—';
      imgCell.font = { name: FONT_BODY, size: 9, color: { argb: C.muted } };
      imgCell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });

  // =========================================================================
  // 3. ITINERARY (Sunset Lagoon alternating day bands + Whoosh highlight!)
  // =========================================================================
  const wsItin = wb.addWorksheet('Itinerary', {
    properties: { tabColor: { argb: C.sun } },
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  wsItin.columns = [
    { header: 'Hari', width: 10 },
    { header: 'Tanggal', width: 14 },
    { header: 'Urut', width: 6 },
    { header: 'Tempat / Segmen Transit', width: 34 },
    { header: 'Kota', width: 15 },
    { header: 'Kategori', width: 12 },
    { header: 'Tiba', width: 10 },
    { header: 'Selesai', width: 10 },
    { header: 'Durasi (mnt)', width: 11 },
    { header: 'Jarak (km)', width: 10 },
    { header: 'Jalan (mnt)', width: 11 },
    { header: 'Spare (mnt)', width: 11 },
    { header: 'Biaya / org', width: 14 },
    { header: 'Status', width: 18 },
    { header: 'Plan B / Catatan Hujan', width: 28 },
    { header: 'Maps', width: 12 },
  ];
  styleBanner(
    wsItin,
    'P',
    'Itinerary Per Hari · Sunset Lagoon',
    `${settings.days} hari · ${settings.people} orang · Jam mulai ${settings.startTime} · Kondisi jalan ${settings.roadCondition} (${ROAD_SPEED_KMPH[settings.roadCondition]} km/jam) + spare ${settings.spareTimePct}%`,
    C.sun
  );
  const itinHead = wsItin.getRow(3);
  wsItin.columns.forEach((c, i) => {
    itinHead.getCell(i + 1).value = c.header as string;
  });
  styleTableHeader(itinHead, C.teal);

  let itinRowIdx = 4;
  days.forEach((day) => {
    const bandColor = dayFillColor(day.day);

    // Day divider header strip
    wsItin.mergeCells(`A${itinRowIdx}:P${itinRowIdx}`);
    const divCell = wsItin.getCell(`A${itinRowIdx}`);
    divCell.value = `HARI ${day.day}${day.dateLabel ? ' · ' + day.dateLabel : ''} — ${day.cityLabel}   |   Hotel: ${
      day.hotel ? day.hotel.name : 'Belum dipilih'
    }   |   Total jarak lokal: ±${day.totalKm.toFixed(1)} km`;
    divCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bandColor } };
    divCell.font = { name: FONT_TITLE, size: 11, bold: true, color: { argb: C.ink } };
    divCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsItin.getRow(itinRowIdx).height = 28;
    itinRowIdx++;

    // Transit legs (Whoosh / KAI / Travel) highlighted with Sun Soft
    day.transits.forEach((t) => {
      const r = wsItin.getRow(itinRowIdx++);
      r.height = 28;
      const vals = [
        `Hari ${day.day}`,
        day.dateLabel ?? '',
        '🚄',
        `TRANSIT: ${t.option.label} (${t.route.fromCity} → ${t.route.toCity})`,
        `${t.route.fromCity}-${t.route.toCity}`,
        'Transit',
        formatMinToTime(t.departMin),
        formatMinToTime(t.arriveMin),
        t.option.railOrDriveMin + t.option.doorToDoorBufferMin,
        t.route.distanceKm,
        t.option.railOrDriveMin,
        t.option.doorToDoorBufferMin,
        t.unitCost,
        'Antar-Kota',
        t.option.feederNote ?? '',
        'Booking ↗',
      ];
      vals.forEach((v, cIdx) => {
        const cell = r.getCell(cIdx + 1);
        cell.value = v;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.sunSoft } };
        cell.font = { name: FONT_BODY, size: 9.5, bold: cIdx === 3, color: { argb: C.ink } };
        cell.alignment = { vertical: 'middle', horizontal: cIdx >= 6 && cIdx <= 12 ? 'right' : 'left', wrapText: true };
      });
      r.getCell(13).numFmt = '"Rp "#,##0';
      r.getCell(16).value = { text: 'Booking ↗', hyperlink: t.option.bookingUrl };
      r.getCell(16).font = { name: FONT_BODY, size: 9.5, bold: true, color: { argb: C.coralDark }, underline: true };
    });

    if (day.stops.length === 0) {
      wsItin.mergeCells(`A${itinRowIdx}:P${itinRowIdx}`);
      const emptyCell = wsItin.getCell(`A${itinRowIdx}`);
      emptyCell.value = 'Belum ada destinasi dijadwalkan di hari ini.';
      emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.white } };
      emptyCell.font = { name: FONT_BODY, size: 9.5, italic: true, color: { argb: C.muted } };
      emptyCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      wsItin.getRow(itinRowIdx).height = 24;
      itinRowIdx++;
    } else {
      day.stops.forEach((s) => {
        const r = wsItin.getRow(itinRowIdx++);
        r.height = 30;
        const hasWarn = s.warnings.length > 0;
        const vals = [
          `Hari ${day.day}`,
          day.dateLabel ?? '',
          s.order,
          s.destination.name,
          s.destination.city,
          s.destination.category,
          formatMinToTime(s.arrivalMin),
          formatMinToTime(s.endMin),
          s.effectiveDurationMin,
          s.legKm,
          s.driveMin,
          s.spareMin,
          s.destination.costPerPerson,
          hasWarn ? s.warnings[0] : 'OK',
          s.customNote
            ? `${s.customNote} · ${s.destination.rainSafe ? 'Aman hujan' : 'Plan B: ' + s.destination.planB}`
            : s.destination.rainSafe
              ? 'Aman hujan'
              : `Plan B: ${s.destination.planB}`,
          'Maps ↗',
        ];
        vals.forEach((v, cIdx) => {
          const cell = r.getCell(cIdx + 1);
          cell.value = v;
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: s.order % 2 === 0 ? bandColor : C.white } };
          cell.font = { name: FONT_BODY, size: 9.5, bold: cIdx === 3, color: { argb: C.ink } };
          cell.alignment = {
            vertical: 'middle',
            horizontal: cIdx === 2 || (cIdx >= 6 && cIdx <= 12) ? 'right' : cIdx === 5 || cIdx === 13 || cIdx === 15 ? 'center' : 'left',
            wrapText: true,
          };
        });
        r.getCell(13).numFmt = '"Rp "#,##0';
        const statusCell = r.getCell(14);
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hasWarn ? C.warnBg : C.okBg } };
        statusCell.font = { name: FONT_BODY, size: 9, bold: true, color: { argb: hasWarn ? C.white : C.okTx } };

        r.getCell(16).value = {
          text: 'Maps ↗',
          hyperlink: googleMapsSearchUrl(s.destination.name, s.destination.city),
        };
        r.getCell(16).font = { name: FONT_BODY, size: 9.5, bold: true, color: { argb: C.teal }, underline: true };
      });

      // Return-to-hotel row
      if (day.returnArrivalMin !== null && day.hotel) {
        const rr = wsItin.getRow(itinRowIdx++);
        rr.height = 24;
        wsItin.mergeCells(`A${rr.number}:F${rr.number}`);
        rr.getCell(1).value = `↩ Kembali ke hotel: ${day.hotel.name}`;
        rr.getCell(1).font = { name: FONT_BODY, size: 9, italic: true, color: { argb: C.muted } };
        rr.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };
        rr.getCell(7).value = formatMinToTime(day.returnArrivalMin);
        rr.getCell(7).alignment = { vertical: 'middle', horizontal: 'right' };
        rr.getCell(10).value = day.returnToHotelKm;
        rr.getCell(10).alignment = { vertical: 'middle', horizontal: 'right' };
        rr.getCell(11).value = day.returnToHotelMin;
        rr.getCell(11).alignment = { vertical: 'middle', horizontal: 'right' };
        for (let c = 1; c <= 16; c++) {
          rr.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.cream } };
        }
      }
    }

    wsItin.getRow(itinRowIdx++).height = 8;
  });

  // =========================================================================
  // 4. RUTE & LINK GOOGLE MAPS (auto-split > 9 titik!)
  // =========================================================================
  const wsRute = wb.addWorksheet('Rute', {
    properties: { tabColor: { argb: C.tealDark } },
    views: [{ showGridLines: false }],
  });
  wsRute.columns = [
    { header: 'Hari', width: 10 },
    { header: 'Kota / Area', width: 18 },
    { header: 'Urutan Tempat', width: 48 },
    { header: 'Jml Titik', width: 10 },
    { header: 'Est. Total km', width: 12 },
    { header: 'Selesai di Hotel', width: 14 },
    { header: 'Rute Bagian 1', width: 16 },
    { header: 'Rute Bagian 2', width: 16 },
    { header: 'Rute Bagian 3', width: 16 },
    { header: 'Menit Google*', width: 13 },
    { header: 'Km Google*', width: 12 },
    { header: 'Status*', width: 14 },
  ];
  styleBanner(
    wsRute,
    'L',
    'Rute Harian & Link Google Maps',
    'Hari panjang (>9 titik) otomatis dipecah ke Bagian 1–3. Kolom bertanda (*) otomatis terisi bila Apps Script dijalankan di Google Sheets.',
    C.tealDark
  );
  const ruteHead = wsRute.getRow(3);
  wsRute.columns.forEach((c, i) => (ruteHead.getCell(i + 1).value = c.header as string));
  styleTableHeader(ruteHead, C.teal);

  days.forEach((day, idx) => {
    const r = wsRute.getRow(4 + idx);
    r.height = 36;
    const chunks = googleMapsDayRouteChunks(day);
    const bg = dayFillColor(day.day);
    const names = day.stops.map((s) => s.destination.name).join(' → ') || 'Belum ada tempat';
    const baseVals = [
      `Hari ${day.day}`,
      day.cityLabel,
      names,
      day.stops.length,
      day.totalKm,
      day.returnArrivalMin !== null ? formatMinToTime(day.returnArrivalMin) : '—',
      '',
      '',
      '',
      '',
      '',
      '',
    ];
    baseVals.forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = { name: FONT_BODY, size: 9.5, color: { argb: C.ink }, bold: cIdx === 0 };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 3 || cIdx === 4 || cIdx === 5 ? 'center' : 'left', wrapText: true };
    });
    chunks.slice(0, 3).forEach((chunk, k) => {
      const cell = r.getCell(7 + k);
      cell.value = { text: `${chunk.label} ↗`, hyperlink: chunk.url };
      cell.font = { name: FONT_BODY, size: 9.5, bold: true, color: { argb: C.tealDark }, underline: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
  });

  // =========================================================================
  // 5. BUDGET & PERBANDINGAN (live Excel formulas + visual bars!)
  // =========================================================================
  const wsBud = wb.addWorksheet('Budget', {
    properties: { tabColor: { argb: C.ink } },
    views: [{ showGridLines: false }],
  });
  wsBud.columns = [
    { header: 'Komponen Biaya', width: 32 },
    { header: 'Estimasi Kamu (Rp)', width: 20 },
    { header: 'Skenario Hemat (Rp)', width: 20 },
    { header: 'Mewah / Peak (Rp)', width: 20 },
    { header: 'Porsi (%)', width: 12 },
    { header: 'Grafik Porsi', width: 26 },
    { header: 'Keterangan', width: 36 },
  ];
  styleBanner(
    wsBud,
    'G',
    'Estimasi Budget & Split Bill',
    `${settings.people} orang · ${settings.days} hari · ${settings.nights} malam · ${settings.rooms} kamar · Dana darurat ${settings.emergencyPct}%`,
    C.ink
  );
  const budHead = wsBud.getRow(3);
  wsBud.columns.forEach((c, i) => (budHead.getCell(i + 1).value = c.header as string));
  styleTableHeader(budHead, C.teal);

  const budRowsData = budget.rows;
  let bRow = 4;
  const firstCompRow = bRow;
  budRowsData.forEach((item, idx) => {
    const r = wsBud.getRow(bRow);
    r.height = 29;
    const bg = idx % 2 === 0 ? C.white : C.sand;
    r.getCell(1).value = item.label;
    r.getCell(2).value = Math.round(item.estimate);
    r.getCell(3).value = Math.round(item.low);
    r.getCell(4).value = Math.round(item.high);
    r.getCell(5).value = {
      formula: `IFERROR(B${bRow}/$B$10,0)`,
      result: budget.total > 0 ? item.estimate / budget.total : 0,
    };
    const barBlocks = budget.total > 0 ? Math.max(1, Math.round((item.estimate / budget.total) * 18)) : 0;
    r.getCell(6).value = {
      formula: `REPT("█",ROUND(E${bRow}*18,0))`,
      result: '█'.repeat(barBlocks),
    };
    r.getCell(7).value = item.detail;

    for (let c = 1; c <= 7; c++) {
      const cell = r.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = {
        name: FONT_BODY,
        size: c === 6 ? 10 : 10,
        bold: c === 1 || c === 2,
        color: { argb: c === 6 ? C.teal : c === 7 ? C.muted : C.ink },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c >= 2 && c <= 5 ? 'right' : 'left',
        indent: c === 1 || c === 7 ? 1 : 0,
      };
    }
    [2, 3, 4].forEach((c) => (r.getCell(c).numFmt = '"Rp "#,##0'));
    r.getCell(5).numFmt = '0.0%';
    bRow++;
  });
  const lastCompRow = bRow - 1;

  // Pad to row 9 so row 10 is ALWAYS TOTAL (referenced by Dashboard A5/B5!)
  while (bRow < 9) {
    const emptyR = wsBud.getRow(bRow++);
    emptyR.height = 10;
  }

  // Row 9 = Dana darurat
  const emgR = wsBud.getRow(9);
  emgR.height = 28;
  emgR.getCell(1).value = `Dana darurat (${settings.emergencyPct}%)`;
  emgR.getCell(2).value = { formula: `SUM(B${firstCompRow}:B${lastCompRow})*Dashboard!B22`, result: Math.round(budget.emergencyAmount) };
  emgR.getCell(3).value = { formula: `SUM(C${firstCompRow}:C${lastCompRow})*Dashboard!B22`, result: Math.round(budget.totalLow - budget.totalLow / (1 + settings.emergencyPct / 100)) };
  emgR.getCell(4).value = { formula: `SUM(D${firstCompRow}:D${lastCompRow})*Dashboard!B22`, result: Math.round(budget.totalHigh - budget.totalHigh / (1 + settings.emergencyPct / 100)) };
  emgR.getCell(5).value = { formula: 'IFERROR(B9/$B$10,0)', result: budget.total > 0 ? budget.emergencyAmount / budget.total : 0 };
  emgR.getCell(6).value = { formula: 'REPT("█",ROUND(E9*18,0))', result: '█'.repeat(Math.max(1, Math.round((budget.emergencyAmount / Math.max(1, budget.total)) * 18))) };
  emgR.getCell(7).value = 'Cadangan tak terduga (ubah % di Dashboard)';
  for (let c = 1; c <= 7; c++) {
    const cell = emgR.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.sunSoft } };
    cell.font = { name: FONT_BODY, size: 10, bold: c === 1 || c === 2, color: { argb: c === 6 ? C.sun : C.ink } };
    cell.alignment = { vertical: 'middle', horizontal: c >= 2 && c <= 5 ? 'right' : 'left', indent: c === 1 || c === 7 ? 1 : 0 };
  }
  [2, 3, 4].forEach((c) => (emgR.getCell(c).numFmt = '"Rp "#,##0'));
  emgR.getCell(5).numFmt = '0.0%';

  // Row 10 = TOTAL
  const totR = wsBud.getRow(10);
  totR.height = 36;
  totR.getCell(1).value = 'TOTAL ESTIMASI';
  totR.getCell(2).value = { formula: `SUM(B${firstCompRow}:B${lastCompRow})+B9`, result: Math.round(budget.total) };
  totR.getCell(3).value = { formula: `SUM(C${firstCompRow}:C${lastCompRow})+C9`, result: Math.round(budget.totalLow) };
  totR.getCell(4).value = { formula: `SUM(D${firstCompRow}:D${lastCompRow})+D9`, result: Math.round(budget.totalHigh) };
  totR.getCell(5).value = 1;
  totR.getCell(6).value = 'Total seluruh rombongan';
  totR.getCell(7).value = 'Sudah termasuk dana darurat';
  for (let c = 1; c <= 7; c++) {
    const cell = totR.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.coralSoft } };
    cell.font = { name: FONT_TITLE, size: 12, bold: true, color: { argb: C.coralDark } };
    cell.alignment = { vertical: 'middle', horizontal: c >= 2 && c <= 5 ? 'right' : 'left', indent: c === 1 || c === 7 ? 1 : 0 };
  }
  [2, 3, 4].forEach((c) => (totR.getCell(c).numFmt = '"Rp "#,##0'));
  totR.getCell(5).numFmt = '0%';

  // Row 11 = PER ORANG
  const ppR = wsBud.getRow(11);
  ppR.height = 32;
  ppR.getCell(1).value = 'PATUNGAN PER ORANG';
  ppR.getCell(2).value = { formula: 'IFERROR(B10/Dashboard!B12,0)', result: Math.round(budget.perPerson) };
  ppR.getCell(3).value = { formula: 'IFERROR(C10/Dashboard!B12,0)', result: Math.round(budget.perPersonLow) };
  ppR.getCell(4).value = { formula: 'IFERROR(D10/Dashboard!B12,0)', result: Math.round(budget.perPersonHigh) };
  ppR.getCell(5).value = '';
  ppR.getCell(6).value = '';
  ppR.getCell(7).value = `Dibagi rata ${settings.people} orang`;
  for (let c = 1; c <= 7; c++) {
    const cell = ppR.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.tealSoft } };
    cell.font = { name: FONT_TITLE, size: 11, bold: true, color: { argb: C.tealDark } };
    cell.alignment = { vertical: 'middle', horizontal: c >= 2 && c <= 4 ? 'right' : 'left', indent: c === 1 || c === 7 ? 1 : 0 };
  }
  [2, 3, 4].forEach((c) => (ppR.getCell(c).numFmt = '"Rp "#,##0'));

  // Local transport comparison table
  wsBud.mergeCells('A13:E13');
  wsBud.getCell('A13').value = `Perbandingan Transport Lokal (otomatis hitung armada untuk ${settings.people} orang)`;
  styleTableHeader(wsBud.getRow(13), C.teal);
  budget.localTransportComparisons.forEach((comp, idx) => {
    const rr = wsBud.getRow(14 + idx);
    rr.height = 25;
    const isAct = comp.mode.id === settings.localTransportId;
    rr.getCell(1).value = comp.mode.name + (isAct ? '  ★ (dipilih)' : '');
    rr.getCell(2).value = Math.round(comp.cost);
    rr.getCell(2).numFmt = '"Rp "#,##0';
    rr.getCell(3).value = `${comp.units} unit (kap. ${comp.mode.capacity})`;
    rr.getCell(4).value = `${comp.usedDays} hari aktif`;
    rr.getCell(5).value = Math.round(comp.cost / Math.max(1, settings.people));
    rr.getCell(5).numFmt = '"Rp "#,##0"/org"';
    for (let c = 1; c <= 5; c++) {
      rr.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isAct ? C.tealSoft : C.white } };
      rr.getCell(c).font = { name: FONT_BODY, size: 9.5, bold: isAct, color: { argb: C.ink } };
      rr.getCell(c).alignment = { vertical: 'middle', horizontal: c === 2 || c === 5 ? 'right' : 'left', indent: c === 1 ? 1 : 0 };
    }
  });

  // =========================================================================
  // 6. PENGINAPAN (Bintang 3–5 + Link Traveloka & Maps)
  // =========================================================================
  const wsHot = wb.addWorksheet('Penginapan', {
    properties: { tabColor: { argb: C.coralDark } },
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  wsHot.columns = [
    { header: 'Hotel', width: 34 },
    { header: 'Kota', width: 14 },
    { header: 'Area', width: 20 },
    { header: 'Bintang', width: 10 },
    { header: 'Tarif Weekday', width: 16 },
    { header: 'Est. Musim Ini', width: 16 },
    { header: 'Catatan & Akses Stasiun', width: 36 },
    { header: 'Parkir', width: 22 },
    { header: 'Maps', width: 12 },
    { header: 'Traveloka', width: 13 },
  ];
  styleBanner(
    wsHot,
    'J',
    'Daftar Hotel & Penginapan (Bintang 3–5)',
    `Multi-kota Pulau Jawa · Tarif estimasi per kamar per malam (faktor liburan ${settings.seasonMultiplier.toFixed(1)}×)`,
    C.coralDark
  );
  const hotHead = wsHot.getRow(3);
  wsHot.columns.forEach((c, i) => (hotHead.getCell(i + 1).value = c.header as string));
  styleTableHeader(hotHead, C.teal);

  const selectedHotelIds = new Set([
    settings.defaultHotelId,
    ...Object.values(settings.selectedHotelIdsByCity),
  ]);
  hotels.forEach((h, idx) => {
    const r = wsHot.getRow(4 + idx);
    r.height = 30;
    const isSel = selectedHotelIds.has(h.id);
    const bg = isSel ? C.tealSoft : idx % 2 === 0 ? C.white : C.sand;
    r.getCell(1).value = (isSel ? '★ ' : '') + h.name;
    r.getCell(2).value = h.city;
    r.getCell(3).value = h.area;
    r.getCell(4).value = '★'.repeat(h.stars);
    r.getCell(5).value = h.basePrice;
    r.getCell(6).value = { formula: `E${4 + idx}*Dashboard!B21`, result: Math.round(h.basePrice * settings.seasonMultiplier) };
    r.getCell(7).value = h.transitNote ? `${h.note} (${h.transitNote})` : h.note;
    r.getCell(8).value = h.parkingNote;
    r.getCell(9).value = { text: 'Maps ↗', hyperlink: googleMapsSearchUrl(h.name, h.city) };
    r.getCell(10).value = {
      text: 'Traveloka ↗',
      hyperlink: travelokaHotelUrl(h, settings.startDate, settings.nights, settings.rooms, settings.people),
    };

    for (let c = 1; c <= 10; c++) {
      const cell = r.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = {
        name: FONT_BODY,
        size: 9.5,
        bold: isSel && c === 1,
        color: { argb: c === 4 ? 'FFC47D00' : c === 9 ? C.teal : c === 10 ? C.coralDark : C.ink },
        underline: c === 9 || c === 10,
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 4 || c === 9 || c === 10 ? 'center' : c === 5 || c === 6 ? 'right' : 'left',
        wrapText: true,
      };
    }
    r.getCell(5).numFmt = '"Rp "#,##0';
    r.getCell(6).numFmt = '"Rp "#,##0';
  });

  // =========================================================================
  // 7. TRANSPORT & WHOOSH
  // =========================================================================
  const wsTr = wb.addWorksheet('Transport & Whoosh', {
    properties: { tabColor: { argb: 'FFD97B1E' } },
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  wsTr.columns = [
    { header: 'Rute Koridor', width: 24 },
    { header: 'Moda / Kelas', width: 28 },
    { header: 'Operator', width: 18 },
    { header: 'Est. Tarif', width: 16 },
    { header: 'Satuan', width: 14 },
    { header: 'Waktu Rel/Jalan', width: 14 },
    { header: 'Total Door-to-Door', width: 15 },
    { header: 'Stasiun / Feeder Tip', width: 42 },
    { header: 'Booking Resmi', width: 16 },
  ];
  styleBanner(
    wsTr,
    'I',
    'Koridor Antar-Kota & Panduan Whoosh',
    WHOOSH_INFO.route + ' · ' + WHOOSH_INFO.durationRel,
    'FFD97B1E'
  );
  const trHead = wsTr.getRow(3);
  wsTr.columns.forEach((c, i) => (trHead.getCell(i + 1).value = c.header as string));
  styleTableHeader(trHead, C.teal);

  let trRow = 4;
  INTERCITY_ROUTES.forEach((route) => {
    route.options.forEach((opt) => {
      const r = wsTr.getRow(trRow++);
      r.height = 34;
      const isWhoosh = opt.id.startsWith('whoosh');
      const bg = isWhoosh ? C.sunSoft : trRow % 2 === 0 ? C.white : C.sand;
      const isVeh = Boolean(opt.pricePerVehicle && opt.pricePerVehicle > 0);
      r.getCell(1).value = route.title;
      r.getCell(2).value = (opt.recommended ? '★ ' : '') + opt.label;
      r.getCell(3).value = opt.provider;
      r.getCell(4).value = isVeh ? opt.pricePerVehicle : opt.pricePerPerson;
      r.getCell(5).value = isVeh ? 'Per mobil (1x)' : 'Per orang (1x)';
      r.getCell(6).value = `${opt.railOrDriveMin} mnt`;
      r.getCell(7).value = `${opt.railOrDriveMin + opt.doorToDoorBufferMin} mnt`;
      r.getCell(8).value = opt.feederNote ?? '';
      r.getCell(9).value = { text: 'Cek & Pesan ↗', hyperlink: opt.bookingUrl };
      for (let c = 1; c <= 9; c++) {
        const cell = r.getCell(c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = {
          name: FONT_BODY,
          size: 9.5,
          bold: isWhoosh && c === 2,
          color: { argb: c === 9 ? C.coralDark : C.ink },
          underline: c === 9,
        };
        cell.alignment = { vertical: 'middle', horizontal: c === 4 ? 'right' : c === 5 || c === 6 || c === 7 || c === 9 ? 'center' : 'left', wrapText: true };
      }
      r.getCell(4).numFmt = '"Rp "#,##0';
    });
  });

  // =========================================================================
  // 8. CONFIG & APPS SCRIPT V2
  // =========================================================================
  const wsCfg = wb.addWorksheet('Config & Script', {
    properties: { tabColor: { argb: C.muted } },
    views: [{ showGridLines: false }],
  });
  wsCfg.columns = [
    { width: 18 },
    { width: 16 },
    { width: 18 },
    { width: 16 },
    { width: 14 },
    { width: 78 },
  ];
  styleBanner(
    wsCfg,
    'F',
    'Config Dropdown & Google Apps Script v2',
    'Semua lookup referensi + kode Apps Script terbaru (fix multi-kota & Hari 10+) siap copy-paste ke Google Sheets',
    C.muted
  );

  const cfgHead = wsCfg.getRow(3);
  ['Kategori', 'Hari', 'Kota', 'Kondisi Jalan', 'Km/jam', 'Rumus Helper Google Sheets / Script v2'].forEach((h, i) => {
    cfgHead.getCell(i + 1).value = h;
  });
  styleTableHeader(cfgHead, C.ink);

  CATEGORY_LIST.forEach((cat, i) => {
    wsCfg.getCell(4 + i, 1).value = cat;
  });
  wsCfg.getCell(4, 2).value = 'Belum';
  for (let d = 1; d <= Math.max(settings.days, 10); d++) {
    wsCfg.getCell(4 + d, 2).value = `Hari ${d}`;
  }
  uniqueCities.forEach((city, i) => {
    wsCfg.getCell(4 + i, 3).value = city;
  });
  const roadPairs: [string, number][] = [
    ['Lancar', 30],
    ['Normal', 22],
    ['Padat', 14],
  ];
  roadPairs.forEach(([label, speed], i) => {
    wsCfg.getCell(4 + i, 4).value = label;
    wsCfg.getCell(4 + i, 5).value = speed;
  });

  // Google Sheets formula fix guide (respects chosen locale separator)
  const helperNotes = [
    `Rumus Hari ke- (AMAN sampai Hari 10+!): =IF(A4=""${sep}""${sep}VALUE(MID(A4${sep}6${sep}10)))`,
    `Rumus Preview Gambar Google Sheets: =IF(P4=""${sep}""${sep}IMAGE(P4${sep}4${sep}58${sep}98))`,
    `Rumus Link Maps Multi-Kota: =HYPERLINK("https://www.google.com/maps/search/?api=1&query="&ENCODEURL(B4&", "&C4)${sep}"Buka Maps")`,
    '',
    '--- COPY KODE GOOGLE APPS SCRIPT DI BAWAH KE: Extensions > Apps Script ---',
  ];
  helperNotes.forEach((line, i) => {
    const cell = wsCfg.getCell(4 + i, 6);
    cell.value = line;
    cell.font = { name: FONT_BODY, size: 9.5, bold: i >= 4, color: { argb: i === 4 ? C.coralDark : C.ink } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i < 3 ? C.tealSoft : C.cream } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    wsCfg.getRow(4 + i).height = 24;
  });

  // Full script block (single clean cell for easy copy!)
  wsCfg.mergeCells('F9:F26');
  const scriptCell = wsCfg.getCell('F9');
  scriptCell.value = GOOGLE_APPS_SCRIPT_V2;
  scriptCell.font = { name: 'Consolas', size: 8.5, color: { argb: C.ink } };
  scriptCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.white } };
  scriptCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: false };
  scriptCell.border = {
    top: { style: 'thin', color: { argb: C.lineMed } },
    left: { style: 'thin', color: { argb: C.lineMed } },
    right: { style: 'thin', color: { argb: C.lineMed } },
    bottom: { style: 'thin', color: { argb: C.lineMed } },
  };

  onProgress?.('Merender file .xlsx...');
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `${slugifyFilename(settings.tripTitle)}-jalanin.xlsx`;
  downloadBlob(blob, filename);
  return { filename, embeddedImageCount };
}
