import { useMemo, useState } from 'react';
import {
  Car,
  CloudRain,
  ExternalLink,
  Map as MapIcon,
  MapPin,
  Plus,
  Search,
  Trash2,
  Umbrella,
  X,
} from 'lucide-react';
import {
  CarAccess,
  Category,
  Destination,
  Hotel,
  TripSettings,
  TripStopSelection,
} from '../types';
import {
  CAR_ACCESS_LABEL,
  CATEGORY_LIST,
  CATEGORY_META,
  DAY_PALETTE,
  makeId,
  parseCoordInput,
  rp,
} from '../lib/utils';
import { googleMapsEmbedUrl, googleMapsSearchUrl } from '../lib/links';
import { InteractiveMap } from './InteractiveMap';
import { PhotoBox } from './PhotoBox';

interface ExploreTabProps {
  settings: TripSettings;
  destinations: Destination[];
  hotels: Hotel[];
  stops: TripStopSelection[];
  onSetStopDay: (destinationId: string, day: number) => void;
  onAddCustomDestination: (dest: Destination) => void;
  onRemoveCustomDestination: (id: string) => void;
  onUpdateSettings: (patch: Partial<TripSettings>) => void;
}

export function ExploreTab({
  settings,
  destinations,
  hotels,
  stops,
  onSetStopDay,
  onAddCustomDestination,
  onRemoveCustomDestination,
  onUpdateSettings,
}: ExploreTabProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');
  const [carOnly, setCarOnly] = useState(false);
  const [rainSafeOnly, setRainSafeOnly] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);
  const [unscheduledOnly, setUnscheduledOnly] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [embedId, setEmbedId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const cityList = useMemo(
    () => ['Semua', ...Array.from(new Set(destinations.map((d) => d.city)))],
    [destinations]
  );

  const stopMap = useMemo(
    () => new Map(stops.map((s) => [s.destinationId, s])),
    [stops]
  );

  const selectedHotelIds = useMemo(() => {
    const ids = new Set<string>();
    if (settings.defaultHotelId) ids.add(settings.defaultHotelId);
    Object.values(settings.selectedHotelIdsByCity).forEach((id) => ids.add(id));
    return ids;
  }, [settings.defaultHotelId, settings.selectedHotelIdsByCity]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return destinations.filter((d) => {
      if (settings.activeCityFilter !== 'Semua' && d.city !== settings.activeCityFilter) {
        return false;
      }
      if (categoryFilter !== 'Semua' && d.category !== categoryFilter) return false;
      if (carOnly && d.carAccess === 'K') return false;
      if (rainSafeOnly && !d.rainSafe) return false;
      if (freeOnly && d.costPerPerson > 0) return false;
      if (unscheduledOnly && stopMap.has(d.id)) return false;
      if (q) {
        const hay = `${d.name} ${d.city} ${d.area} ${d.category} ${d.note} ${d.planB}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    destinations,
    settings.activeCityFilter,
    categoryFilter,
    carOnly,
    rainSafeOnly,
    freeOnly,
    unscheduledOnly,
    search,
    stopMap,
  ]);

  const filteredHotels = useMemo(
    () =>
      settings.activeCityFilter === 'Semua'
        ? hotels
        : hotels.filter((h) => h.city === settings.activeCityFilter),
    [hotels, settings.activeCityFilter]
  );

  return (
    <div className="space-y-4">
      {/* Top toolbar */}
      <div className="rounded-3xl border border-[var(--color-line)] bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari tempat, area, Whoosh, kafe, kuliner..."
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-cream)]/50 py-2 pr-9 pl-10 text-sm focus:border-[var(--color-teal)] focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-[var(--color-muted)] hover:bg-[var(--color-sand)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMap((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                showMap
                  ? 'border-[var(--color-teal)] bg-[var(--color-teal-soft)] text-[var(--color-teal-dark)]'
                  : 'border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-cream)]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              {showMap ? 'Sembunyi peta' : 'Tampilkan peta'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-coral)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-coral-dark)]"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Tempat
            </button>
          </div>
        </div>

        {/* City Pills */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {cityList.map((city) => {
            const on = settings.activeCityFilter === city;
            return (
              <button
                key={city}
                type="button"
                onClick={() => onUpdateSettings({ activeCityFilter: city })}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  on
                    ? 'bg-[var(--color-ink)] text-white'
                    : 'bg-[var(--color-sand)] text-[var(--color-ink)] hover:bg-[var(--color-line)]'
                }`}
              >
                {city === 'Bandung' ? 'Bandung (+Whoosh)' : city}
              </button>
            );
          })}
        </div>

        {/* Category + Smart Toggle Chips */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {['Semua', ...CATEGORY_LIST].map((cat) => {
            const on = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  on
                    ? 'bg-[var(--color-teal)] text-white'
                    : 'bg-[var(--color-teal-soft)]/70 text-[var(--color-teal-dark)] hover:bg-[var(--color-teal-soft)]'
                }`}
              >
                {cat === 'Semua' ? 'Semua kategori' : `${CATEGORY_META[cat as Category].emoji} ${cat}`}
              </button>
            );
          })}
          <span className="mx-1 h-4 w-px bg-[var(--color-line)]" />
          <button
            type="button"
            onClick={() => setCarOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              carOnly
                ? 'border-[var(--color-teal)] bg-[var(--color-teal)] text-white'
                : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Car className="h-3 w-3" /> Mobil bisa masuk
          </button>
          <button
            type="button"
            onClick={() => setRainSafeOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              rainSafeOnly
                ? 'border-[var(--color-teal)] bg-[var(--color-teal)] text-white'
                : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Umbrella className="h-3 w-3" /> Aman hujan
          </button>
          <button
            type="button"
            onClick={() => setFreeOnly((v) => !v)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              freeOnly
                ? 'border-[var(--color-teal)] bg-[var(--color-teal)] text-white'
                : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            Gratis
          </button>
          <button
            type="button"
            onClick={() => setUnscheduledOnly((v) => !v)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              unscheduledOnly
                ? 'border-[var(--color-coral)] bg-[var(--color-coral)] text-white'
                : 'border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            Belum dijadwalkan
          </button>
        </div>
      </div>

      {/* Interactive Map */}
      {showMap && (
        <InteractiveMap
          destinations={filtered}
          hotels={filteredHotels}
          stops={stops}
          selectedHotelIds={selectedHotelIds}
          seasonMultiplier={settings.seasonMultiplier}
          activeCity={settings.activeCityFilter}
        />
      )}

      {/* Results count */}
      <div className="flex items-center justify-between px-1 text-xs text-[var(--color-muted)]">
        <span>
          Menampilkan <strong className="text-[var(--color-ink)]">{filtered.length}</strong> tempat
          {settings.activeCityFilter !== 'Semua' ? ` di ${settings.activeCityFilter}` : ' se-Pulau Jawa'}
        </span>
        <span>Tip: pilih hari lewat dropdown — nggak perlu drag & drop.</span>
      </div>

      {/* Destination Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-white p-10 text-center">
          <p className="font-display text-lg font-bold text-[var(--color-ink)]">
            Belum ada tempat yang cocok
          </p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Coba longgarin filter atau tambah sendiri tempat incaranmu.
          </p>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-coral)] px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah Tempat Sendiri
          </button>
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((d) => {
            const sel = stopMap.get(d.id);
            const catMeta = CATEGORY_META[d.category];
            const palette = sel ? DAY_PALETTE[sel.day % 3] : null;
            const isEmbedOpen = embedId === d.id;

            return (
              <article
                key={d.id}
                className={`group flex flex-col overflow-hidden rounded-2xl border bg-white p-3.5 transition-all ${
                  sel
                    ? 'border-[var(--color-teal)] ring-1 ring-[var(--color-teal)]/40'
                    : 'border-[var(--color-line)] hover:border-[#CFC1B2]'
                }`}
              >
                <PhotoBox
                  cacheKey={d.id}
                  query={d.wikiQuery}
                  imageUrl={d.imageUrl}
                  category={d.category}
                  cityTag={d.city}
                  alt={d.name}
                  className="h-36"
                />

                <div className="mt-3 flex items-start justify-between gap-2">
                  <h3 className="font-display text-[15.5px] font-bold leading-snug text-[var(--color-ink)]">
                    {d.name}
                  </h3>
                  {sel && palette && (
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                      style={{ background: palette.bg, color: palette.badge }}
                    >
                      H{sel.day} #{sel.order}
                    </span>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap gap-1">
                  <span
                    className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                    style={{ background: catMeta.bg, color: catMeta.text }}
                  >
                    {catMeta.emoji} {d.category}
                  </span>
                  <span className="rounded-full bg-[var(--color-sand)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--color-ink)]">
                    {d.city} · {d.area}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      d.carAccess === 'M'
                        ? 'bg-[#DCF0E5] text-[#1C5E3C]'
                        : d.carAccess === 'S'
                          ? 'bg-[var(--color-sun-soft)] text-[#8A5600]'
                          : 'bg-[var(--color-coral-soft)] text-[var(--color-coral-dark)]'
                    }`}
                  >
                    {CAR_ACCESS_LABEL[d.carAccess]}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--color-muted)] tabular-nums">
                  <span className="font-semibold text-[var(--color-ink)]">
                    {d.costPerPerson > 0 ? `${rp(d.costPerPerson)}/org` : 'Gratis'}
                  </span>
                  <span>·</span>
                  <span>{d.durationMin} mnt</span>
                  <span>·</span>
                  <span>{d.is24h ? '24 jam' : `${d.openTime}–${d.closeTime}`}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5">
                    {d.rainSafe ? (
                      <>
                        <Umbrella className="h-3 w-3 text-[var(--color-teal)]" /> Indoor/aman
                      </>
                    ) : (
                      <>
                        <CloudRain className="h-3 w-3 text-[var(--color-sun)]" /> Outdoor
                      </>
                    )}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-[var(--color-muted)]">
                  {d.note}
                </p>

                <div className="mt-2 rounded-xl bg-[var(--color-sun-soft)]/70 px-2.5 py-1.5 text-[11.5px] text-[#7A4A00]">
                  <strong>Plan B:</strong> {d.planB}
                </div>

                <div className="mt-auto pt-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Pilih hari untuk ${d.name}`}
                      value={sel?.day ?? 0}
                      onChange={(e) => onSetStopDay(d.id, Number(e.target.value))}
                      className={`flex-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold focus:outline-none ${
                        sel
                          ? 'border-[var(--color-teal)] bg-[var(--color-teal-soft)]/60 text-[var(--color-teal-dark)]'
                          : 'border-[var(--color-line)] bg-[var(--color-cream)]/50 text-[var(--color-ink)]'
                      }`}
                    >
                      <option value={0}>Belum dijadwalkan</option>
                      {Array.from({ length: settings.days }, (_, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          Masuk Hari {idx + 1}
                        </option>
                      ))}
                    </select>
                    {d.isCustom && (
                      <button
                        type="button"
                        onClick={() => onRemoveCustomDestination(d.id)}
                        title="Hapus tempat custom"
                        className="rounded-xl border border-[#F8B9B1] bg-[var(--color-coral-soft)] p-1.5 text-[var(--color-coral-dark)] hover:bg-[var(--color-coral)] hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs font-semibold">
                    <a
                      href={googleMapsSearchUrl(d.name, d.city)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--color-teal)] hover:text-[var(--color-teal-dark)]"
                    >
                      <MapPin className="h-3.5 w-3.5" /> Google Maps <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setEmbedId(isEmbedOpen ? null : d.id)}
                      className="text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                    >
                      {isEmbedOpen ? 'Tutup peta' : 'Intip lokasi'}
                    </button>
                  </div>

                  {isEmbedOpen && (
                    <div className="overflow-hidden rounded-xl border border-[var(--color-line)]">
                      <iframe
                        title={`Peta ${d.name}`}
                        loading="lazy"
                        src={googleMapsEmbedUrl(d.name, d.city)}
                        className="h-44 w-full border-0"
                      />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Custom Destination Modal */}
      {showAddModal && (
        <AddDestinationModal
          defaultCity={settings.activeCityFilter === 'Semua' ? 'Bandung' : settings.activeCityFilter}
          days={settings.days}
          onClose={() => setShowAddModal(false)}
          onAdd={(dest, addToDay) => {
            onAddCustomDestination(dest);
            if (addToDay > 0) onSetStopDay(dest.id, addToDay);
            setShowAddModal(false);
          }}
        />
      )}
    </div>
  );
}

interface AddDestinationModalProps {
  defaultCity: string;
  days: number;
  onClose: () => void;
  onAdd: (dest: Destination, addToDay: number) => void;
}

function AddDestinationModal({ defaultCity, days, onClose, onAdd }: AddDestinationModalProps) {
  const [name, setName] = useState('');
  const [city, setCity] = useState(defaultCity);
  const [area, setArea] = useState('');
  const [category, setCategory] = useState<Category>('Kuliner');
  const [coordText, setCoordText] = useState('-6.9175, 107.6191');
  const [cost, setCost] = useState(50000);
  const [duration, setDuration] = useState(75);
  const [openTime, setOpenTime] = useState('09:00');
  const [closeTime, setCloseTime] = useState('21:00');
  const [rainSafe, setRainSafe] = useState(true);
  const [carAccess, setCarAccess] = useState<CarAccess>('S');
  const [planB, setPlanB] = useState('');
  const [note, setNote] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [assignDay, setAssignDay] = useState(0);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !city.trim()) {
      setError('Nama tempat dan kota wajib diisi.');
      return;
    }
    const coords = parseCoordInput(coordText);
    if (!coords) {
      setError('Format koordinat tidak valid. Contoh: -6.9175, 107.6191 (klik kanan di Google Maps).');
      return;
    }
    onAdd(
      {
        id: makeId('custom'),
        name: name.trim(),
        city: city.trim(),
        area: area.trim() || 'Pusat Kota',
        category,
        lat: coords.lat,
        lng: coords.lng,
        costPerPerson: Math.max(0, cost),
        durationMin: Math.max(15, duration),
        openTime,
        closeTime,
        rainSafe,
        carAccess,
        note: note.trim() || 'Destinasi tambahan pilihan sendiri.',
        planB: planB.trim() || 'Kafe / mal indoor terdekat',
        imageUrl: imageUrl.trim() || undefined,
        isCustom: true,
      },
      assignDay
    );
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-5 shadow-xl md:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-display text-xl font-bold text-[var(--color-ink)]">
              Tambah Destinasi Sendiri
            </h3>
            <p className="text-xs text-[var(--color-muted)]">
              Bebas kota mana aja (Semarang, Solo, Banyuwangi, Bali, dll).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-sand)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Nama Tempat *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Lawang Sewu Semarang"
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Kota *
            </label>
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Bandung / Semarang / ..."
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Area / Kecamatan
            </label>
            <input
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="Contoh: Dago / Simpang Lima"
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Kategori
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            >
              {CATEGORY_LIST.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Akses Mobil
            </label>
            <select
              value={carAccess}
              onChange={(e) => setCarAccess(e.target.value as CarAccess)}
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            >
              <option value="M">Mobil mudah</option>
              <option value="S">Parkir terbatas</option>
              <option value="K">Sebaiknya taksi online / jalan</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Koordinat Lat, Lng (klik kanan di Google Maps → salin angka)
            </label>
            <input
              type="text"
              value={coordText}
              onChange={(e) => setCoordText(e.target.value)}
              placeholder="-6.9175, 107.6191"
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Biaya / orang (Rp)
            </label>
            <input
              type="number"
              min={0}
              step={5000}
              value={cost}
              onChange={(e) => setCost(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Durasi (menit)
            </label>
            <input
              type="number"
              min={15}
              step={15}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 60)}
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm tabular-nums focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Jam Buka
            </label>
            <input
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Jam Tutup
            </label>
            <input
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              URL Gambar langsung (opsional — buat tampil di web & Excel/Sheets)
            </label>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://.../foto.jpg"
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Plan B kalau hujan
            </label>
            <input
              type="text"
              value={planB}
              onChange={(e) => setPlanB(e.target.value)}
              placeholder="Kafe / mall terdekat"
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Langsung masuk hari?
            </label>
            <select
              value={assignDay}
              onChange={(e) => setAssignDay(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
            >
              <option value={0}>Simpan dulu (Belum)</option>
              {Array.from({ length: days }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Hari {i + 1}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">
              Catatan singkat
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tips parkir, antrean, menu wajib, dll."
              className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm focus:border-[var(--color-teal)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex items-center gap-2 pt-1">
            <input
              id="customRainSafe"
              type="checkbox"
              checked={rainSafe}
              onChange={(e) => setRainSafe(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-teal)]"
            />
            <label htmlFor="customRainSafe" className="text-xs font-medium text-[var(--color-ink)]">
              Aman dikunjungi saat hujan (indoor / beratap)
            </label>
          </div>

          {error && (
            <div className="sm:col-span-2 rounded-xl bg-[var(--color-coral-soft)] px-3 py-2 text-xs font-semibold text-[var(--color-coral-dark)]">
              {error}
            </div>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--color-line)] px-4 py-2 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-sand)]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--color-coral)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--color-coral-dark)]"
            >
              Simpan Destinasi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
