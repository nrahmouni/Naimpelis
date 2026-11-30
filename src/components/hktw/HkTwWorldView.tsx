import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Play, Radio, RefreshCw, Search, Star, Trophy, Tv, X } from 'lucide-react';
import type { AppLanguage, FavoriteChannelItem, SpanishTdtChannel } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId, sanitizeItemKey } from '../../utils/storage';
import { ChannelLogoBadge } from '../ui/ChannelLogoBadge';
import { FlagBadgeSvg } from '../ui/LanguageBadge';
import { MagneticTiltCard } from '../ui/MagneticTiltCard';

interface HkTwWorldViewProps {
  lang: AppLanguage;
  externalSearchQuery?: string;
  activeVideoRawUrl?: string;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlayTdtChannel: (ch: SpanishTdtChannel, signalIdx: number, liveHint?: string) => void;
}

type HkTwFilterTab = 'all' | 'hk' | 'tw' | 'sports' | 'general';

let cachedHkTwChannels: SpanishTdtChannel[] = [];

async function fetchJsonSafe(
  url: string,
  timeoutMs = 12000
): Promise<{ channels?: SpanishTdtChannel[] } | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return null;
    return (await res.json()) as { channels?: SpanishTdtChannel[] };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isHkOrTwChannel(ch: SpanishTdtChannel): boolean {
  const hay = `${ch.name} ${ch.network} ${ch.description || ''}`;
  if (/\bright\s*now\s*tv\b|\bsky\s*sports\b|\bsky\s*cinema\b/i.test(hay)) {
    return false;
  }
  if (
    /^\s*(?:\[[A-Z]{2,3}\]|\|?(?:CA|PL|FR|DE|IT|ES|UK|GB|IE|US|PT|BR|AR|RU|RUS|GR|TR|NL|BE|RO|BG|TH|IN|PK|MX|CO|CL|BD|BH|CH|CZ|SE|NO|DK|FI)\|?[\s:|\-])/.test(
      ch.name || ''
    ) &&
    !/\b(?:hong\s*kong|taiwan|taiw[aá]n)\b|香港|翡翠|台灣|臺灣|愛爾達|台視|中視|華視|民視|中天|三立/i.test(hay)
  ) {
    return false;
  }
  const cc = String(ch.countryCode || '').toUpperCase();
  if (cc === 'HK' || cc === 'TW') return true;
  if (ch.category === 'hk_tw_sports') return true;
  if (
    ch.id.startsWith('hktw-') ||
    ch.id.startsWith('prov-hk-') ||
    ch.id.startsWith('prov-tw-') ||
    ch.id.startsWith('live-hk-') ||
    ch.id.startsWith('live-tw-')
  ) {
    return true;
  }
  return /\b(?:now\s*sports|now\s*tv\s*(?:hk|hong\s*kong|sports)|now\s*player|bein.*hk|elta|hami|chunghwa|mod.*(?:tw|taiwan)|tvb|jade|pearl|viutv|viu\s*tv|rthk|hoy\s*tv|dazn\s*tw|eleven\s*sports\s*tw|videoland|formosa\s*tv|ebc|cti|set\s*tv|setn|tvbs|hong\s*kong|taiwan|taiw[aá]n)\b|香港|翡翠|明珠|無線|無綫|有線|港台|粵語|廣東話|台灣|臺灣|愛爾達|緯來|博斯|台視|中視|華視|民視|三立|東森|中天|公視|年代|繁體/i.test(
    hay
  );
}

function isHkTwSportsChannel(ch: SpanishTdtChannel): boolean {
  if (ch.category === 'hk_tw_sports') return true;
  return /\b(?:sport|sports|now\s*sports|now\s*player|now\s*63\d|now\s*64\d|elta|hami|bein|dazn|eleven|fox\s*sports|espn|premier|football|soccer|nba|f1|motor|race|golf|tennis|champions)\b|體育|体育|運動|运动|緯來體育|緯來育樂|博斯|愛爾達|高爾夫|賽馬/i.test(
    `${ch.name} ${ch.network} ${ch.description || ''}`
  );
}

function isHongKongChannel(ch: SpanishTdtChannel): boolean {
  const cc = String(ch.countryCode || '').toUpperCase();
  if (cc === 'HK') return true;
  if (cc === 'TW') return false;
  return /\b(?:hk|hong\s*kong|now\s*sports|now\s*tv\s*(?:hk|hong\s*kong|sports)|now\s*player|tvb|jade|pearl|viutv|rthk|hoy\s*tv|bein.*hk)\b|香港|翡翠|明珠|無線|無綫|有線|港台|粵語|廣東話/i.test(
    `${ch.name} ${ch.network}`
  );
}

export const HkTwWorldView: React.FC<HkTwWorldViewProps> = ({
  lang,
  externalSearchQuery = '',
  activeVideoRawUrl = '',
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlayTdtChannel,
}) => {
  const [channels, setChannels] = useState<SpanishTdtChannel[]>(() => cachedHkTwChannels);
  const [loading, setLoading] = useState<boolean>(cachedHkTwChannels.length === 0);
  const [activeTab, setActiveTab] = useState<HkTwFilterTab>('all');
  const [localQuery, setLocalQuery] = useState('');
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);

  const loadChannels = useCallback(async (force = false) => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (force || cachedHkTwChannels.length === 0) {
      setLoading(true);
    }

    try {
      const [hkTwRes, tdtRes, worldRes] = await Promise.all([
        fetchJsonSafe('/api/providers/hktw-live', 12000),
        fetchJsonSafe('/api/catalog/tdt', 12000),
        fetchJsonSafe('/api/catalog/world-tv', 12000),
      ]);

      const mergedMap = new Map<string, SpanishTdtChannel>();
      const normalizeHkTwMergeKey = (name: string) => {
        const clean = String(name || '')
          .toLowerCase()
          .normalize('NFKC')
          .replace(/^\s*(?:\[[^\]]+\]|\|[^|]+\|)\s*/g, '')
          .replace(/\b(?:4k|uhd|fhd|hd|sd|1080p|720p)\b/gi, ' ')
          .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const eltaMatch = clean.match(/\belta(?:\s*sports?)?\s*([1-4])\b/);
        if (eltaMatch) return `elta sports ${eltaMatch[1]}`;
        return clean;
      };
      const pushList = (list?: SpanishTdtChannel[]) => {
        if (!Array.isArray(list)) return;
        for (const ch of list) {
          if (!ch?.id || !isHkOrTwChannel(ch)) continue;
          const mergeKey = normalizeHkTwMergeKey(ch.name) || ch.id;
          const existing = mergedMap.get(mergeKey);
          if (!existing) {
            mergedMap.set(mergeKey, { ...ch, channels: [...(ch.channels || [])] });
          } else if (Array.isArray(ch.channels)) {
            const seenUrls = new Set(existing.channels.map((s) => s.sourceUrl));
            for (const tr of ch.channels) {
              if (tr?.sourceUrl && !seenUrls.has(tr.sourceUrl)) {
                seenUrls.add(tr.sourceUrl);
                existing.channels.push(tr);
              }
            }
          }
        }
      };

      pushList(hkTwRes?.channels);
      pushList(tdtRes?.channels);
      pushList(worldRes?.channels);

      const list = Array.from(mergedMap.values()).sort((a, b) => {
        const aSport = isHkTwSportsChannel(a) ? 0 : 1;
        const bSport = isHkTwSportsChannel(b) ? 0 : 1;
        if (aSport !== bSport) return aSport - bSport;
        return b.channels.length - a.channels.length || a.name.localeCompare(b.name);
      });

      if (list.length > 0) {
        cachedHkTwChannels = list;
        retryCountRef.current = 0;
        setChannels(list);
      } else if (cachedHkTwChannels.length === 0 && retryCountRef.current < 3) {
        const delayMs = 2000 * Math.pow(2, retryCountRef.current);
        retryCountRef.current += 1;
        retryTimerRef.current = setTimeout(() => {
          void loadChannels(false);
        }, delayMs);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChannels(false);
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [loadChannels]);

  const effectiveQuery = (localQuery || externalSearchQuery).trim().toLowerCase();

  const counts = useMemo(() => {
    let hk = 0;
    let tw = 0;
    let sports = 0;
    let general = 0;
    for (const ch of channels) {
      if (isHongKongChannel(ch)) hk += 1;
      else tw += 1;
      if (isHkTwSportsChannel(ch)) sports += 1;
      else general += 1;
    }
    return { all: channels.length, hk, tw, sports, general };
  }, [channels]);

  const filteredChannels = useMemo(() => {
    return channels.filter((ch) => {
      if (activeTab === 'hk' && !isHongKongChannel(ch)) return false;
      if (activeTab === 'tw' && isHongKongChannel(ch)) return false;
      if (activeTab === 'sports' && !isHkTwSportsChannel(ch)) return false;
      if (activeTab === 'general' && isHkTwSportsChannel(ch)) return false;
      if (effectiveQuery) {
        const hay = `${ch.name} ${ch.network} ${ch.description || ''} ${ch.shortMark}`.toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }
      return true;
    });
  }, [channels, activeTab, effectiveQuery]);

  return (
    <div className="space-y-4 pb-20 sm:pb-8">
      {/* HEADER CARD */}
      <section className="rounded-xl bg-[#050509]/82 border border-white/[0.08] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <FlagBadgeSvg code="hk" className="w-5 h-3.5 shrink-0 rounded-[2px]" />
              <FlagBadgeSvg code="tw" className="w-5 h-3.5 shrink-0 rounded-[2px]" />
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Hong Kong y Taiwán · Directos 4K y FHD',
                  ca: 'Hong Kong i Taiwan · Directes 4K i FHD',
                  en: 'Hong Kong & Taiwan · Live 4K & FHD',
                  zh: '香港与台湾频道 · 4K/FHD 直播专区',
                })}
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              {pickLang(lang, {
                es: 'ELTA Sports Taiwán, beIN Sports HK, Hami Video, DAZN TW y canales generales en directo.',
                ca: 'ELTA Sports Taiwan, beIN Sports HK, Hami Video, DAZN TW i canals generals en directe.',
                en: 'ELTA Sports Taiwan, beIN Sports HK, Hami Video, DAZN TW and live TV channels.',
                zh: '汇聚全部服务器 ELTA 爱尔达体育、beIN HK、Hami Video、DAZN 台湾与翡翠台/纬来等直播频道。',
              })}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              void loadChannels(true);
            }}
            disabled={loading}
            className="min-h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[#2DD4BF]" />
            )}
            <span>
              {pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh', zh: '刷新' })}
            </span>
          </button>
        </div>

        {/* FILTER TABS */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {[
            {
              id: 'all' as const,
              label: pickLang(lang, { es: 'Todo', ca: 'Tot', en: 'All', zh: '全部' }),
              count: counts.all,
              flag: null,
              icon: Radio,
            },
            {
              id: 'sports' as const,
              label: pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports', zh: '体育直播' }),
              count: counts.sports,
              flag: null,
              icon: Trophy,
            },
            {
              id: 'hk' as const,
              label: lang === 'zh' ? '香港' : 'Hong Kong',
              count: counts.hk,
              flag: 'hk' as const,
              icon: null,
            },
            {
              id: 'tw' as const,
              label: lang === 'zh' ? '台湾' : 'Taiwán',
              count: counts.tw,
              flag: 'tw' as const,
              icon: null,
            },
            {
              id: 'general' as const,
              label: pickLang(lang, { es: 'TV General', ca: 'TV General', en: 'General TV', zh: '综合电视' }),
              count: counts.general,
              flag: null,
              icon: Tv,
            },
          ].map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(tab.id);
                }}
                className={`min-h-10 px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                  active
                    ? 'bg-[#0D9488] border-[#14B8A6] text-white shadow-[0_4px_14px_rgba(20,184,166,0.35)]'
                    : 'bg-[var(--bg-surface)] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                {tab.flag && <FlagBadgeSvg code={tab.flag} className="w-4 h-2.5 shrink-0" />}
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {/* SEARCH */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder={pickLang(lang, {
              es: 'Buscar ELTA, beIN HK, TVB, ViuTV, DAZN Taiwán...',
              ca: 'Cercar ELTA, beIN HK, TVB, ViuTV, DAZN Taiwan...',
              en: 'Search ELTA, beIN HK, TVB, ViuTV, DAZN Taiwan...',
            })}
            className="w-full min-h-11 pl-10 pr-10 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] focus:border-[#14B8A6] text-sm text-white placeholder:text-zinc-500 focus:outline-none transition-colors"
          />
          {localQuery && (
            <button
              type="button"
              onClick={() => setLocalQuery('')}
              aria-label="Limpiar búsqueda"
              className="min-w-8 min-h-8 rounded-xl hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* CHANNELS GRID */}
      {loading && filteredChannels.length === 0 ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#14B8A6]" />
        </div>
      ) : filteredChannels.length === 0 ? (
        <div className="py-10 px-4 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] text-center space-y-3">
          <p className="text-sm font-semibold text-zinc-200">
            {channels.length === 0
              ? pickLang(lang, {
                  es: 'Los canales de Hong Kong y Taiwán se están sincronizando con los servidores.',
                  ca: 'Els canals de Hong Kong i Taiwan s’estan sincronitzant amb els servidors.',
                  en: 'Hong Kong & Taiwan channels are syncing from servers.',
                })
              : pickLang(lang, {
                  es: 'No hay canales con este filtro o búsqueda.',
                  ca: 'No hi ha canals amb aquest filtre o cerca.',
                  en: 'No channels match this filter or search.',
                })}
          </p>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              if (channels.length === 0) {
                void loadChannels(true);
              } else {
                setLocalQuery('');
                setActiveTab('all');
              }
            }}
            className="min-h-11 px-4 rounded-xl bg-[#0D9488] hover:bg-[#14B8A6] text-xs font-bold text-white cursor-pointer active:scale-95 transition-all"
          >
            {channels.length === 0
              ? pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })
              : pickLang(lang, { es: 'Ver todos', ca: 'Veure tots', en: 'Show all' })}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredChannels.map((ch) => {
            const favId = sanitizeItemKey(
              buildChannelFavId(ch.channels[0]?.sourceUrl || ch.id, ch.name)
            );
            const faved = isChannelFavorited(favId);
            const isPlaying = Boolean(
              activeVideoRawUrl && ch.channels.some((s) => s.sourceUrl === activeVideoRawUrl)
            );
            const isHk = isHongKongChannel(ch);

            return (
              <MagneticTiltCard key={ch.id} className="h-full" maxTiltDeg={5} sheenTone="rgba(20, 184, 166, 0.16)">
                <div
                  className={`h-full rounded-lg border p-3 flex items-center justify-between gap-3 transition-all ${
                    isPlaying
                      ? 'bg-[#0D9488]/20 border-[#14B8A6] text-white'
                      : 'bg-[#050509]/80 hover:bg-[#0a0a14]/90 border-white/[0.08] hover:border-[#14B8A6]/50 text-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('success');
                      onPlayTdtChannel(ch, 0);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <ChannelLogoBadge channel={ch} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <FlagBadgeSvg
                          code={isHk ? 'hk' : 'tw'}
                          className="w-3.5 h-2.5 shrink-0 rounded-[1px]"
                        />
                        <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                          {ch.name}
                        </p>
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {ch.network || (isHk ? 'Hong Kong' : 'Taiwán')}
                      </p>
                      <p className="text-[10px] font-mono text-[#5EEAD4] mt-0.5 tabular-nums">
                        {ch.quality || 'HD'} · {Math.max(1, ch.channels.length)} señ.
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onToggleChannelFavorite({
                          favId,
                          title: ch.name,
                          channelLabel: ch.shortMark || ch.name.slice(0, 4).toUpperCase(),
                          channelUrl: ch.channels[0]?.sourceUrl || '',
                          competition: ch.network,
                          sport: isHkTwSportsChannel(ch) ? 'soccer' : 'tdt',
                        });
                      }}
                      aria-label={faved ? 'Quitar favorito' : 'Añadir favorito'}
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                        faved
                          ? 'bg-[#14B8A6]/20 border-[#14B8A6]/50 text-[#5EEAD4]'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${faved ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('success');
                        onPlayTdtChannel(ch, 0);
                      }}
                      aria-label={`Reproducir ${ch.name}`}
                      className="w-9 h-9 rounded-xl bg-[#0D9488] hover:bg-[#14B8A6] text-white flex items-center justify-center cursor-pointer active:scale-95 transition-all"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  </div>
                </div>
              </MagneticTiltCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
