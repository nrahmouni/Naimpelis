import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Play } from 'lucide-react';
import type { AppLanguage, ChannelLiveEpg, SpanishTdtChannel } from '../../types';
import { pickLang } from '../../utils/i18n';
import { ChannelLogoBadge } from '../ui/ChannelLogoBadge';
import { getTimelineBlocks, GUIDE_WINDOW_MS, HALF_HOUR_MS } from './epgTimelineGeometry';

interface Props {
  lang: AppLanguage;
  channels: SpanishTdtChannel[];
  getChannelLiveEpg: (id: string) => ChannelLiveEpg | null;
  onPlayChannel: (channel: SpanishTdtChannel, title?: string) => void;
  onOpenDetails: (channel: SpanishTdtChannel) => void;
}

export function BroadcastTimeline({ lang, channels, getChannelLiveEpg, onPlayChannel, onOpenDetails }: Props) {
  const [now, setNow] = useState(Date.now);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const base = Math.floor(now / HALF_HOUR_MS) * HALF_HOUR_MS;
  const start = base + offset * HALF_HOUR_MS;
  const end = start + GUIDE_WINDOW_MS;
  const time = (ms: number) => new Date(ms).toLocaleTimeString(lang === 'en' ? 'en-GB' : lang === 'ca' ? 'ca-ES' : 'es-ES', { hour: '2-digit', minute: '2-digit' });
  const missing = pickLang(lang, { es: 'Sin programación confirmada', ca: 'Sense programació confirmada', en: 'No confirmed schedule' });
  return (
    <section className="rtv-broadcast-timeline" aria-label={pickLang(lang, { es: 'Parrilla de programación', ca: 'Graella de programació', en: 'Programme timeline' })}>
      <div className="rtv-timeline-toolbar">
        <div>
          <h2 className="font-display font-semibold text-xl sm:text-2xl">{pickLang(lang, { es: 'Programación', ca: 'Programació', en: 'Programme guide' })}</h2>
          <p className="text-[13px] text-[#C2C6D4] tabular-nums">
            {pickLang(lang, { es: `Ahora, ${time(now)}`, ca: `Ara, ${time(now)}`, en: `Now, ${time(now)}` })} · {new Date(start).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ca' ? 'ca-ES' : 'es-ES', { weekday: 'long', month: 'short', day: 'numeric' })} · {time(start)} – {time(end)}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" className="rtv-timeline-control min-h-11 min-w-11" disabled={offset <= -6} onClick={() => setOffset(v => Math.max(-6, v-3))} aria-label={pickLang(lang, { es: 'Horas anteriores', ca: 'Hores anteriors', en: 'Earlier hours' })}><ChevronLeft size={20}/></button>
          <button type="button" className="rtv-timeline-control min-h-11" onClick={() => {setNow(Date.now()); setOffset(0);}}><Clock size={17}/>{pickLang(lang, { es: 'Ahora', ca: 'Ara', en: 'Now' })}</button>
          <button type="button" className="rtv-timeline-control min-h-11 min-w-11" disabled={offset >= 12} onClick={() => setOffset(v => Math.min(12, v+3))} aria-label={pickLang(lang, { es: 'Horas siguientes', ca: 'Hores següents', en: 'Later hours' })}><ChevronRight size={20}/></button>
        </div>
      </div>
      <div className="rtv-timeline-scroll custom-scrollbar" tabIndex={0} role="region" aria-label={pickLang(lang, { es: 'Desplazar programación horizontalmente', ca: 'Desplaçar programació horitzontalment', en: 'Scroll programme schedule horizontally' })}>
        <div className="rtv-timeline-grid">
          <div className="rtv-timeline-axis">
            <div className="rtv-timeline-channel-label">{pickLang(lang, { es: 'Canal', ca: 'Canal', en: 'Channel' })}</div>
            <div className="rtv-timeline-hours">{Array.from({ length: 6 }, (_, i) => <span key={i}>{time(start + i * HALF_HOUR_MS)}</span>)}</div>
          </div>
          {channels.map(channel => {
            const epg = getChannelLiveEpg(channel.id);
            const rawBlocks = getTimelineBlocks([epg?.now, epg?.next, ...(epg?.upcoming ?? [])], start, end, now);
            const seenKeys = new Set<string>();
            const blocks = rawBlocks.filter(({ program }) => {
              const k = `${program.startMs}:${program.title.trim().toLowerCase()}`;
              if (seenKeys.has(k)) return false;
              seenKeys.add(k);
              return true;
            });
            return <div key={channel.id} className="rtv-timeline-row">
              <button type="button" className="rtv-timeline-channel" onClick={() => onPlayChannel(channel, epg?.now?.title)} title={channel.name}>
                <ChannelLogoBadge channel={channel} size="sm"/><span className="min-w-0"><span className="block font-semibold truncate">{channel.name}</span><span className="block text-[13px] text-[#C2C6D4]">{channel.dial ? 'Dial ' + channel.dial : channel.network}</span></span><Play size={15} className="shrink-0 ml-auto" aria-hidden="true"/>
              </button>
              <div className="rtv-timeline-track">
                {blocks.length === 0 && <span className="rtv-timeline-missing">{missing}</span>}
                {blocks.map(({ program, leftPct, widthPct, live }) => <button
                  type="button" key={program.startMs + ':' + program.title} className={'rtv-timeline-program' + (live ? ' is-live' : '')}
                  style={{ left: leftPct + '%', width: widthPct + '%' }}
                  aria-label={channel.name + ': ' + program.title + ', ' + time(program.startMs) + ' – ' + time(program.stopMs)}
                  title={program.title + ' · ' + time(program.startMs) + ' – ' + time(program.stopMs)}
                  onClick={() => live ? onPlayChannel(channel, program.title) : onOpenDetails(channel)}
                ><span className="truncate font-semibold inline-flex items-center gap-1.5">{live && <span className="w-1.5 h-1.5 rounded-full bg-[#E50914] shrink-0" aria-hidden="true" />}{program.title}</span><span className="truncate text-[13px] text-[#C2C6D4]">{live ? pickLang(lang, { es: 'En directo · ', ca: 'En directe · ', en: 'Live · ' }) : ''}{time(program.startMs)} – {time(program.stopMs)}</span></button>)}
                {now >= start && now < end && <span aria-hidden="true" className="rtv-timeline-now" style={{ left: (now-start)/GUIDE_WINDOW_MS*100 + '%' }}/>}
              </div>
            </div>;
          })}
        </div>
      </div>
      <p className="text-xs text-[var(--text-secondary)] mt-3">{pickLang(lang, { es: 'Los huecos representan horarios no disponibles. Selecciona un programa actual para verlo o uno futuro para consultar su guía.', ca: 'Els buits són horaris no disponibles. Selecciona un programa actual per veure’l o un de futur per consultar-ne la guia.', en: 'Gaps indicate unavailable schedule data. Select a current programme to watch or a future programme to see its guide.' })}</p>
    </section>
  );
}
