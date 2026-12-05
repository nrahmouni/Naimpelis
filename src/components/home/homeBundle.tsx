/**
 * @module src/components/home/homeBundle
 * @description Consolidated Home spotlight, Barca/Madrid banner & world portal transitions.
 */
import React from 'react';
import { Clapperboard, Flame, Gamepad2, Music, Radio, Sparkles, Trophy, Tv } from 'lucide-react';
import { RiffanEmblaRail } from '../ui/riffan2026UiKit';

export type WorldPortalKind =
  | 'cine'
  | 'futbol'
  | 'tv'
  | 'music'
  | 'juegos'
  | 'champions'
  | 'movistardazn'
  | 'mas'
  | 'studio'
  | string;

export interface PortalOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const WORLD_SPECS: Record<
  string,
  { id: string; title: string; subtitle: string; accent: string; gradient: string }
> = {
  cine: { id: 'cine', title: 'Cine & Series', subtitle: '4K · Castellano · VOSE', accent: '#9146FF', gradient: 'from-violet-600/30 to-indigo-950/80' },
  futbol: { id: 'futbol', title: 'Fútbol Live', subtitle: 'Marcadores y directo', accent: '#10B981', gradient: 'from-emerald-600/30 to-slate-950/80' },
  tv: { id: 'tv', title: 'TDT & IPTV', subtitle: 'Canales en directo', accent: '#38BDF8', gradient: 'from-sky-600/30 to-slate-950/80' },
  music: { id: 'music', title: 'Riffan Music', subtitle: 'Hi-Fi & Espacial', accent: '#EC4899', gradient: 'from-pink-600/30 to-slate-950/80' },
  juegos: { id: 'juegos', title: 'Riffan Arcade', subtitle: 'Multijugador en sala', accent: '#F59E0B', gradient: 'from-amber-600/30 to-slate-950/80' },
  champions: { id: 'champions', title: 'Champions', subtitle: 'Noches europeas', accent: '#3B82F6', gradient: 'from-blue-600/30 to-slate-950/80' },
  movistardazn: { id: 'movistardazn', title: 'Movistar & DAZN', subtitle: 'Deporte y motor', accent: '#22D3EE', gradient: 'from-cyan-600/30 to-slate-950/80' },
  mas: { id: 'mas', title: 'Más Mundos', subtitle: 'Studio, Drive & Labs', accent: '#A855F7', gradient: 'from-purple-600/30 to-slate-950/80' },
};

const BARCA_MADRID_RE = /\b(barcelona|bar[cç]a|real\s+madrid)\b/i;
const RESERVE_RE = /\b(b|atletic|atl[eè]tic|castilla|femen[ií]|women|u19|u21|juvenil|promesas)\b/i;

export function isFirstTeamBarcaOrMadridMatch(match: {
  homeTeam?: string;
  awayTeam?: string;
  title?: string;
  league?: string;
} | null | undefined): boolean {
  if (!match) return false;
  const hay = `${match.homeTeam || ''} ${match.awayTeam || ''} ${match.title || ''}`;
  if (!BARCA_MADRID_RE.test(hay)) return false;
  if (RESERVE_RE.test(hay) || RESERVE_RE.test(match.league || '')) return false;
  return true;
}

export function getBarcaMadridHomeMatches<T extends { homeTeam?: string; awayTeam?: string; title?: string; league?: string }>(
  matches: T[] = []
): T[] {
  return (Array.isArray(matches) ? matches : []).filter((m) => isFirstTeamBarcaOrMadridMatch(m));
}

export function hasPendingBarcaMadridMatchToday(
  matches: Array<{ homeTeam?: string; awayTeam?: string; title?: string; league?: string; status?: string }> = []
): boolean {
  return getBarcaMadridHomeMatches(matches).some((m) => !/fin|ft|ended/i.test(String(m.status || '')));
}

export const WorldEmblemTile: React.FC<{
  world: WorldPortalKind;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ world, size = 'md', className = '' }) => {
  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';
  const Icon =
    world === 'cine' ? Clapperboard :
    world === 'futbol' || world === 'champions' ? Trophy :
    world === 'music' ? Music :
    world === 'juegos' ? Gamepad2 :
    world === 'tv' ? Tv :
    world === 'movistardazn' ? Radio :
    Sparkles;
  return (
    <span className={`inline-flex items-center justify-center rounded-xl bg-white/10 text-white p-2 ${className}`}>
      <Icon className={iconSize} />
    </span>
  );
};

export const WorldPortalTransition: React.FC<{
  activeWorld?: WorldPortalKind | null;
  originRect?: PortalOriginRect | null;
  onComplete?: () => void;
}> = ({ activeWorld, onComplete }) => {
  React.useEffect(() => {
    if (!activeWorld || !onComplete) return;
    const t = window.setTimeout(onComplete, 220);
    return () => window.clearTimeout(t);
  }, [activeWorld, onComplete]);
  if (!activeWorld) return null;
  return null;
};

export const BarcaMadridDirectBanner: React.FC<{
  matches?: Array<Record<string, any>>;
  onSelectMatch?: (match: any) => void;
  [key: string]: any;
}> = ({ matches = [], onSelectMatch }) => {
  const featured = getBarcaMadridHomeMatches(matches)[0];
  if (!featured) return null;
  return (
    <button
      type="button"
      onClick={() => onSelectMatch?.(featured)}
      className="w-full flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-left hover:bg-emerald-500/15 transition-colors"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Flame className="w-4 h-4 text-emerald-400 shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-bold text-white truncate">
            {featured.homeTeam || featured.title} {featured.awayTeam ? `vs ${featured.awayTeam}` : ''}
          </div>
          <div className="text-[11px] text-emerald-200/80 truncate">{featured.league || 'Partido destacado hoy'}</div>
        </div>
      </div>
      <span className="text-[11px] font-bold text-emerald-300 shrink-0">Ver directo</span>
    </button>
  );
};

export const HomeHeroSpotlight: React.FC<{
  items?: Array<Record<string, any>>;
  onPlay?: (item: any) => void;
  onOpenWorld?: (world: WorldPortalKind) => void;
  [key: string]: any;
}> = ({ items = [], onPlay }) => {
  if (!items.length) return null;
  return (
    <RiffanEmblaRail
      items={items.slice(0, 6)}
      loop={items.length > 1}
      renderItem={(hero) => (
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0F1320] p-5 md:p-7">
          <div className="max-w-xl space-y-2">
            <h2 className="text-xl md:text-2xl font-black text-white">{hero.title || hero.name || 'Destacado'}</h2>
            {hero.overview && <p className="text-xs md:text-sm text-slate-300 line-clamp-2">{hero.overview}</p>}
            {onPlay && (
              <button
                type="button"
                onClick={() => onPlay(hero)}
                className="mt-2 inline-flex items-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 px-4 py-2 text-xs font-bold text-white transition-colors"
              >
                Reproducir ahora
              </button>
            )}
          </div>
        </div>
      )}
    />
  );
};
