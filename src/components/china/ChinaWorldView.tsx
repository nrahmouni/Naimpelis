import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Play, Radio, RefreshCw, Search, Star, Trophy, Tv, X } from 'lucide-react';
import type { AppLanguage, FavoriteChannelItem, SpanishTdtChannel } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId, sanitizeItemKey } from '../../utils/storage';
import { ChannelLogoBadge } from '../ui/ChannelLogoBadge';
import { FlagBadgeSvg } from '../ui/LanguageBadge';
import { MagneticTiltCard } from '../ui/MagneticTiltCard';

interface ChinaWorldViewProps {
  lang: AppLanguage;
  externalSearchQuery?: string;
  activeVideoRawUrl?: string;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlayTdtChannel: (ch: SpanishTdtChannel, signalIdx: number, liveHint?: string) => void;
}

type ChinaFilterTab = 'all' | 'sports' | 'cctv' | 'general';

let cachedChinaChannels: SpanishTdtChannel[] = [];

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

function isChinaChannel(ch: SpanishTdtChannel): boolean {
  const cc = String(ch.countryCode || '').toUpperCase();
  if (cc === 'HK' || cc === 'TW') return false;
  if (cc === 'CN') return true;
  if (ch.category === 'china_football') return true;
  if (
    ch.id.startsWith('cn-') ||
    ch.id.startsWith('china-') ||
    ch.id.startsWith('prov-zh-')
  ) {
    return true;
  }
  return /\b(?:cctv|cgtn|gdty|fyzq|migu|btv\s*\d*|tjtv|china|chinese|chn|hunan|zhejiang|jiangsu|dragon\s*tv|phoenix\s*tv)\b|央视|央視|卫视|卫視|风云足球|广东体育|五星体育|北京体育|天津体育|东方|湖南|浙江|江苏|咪咕|中国/i.test(
    `${ch.name} ${ch.network} ${ch.description || ''}`
  );
}

function isChinaSportsChannel(ch: SpanishTdtChannel): boolean {
  if (ch.category === 'china_football') return true;
  return /\b(?:cctv\s*5|cctv5|cctv\s*16|cctv16|gdty|fyzq|migu|btv\s*6|tjtv5|sport|sports|football|soccer|tennis|golf|nba|cba)\b|体育|足球|风云|五星体育|咪咕|奥林匹克/i.test(
    `${ch.name} ${ch.network} ${ch.description || ''}`
  );
}

function isCctvChannel(ch: SpanishTdtChannel): boolean {
  return /\bcctv|cgtn\b|央视|央視/i.test(`${ch.name} ${ch.network}`);
}

export const ChinaWorldView: React.FC<ChinaWorldViewProps> = ({
  lang,
  externalSearchQuery = '',
  activeVideoRawUrl = '',
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlayTdtChannel,
}) => {
  const [channels, setChannels] = useState<SpanishTdtChannel[]>(() => cachedChinaChannels);
  const [loading, setLoading] = useState<boolean>(cachedChinaChannels.length === 0);
  const [activeTab, setActiveTab] = useState<ChinaFilterTab>('all');
  const [localQuery, setLocalQuery] = useState('');
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);

  const loadChannels = useCallback(async (force = false) => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (force || cachedChinaChannels.length === 0) {
      setLoading(true);
    }

    try {
      const [chinaRes, tdtRes, worldRes] = await Promise.all([
        fetchJsonSafe('/api/providers/china-live', 12000),
        fetchJsonSafe('/api/catalog/tdt', 12000),
        fetchJsonSafe('/api/catalog/world-tv?country=cn', 12000),
      ]);

      const mergedMap = new Map<string, SpanishTdtChannel>();
      const normalizeNameKey = (name: string) =>
        String(name || '')
          .toLowerCase()
          .normalize('NFKC')
          .replace(/^\s*(?:\[[^\]]+\]|\|[^|]+\|)\s*/g, '')
          .replace(/\b(?:4k|uhd|fhd|hd|sd|1080p|720p)\b/gi, ' ')
          .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const pushList = (list?: SpanishTdtChannel[]) => {
        if (!Array.isArray(list)) return;
        for (const ch of list) {
          if (!ch?.id || !isChinaChannel(ch)) continue;
          const mergeKey = normalizeNameKey(ch.name) || ch.id;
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

      pushList(chinaRes?.channels);
      pushList(tdtRes?.channels);
      pushList(worldRes?.channels);

      const list = Array.from(mergedMap.values()).sort((a, b) => {
        const aSport = isChinaSportsChannel(a) ? 0 : 1;
        const bSport = isChinaSportsChannel(b) ? 0 : 1;
        if (aSport !== bSport) return aSport - bSport;
        const aCctv = isCctvChannel(a) ? 0 : 1;
        const bCctv = isCctvChannel(b) ? 0 : 1;
        if (aCctv !== bCctv) return aCctv - bCctv;
        return b.channels.length - a.channels.length || a.name.localeCompare(b.name);
      });

      if (list.length > 0) {
        cachedChinaChannels = list;
        retryCountRef.current = 0;
        setChannels(list);
      } else if (cachedChinaChannels.length === 0 && retryCountRef.current < 3) {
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
    let sports = 0;
    let cctv = 0;
    let general = 0;
    for (const ch of channels) {
      const sport = isChinaSportsChannel(ch);
      const isCctv = isCctvChannel(ch);
      if (sport) sports += 1;
      if (isCctv) cctv += 1;
      if (!sport && !isCctv) general += 1;
    }
    return { all: channels.length, sports, cctv, general };
  }, [channels]);

  const filteredChannels = useMemo(() => {
    return channels.filter((ch) => {
      if (activeTab === 'sports' && !isChinaSportsChannel(ch)) return false;
      if (activeTab === 'cctv' && !isCctvChannel(ch)) return false;
      if (activeTab === 'general' && (isChinaSportsChannel(ch) || isCctvChannel(ch))) return false;
      if (effectiveQuery) {
        const hay = `${ch.name} ${ch.network} ${ch.description || ''} ${ch.shortMark}`.toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }
      return true;
    });
  }, [channels, activeTab, effectiveQuery]);

  return (
    <div className="space-y-4 pb-20 sm:pb-8">
      {/* HEADER */}
      <section className="rounded-xl bg-[#050509]/82 border border-white/[0.08] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <FlagBadgeSvg code="cn" className="w-5 h-3.5 shrink-0 rounded-[2px]" />
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
                {pickLang(lang, {
                  es: 'China · CCTV, Deportes y TV en Directo',
                  ca: 'Xina · CCTV, Esports i TV en Directe',
                  en: 'China · CCTV, Sports & Live TV',
                  zh: '中国频道 · CCTV 央视 · 体育与卫视直播',
                })}
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              {pickLang(lang, {
                es: 'CCTV-5, CCTV-5+, 风云足球, 广东体育, BTV体育, 天津体育, CGTN y cadenas chinas de todos los servidores.',
                ca: 'CCTV-5, CCTV-5+, 风云足球, 广东体育, BTV体育, 天津体育, CGTN i cadenes xineses de tots els servidors.',
                en: 'CCTV-5, CCTV-5+, Fengyun Football, Guangdong Sports, BTV Sports, CGTN and Mainland China channels across all servers.',
                zh: '汇聚全部服务器 CCTV-5/5+、风云足球、广东体育、BTV体育、天津体育、央视全套与各省卫视高清信号。',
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
            className="min-h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F87171]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[#F87171]" />
            )}
            <span>
              {pickLang(lang, {
                es: 'Actualizar',
                ca: 'Actualitzar',
                en: 'Refresh',
                zh: '刷新信号',
              })}
            </span>
          </button>
        </div>

        {/* FILTER TABS */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {[
            {
              id: 'all' as const,
              label: pickLang(lang, { es: 'Todo', ca: 'Tot', en: 'All', zh: '全部频道' }),
              count: counts.all,
              flag: null,
              icon: Radio,
            },
            {
              id: 'sports' as const,
              label: pickLang(lang, {
                es: 'Deportes · 体育',
                ca: 'Esports · 体育',
                en: 'Sports · 体育',
                zh: '体育足球',
              }),
              count: counts.sports,
              flag: null,
              icon: Trophy,
            },
            {
              id: 'cctv' as const,
              label: pickLang(lang, {
                es: 'CCTV · 央视',
                ca: 'CCTV · 央视',
                en: 'CCTV',
                zh: 'CCTV 央视',
              }),
              count: counts.cctv,
              flag: 'cn' as const,
              icon: null,
            },
            {
              id: 'general' as const,
              label: pickLang(lang, {
                es: '卫视 · TV General',
                ca: '卫视 · TV General',
                en: 'Provincial & General',
                zh: '卫视与综合',
              }),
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
                    ? 'bg-[#DC2626] border-[var(--semantic-live)] text-white shadow-[0_4px_14px_rgba(220,38,38,0.35)]'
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
              es: 'Buscar CCTV-5, 风云足球, 广东体育, CGTN, 东方卫视...',
              ca: 'Cercar CCTV-5, 风云足球, 广东体育, CGTN, 东方卫视...',
              en: 'Search CCTV-5, Fengyun, Guangdong Sports, CGTN, Hunan TV...',
              zh: '搜索 CCTV-5、风云足球、广东体育、咪咕、湖南卫视、CGTN...',
            })}
            className="w-full min-h-11 pl-10 pr-10 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] focus:border-[var(--semantic-live)] text-sm text-white placeholder:text-zinc-500 focus:outline-none transition-colors"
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
          <Loader2 className="w-6 h-6 animate-spin text-[var(--semantic-live)]" />
        </div>
      ) : filteredChannels.length === 0 ? (
        <div className="py-10 px-4 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] text-center space-y-3">
          <p className="text-sm font-semibold text-zinc-200">
            {channels.length === 0
              ? pickLang(lang, {
                  es: 'Los canales chinos se están sincronizando con los servidores.',
                  ca: 'Els canals xinesos s’estan sincronitzant amb els servidors.',
                  en: 'Chinese channels are syncing from servers.',
                  zh: '正在从服务器同步中国电视频道。',
                })
              : pickLang(lang, {
                  es: 'No hay canales con este filtro o búsqueda.',
                  ca: 'No hi ha canals amb aquest filtre o cerca.',
                  en: 'No channels match this filter or search.',
                  zh: '没有符合当前筛选条件的频道。',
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
            className="min-h-11 px-4 rounded-xl bg-[#DC2626] hover:bg-[var(--semantic-live)] text-xs font-bold text-white cursor-pointer active:scale-95 transition-all whitespace-nowrap shrink-0"
          >
            {channels.length === 0
              ? pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry', zh: '重试' })
              : pickLang(lang, { es: 'Ver todos', ca: 'Veure tots', en: 'Show all', zh: '查看全部' })}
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

            return (
              <MagneticTiltCard key={ch.id} className="h-full" maxTiltDeg={5} sheenTone="rgba(239, 68, 68, 0.16)">
                <div
                  className={`h-full rounded-lg border p-3 flex items-center justify-between gap-3 transition-all ${
                    isPlaying
                      ? 'bg-[#DC2626]/20 border-[var(--semantic-live)] text-white'
                      : 'bg-[#050509]/80 hover:bg-[#0a0a14]/90 border-white/[0.08] hover:border-[var(--semantic-live)]/50 text-white'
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
                          code="cn"
                          className="w-3.5 h-2.5 shrink-0 rounded-[1px]"
                        />
                        <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                          {ch.name}
                        </p>
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {ch.network || 'China · 中文'}
                      </p>
                      <p className="text-[10px] font-mono text-[#FCA5A5] mt-0.5 tabular-nums">
                        {ch.quality || 'HD'} · {Math.max(1, ch.channels.length)} {lang === 'zh' ? '路信号' : 'señ.'}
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
                          sport: isChinaSportsChannel(ch) ? 'soccer' : 'tdt',
                        });
                      }}
                      aria-label={faved ? 'Quitar favorito' : 'Añadir favorito'}
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                        faved
                          ? 'bg-[var(--semantic-live)]/20 border-[var(--semantic-live)]/50 text-[#FCA5A5]'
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
                      className="w-9 h-9 rounded-xl bg-[#DC2626] hover:bg-[var(--semantic-live)] text-white flex items-center justify-center cursor-pointer active:scale-95 transition-all"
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
