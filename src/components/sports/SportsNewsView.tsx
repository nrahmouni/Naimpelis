import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Newspaper, Play, RefreshCw, Sparkles } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface SportsNewsItem {
  id: string;
  category: 'news' | 'preview' | 'injury' | 'fact';
  leagueSlug: string;
  title: string;
  summary: string;
  imageUrl: string | null;
  sourceName: string;
  sourceUrl: string | null;
  tags: string[];
  aiEnriched: boolean;
  publishedAt: number;
}

const NEWS_SCOPES = [
  { id: 'all', label: 'Todo' },
  { id: 'laliga', label: 'LaLiga' },
  { id: 'champions', label: 'Champions' },
  { id: 'barca_madrid', label: 'Barça y Madrid' },
] as const;

interface SportsNewsViewProps {
  lang: AppLanguage;
  onOpenDial54?: () => void;
  onOpenSportsChannels?: () => void;
}

export const SportsNewsView: React.FC<SportsNewsViewProps> = ({ lang, onOpenSportsChannels }) => {
  const [scope, setScope] = useState<string>('all');
  const [articles, setArticles] = useState<SportsNewsItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const abortRef = useRef<AbortController | null>(null);

  const loadNews = async (nextScope: string) => {
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {}
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 4500);
    setLoading(true);
    try {
      const res = await fetch(`/api/sports/news?league=${encodeURIComponent(nextScope)}`, {
        signal: ctrl.signal,
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.articles)) {
          setArticles(json.articles);
        }
      }
    } catch {
      // preserve current articles cleanly
    } finally {
      clearTimeout(timer);
      if (abortRef.current === ctrl) abortRef.current = null;
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadNews(scope);
    return () => {
      try {
        abortRef.current?.abort();
      } catch {}
    };
  }, [scope]);

  const categoryBadge = (cat: SportsNewsItem['category']) => {
    if (cat === 'preview') return { text: 'Previa', cls: 'bg-violet-500/20 text-violet-300 border-violet-500/30' };
    if (cat === 'injury') return { text: 'Bajas / Forma', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30' };
    if (cat === 'fact') return { text: 'Dato Clave', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/30' };
    return { text: 'Actualidad', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {NEWS_SCOPES.map((s) => {
            const active = scope === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setScope(s.id);
                }}
                className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-[#121218] text-[#C2C6D4] hover:text-white hover:bg-[#1a1a22]'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadNews(scope)}
          aria-label="Actualizar noticias"
          className="min-w-10 min-h-10 rounded-xl bg-[#121218] hover:bg-[#1a1a22] flex items-center justify-center text-zinc-300 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && articles.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 rounded-2xl bg-[#121218] skeleton-shimmer" />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="p-6 rounded-2xl border border-white/[0.08] bg-[#0B0B0D] text-center space-y-3">
          <Newspaper className="w-8 h-8 text-[#A78BFA] mx-auto" />
          <p className="text-sm font-semibold text-zinc-200">
            {pickLang(lang, {
              es: 'Sin titulares nuevos ahora mismo para este filtro.',
              ca: 'Sense titulars nous ara mateix per a aquest filtre.',
              en: 'No new headlines for this filter right now.',
            })}
          </p>
          {onOpenSportsChannels && (
            <button
              type="button"
              onClick={onOpenSportsChannels}
              className="min-h-11 px-4 rounded-xl bg-white text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>
                {pickLang(lang, {
                  es: 'Ver canales deportivos',
                  ca: 'Veure canals esportius',
                  en: 'Watch sports channels',
                })}
              </span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {articles.map((art) => {
            const badge = categoryBadge(art.category);
            return (
              <article
                key={art.id}
                className="rounded-2xl border border-white/[0.08] bg-[#0B0B0D] hover:bg-[#121216] transition-colors overflow-hidden flex flex-col justify-between p-4 gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.cls}`}>
                      {badge.text}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      {art.aiEnriched && (
                        <span className="inline-flex items-center gap-1 text-violet-300 font-medium">
                          <Sparkles className="w-3 h-3" /> IA
                        </span>
                      )}
                      <span>
                        {new Date(art.publishedAt).toLocaleDateString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </div>
                  </div>

                  <h4 className="font-display font-bold text-[15px] text-white leading-snug">
                    {art.title}
                  </h4>
                  <p className="text-xs text-zinc-400 leading-relaxed line-clamp-3">
                    {art.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <div className="flex flex-wrap gap-1 min-w-0">
                    {art.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded bg-white/[0.05] text-[10px] text-zinc-300 truncate max-w-[140px]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  {art.sourceUrl && (
                    <a
                      href={art.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-[#A78BFA] hover:text-white inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Leer</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
