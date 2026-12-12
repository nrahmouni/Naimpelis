import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Radio, Search, X } from 'lucide-react';
import type { AppLanguage, SpanishTdtChannel } from '../../types';
import { pickLang } from '../../utils/i18n';
import { computePredictiveZapTargets } from '../../../shared/signalFailover';

export interface QuickZappingOverlayProps {
  open: boolean;
  lang: AppLanguage;
  channels: ReadonlyArray<SpanishTdtChannel>;
  activeChannelId: string | null;
  onClose: () => void;
  onSelectChannel: (channel: SpanishTdtChannel) => void;
  onPrewarmChannels?: (channelIds: ReadonlyArray<string>) => void;
}

type ZapFilterTab = 'all' | 'sports' | 'tdt';

export const QuickZappingOverlay: React.FC<QuickZappingOverlayProps> = ({
  open,
  lang,
  channels,
  activeChannelId,
  onClose,
  onSelectChannel,
  onPrewarmChannels,
}) => {
  const [filter, setFilter] = useState<ZapFilterTab>('all');
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const dial54Channel = useMemo(
    () => channels.find((ch) => ch.id === 'mplus-laliga' || ch.dial === 54) ?? null,
    [channels]
  );

  const visibleChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return channels.filter((ch) => {
      if (filter === 'sports') {
        const isSports =
          ch.category === 'deportes' ||
          /laliga|dazn|movistar|champions|deportes|eurosport|teledeporte|gol/i.test(ch.name);
        if (!isSports) return false;
      } else if (filter === 'tdt') {
        if (ch.category === 'deportes') return false;
      }
      if (!q) return true;
      const dialStr = ch.dial ? String(ch.dial) : '';
      return (
        ch.name.toLowerCase().includes(q) ||
        (ch.network ?? '').toLowerCase().includes(q) ||
        dialStr === q
      );
    });
  }, [channels, filter, query]);

  useEffect(() => {
    if (!open || !activeChannelId || !onPrewarmChannels) return;
    const targets = computePredictiveZapTargets(channels, activeChannelId);
    if (targets.length > 0) {
      onPrewarmChannels(targets);
    }
  }, [open, activeChannelId, channels, onPrewarmChannels]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const stepChannel = (delta: 1 | -1) => {
    if (visibleChannels.length === 0) return;
    const idx = visibleChannels.findIndex((c) => c.id === activeChannelId);
    const nextIdx =
      idx < 0
        ? 0
        : (idx + delta + visibleChannels.length) % visibleChannels.length;
    onSelectChannel(visibleChannels[nextIdx]);
  };

  if (!open) return null;

  return (
    <aside
      role="dialog"
      aria-label={pickLang(lang, { es: 'Zapping rápido', ca: 'Zàping ràpid', en: 'Quick Zapping' })}
      className="fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-[#08080B]/96 border-l border-white/[0.1] shadow-[0_0_64px_rgba(0,0,0,0.95)] flex flex-col"
    >
      <div className="px-4 h-14 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="w-4 h-4 text-[#FF3B30] shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-bold text-[#F5F5F7] truncate">
            {pickLang(lang, { es: 'Zapping Directo', ca: 'Zàping Directe', en: 'Live Zapping' })}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => stepChannel(-1)}
            aria-label="Canal anterior"
            className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => stepChannel(1)}
            aria-label="Siguiente canal"
            className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar zapping"
            className="w-9 h-9 rounded-lg hover:bg-white/[0.1] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-3 space-y-2.5 border-b border-white/[0.06] shrink-0">
        {dial54Channel && (
          <button
            type="button"
            onClick={() => onSelectChannel(dial54Channel)}
            className="w-full min-h-11 px-3.5 rounded-xl bg-[#FF3B30]/14 hover:bg-[#FF3B30]/24 border border-[#FF3B30]/40 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#FF3B30] shrink-0" />
              <span className="text-xs font-bold text-[#F5F5F7] truncate">
                {dial54Channel.name}
              </span>
            </div>
            <span className="font-mono text-xs text-zinc-200 tabular-nums shrink-0">
              DIAL 54
            </span>
          </button>
        )}

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={pickLang(lang, {
              es: 'Filtrar canal o dial...',
              ca: 'Filtrar canal o dial...',
              en: 'Filter channel or dial...',
            })}
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#101014] border border-white/[0.08] focus:border-[#9146FF] text-xs text-[#F5F5F7] placeholder:text-zinc-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1">
          {([
            ['all', 'Todos'],
            ['sports', 'Deportes'],
            ['tdt', 'TDT'],
          ] as ReadonlyArray<[ZapFilterTab, string]>).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setFilter(tabKey)}
              className={`flex-1 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                filter === tabKey
                  ? 'bg-white text-black font-semibold'
                  : 'bg-white/[0.04] text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
        {visibleChannels.map((ch) => {
          const active = ch.id === activeChannelId;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelectChannel(ch)}
              className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                active ? 'bg-[#9146FF]/18' : 'hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                  {ch.dial ? String(ch.dial).padStart(2, '0') : '--'}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F5F5F7] truncate">
                    {ch.name}
                  </div>
                  <div className="text-xs text-[#A1A1AA] truncate">
                    {[ch.network, ch.quality].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </div>
              {active && (
                <span className="text-[11px] font-semibold text-[#A78BFA] shrink-0">
                  En antena
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
};
