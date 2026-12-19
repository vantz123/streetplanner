import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  CloudRain,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Link2,
  MapPin,
  Printer,
  RotateCcw,
  Share2,
  Sparkles,
  Sun,
  TrainFront,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  BudgetSummary,
  Destination,
  FormulaLocale,
  Hotel,
  PlannedDay,
  TripSettings,
  TripStopSelection,
} from '../types';
import {
  CAR_ACCESS_LABEL,
  CATEGORY_META,
  copyToClipboard,
  downloadBlob,
  formatMinToTime,
  getDayStyle,
  rp,
  slugifyFilename,
} from '../lib/utils';
import {
  googleMapsDayEmbedUrl,
  googleMapsDayRouteChunks,
  googleMapsSearchUrl,
} from '../lib/links';
import { buildSpreadsheetCopyTSV, exportSunsetLagoonXlsx } from '../lib/exportXlsx';
import { DailyWeather } from '../lib/weather';
import { fetchOsrmDayDistanceKm } from '../lib/planner';

interface ItineraryBudgetTabProps {
  settings: TripSettings;
  days: PlannedDay[];
  budget: BudgetSummary;
  stops: TripStopSelection[];
  destinations: Destination[];
  hotels: Hotel[];
  weatherByDate: Record<string, DailyWeather>;
  onMoveStop: (day: number, destinationId: string, dir: -1 | 1) => void;
  onSetStopDay: (destinationId: string, day: number) => void;
  onUpdateStopDetails: (
    destinationId: string,
    patch: { customDurationMin?: number; customStartTime?: string; customNote?: string }
  ) => void;
  onSwapWithPlanB: (destinationId: string, planBDestId: string) => void;
  onOptimizeDay: (day: number) => void;
  onResetSchedule: () => void;
  onUpdateSettings: (patch: Partial<TripSettings>) => void;
  onCopyShareLink: () => Promise<boolean>;
  onExportJson: () => string;
  onImportJson: (raw: string) => boolean;
}

export function ItineraryBudgetTab({
  settings,
  days,
  budget,
  stops,
  destinations,
  hotels,
  weatherByDate,
  onMoveStop,
  onSetStopDay,
  onUpdateStopDetails,
  onSwapWithPlanB,
  onOptimizeDay,
  onResetSchedule,
  onUpdateSettings,
  onCopyShareLink,
  onExportJson,
  onImportJson,
}: ItineraryBudgetTabProps) {
  const [embedDay, setEmbedDay] = useState<number | null>(null);
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [osrmStats, setOsrmStats] = useState<Record<number, { km: number; minutes: number } | 'loading' | 'err'>>({});
  const [imageScope, setImageScope] = useState<'none' | 'selected' | 'all'>('selected');
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  const [splitPeople, setSplitPeople] = useState<number>(settings.people);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const handleExportXlsx = async () => {
    setExporting(true);
    setExportMsg('Menyiapkan file Excel...');
    try {
      const res = await exportSunsetLagoonXlsx({
        settings,
        days,
        budget,
        stops,
        destinations,
        hotels,
        imageScope,
        formulaLocale: settings.formulaLocale,
        onProgress: setExportMsg,
      });
      showToast(
        `Berhasil unduh ${res.filename}${
          res.embeddedImageCount > 0 ? ` (${res.embeddedImageCount} foto tertanam)` : ''
        }!`
      );
    } catch (err) {
      console.error(err);
      showToast('Gagal membuat file .xlsx. Coba lagi atau ubah opsi gambar ke "Tanpa foto".');
    } finally {
      setExporting(false);
      setExportMsg('');
    }
  };

  const handleCopyTSV = async () => {
    const tsv = buildSpreadsheetCopyTSV(settings, days, budget);
    const ok = await copyToClipboard(tsv);
    showToast(ok ? 'Data tersalin! Tinggal Ctrl+V di sel A1 Google Sheets.' : 'Gagal menyalin otomatis.');
  };

  const handleCopyWhatsApp = async () => {
    const lines = [
      `*${settings.tripTitle}*`,
      `${settings.days} hari · ${settings.nights} malam · ${settings.people} orang`,
      '',
      ...days.flatMap((d) => [
        `*Hari ${d.day}${d.dateLabel ? ` (${d.dateLabel})` : ''}* — ${d.cityLabel}`,
        ...d.transits.map(
          (t) => `• ${formatMinToTime(t.departMin)} ${t.option.label} (${t.route.fromCity} → ${t.route.toCity})`
        ),
        ...(d.stops.length
          ? d.stops.map(
              (s) => `• ${formatMinToTime(s.arrivalMin)}–${formatMinToTime(s.endMin)} ${s.destination.name}`
            )
          : ['• (belum ada tempat)']),
        '',
      ]),
      '*Estimasi Budget*',
      ...budget.rows.map((r) => `• ${r.label}: ${rp(r.estimate)}`),
      `• Dana darurat (${settings.emergencyPct}%): ${rp(budget.emergencyAmount)}`,
      `*Total: ${rp(budget.total)}*`,
      `*Patungan (${Math.max(1, splitPeople)} org): ${rp(budget.total / Math.max(1, splitPeople))} / orang*`,
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    showToast(ok ? 'Ringkasan WhatsApp tersalin!' : 'Gagal menyalin.');
  };

  const handleCheckOsrm = async (day: PlannedDay) => {
    const pts: { lat: number; lng: number }[] = [];
    if (day.hotel && day.stops[0]?.destination.city === day.hotel.city) {
      pts.push({ lat: day.hotel.lat, lng: day.hotel.lng });
    }
    day.stops.forEach((s) => pts.push({ lat: s.destination.lat, lng: s.destination.lng }));
    if (day.hotel && day.stops[day.stops.length - 1]?.destination.city === day.hotel.city) {
      pts.push({ lat: day.hotel.lat, lng: day.hotel.lng });
    }
    if (pts.length < 2) return;
    setOsrmStats((prev) => ({ ...prev, [day.day]: 'loading' }));
    const res = await fetchOsrmDayDistanceKm(pts);
    setOsrmStats((prev) => ({ ...prev, [day.day]: res ?? 'err' }));
  };

  const handleJsonDownload = () => {
    const raw = onExportJson();
    const blob = new Blob([raw], { type: 'application/json' });
    downloadBlob(blob, `${slugifyFilename(settings.tripTitle)}-backup.json`);
    showToast('Backup JSON berhasil diunduh.');
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportJson(String(reader.result ?? ''));
      showToast(ok ? 'Backup JSON berhasil dipulihkan!' : 'File JSON tidak valid.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="no-print fixed right-4 bottom-5 z-[1100] inline-flex items-center gap-2 rounded-2xl bg-[var(--color-ink)] px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          <Check className="h-4 w-4 text-[var(--color-sun)]" />
          {toast}
        </div>
      )}

      {/* EXPORT STUDIO (HERO CARD!) */}
      <section className="no-print rounded-3xl border border-[#9DD8D6] bg-gradient-to-br from-[var(--color-teal-soft)]/70 via-white to-[var(--color-sun-soft)]/50 p-5 md:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-teal)] px-3 py-0.5 text-[11px] font-bold text-white">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export Spreadsheet Sunset Lagoon
            </span>
            <h2 className="mt-2 font-display text-2xl font-bold text-[var(--color-ink)]">
              Unduh `.xlsx` cantik 8-tab (siap Excel & Google Sheets)
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--color-muted)]">
              Sudah lengkap warna selang-seling tanpa gridlines, rumus aktif, grafik bar porsi budget, link rute Google Maps (auto-split &gt;9 titik), tab Transport & Whoosh, plus kode Google Apps Script v2.
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <select
              value={imageScope}
              onChange={(e) => setImageScope(e.target.value as 'none' | 'selected' | 'all')}
              className="rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
              aria-label="Opsi gambar di Excel"
            >
              <option value="selected">Foto: spot terpilih (cepat)</option>
              <option value="all">Foto: semua destinasi</option>
              <option value="none">Tanpa embed foto (instan)</option>
            </select>
            <select
              value={settings.formulaLocale}
              onChange={(e) =>
                onUpdateSettings({ formulaLocale: e.target.value as FormulaLocale })
              }
              className="rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
              aria-label="Locale rumus Google Sheets"
            >
              <option value="id">Sheets Indonesia (;)</option>
              <option value="en">Sheets English (,)</option>
            </select>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportXlsx}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--color-coral)] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[var(--color-coral-dark)] disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              {exporting ? exportMsg || 'Memproses...' : 'Download .xlsx'}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--color-line)]/80 pt-3">
          <button
            type="button"
            onClick={handleCopyTSV}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-sand)]"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--color-teal)]" /> Copy cepat ke Sheets (TSV)
          </button>
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-sand)]"
          >
            <Share2 className="h-3.5 w-3.5 text-[#1C9E55]" /> Copy ringkasan WhatsApp
          </button>
          <button
            type="button"
            onClick={async () => {
              const ok = await onCopyShareLink();
              showToast(ok ? 'Link share tersalin! Kirim ke teman biar bisa buka rencana ini.' : 'Gagal menyalin link.');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-sand)]"
          >
            <Link2 className="h-3.5 w-3.5 text-[var(--color-teal)]" /> Salin Link Share
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-sand)]"
          >
            <Printer className="h-3.5 w-3.5 text-[var(--color-ink)]" /> Cetak / PDF
          </button>
          <button
            type="button"
            onClick={handleJsonDownload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-sand)]"
          >
            <FileJson className="h-3.5 w-3.5 text-[var(--color-muted)]" /> Backup JSON
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-sand)]"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--color-muted)]" /> Restore JSON
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handleJsonUpload} />
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Kosongkan semua jadwal? Setelan & tempat custom tetap tersimpan.')) {
                onResetSchedule();
                showToast('Jadwal berhasil dikosongkan.');
              }
            }}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--color-coral-dark)] hover:bg-[var(--color-coral-soft)]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset jadwal
          </button>
        </div>
      </section>

      {/* Main Split Layout: Timeline (Left) + Budget Card (Right on wide) */}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        {/* DAY-BY-DAY TIMELINE */}
        <div className="space-y-4">
          {days.map((day) => {
            const style = getDayStyle(day.day);
            const routeChunks = googleMapsDayRouteChunks(day);
            const weather = day.dateIso ? weatherByDate[day.dateIso] : undefined;
            const osrm = osrmStats[day.day];
            const isEmbed = embedDay === day.day;
            const embedUrl = isEmbed ? googleMapsDayEmbedUrl(day) : null;

            return (
              <section
                key={day.day}
                className="print-break-inside-avoid print-shadow-none rounded-3xl border p-4 md:p-5"
                style={{ background: style.bg, borderColor: style.border }}
              >
                {/* Day Header */}
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full px-3 py-0.5 font-display text-sm font-bold text-white"
                        style={{ background: style.badge }}
                      >
                        Hari {day.day}
                      </span>
                      {day.dateLabel && (
                        <span className="text-xs font-semibold text-[var(--color-ink)]">
                          {day.dateLabel}
                        </span>
                      )}
                      <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink)]">
                        {day.cityLabel}
                      </span>
                      {weather && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            weather.isRainy
                              ? 'bg-[#1D4ED8] text-white'
                              : 'bg-white/85 text-[var(--color-ink)]'
                          }`}
                        >
                          {weather.isRainy ? (
                            <CloudRain className="h-3 w-3" />
                          ) : (
                            <Sun className="h-3 w-3 text-[var(--color-sun)]" />
                          )}
                          {weather.label} {weather.tempMin}–{weather.tempMax}°C ({weather.rainProb}%)
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--color-ink)]/75">
                      Hotel: <strong>{day.hotel ? day.hotel.name : 'Belum dipilih'}</strong>
                      {day.stops.length > 0 && ` · ±${day.totalKm.toFixed(1)} km lokal`}
                      {osrm && osrm !== 'loading' && osrm !== 'err' && (
                        <span className="ml-1 font-semibold text-[var(--color-teal-dark)]">
                          (OSRM asli: {osrm.km} km / ±{osrm.minutes} mnt)
                        </span>
                      )}
                    </p>
                  </div>

                  {day.stops.length >= 2 && (
                    <div className="no-print flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onOptimizeDay(day.day);
                          showToast(`Rute Hari ${day.day} dirapikan berurutan terdekat!`);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--color-ink)] hover:bg-[var(--color-cream)]"
                      >
                        <Wand2 className="h-3.5 w-3.5 text-[var(--color-teal)]" /> Rapikan urutan
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCheckOsrm(day)}
                        className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--color-ink)] hover:bg-[var(--color-cream)]"
                        title="Cek jarak jalan asli via OpenStreetMap OSRM"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--color-sun)]" />
                        {osrm === 'loading' ? 'Menghitung...' : osrm === 'err' ? 'Gagal OSRM' : 'Cek km asli'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Day-level warnings */}
                {day.warnings.map((w) => (
                  <div
                    key={w}
                    className="mb-2.5 flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-xs font-medium text-[var(--color-coral-dark)]"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {w}
                  </div>
                ))}

                {/* Intercity transit legs on this day (e.g. Whoosh) */}
                {day.transits.map((t) => (
                  <div
                    key={t.leg.id}
                    className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F2CE84] bg-white/90 px-3.5 py-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="rounded-xl bg-[var(--color-sun-soft)] p-2 text-[#9A5B00]">
                        <TrainFront className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold tabular-nums text-[#9A5B00]">
                            {formatMinToTime(t.departMin)}–{formatMinToTime(t.arriveMin)}
                          </span>
                          <strong className="font-display text-sm text-[var(--color-ink)]">
                            {t.option.label}
                          </strong>
                        </div>
                        <p className="text-[11.5px] text-[var(--color-muted)]">
                          {t.route.fromCity} → {t.route.toCity} · {rp(t.totalCost)} total ·{' '}
                          {t.option.departureStation}
                        </p>
                      </div>
                    </div>
                    <a
                      href={t.option.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-print inline-flex items-center gap-1 rounded-xl bg-[var(--color-sun-soft)] px-2.5 py-1 text-[11px] font-bold text-[#8A5600] hover:bg-[#FCE0A6]"
                    >
                      Cek tiket <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}

                {/* Stop Rows */}
                {day.stops.length === 0 ? (
                  <div className="rounded-2xl bg-white/75 p-5 text-center text-xs text-[var(--color-muted)]">
                    Masih kosong. Pilih destinasi di tab <strong>Jelajah</strong> lalu masukkan ke Hari {day.day}.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {day.stops.map((s, idx) => {
                      const d = s.destination;
                      const catMeta = CATEGORY_META[d.category];
                      const showRainTip = weather?.isRainy && !d.rainSafe && s.autoPlanB;

                      return (
                        <div
                          key={d.id}
                          className="rounded-2xl bg-white/95 p-3 shadow-[0_1px_2px_rgba(27,43,52,0.04)]"
                        >
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex gap-3">
                              <div className="min-w-[82px] shrink-0 text-right tabular-nums">
                                <div className="font-display text-sm font-bold text-[var(--color-ink)]">
                                  {formatMinToTime(s.arrivalMin)}
                                </div>
                                <div className="text-[11px] text-[var(--color-muted)]">
                                  s.d. {formatMinToTime(s.endMin)}
                                </div>
                                {s.legKm > 0 && (
                                  <div className="mt-0.5 text-[10px] text-[var(--color-teal-dark)]">
                                    ±{s.legKm} km ({s.driveMin + s.spareMin}m)
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h4 className="font-display text-[15px] font-bold text-[var(--color-ink)]">
                                    {d.name}
                                  </h4>
                                  <span
                                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                    style={{ background: catMeta.bg, color: catMeta.text }}
                                  >
                                    {catMeta.emoji} {d.category}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11.5px] text-[var(--color-muted)] tabular-nums">
                                  {d.city} · {d.area} ·{' '}
                                  <strong className={s.customDurationMin ? 'text-[var(--color-teal-dark)]' : ''}>
                                    {s.effectiveDurationMin} mnt
                                  </strong>
                                  {s.customStartTime && (
                                    <span className="ml-1 rounded bg-[var(--color-sun-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[#8A5600]">
                                      Jam tetap {s.customStartTime}
                                    </span>
                                  )}{' '}
                                  · {d.costPerPerson > 0 ? rp(d.costPerPerson) + '/org' : 'Gratis'} ·{' '}
                                  {CAR_ACCESS_LABEL[d.carAccess]}
                                </p>
                                {s.customNote && (
                                  <p className="mt-1 rounded-lg bg-[var(--color-cream)] px-2 py-0.5 text-[11px] italic text-[var(--color-ink)]">
                                    Catatan: {s.customNote}
                                  </p>
                                )}

                                {s.warnings.map((w) => (
                                  <div
                                    key={w}
                                    className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-[var(--color-coral)] px-2 py-0.5 text-[11px] font-semibold text-white"
                                  >
                                    <AlertTriangle className="h-3 w-3 shrink-0" />
                                    {w}
                                  </div>
                                ))}

                                {showRainTip && s.autoPlanB && (
                                  <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg bg-[#EFF6FF] px-2.5 py-1 text-[11px] text-[#1D4ED8]">
                                    <span className="inline-flex items-center gap-1 font-medium">
                                      <CloudRain className="h-3 w-3" /> Potensi hujan — indoor terdekat:{' '}
                                      <strong>{s.autoPlanB.name}</strong>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onSwapWithPlanB(d.id, s.autoPlanB!.id)}
                                      className="rounded bg-[#1D4ED8] px-2 py-0.5 font-bold text-white hover:bg-[#1E40AF]"
                                    >
                                      Tukar otomatis
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Stable non-DnD controls! */}
                            <div className="no-print flex shrink-0 items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingStopId((prev) => (prev === d.id ? null : d.id))
                                }
                                title="Atur jam mulai, durasi & catatan"
                                className={`rounded-lg border p-1 transition-colors ${
                                  editingStopId === d.id
                                    ? 'border-[var(--color-teal)] bg-[var(--color-teal)] text-white'
                                    : 'border-[var(--color-line)] text-[var(--color-teal-dark)] hover:bg-[var(--color-teal-soft)]'
                                }`}
                              >
                                <Clock className="h-3.5 w-3.5" />
                              </button>
                              <a
                                href={googleMapsSearchUrl(d.name, d.city)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Buka di Google Maps"
                                className="rounded-lg p-1.5 text-[var(--color-teal)] hover:bg-[var(--color-teal-soft)]"
                              >
                                <MapPin className="h-3.5 w-3.5" />
                              </a>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => onMoveStop(day.day, d.id, -1)}
                                title="Naikkan urutan"
                                className="rounded-lg border border-[var(--color-line)] p-1 text-[var(--color-ink)] hover:bg-[var(--color-sand)] disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === day.stops.length - 1}
                                onClick={() => onMoveStop(day.day, d.id, 1)}
                                title="Turunkan urutan"
                                className="rounded-lg border border-[var(--color-line)] p-1 text-[var(--color-ink)] hover:bg-[var(--color-sand)] disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <select
                                aria-label={`Pindah hari ${d.name}`}
                                value={day.day}
                                onChange={(e) => onSetStopDay(d.id, Number(e.target.value))}
                                className="rounded-lg border border-[var(--color-line)] bg-[var(--color-cream)] px-1.5 py-1 text-[11px] font-semibold"
                              >
                                {Array.from({ length: settings.days }, (_, k) => (
                                  <option key={k + 1} value={k + 1}>
                                    H{k + 1}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => onSetStopDay(d.id, 0)}
                                title="Hapus dari jadwal"
                                className="rounded-lg p-1.5 text-[var(--color-coral-dark)] hover:bg-[var(--color-coral-soft)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Per-Stop Timing & Note Editor */}
                          {editingStopId === d.id && (
                            <div className="no-print mt-2.5 grid gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/70 p-2.5 sm:grid-cols-[120px_130px_1fr_auto] sm:items-end">
                              <div>
                                <label className="mb-0.5 block text-[10.5px] font-semibold text-[var(--color-muted)]">
                                  Durasi (menit)
                                </label>
                                <input
                                  type="number"
                                  min={15}
                                  max={600}
                                  step={15}
                                  value={s.effectiveDurationMin}
                                  onChange={(e) =>
                                    onUpdateStopDetails(d.id, {
                                      customDurationMin: Math.max(15, Number(e.target.value) || d.durationMin),
                                    })
                                  }
                                  className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs font-semibold tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[10.5px] font-semibold text-[var(--color-muted)]">
                                  Jam mulai tetap
                                </label>
                                <input
                                  type="time"
                                  value={s.customStartTime ?? ''}
                                  onChange={(e) =>
                                    onUpdateStopDetails(d.id, {
                                      customStartTime: e.target.value || undefined,
                                    })
                                  }
                                  className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[10.5px] font-semibold text-[var(--color-muted)]">
                                  Catatan pribadi
                                </label>
                                <input
                                  type="text"
                                  placeholder="Mis. pesan tiket online H-1 / parkir basement"
                                  value={s.customNote ?? ''}
                                  onChange={(e) =>
                                    onUpdateStopDetails(d.id, {
                                      customNote: e.target.value || undefined,
                                    })
                                  }
                                  className="w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs"
                                />
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateStopDetails(d.id, {
                                      customDurationMin: undefined,
                                      customStartTime: undefined,
                                    })
                                  }
                                  className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-muted)] ring-1 ring-[var(--color-line)] hover:text-[var(--color-ink)]"
                                >
                                  Reset jam
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingStopId(null)}
                                  className="rounded-lg bg-[var(--color-teal)] px-2.5 py-1.5 text-[11px] font-bold text-white"
                                >
                                  Selesai
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Return-to-hotel row (FIX for BUG #1!) */}
                    {day.returnArrivalMin !== null && day.hotel && (
                      <div className="flex items-center justify-between rounded-xl bg-white/60 px-3.5 py-2 text-[11.5px] text-[var(--color-ink)]/75">
                        <span>
                          ↩ Kembali ke <strong>{day.hotel.name}</strong>
                          {day.returnToHotelKm > 0 && ` (±${day.returnToHotelKm} km, ${day.returnToHotelMin} mnt)`}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatMinToTime(day.returnArrivalMin)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Day Route Links (Auto-split >9 waypoints!) */}
                {routeChunks.length > 0 && (
                  <div className="no-print mt-3 flex flex-wrap items-center gap-2 border-t border-black/8 pt-2.5">
                    {routeChunks.map((chunk) => (
                      <a
                        key={chunk.label}
                        href={chunk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-[11.5px] font-bold text-[var(--color-teal-dark)] hover:bg-[var(--color-teal)] hover:text-white transition-colors"
                      >
                        <MapPin className="h-3.5 w-3.5" /> {chunk.label} <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                    <button
                      type="button"
                      onClick={() => setEmbedDay(isEmbed ? null : day.day)}
                      className="text-[11.5px] font-semibold text-[var(--color-ink)]/70 hover:text-[var(--color-ink)]"
                    >
                      {isEmbed ? 'Tutup peta rute' : 'Lihat rute di sini'}
                    </button>
                  </div>
                )}

                {isEmbed && embedUrl && (
                  <div className="no-print mt-2.5 overflow-hidden rounded-2xl border border-black/10 bg-white">
                    <iframe
                      title={`Rute Hari ${day.day}`}
                      loading="lazy"
                      src={embedUrl}
                      className="h-60 w-full border-0"
                    />
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* STICKY BUDGET EXPERT PANEL */}
        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <div className="print-break-inside-avoid rounded-3xl border border-[var(--color-line)] bg-white p-5">
            <div className="mb-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-teal)]">
                Ringkasan Budget
              </p>
              <h3 className="font-display text-3xl font-extrabold tabular-nums text-[var(--color-ink)]">
                {rp(budget.total)}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--color-muted)] tabular-nums">
                Rentang hemat–peak: {rp(budget.totalLow)} – {rp(budget.totalHigh)}
              </p>
            </div>

            <div className="space-y-3 border-t border-[var(--color-line)] pt-3">
              {budget.rows.map((r) => {
                const pct = budget.total > 0 ? Math.min(100, (r.estimate / budget.total) * 100) : 0;
                return (
                  <div key={r.key}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--color-ink)]">{r.label}</span>
                      <span className="font-bold tabular-nums text-[var(--color-ink)]">
                        {rp(r.estimate)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--color-sand)]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          background: r.key === 'transit' ? '#F5A524' : r.key === 'hotel' ? '#F2493D' : '#0B8F90',
                        }}
                      />
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-[var(--color-muted)]">
                      <span>{r.detail}</span>
                      <span className="tabular-nums">{pct.toFixed(0)}%</span>
                    </div>
                  </div>
                );
              })}

              {/* Emergency Fund */}
              <div className="rounded-xl bg-[var(--color-sun-soft)]/70 px-3 py-2 text-xs">
                <div className="flex items-center justify-between font-semibold text-[#7A4A00]">
                  <span>Dana darurat ({settings.emergencyPct}%)</span>
                  <span className="tabular-nums">{rp(budget.emergencyAmount)}</span>
                </div>
              </div>
            </div>

            {/* Split Bill Calculator */}
            <div className="mt-4 rounded-2xl bg-[var(--color-teal-soft)]/65 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--color-teal-dark)]">
                  Patungan per orang
                </span>
                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
                  Bagi:
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={splitPeople}
                    onChange={(e) => setSplitPeople(Math.max(1, Number(e.target.value) || 1))}
                    className="w-12 rounded-lg border border-[#9DD8D6] bg-white px-1.5 py-0.5 text-center text-xs font-bold tabular-nums text-[var(--color-ink)]"
                  />
                </label>
              </div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--color-teal-dark)]">
                {rp(budget.total / Math.max(1, splitPeople))}
              </div>
              <div className="text-[10.5px] text-[var(--color-muted)] tabular-nums">
                Hemat {rp(budget.totalLow / Math.max(1, splitPeople))} · Peak{' '}
                {rp(budget.totalHigh / Math.max(1, splitPeople))}
              </div>
            </div>

            {/* Fleet-aware transport comparison */}
            <div className="mt-4 border-t border-[var(--color-line)] pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--color-muted)]">
                Banding Transport Lokal ({settings.people} org)
              </p>
              <div className="space-y-1.5">
                {budget.localTransportComparisons.map((c) => {
                  const active = c.mode.id === settings.localTransportId;
                  return (
                    <button
                      key={c.mode.id}
                      type="button"
                      onClick={() => onUpdateSettings({ localTransportId: c.mode.id })}
                      className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                        active
                          ? 'bg-[var(--color-ink)] font-semibold text-white'
                          : 'bg-[var(--color-cream)] text-[var(--color-ink)] hover:bg-[var(--color-sand)]'
                      }`}
                    >
                      <span>
                        {c.mode.shortName}{' '}
                        <span className={active ? 'text-white/75' : 'text-[var(--color-muted)]'}>
                          ({c.units}×)
                        </span>
                      </span>
                      <span className="tabular-nums font-bold">{rp(c.cost)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
