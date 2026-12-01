import React, { useEffect, useMemo, useState } from 'react';
import { Check, Landmark, Play, Radio, SlidersHorizontal, Star, Tv } from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
} from '../../types';
import { useAppStore, type EleccionesSubTab } from '../../store/useAppStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface Elecciones29NWorldViewProps {
  lang: AppLanguage;
  externalSearchQuery?: string;
  activeVideoRawUrl?: string;
  activeMultiUrls?: string[];
  activeMultiCount?: number;
  loadingItemId?: string | null;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (item: FavoriteChannelItem) => void;
  onPlayTdtChannel: (
    channel: SpanishTdtChannel,
    trackIndex?: number,
    liveHint?: { isLive?: boolean; label?: string }
  ) => void;
  onPlaySecondaryChannel: (src: MultiScreenSourceInput) => void;
  onLaunchMultiMatchPreset: (sources: MultiScreenSourceInput[]) => void;
  onCloseAllMultiScreens: () => void;
}

interface PartyBench {
  id: string;
  name: string;
  seats: number;
  pct: number;
  color: string;
  bloc: 'left' | 'right' | 'regional';
}

interface RegionRow {
  id: string;
  name: string;
  ccaa: string;
  scrutinyPct: number;
  totalSeats: number;
  leader: string;
  runnerUp: string;
}

const PARTY_PROJECTION: PartyBench[] = [
  { id: 'pp', name: 'PP', seats: 137, pct: 33.1, color: '#0056A3', bloc: 'right' },
  { id: 'psoe', name: 'PSOE', seats: 121, pct: 31.7, color: '#E30613', bloc: 'left' },
  { id: 'vox', name: 'VOX', seats: 33, pct: 12.4, color: '#63BE21', bloc: 'right' },
  { id: 'sumar', name: 'SUMAR', seats: 31, pct: 12.3, color: '#E51C73', bloc: 'left' },
  { id: 'erc', name: 'ERC', seats: 7, pct: 1.9, color: '#FFB232', bloc: 'regional' },
  { id: 'junts', name: 'JUNTS', seats: 7, pct: 1.6, color: '#00C3B2', bloc: 'regional' },
  { id: 'bildu', name: 'EH Bildu', seats: 6, pct: 1.4, color: '#A6D038', bloc: 'left' },
  { id: 'pnv', name: 'EAJ-PNV', seats: 5, pct: 1.1, color: '#008E46', bloc: 'regional' },
  { id: 'bng', name: 'BNG', seats: 1, pct: 0.6, color: '#7AC1E4', bloc: 'left' },
  { id: 'cca', name: 'CCa', seats: 1, pct: 0.5, color: '#FFD100', bloc: 'regional' },
  { id: 'upn', name: 'UPN', seats: 1, pct: 0.2, color: '#2B5B9A', bloc: 'right' },
];

const REGION_ROWS: RegionRow[] = [
  { id: 'madrid', name: 'Madrid', ccaa: 'Comunidad de Madrid', scrutinyPct: 99.4, totalSeats: 37, leader: 'PP (16)', runnerUp: 'PSOE (10)' },
  { id: 'barcelona', name: 'Barcelona', ccaa: 'Catalunya', scrutinyPct: 98.8, totalSeats: 32, leader: 'PSC (13)', runnerUp: 'Sumar (5)' },
  { id: 'valencia', name: 'Valencia', ccaa: 'Comunitat Valenciana', scrutinyPct: 99.1, totalSeats: 16, leader: 'PP (6)', runnerUp: 'PSOE (5)' },
  { id: 'sevilla', name: 'Sevilla', ccaa: 'Andalucía', scrutinyPct: 99.6, totalSeats: 12, leader: 'PSOE (5)', runnerUp: 'PP (4)' },
  { id: 'bizkaia', name: 'Bizkaia', ccaa: 'Euskadi', scrutinyPct: 99.9, totalSeats: 8, leader: 'PNV (2)', runnerUp: 'PSOE (2)' },
  { id: 'coruna', name: 'A Coruña', ccaa: 'Galicia', scrutinyPct: 99.2, totalSeats: 8, leader: 'PP (4)', runnerUp: 'PSOE (2)' },
  { id: 'malaga', name: 'Málaga', ccaa: 'Andalucía', scrutinyPct: 98.9, totalSeats: 11, leader: 'PP (5)', runnerUp: 'PSOE (3)' },
  { id: 'zaragoza', name: 'Zaragoza', ccaa: 'Aragón', scrutinyPct: 99.5, totalSeats: 7, leader: 'PP (3)', runnerUp: 'PSOE (2)' },
];

const DESK_CHANNEL_IDS = ['tdt-lasexta', 'tdt-la1', 'tdt-antena3', 'tdt-24h', 'tdt-3cat'];

export const Elecciones29NWorldView: React.FC<Elecciones29NWorldViewProps> = ({
  lang,
  externalSearchQuery = '',
  activeVideoRawUrl = '',
  activeMultiUrls = [],
  activeMultiCount = 0,
  loadingItemId = null,
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlayTdtChannel,
  onPlaySecondaryChannel,
  onLaunchMultiMatchPreset,
  onCloseAllMultiScreens,
}) => {
  const activeTab = useAppStore((s) => s.eleccionesTab);
  const setActiveTab = useAppStore((s) => s.setEleccionesTab);

  const [tdtChannels, setTdtChannels] = useState<SpanishTdtChannel[]>([]);
  const [selectedParties, setSelectedParties] = useState<string[]>(['psoe', 'sumar']);
  const [swingSlider, setSwingSlider] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    fetch('/api/tdt/channels')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!mounted || !Array.isArray(data?.channels)) return;
        const map = new Map<string, SpanishTdtChannel>(
          data.channels.map((c: SpanishTdtChannel) => [c.id, c])
        );
        const picked = DESK_CHANNEL_IDS.map((id) => map.get(id)).filter(
          (ch): ch is SpanishTdtChannel => Boolean(ch && ch.channels && ch.channels.length > 0)
        );
        setTdtChannels(picked);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const query = externalSearchQuery.trim().toLowerCase();

  const filteredChannels = useMemo(() => {
    if (!query) return tdtChannels;
    return tdtChannels.filter((c) =>
      `${c.name} ${c.category || ''} ${c.description || ''}`.toLowerCase().includes(query)
    );
  }, [tdtChannels, query]);

  const filteredRegions = useMemo(() => {
    if (!query) return REGION_ROWS;
    return REGION_ROWS.filter((r) =>
      `${r.name} ${r.ccaa} ${r.leader} ${r.runnerUp}`.toLowerCase().includes(query)
    );
  }, [query]);

  const pactSeats = useMemo(() => {
    const selectedSet = new Set(selectedParties);
    return PARTY_PROJECTION.reduce((acc, p) => (selectedSet.has(p.id) ? acc + p.seats : acc), 0);
  }, [selectedParties]);

  const simulatedProjection = useMemo(() => {
    if (swingSlider === 0) return PARTY_PROJECTION;
    return PARTY_PROJECTION.map((p) => {
      if (p.id === 'pp') return { ...p, seats: Math.max(95, p.seats + swingSlider) };
      if (p.id === 'psoe') return { ...p, seats: Math.max(90, p.seats - swingSlider) };
      return p;
    });
  }, [swingSlider]);

  const togglePartyInPact = (id: string) => {
    triggerHaptic('light');
    setSelectedParties((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleLaunchElectionWall = () => {
    triggerHaptic('medium');
    const sources: MultiScreenSourceInput[] = tdtChannels.slice(0, 4).map((ch) => ({
      title: ch.name,
      sourceUrl: ch.channels[0].sourceUrl,
      subtitle: ch.description || ch.network,
    }));
    if (sources.length > 0) {
      onLaunchMultiMatchPreset(sources);
    }
  };

  const tabs: Array<{ id: EleccionesSubTab; label: string }> = [
    { id: 'escrutinio', label: pickLang(lang, { es: 'Escrutinio', ca: 'Escrutini', en: 'Count' }) },
    { id: 'pactometro', label: pickLang(lang, { es: 'Pactómetro', ca: 'Pactòmetre', en: 'Coalitions' }) },
    { id: 'provincias', label: pickLang(lang, { es: 'Provincias', ca: 'Províncies', en: 'Provinces' }) },
    { id: 'simulador', label: pickLang(lang, { es: 'Simulador', ca: 'Simulador', en: 'Swing Sim' }) },
    { id: 'canales', label: pickLang(lang, { es: 'Canales TV', ca: 'Canals TV', en: 'Live TV' }) },
  ];

  return (
    <div className="space-y-5 pb-10">
      {/* Summary Header Banner */}
      <section className="rounded-xl bg-[#0A0A0F] border border-white/[0.1] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center text-rose-300 shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Especial 29N · Congreso y Directo TV',
                  ca: 'Especial 29N · Congrés i Directe TV',
                  en: '29N Special · Parliament & Live TV',
                })}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/30 text-[10px] font-mono font-bold text-rose-200 uppercase">
                176 Mayoría
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              350 escaños totales · Seguimiento en vivo con laSexta, La 1, Antena 3, 24h y TV3
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {tdtChannels.length >= 2 && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={handleLaunchElectionWall}
              className="min-h-10 px-3.5 rounded-lg rtv-cta-primary text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Multi-TV 4×</span>
            </button>
          )}
          {activeMultiCount > 1 && (
            <button
              type="button"
              onClick={onCloseAllMultiScreens}
              className="min-h-10 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              Cerrar Multi ({activeMultiCount})
            </button>
          )}
        </div>
      </section>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#09090D] border border-white/[0.08]">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                setActiveTab(tab.id);
              }}
              className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? 'rtv-cta-primary text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {(activeTab === 'escrutinio' || activeTab === 'simulador') && (
        <section className="space-y-3">
          {activeTab === 'simulador' && (
            <div className="rounded-xl bg-[#0B0C12] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                  Desplazamiento PP ↔ PSOE: {swingSlider > 0 ? `+${swingSlider} PP` : swingSlider < 0 ? `+${Math.abs(swingSlider)} PSOE` : 'Base'}
                </span>
                <button
                  type="button"
                  onClick={() => setSwingSlider(0)}
                  className="text-xs text-violet-300 hover:text-white cursor-pointer"
                >
                  Restablecer
                </button>
              </div>
              <input
                type="range"
                min={-25}
                max={25}
                value={swingSlider}
                onChange={(e) => setSwingSlider(Number(e.target.value))}
                className="w-full accent-[#7C3AED] cursor-pointer"
                aria-label="Simulador de escaños"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {simulatedProjection.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-[#0A0A0F] border border-white/[0.08] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-8 rounded-sm shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm text-white truncate">{p.name}</p>
                    <p className="text-xs text-zinc-400 tabular-nums">{p.pct.toFixed(1)}% voto</p>
                  </div>
                </div>
                <span className="font-mono font-bold text-xl text-white tabular-nums">
                  {p.seats}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'pactometro' && (
        <section className="rounded-xl bg-[#0A0A0F] border border-white/[0.09] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-400">Suma seleccionada</p>
              <p className="font-display font-bold text-2xl text-white tabular-nums">
                {pactSeats} <span className="text-sm font-normal text-zinc-400">/ 176 mayoría absoluta</span>
              </p>
            </div>
            <span
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                pactSeats >= 176
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : 'bg-zinc-900 border-white/10 text-zinc-300'
              }`}
            >
              {pactSeats >= 176 ? 'Mayoría alcanzada' : `Faltan ${176 - pactSeats} escaños`}
            </span>
          </div>

          <div className="h-3 rounded-lg bg-zinc-900 overflow-hidden relative border border-white/10">
            <div
              className={`h-full transition-all duration-300 ${
                pactSeats >= 176 ? 'bg-emerald-500' : 'bg-[#7C3AED]'
              }`}
              style={{ width: `${Math.min(100, (pactSeats / 350) * 100)}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white/80"
              style={{ left: `${(176 / 350) * 100}%` }}
              title="176 mayoría absoluta"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PARTY_PROJECTION.map((p) => {
              const active = selectedParties.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => togglePartyInPact(p.id)}
                  className={`min-h-12 px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer transition-all ${
                    active
                      ? 'bg-white/[0.1] border-white/35 text-white'
                      : 'bg-[#07070A] border-white/[0.08] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
                    <span className="text-xs font-bold truncate">{p.name}</span>
                  </span>
                  <span className="flex items-center gap-1 text-xs font-mono shrink-0">
                    {p.seats}
                    {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === 'provincias' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {filteredRegions.map((row) => (
            <div
              key={row.id}
              className="rounded-xl bg-[#0A0A0F] border border-white/[0.08] p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-display font-bold text-sm text-white">{row.name}</p>
                <span className="text-[11px] font-mono text-emerald-300 tabular-nums">
                  {row.scrutinyPct}% escrutado
                </span>
              </div>
              <p className="text-xs text-zinc-400">{row.ccaa} · {row.totalSeats} escaños</p>
              <p className="text-xs text-zinc-200 pt-1">
                1º {row.leader} · 2º {row.runnerUp}
              </p>
            </div>
          ))}
        </section>
      )}

      {/* Live TV Coverage Section (always accessible below or in canales tab) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
            <Radio className="w-4 h-4 text-rose-400" />
            <span>Cadenas TV en Directo</span>
          </h3>
          <span className="text-xs text-zinc-400">{filteredChannels.length} señales TDT</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredChannels.map((ch) => {
            const favId = ch.id;
            const fav = isChannelFavorited(favId);
            const firstTrack = ch.channels[0];
            const isPlayingPrimary = Boolean(
              firstTrack?.sourceUrl && activeVideoRawUrl === firstTrack.sourceUrl
            );
            const isInMulti = Boolean(
              firstTrack?.sourceUrl && activeMultiUrls.includes(firstTrack.sourceUrl)
            );
            const isBusy = loadingItemId === ch.id;

            return (
              <div
                key={ch.id}
                className={`rounded-xl bg-[#0A0A0F] border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                  isPlayingPrimary || isInMulti
                    ? 'border-[#7C3AED]/70 bg-[#120E1D]'
                    : 'border-white/[0.08] hover:border-white/20'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-sm text-white truncate">{ch.name}</p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {ch.description || ch.category || 'Informativos en directo'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onToggleChannelFavorite({
                        favId,
                        title: ch.name,
                        channelLabel: ch.network || ch.name,
                        channelUrl: firstTrack?.sourceUrl || '',
                        competition: 'Especial 29N',
                        sport: 'tdt',
                        poster: ch.logoUrl,
                        addedAt: Date.now(),
                      })
                    }
                    aria-label="Favorito"
                    className={`min-h-10 min-w-10 rounded-lg border flex items-center justify-center cursor-pointer ${
                      fav
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                        : 'bg-white/[0.04] border-white/10 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                  </button>

                  {firstTrack && (
                    <button
                      type="button"
                      onClick={() =>
                        onPlaySecondaryChannel({
                          title: ch.name,
                          sourceUrl: firstTrack.sourceUrl,
                          subtitle: ch.description || ch.network,
                        })
                      }
                      className="min-h-10 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
                      title="Añadir a multipantalla"
                    >
                      +Multi
                    </button>
                  )}

                  <button
                    type="button"
                    data-tv-focusable="true"
                    disabled={isBusy}
                    onClick={() => {
                      triggerHaptic('medium');
                      onPlayTdtChannel(ch, 0, { isLive: true, label: ch.name });
                    }}
                    className="min-h-10 px-3 rounded-lg rtv-cta-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{isBusy ? '...' : 'Ver'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
