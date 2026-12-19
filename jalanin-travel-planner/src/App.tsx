import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarRange,
  Compass,
  LayoutGrid,
  TrainFront,
} from 'lucide-react';
import { DESTINATIONS } from './data/destinations';
import { HOTELS } from './data/hotels';
import { TRIP_PRESETS } from './data/presets';
import { computeBudget } from './lib/budget';
import { TripPace, buildItinerary, generateSuggestedItinerary, optimizeDayOrder } from './lib/planner';
import {
  copyToClipboard,
  decodeStateFromHash,
  encodeStateToHash,
  makeId,
  rpShort,
} from './lib/utils';
import { DailyWeather, fetchTripWeather } from './lib/weather';
import {
  Destination,
  Hotel,
  SelectedTransitLeg,
  TripPreset,
  TripSettings,
  TripState,
} from './types';
import { ExploreTab } from './components/ExploreTab';
import { HotelsTab } from './components/HotelsTab';
import { ItineraryBudgetTab } from './components/ItineraryBudgetTab';
import { OverviewTab } from './components/OverviewTab';
import { TransitTab } from './components/TransitTab';

const STORAGE_KEY = 'jalanin_planner_v1';

function buildStateFromPreset(preset: TripPreset): TripState {
  const baseSettings: TripSettings = {
    tripTitle: preset.settings.tripTitle ?? preset.title,
    startDate: '',
    people: preset.settings.people ?? 2,
    days: preset.settings.days ?? 3,
    nights: preset.settings.nights ?? 2,
    rooms: preset.settings.rooms ?? 1,
    startTime: preset.settings.startTime ?? '08:00',
    roadCondition: 'Normal',
    spareTimePct: 25,
    dailyExtraFood: 50000,
    foodBudgetMode: 'auto',
    emergencyPct: 10,
    seasonMultiplier: preset.settings.seasonMultiplier ?? 1.2,
    localTransportId: preset.settings.localTransportId ?? 'online',
    activeCityFilter: preset.settings.activeCityFilter ?? 'Bandung',
    selectedHotelIdsByCity: { ...(preset.settings.selectedHotelIdsByCity ?? {}) },
    defaultHotelId: preset.settings.defaultHotelId ?? 'h-bdg-deluxe-braga',
    returnToHotelTimeIncluded: true,
    formulaLocale: 'id',
  };

  const orderByDay = new Map<number, number>();
  const stops = preset.stops.map((s) => {
    const nextOrd = (orderByDay.get(s.day) ?? 0) + 1;
    orderByDay.set(s.day, nextOrd);
    return { destinationId: s.id, day: s.day, order: nextOrd };
  });

  const transits: SelectedTransitLeg[] = preset.transits.map((t) => ({
    ...t,
    id: makeId('tr'),
  }));

  return {
    settings: baseSettings,
    stops,
    transits,
    customDestinations: [],
    customHotels: [],
    activeTab: 'overview',
    presetAppliedId: preset.id,
  };
}

function loadInitialState(): TripState {
  // 1. Check URL share hash first
  if (window.location.hash.startsWith('#plan=')) {
    const decoded = decodeStateFromHash<Partial<TripState>>(window.location.hash);
    if (decoded && decoded.settings) {
      const base = buildStateFromPreset(TRIP_PRESETS[0]);
      return {
        ...base,
        ...decoded,
        settings: { ...base.settings, ...decoded.settings },
        stops: Array.isArray(decoded.stops) ? decoded.stops : base.stops,
        transits: Array.isArray(decoded.transits) ? decoded.transits : base.transits,
        customDestinations: Array.isArray(decoded.customDestinations) ? decoded.customDestinations : [],
        customHotels: Array.isArray(decoded.customHotels) ? decoded.customHotels : [],
        activeTab: 'itinerary',
      };
    }
  }

  // 2. Check localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TripState>;
      if (parsed && parsed.settings) {
        const base = buildStateFromPreset(TRIP_PRESETS[0]);
        return {
          ...base,
          ...parsed,
          settings: { ...base.settings, ...parsed.settings },
          stops: Array.isArray(parsed.stops) ? parsed.stops : base.stops,
          transits: Array.isArray(parsed.transits) ? parsed.transits : base.transits,
          customDestinations: Array.isArray(parsed.customDestinations) ? parsed.customDestinations : [],
          customHotels: Array.isArray(parsed.customHotels) ? parsed.customHotels : [],
        };
      }
    }
  } catch {
    // ignore corrupted cache
  }

  // 3. Default to Jakarta–Bandung via Whoosh!
  return buildStateFromPreset(TRIP_PRESETS[0]);
}

export function App() {
  const [state, setState] = useState<TripState>(loadInitialState);
  const [weatherByDate, setWeatherByDate] = useState<Record<string, DailyWeather>>({});

  // Persist to localStorage automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  const allDestinations = useMemo(
    () => [...state.customDestinations, ...DESTINATIONS],
    [state.customDestinations]
  );
  const allHotels = useMemo(
    () => [...state.customHotels, ...HOTELS],
    [state.customHotels]
  );

  const itinerary = useMemo(
    () =>
      buildItinerary(
        state.settings,
        state.stops,
        state.transits,
        allDestinations,
        allHotels
      ),
    [state.settings, state.stops, state.transits, allDestinations, allHotels]
  );

  const budget = useMemo(
    () => computeBudget(state.settings, itinerary.days, itinerary.orphanStops),
    [state.settings, itinerary.days, itinerary.orphanStops]
  );

  // Fetch optional free weather forecast from Open-Meteo when user sets startDate
  const weatherAnchor = itinerary.days[0]?.hotel ?? allHotels[0];
  useEffect(() => {
    let alive = true;
    if (!state.settings.startDate || !weatherAnchor) {
      setWeatherByDate({});
      return;
    }
    fetchTripWeather(
      weatherAnchor.lat,
      weatherAnchor.lng,
      state.settings.startDate,
      state.settings.days
    ).then((data) => {
      if (alive) setWeatherByDate(data);
    });
    return () => {
      alive = false;
    };
  }, [state.settings.startDate, state.settings.days, weatherAnchor?.lat, weatherAnchor?.lng]);

  const updateSettings = (patch: Partial<TripSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const applyPreset = (preset: TripPreset) => {
    const next = buildStateFromPreset(preset);
    setState((prev) => ({
      ...next,
      customDestinations: prev.customDestinations,
      customHotels: prev.customHotels,
      settings: {
        ...next.settings,
        startDate: prev.settings.startDate,
        formulaLocale: prev.settings.formulaLocale,
      },
      activeTab: preset.id === 'blank' ? 'explore' : 'itinerary',
    }));
  };

  const setStopDay = (destinationId: string, day: number) => {
    setState((prev) => {
      const rest = prev.stops.filter((s) => s.destinationId !== destinationId);
      if (day <= 0) {
        return { ...prev, stops: rest };
      }
      const inTarget = rest.filter((s) => s.day === day);
      const maxOrder = inTarget.reduce((m, s) => Math.max(m, s.order), 0);
      return {
        ...prev,
        stops: [...rest, { destinationId, day, order: maxOrder + 1 }],
      };
    });
  };

  const moveStop = (day: number, destinationId: string, dir: -1 | 1) => {
    setState((prev) => {
      const dayItems = prev.stops
        .filter((s) => s.day === day)
        .sort((a, b) => a.order - b.order);
      const idx = dayItems.findIndex((s) => s.destinationId === destinationId);
      const swapIdx = idx + dir;
      if (idx < 0 || swapIdx < 0 || swapIdx >= dayItems.length) return prev;
      const reordered = [...dayItems];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);
      const orderMap = new Map(reordered.map((item, i) => [item.destinationId, i + 1]));
      return {
        ...prev,
        stops: prev.stops.map((s) =>
          s.day === day && orderMap.has(s.destinationId)
            ? { ...s, order: orderMap.get(s.destinationId)! }
            : s
        ),
      };
    });
  };

  const swapWithPlanB = (destinationId: string, planBDestId: string) => {
    setState((prev) => {
      const target = prev.stops.find((s) => s.destinationId === destinationId);
      if (!target) return prev;
      const cleaned = prev.stops.filter(
        (s) => s.destinationId !== destinationId && s.destinationId !== planBDestId
      );
      return {
        ...prev,
        stops: [...cleaned, { destinationId: planBDestId, day: target.day, order: target.order }],
      };
    });
  };

  const updateStopDetails = (
    destinationId: string,
    patch: { customDurationMin?: number; customStartTime?: string; customNote?: string }
  ) => {
    setState((prev) => ({
      ...prev,
      stops: prev.stops.map((s) =>
        s.destinationId === destinationId ? { ...s, ...patch } : s
      ),
    }));
  };

  const generatePlan = (cities: string[], daysCount: number, pace: TripPace, rainSafeOnly: boolean) => {
    const generated = generateSuggestedItinerary({
      cities,
      days: daysCount,
      pace,
      rainSafeOnly,
      allDestinations,
      allHotels,
    });
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        tripTitle: generated.tripTitle,
        days: daysCount,
        nights: generated.nights,
        activeCityFilter: cities.length === 1 ? cities[0] : 'Semua',
        selectedHotelIdsByCity: {
          ...prev.settings.selectedHotelIdsByCity,
          ...generated.selectedHotelIdsByCity,
        },
        defaultHotelId: generated.defaultHotelId,
      },
      stops: generated.stops,
      transits: generated.transits.map((t) => ({ ...t, id: makeId('tr') })),
      activeTab: 'itinerary',
      presetAppliedId: undefined,
    }));
  };

  const optimizeDay = (day: number) => {
    setState((prev) => {
      const dayInfo = itinerary.days.find((d) => d.day === day);
      return {
        ...prev,
        stops: optimizeDayOrder(day, prev.stops, allDestinations, dayInfo?.hotel ?? null),
      };
    });
  };

  const resolveOrphans = (action: 'unschedule' | 'clamp') => {
    setState((prev) => {
      if (action === 'unschedule') {
        return {
          ...prev,
          stops: prev.stops.filter((s) => s.day <= prev.settings.days),
        };
      }
      const maxInLast = prev.stops
        .filter((s) => s.day === prev.settings.days)
        .reduce((m, s) => Math.max(m, s.order), 0);
      let cursor = maxInLast;
      return {
        ...prev,
        stops: prev.stops.map((s) => {
          if (s.day > prev.settings.days) {
            cursor += 1;
            return { ...s, day: prev.settings.days, order: cursor };
          }
          return s;
        }),
      };
    });
  };

  const selectHotelForCity = (city: string, hotelId: string) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        defaultHotelId: hotelId,
        selectedHotelIdsByCity: {
          ...prev.settings.selectedHotelIdsByCity,
          [city]: hotelId,
        },
      },
    }));
  };

  const addCustomDestination = (dest: Destination) => {
    setState((prev) => ({
      ...prev,
      customDestinations: [dest, ...prev.customDestinations],
    }));
  };

  const removeCustomDestination = (id: string) => {
    setState((prev) => ({
      ...prev,
      customDestinations: prev.customDestinations.filter((d) => d.id !== id),
      stops: prev.stops.filter((s) => s.destinationId !== id),
    }));
  };

  const addCustomHotel = (hotel: Hotel) => {
    setState((prev) => ({
      ...prev,
      customHotels: [hotel, ...prev.customHotels],
    }));
  };

  const removeCustomHotel = (id: string) => {
    setState((prev) => ({
      ...prev,
      customHotels: prev.customHotels.filter((h) => h.id !== id),
    }));
  };

  const addTransit = (leg: SelectedTransitLeg) => {
    setState((prev) => ({ ...prev, transits: [...prev.transits, leg] }));
  };

  const updateTransit = (id: string, patch: Partial<SelectedTransitLeg>) => {
    setState((prev) => ({
      ...prev,
      transits: prev.transits.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  const removeTransit = (id: string) => {
    setState((prev) => ({ ...prev, transits: prev.transits.filter((t) => t.id !== id) }));
  };

  const copyShareLink = async (): Promise<boolean> => {
    const encoded = encodeStateToHash({
      settings: state.settings,
      stops: state.stops,
      transits: state.transits,
      customDestinations: state.customDestinations,
      customHotels: state.customHotels,
    });
    const url = `${window.location.origin}${window.location.pathname}#plan=${encoded}`;
    return copyToClipboard(url);
  };

  const exportJson = () => JSON.stringify(state, null, 2);

  const importJson = (raw: string): boolean => {
    try {
      const parsed = JSON.parse(raw) as Partial<TripState>;
      if (!parsed.settings || !Array.isArray(parsed.stops)) return false;
      const base = buildStateFromPreset(TRIP_PRESETS[0]);
      setState({
        ...base,
        ...parsed,
        settings: { ...base.settings, ...parsed.settings },
        transits: Array.isArray(parsed.transits) ? parsed.transits : [],
        customDestinations: Array.isArray(parsed.customDestinations) ? parsed.customDestinations : [],
        customHotels: Array.isArray(parsed.customHotels) ? parsed.customHotels : [],
      });
      return true;
    } catch {
      return false;
    }
  };

  const totalScheduledStops = itinerary.days.reduce((s, d) => s + d.stops.length, 0);

  const navItems: { id: TripState['activeTab']; label: string; icon: React.ReactNode; badge?: string }[] = [
    { id: 'overview', label: 'Atur Trip', icon: <LayoutGrid className="h-4 w-4" /> },
    { id: 'explore', label: 'Jelajah', icon: <Compass className="h-4 w-4" />, badge: String(allDestinations.length) },
    { id: 'hotels', label: 'Hotel 3–5★', icon: <Building2 className="h-4 w-4" /> },
    {
      id: 'transit',
      label: 'Transit & Whoosh',
      icon: <TrainFront className="h-4 w-4" />,
      badge: state.transits.filter((t) => t.enabled).length ? String(state.transits.filter((t) => t.enabled).length) : undefined,
    },
    {
      id: 'itinerary',
      label: 'Jadwal & Export',
      icon: <CalendarRange className="h-4 w-4" />,
      badge: totalScheduledStops ? String(totalScheduledStops) : undefined,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--color-cream)] pb-16">
      {/* Header — Sunset Lagoon Warm Editorial */}
      <header className="bg-[var(--color-coral)] text-white">
        <div className="mx-auto max-w-6xl px-4 py-5 md:px-6 md:py-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-white/85">
                Jalanin · Pulau Jawa Travel Planner
              </p>
              <h1 className="mt-1 font-display text-2xl font-extrabold leading-tight md:text-3xl">
                {state.settings.tripTitle}
              </h1>
              <p className="mt-1 text-xs text-white/90 md:text-sm">
                Jakarta, Bandung (+ Whoosh), Surabaya, Jogja, Malang & Batu — santai, stabil, siap export Excel & Sheets.
              </p>
            </div>

            {/* Live Compact KPI Strip */}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <div className="rounded-2xl bg-white/15 px-3.5 py-2 backdrop-blur-xs">
                <div className="text-[10px] font-medium uppercase tracking-wider text-white/80">
                  Total Estimasi
                </div>
                <div className="font-display text-base font-bold tabular-nums">
                  {rpShort(budget.total)}
                </div>
              </div>
              <div className="rounded-2xl bg-white/15 px-3.5 py-2 backdrop-blur-xs">
                <div className="text-[10px] font-medium uppercase tracking-wider text-white/80">
                  Per Orang
                </div>
                <div className="font-display text-base font-bold tabular-nums">
                  {rpShort(budget.perPerson)}
                </div>
              </div>
              <div className="rounded-2xl bg-white/15 px-3.5 py-2 backdrop-blur-xs">
                <div className="text-[10px] font-medium uppercase tracking-wider text-white/80">
                  Jarak Lokal
                </div>
                <div className="font-display text-base font-bold tabular-nums">
                  ±{itinerary.totalKm.toFixed(0)} km
                </div>
              </div>
              <div
                className={`rounded-2xl px-3.5 py-2 backdrop-blur-xs ${
                  itinerary.totalWarnings > 0 ? 'bg-[var(--color-sun)] text-white' : 'bg-white/15'
                }`}
              >
                <div className="text-[10px] font-medium uppercase tracking-wider opacity-90">
                  Status Jadwal
                </div>
                <div className="inline-flex items-center gap-1 font-display text-base font-bold tabular-nums">
                  {itinerary.totalWarnings > 0 ? (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" /> {itinerary.totalWarnings} cek
                    </>
                  ) : (
                    'Aman ✓'
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Sticky Navigation Tabs */}
      <nav className="no-print sticky top-0 z-30 border-b border-[var(--color-line)] bg-[var(--color-cream)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-4 py-2.5 no-scrollbar md:px-6">
          {navItems.map((item) => {
            const active = state.activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setState((prev) => ({ ...prev, activeTab: item.id }))}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all ${
                  active
                    ? 'bg-[var(--color-teal)] text-white shadow-xs'
                    : 'bg-white text-[var(--color-ink)] ring-1 ring-[var(--color-line)] hover:bg-[var(--color-teal-soft)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                      active ? 'bg-white/25 text-white' : 'bg-[var(--color-sand)] text-[var(--color-muted)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 pt-5 md:px-6">
        {state.activeTab === 'overview' && (
          <OverviewTab
            settings={state.settings}
            budget={budget}
            orphanStops={itinerary.orphanStops}
            activePresetId={state.presetAppliedId}
            availableCities={Array.from(new Set(allDestinations.map((d) => d.city)))}
            onUpdateSettings={updateSettings}
            onApplyPreset={applyPreset}
            onGeneratePlan={generatePlan}
            onResolveOrphans={resolveOrphans}
            onGoToTab={(tab) => setState((prev) => ({ ...prev, activeTab: tab }))}
          />
        )}

        {state.activeTab === 'explore' && (
          <ExploreTab
            settings={state.settings}
            destinations={allDestinations}
            hotels={allHotels}
            stops={state.stops}
            onSetStopDay={setStopDay}
            onAddCustomDestination={addCustomDestination}
            onRemoveCustomDestination={removeCustomDestination}
            onUpdateSettings={updateSettings}
          />
        )}

        {state.activeTab === 'hotels' && (
          <HotelsTab
            settings={state.settings}
            hotels={allHotels}
            destinations={allDestinations}
            stops={state.stops}
            onSelectHotelForCity={selectHotelForCity}
            onAddCustomHotel={addCustomHotel}
            onRemoveCustomHotel={removeCustomHotel}
          />
        )}

        {state.activeTab === 'transit' && (
          <TransitTab
            settings={state.settings}
            transits={state.transits}
            onAddTransit={addTransit}
            onUpdateTransit={updateTransit}
            onRemoveTransit={removeTransit}
          />
        )}

        {state.activeTab === 'itinerary' && (
          <ItineraryBudgetTab
            settings={state.settings}
            days={itinerary.days}
            budget={budget}
            stops={state.stops}
            destinations={allDestinations}
            hotels={allHotels}
            weatherByDate={weatherByDate}
            onMoveStop={moveStop}
            onSetStopDay={setStopDay}
            onUpdateStopDetails={updateStopDetails}
            onSwapWithPlanB={swapWithPlanB}
            onOptimizeDay={optimizeDay}
            onResetSchedule={() => setState((prev) => ({ ...prev, stops: [] }))}
            onUpdateSettings={updateSettings}
            onCopyShareLink={copyShareLink}
            onExportJson={exportJson}
            onImportJson={importJson}
          />
        )}
      </main>

      {/* Honest Reference Footer */}
      <footer className="mx-auto mt-10 max-w-6xl px-4 text-center text-[11.5px] leading-relaxed text-[var(--color-muted)] md:px-6">
        <p>
          Semua harga hotel, tiket wisata, dan tarif Whoosh/KAI adalah <strong>estimasi referensi</strong> yang bisa kamu ubah langsung. Foto diambil otomatis dari Wikipedia bila tersedia; peta memakai OpenStreetMap + Google Maps; prakiraan cuaca dari Open-Meteo (maks 16 hari ke depan). Selalu cek ulang jam buka & harga real-time di aplikasi resmi sebelum berangkat.
        </p>
      </footer>
    </div>
  );
}

export default App;
