import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Car,
  Compass,
  Sparkles,
  TrainFront,
  Users,
  Wand2,
} from 'lucide-react';
import { TRIP_PRESETS } from '../data/presets';
import { LOCAL_TRANSPORT_MODES } from '../data/transits';
import { TripPace } from '../lib/planner';
import {
  BudgetSummary,
  RoadCondition,
  TripPreset,
  TripSettings,
  TripStopSelection,
} from '../types';
import { ROAD_SPEED_KMPH, rp } from '../lib/utils';

interface OverviewTabProps {
  settings: TripSettings;
  budget: BudgetSummary;
  orphanStops: TripStopSelection[];
  activePresetId?: string;
  availableCities: string[];
  onUpdateSettings: (patch: Partial<TripSettings>) => void;
  onApplyPreset: (preset: TripPreset) => void;
  onGeneratePlan: (cities: string[], daysCount: number, pace: TripPace, rainSafeOnly: boolean) => void;
  onResolveOrphans: (action: 'unschedule' | 'clamp') => void;
  onGoToTab: (tab: 'explore' | 'hotels' | 'transit' | 'itinerary') => void;
}

export function OverviewTab({
  settings,
  budget,
  orphanStops,
  activePresetId,
  availableCities,
  onUpdateSettings,
  onApplyPreset,
  onGeneratePlan,
  onResolveOrphans,
  onGoToTab,
}: OverviewTabProps) {
  const [genCities, setGenCities] = useState<string[]>(['Jakarta', 'Bandung', 'Yogyakarta']);
  const [genDays, setGenDays] = useState<number>(7);
  const [genPace, setGenPace] = useState<TripPace>('pas');
  const [genRainSafe, setGenRainSafe] = useState<boolean>(false);

  const toggleGenCity = (city: string) => {
    setGenCities((prev) =>
      prev.includes(city)
        ? prev.length > 1
          ? prev.filter((c) => c !== city)
          : prev
        : [...prev, city]
    );
  };
  return (
    <div className="space-y-6">
      {/* Hero Preset Picker */}
      <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5 md:p-6">
        <div className="mb-4 flex flex-col justify-between gap-2 md:flex-row md:items-end">
          <div>
            <p className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--color-teal)]">
              <Sparkles className="h-3.5 w-3.5" /> Mulai Cepat
            </p>
            <h2 className="font-display text-2xl font-bold text-[var(--color-ink)]">
              Pilih rute jadi, atau racik sendiri dari nol
            </h2>
          </div>
          <p className="text-sm text-[var(--color-muted)]">
            Semua destinasi, hotel & jam tetap bisa diubah bebas setelah dipilih.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TRIP_PRESETS.map((preset) => {
            const isWhoosh = preset.id === 'jkt-bdg-whoosh';
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className={`group flex h-full flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-150 ${
                  isActive
                    ? 'border-[var(--color-teal)] bg-[var(--color-teal-soft)]/55 ring-1 ring-[var(--color-teal)]'
                    : isWhoosh
                      ? 'border-[#F2CE84] bg-[var(--color-sun-soft)]/55 hover:border-[var(--color-sun)] hover:bg-[var(--color-sun-soft)]'
                      : 'border-[var(--color-line)] bg-[var(--color-cream)]/60 hover:border-[var(--color-teal)]/60 hover:bg-white'
                }`}
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isWhoosh
                          ? 'bg-[var(--color-sun)] text-white'
                          : isActive
                            ? 'bg-[var(--color-teal)] text-white'
                            : 'bg-white text-[var(--color-muted)]'
                      }`}
                    >
                      {isWhoosh && <TrainFront className="h-3 w-3" />}
                      {preset.badge}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--color-muted)]">
                      {preset.settings.days ?? 3}H{preset.settings.nights ?? 2}M
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                    {preset.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
                    {preset.subtitle}
                  </p>
                </div>
                <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-teal-dark)] group-hover:translate-x-0.5 transition-transform">
                  {isActive ? 'Sedang dipakai' : 'Pakai template ini'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Smart Itinerary Suggestion Generator (1–14 days, great for 1 week!) */}
      <section className="rounded-3xl border border-[#9DD8D6] bg-gradient-to-br from-[var(--color-teal-soft)]/70 via-white to-[var(--color-cream)] p-5 md:p-6">
        <div className="mb-4 flex flex-col justify-between gap-2 md:flex-row md:items-end">
          <div>
            <p className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--color-teal-dark)]">
              <Wand2 className="h-3.5 w-3.5" /> Saran Jadwal Otomatis
            </p>
            <h2 className="font-display text-xl font-bold text-[var(--color-ink)] md:text-2xl">
              Mau perjalanan 1 minggu? Biar kami susunin per harinya
            </h2>
          </div>
          <p className="text-xs text-[var(--color-muted)]">
            Otomatis ngelompokin area terdekat, nyisipin kuliner/kafe, dan nambah Whoosh kalau ada Jakarta + Bandung.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr_0.9fr_auto] lg:items-end">
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[var(--color-muted)]">
              Kota yang mau dikunjungi (boleh lebih dari 1)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {availableCities.map((city) => {
                const on = genCities.includes(city);
                return (
                  <button
                    key={city}
                    type="button"
                    onClick={() => toggleGenCity(city)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                      on
                        ? 'bg-[var(--color-teal)] text-white'
                        : 'bg-white text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-sand)]'
                    }`}
                  >
                    {on ? '✓ ' : '+ '}
                    {city}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--color-muted)]">
              Lama perjalanan
            </label>
            <select
              value={genDays}
              onChange={(e) => setGenDays(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-sm font-semibold text-[var(--color-ink)]"
            >
              {[1, 2, 3, 4, 5, 6, 7, 10, 14].map((d) => (
                <option key={d} value={d}>
                  {d === 7 ? '7 hari (1 minggu)' : d === 14 ? '14 hari (2 minggu)' : `${d} hari`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--color-muted)]">
              Ritme harian
            </label>
            <select
              value={genPace}
              onChange={(e) => setGenPace(e.target.value as TripPace)}
              className="w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-sm font-semibold text-[var(--color-ink)]"
            >
              <option value="santai">Santai (3 tempat/hari)</option>
              <option value="pas">Pas (4 tempat/hari)</option>
              <option value="padat">Padat (5 tempat/hari)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => onGeneratePlan(genCities, genDays, genPace, genRainSafe)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--color-coral)] px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[var(--color-coral-dark)]"
          >
            <Wand2 className="h-4 w-4" /> Buatkan Jadwal
          </button>
        </div>

        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--color-ink)]/85">
          <input
            type="checkbox"
            checked={genRainSafe}
            onChange={(e) => setGenRainSafe(e.target.checked)}
            className="h-4 w-4 accent-[var(--color-teal)]"
          />
          Prioritaskan tempat indoor / aman hujan saja
        </label>
      </section>

      {/* Orphan stop warning (FIX for BUG #8!) */}
      {orphanStops.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#F8B9B1] bg-[var(--color-coral-soft)] p-4 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-coral-dark)]" />
            <div>
              <p className="text-sm font-bold text-[var(--color-coral-dark)]">
                Ada {orphanStops.length} tempat di luar Hari 1–{settings.days}
              </p>
              <p className="text-xs text-[var(--color-ink)]/80">
                Karena jumlah hari diperkecil, tempat ini sementara tidak dihitung di jadwal maupun budget biar angkanya nggak meleset.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onResolveOrphans('clamp')}
              className="rounded-xl bg-[var(--color-coral)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--color-coral-dark)]"
            >
              Geser ke Hari {settings.days}
            </button>
            <button
              type="button"
              onClick={() => onResolveOrphans('unschedule')}
              className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-sand)]"
            >
              Kembalikan ke Belum
            </button>
          </div>
        </div>
      )}

      {/* Trip Settings Form */}
      <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5 md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
              Setelan Perjalanan
            </h2>
            <p className="text-xs text-[var(--color-muted)]">
              Ubah kapan aja — jadwal, jarak, deep-link hotel, dan estimasi budget ikut berubah otomatis.
            </p>
          </div>
          <div className="rounded-2xl bg-[var(--color-cream)] px-3.5 py-2 text-right">
            <div className="text-[11px] text-[var(--color-muted)]">Estimasi saat ini</div>
            <div className="font-display text-lg font-bold tabular-nums text-[var(--color-coral-dark)]">
              {rp(budget.total)}{' '}
              <span className="text-xs font-medium text-[var(--color-muted)]">
                ({rp(budget.perPerson)}/org)
              </span>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Nama Trip (dipakai di judul & nama file Excel)
            </label>
            <input
              type="text"
              value={settings.tripTitle}
              onChange={(e) => onUpdateSettings({ tripTitle: e.target.value })}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm text-[var(--color-ink)] focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[var(--color-muted)]">
              <Calendar className="h-3.5 w-3.5" /> Tanggal Berangkat (opsional)
            </label>
            <input
              type="date"
              value={settings.startDate}
              onChange={(e) => onUpdateSettings({ startDate: e.target.value })}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums text-[var(--color-ink)] focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
            <p className="mt-0.5 text-[10.5px] text-[var(--color-muted)]">
              Aktifkan cek cuaca & tanggal hotel Traveloka.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Jam Mulai Jalan
            </label>
            <input
              type="time"
              value={settings.startTime}
              onChange={(e) => onUpdateSettings({ startTime: e.target.value })}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[var(--color-muted)]">
              <Users className="h-3.5 w-3.5" /> Jumlah Orang
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={settings.people}
              onChange={(e) =>
                onUpdateSettings({ people: Math.max(1, Number(e.target.value) || 1) })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Jumlah Hari (1–14)
            </label>
            <input
              type="number"
              min={1}
              max={14}
              value={settings.days}
              onChange={(e) => {
                const nextDays = Math.min(14, Math.max(1, Number(e.target.value) || 1));
                onUpdateSettings({ days: nextDays });
              }}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Jumlah Malam Hotel
            </label>
            <input
              type="number"
              min={0}
              max={13}
              value={settings.nights}
              onChange={(e) =>
                onUpdateSettings({ nights: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Jumlah Kamar
            </label>
            <input
              type="number"
              min={1}
              max={15}
              value={settings.rooms}
              onChange={(e) =>
                onUpdateSettings({ rooms: Math.max(1, Number(e.target.value) || 1) })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[var(--color-muted)]">
              <Car className="h-3.5 w-3.5" /> Transport Lokal
            </label>
            <select
              value={settings.localTransportId}
              onChange={(e) =>
                onUpdateSettings({
                  localTransportId: e.target.value as TripSettings['localTransportId'],
                })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            >
              {LOCAL_TRANSPORT_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (maks {m.capacity}/unit)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Kondisi Lalu Lintas
            </label>
            <select
              value={settings.roadCondition}
              onChange={(e) =>
                onUpdateSettings({ roadCondition: e.target.value as RoadCondition })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            >
              {(['Lancar', 'Normal', 'Padat'] as RoadCondition[]).map((rc) => (
                <option key={rc} value={rc}>
                  {rc} (±{ROAD_SPEED_KMPH[rc]} km/jam)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Spare Time Perjalanan (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={5}
              value={settings.spareTimePct}
              onChange={(e) =>
                onUpdateSettings({
                  spareTimePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Faktor Musim Hotel (×)
            </label>
            <select
              value={settings.seasonMultiplier}
              onChange={(e) =>
                onUpdateSettings({ seasonMultiplier: Number(e.target.value) || 1 })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            >
              <option value={1}>1.0× (Hari biasa / weekday)</option>
              <option value={1.2}>1.2× (Akhir pekan normal)</option>
              <option value={1.3}>1.3× (Libur panjang ringan)</option>
              <option value={1.5}>1.5× (Peak Natal / Tahun Baru)</option>
              <option value={1.8}>1.8× (Super peak season)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Makan di luar jadwal (Rp/org/hr)
            </label>
            <input
              type="number"
              min={0}
              step={10000}
              value={settings.dailyExtraFood}
              onChange={(e) =>
                onUpdateSettings({ dailyExtraFood: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Mode Hitung Makan
            </label>
            <select
              value={settings.foodBudgetMode}
              onChange={(e) =>
                onUpdateSettings({
                  foodBudgetMode: e.target.value as TripSettings['foodBudgetMode'],
                })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            >
              <option value="auto">Otomatis (anti double-count)</option>
              <option value="fixed">Buffer penuh tiap hari</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Dana Darurat (%)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step={1}
              value={settings.emergencyPct}
              onChange={(e) =>
                onUpdateSettings({
                  emergencyPct: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                })
              }
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/40 px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/60 px-3 py-2 text-xs font-medium text-[var(--color-ink)]">
              <input
                type="checkbox"
                checked={settings.returnToHotelTimeIncluded}
                onChange={(e) =>
                  onUpdateSettings({ returnToHotelTimeIncluded: e.target.checked })
                }
                className="h-4 w-4 accent-[var(--color-teal)]"
              />
              Hitung waktu pulang ke hotel
            </label>
          </div>
        </div>
      </section>

      {/* Smooth 4-Step Flow Shortcuts */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            step: '1',
            title: 'Pilih Destinasi',
            desc: 'Filter per kota, aman hujan, atau akses mobil. Tambah tempat custom bebas.',
            tab: 'explore' as const,
            accent: 'bg-[var(--color-teal-soft)] text-[var(--color-teal-dark)]',
          },
          {
            step: '2',
            title: 'Atur Hotel',
            desc: 'Bintang 3–5 per kota, otomatis diurutkan paling dekat ke rencanamu.',
            tab: 'hotels' as const,
            accent: 'bg-[var(--color-coral-soft)] text-[var(--color-coral-dark)]',
          },
          {
            step: '3',
            title: 'Transit & Whoosh',
            desc: 'Bandingkan Whoosh, KAI, shuttle & mobil pribadi Jakarta–Bandung.',
            tab: 'transit' as const,
            accent: 'bg-[var(--color-sun-soft)] text-[#9A5B00]',
          },
          {
            step: '4',
            title: 'Jadwal & Export',
            desc: 'Rapikan urutan, cek budget, dan unduh .xlsx Sunset Lagoon + gambar.',
            tab: 'itinerary' as const,
            accent: 'bg-[var(--color-ink)] text-white',
          },
        ].map((item) => (
          <button
            key={item.step}
            type="button"
            onClick={() => onGoToTab(item.tab)}
            className="flex flex-col justify-between rounded-2xl border border-[var(--color-line)] bg-white p-4 text-left transition-all hover:border-[var(--color-teal)]"
          >
            <div>
              <span
                className={`mb-2 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${item.accent}`}
              >
                {item.step}
              </span>
              <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                {item.title}
              </h3>
              <p className="mt-1 text-xs text-[var(--color-muted)]">{item.desc}</p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-teal)]">
              <Compass className="h-3.5 w-3.5" /> Buka tab
            </span>
          </button>
        ))}
      </section>
    </div>
  );
}
