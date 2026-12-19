import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Plus,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { INTERCITY_ROUTES, WHOOSH_INFO } from '../data/transits';
import { SelectedTransitLeg, TransitModeId, TripSettings } from '../types';
import { formatDuration, makeId, rp } from '../lib/utils';

interface TransitTabProps {
  settings: TripSettings;
  transits: SelectedTransitLeg[];
  onAddTransit: (leg: SelectedTransitLeg) => void;
  onUpdateTransit: (id: string, patch: Partial<SelectedTransitLeg>) => void;
  onRemoveTransit: (id: string) => void;
}

export function TransitTab({
  settings,
  transits,
  onAddTransit,
  onUpdateTransit,
  onRemoveTransit,
}: TransitTabProps) {
  const [activeRouteId, setActiveRouteId] = useState<string>('jkt-bdg');
  const route = INTERCITY_ROUTES.find((r) => r.id === activeRouteId) ?? INTERCITY_ROUTES[0];

  const handleQuickAdd = (optionId: TransitModeId, direction: 'outbound' | 'return') => {
    const defaultDay = direction === 'outbound' ? 1 : settings.days;
    const defaultTime = direction === 'outbound' ? '08:30' : '17:30';
    onAddTransit({
      id: makeId('tr'),
      routeId: route.id,
      optionId,
      day: defaultDay,
      departureTime: defaultTime,
      direction,
      enabled: true,
    });
  };

  return (
    <div className="space-y-5">
      {/* Whoosh Spotlight Banner */}
      <section className="rounded-3xl border border-[#F2CE84] bg-[var(--color-sun-soft)] p-5 md:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-coral)] px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
              <TrainFront className="h-3.5 w-3.5" /> Spotlight Koridor Jakarta ↔ Bandung
            </span>
            <h2 className="mt-2 font-display text-2xl font-bold text-[var(--color-ink)]">
              Pakai Whoosh biar hemat waktu di jalan
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink)]/85">
              {WHOOSH_INFO.feederTip}
            </p>
            <p className="mt-1.5 text-xs text-[#7A4A00]">
              <strong>Tip check-in:</strong> {WHOOSH_INFO.checkInTip}
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2">
            <a
              href={WHOOSH_INFO.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-coral)] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[var(--color-coral-dark)]"
            >
              Cek Tiket Resmi KCIC <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://booking.kai.id/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-[var(--color-teal-dark)] hover:bg-[var(--color-teal-soft)]"
            >
              Alternatif KAI Parahyangan <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* Active Selected Transits */}
      <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--color-ink)]">
              Segmen Transit di Rencanamu ({transits.length})
            </h3>
            <p className="text-xs text-[var(--color-muted)]">
              Semua yang aktif langsung masuk timeline Itinerary & total Budget (bisa edit harga kalau dapet promo!).
            </p>
          </div>
        </div>

        {transits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-cream)]/40 p-6 text-center text-sm text-[var(--color-muted)]">
            Belum ada tiket antar-kota yang ditambahkan. Pilih koridor di bawah lalu klik{' '}
            <strong className="text-[var(--color-ink)]">Berangkat / Pulang</strong>.
          </div>
        ) : (
          <div className="space-y-2.5">
            {transits.map((leg) => {
              const r = INTERCITY_ROUTES.find((x) => x.id === leg.routeId);
              const opt = r?.options.find((x) => x.id === leg.optionId);
              if (!r || !opt) return null;
              const isVeh = Boolean(opt.pricePerVehicle && opt.pricePerVehicle > 0);
              const unitCount = isVeh
                ? Math.max(1, Math.ceil(settings.people / (opt.vehicleCapacity ?? 6)))
                : settings.people;
              const unitPrice =
                leg.customPricePerPerson !== undefined
                  ? leg.customPricePerPerson
                  : isVeh
                    ? opt.pricePerVehicle!
                    : opt.pricePerPerson + (opt.feederCostPerPerson ?? 0);
              const subtotal = leg.enabled ? unitPrice * unitCount : 0;

              return (
                <div
                  key={leg.id}
                  className={`grid items-center gap-3 rounded-2xl border p-3.5 md:grid-cols-[auto_1fr_auto] ${
                    leg.enabled
                      ? 'border-[#F2CE84] bg-[var(--color-sun-soft)]/35'
                      : 'border-[var(--color-line)] bg-[var(--color-cream)]/40 opacity-65'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={leg.enabled}
                    onChange={(e) => onUpdateTransit(leg.id, { enabled: e.target.checked })}
                    aria-label="Aktifkan segmen transit"
                    className="h-4 w-4 accent-[var(--color-teal)]"
                  />

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[var(--color-ink)] px-2 py-0.5 text-[10.5px] font-bold text-white">
                        {leg.direction === 'outbound' ? 'Berangkat' : 'Pulang'}
                      </span>
                      <strong className="font-display text-sm text-[var(--color-ink)]">
                        {opt.label}
                      </strong>
                      <span className="text-xs text-[var(--color-muted)]">
                        ({r.fromCity} → {r.toCity})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={leg.day}
                        onChange={(e) => onUpdateTransit(leg.id, { day: Number(e.target.value) })}
                        className="rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs font-semibold"
                      >
                        {Array.from({ length: settings.days }, (_, i) => (
                          <option key={i + 1} value={i + 1}>
                            Hari {i + 1}
                          </option>
                        ))}
                      </select>

                      <input
                        type="time"
                        value={leg.departureTime}
                        onChange={(e) => onUpdateTransit(leg.id, { departureTime: e.target.value })}
                        className="rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs tabular-nums"
                      />

                      <label className="inline-flex items-center gap-1 text-[11.5px] text-[var(--color-muted)]">
                        Tarif/{isVeh ? 'mobil' : 'org'}:
                        <input
                          type="number"
                          step={10000}
                          value={unitPrice}
                          onChange={(e) =>
                            onUpdateTransit(leg.id, {
                              customPricePerPerson: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-28 rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-xs font-semibold tabular-nums text-[var(--color-ink)]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 md:justify-end">
                    <div className="text-right tabular-nums">
                      <div className="font-display text-base font-bold text-[var(--color-ink)]">
                        {rp(subtotal)}
                      </div>
                      <div className="text-[11px] text-[var(--color-muted)]">
                        {unitCount} {isVeh ? 'mobil' : 'org'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveTransit(leg.id)}
                      className="rounded-xl p-2 text-[var(--color-coral-dark)] hover:bg-[var(--color-coral-soft)]"
                      title="Hapus segmen"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Corridor Comparison */}
      <section className="rounded-3xl border border-[var(--color-line)] bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-[var(--color-ink)]">
            Bandingkan Opsi Antar-Kota
          </h3>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {INTERCITY_ROUTES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setActiveRouteId(r.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeRouteId === r.id
                    ? 'bg-[var(--color-teal)] text-white'
                    : 'bg-[var(--color-teal-soft)]/70 text-[var(--color-teal-dark)] hover:bg-[var(--color-teal-soft)]'
                }`}
              >
                {r.fromCity} ↔ {r.toCity}
              </button>
            ))}
          </div>
        </div>

        <p className="mb-4 text-xs text-[var(--color-muted)]">
          Jarak darat ±{route.distanceKm} km · Perhitungan di bawah otomatis menyesuaikan jumlah rombongan ({settings.people} orang).
        </p>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {route.options.map((opt) => {
            const isWhoosh = opt.id.startsWith('whoosh');
            const isVeh = Boolean(opt.pricePerVehicle && opt.pricePerVehicle > 0);
            const units = isVeh
              ? Math.max(1, Math.ceil(settings.people / (opt.vehicleCapacity ?? 6)))
              : settings.people;
            const totalOnce = isVeh
              ? opt.pricePerVehicle! * units
              : (opt.pricePerPerson + (opt.feederCostPerPerson ?? 0)) * units;
            const doorToDoor = opt.railOrDriveMin + opt.doorToDoorBufferMin;

            return (
              <div
                key={opt.id}
                className={`flex flex-col rounded-2xl border p-4 ${
                  isWhoosh
                    ? 'border-[#F2CE84] bg-[var(--color-sun-soft)]/45'
                    : 'border-[var(--color-line)] bg-[var(--color-cream)]/35'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-muted)]">
                        {opt.provider}
                      </span>
                      {opt.recommended && (
                        <span className="rounded-full bg-[var(--color-teal)] px-2 py-0.5 text-[10px] font-bold text-white">
                          Rekomendasi
                        </span>
                      )}
                    </div>
                    <h4 className="mt-0.5 font-display text-base font-bold text-[var(--color-ink)]">
                      {opt.label}
                    </h4>
                  </div>
                </div>

                <div className="mt-2.5 tabular-nums">
                  <div className="font-display text-xl font-bold text-[var(--color-ink)]">
                    {rp(totalOnce)}{' '}
                    <span className="text-xs font-medium text-[var(--color-muted)]">
                      / 1× jalan ({settings.people} org)
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[var(--color-muted)]">
                    {isVeh
                      ? `${rp(opt.pricePerVehicle!)} / mobil (${units} unit)`
                      : `${rp(opt.pricePerPerson)} / orang${
                          opt.feederCostPerPerson ? ` + feeder ${rp(opt.feederCostPerPerson)}` : ''
                        }`}
                  </div>
                </div>

                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--color-ink)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--color-teal)]" />
                  <span>
                    {formatDuration(opt.railOrDriveMin)} di jalan ·{' '}
                    <span className="text-[var(--color-muted)]">
                      ±{formatDuration(doorToDoor)} door-to-door
                    </span>
                  </span>
                </div>

                <ul className="mt-2.5 space-y-1 text-[11.5px] text-[var(--color-ink)]/85">
                  {opt.highlights.map((h) => (
                    <li key={h} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--color-teal)]" />
                      {h}
                    </li>
                  ))}
                </ul>

                {opt.feederNote && (
                  <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
                    {opt.feederNote}
                  </p>
                )}

                <div className="mt-auto pt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickAdd(opt.id, 'outbound')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--color-coral)] px-2.5 py-1.5 text-[11.5px] font-bold text-white hover:bg-[var(--color-coral-dark)]"
                    >
                      <Plus className="h-3 w-3" /> Berangkat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAdd(opt.id, 'return')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--color-teal)] px-2.5 py-1.5 text-[11.5px] font-bold text-white hover:bg-[var(--color-teal-dark)]"
                    >
                      <Plus className="h-3 w-3" /> Pulang
                    </button>
                  </div>
                  <a
                    href={opt.bookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1 text-[11.5px] font-semibold text-[var(--color-teal-dark)] hover:underline"
                  >
                    Cek harga real-time ({opt.provider}) <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
