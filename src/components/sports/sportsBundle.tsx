/**
 * @module src/components/sports/sportsBundle
 * @description Consolidated Football Matchboard helpers, row (with NumberFlow live score),
 * crests, detail sheet (with Vaul bottom drawer support) and quick-add match sheet.
 */
import React from 'react';
import NumberFlow from '@number-flow/react';
import { Shield, Tv } from 'lucide-react';
import { RiffanBaseDialog, RiffanBottomSheet, notifyRiffanToast } from '../ui/riffan2026UiKit';
import { usePacedSearchValue } from '../../hooks/useRiffan2026PerfAndUrl';

export type MatchSheetTab = 'summary' | 'stats' | 'lineups' | 'events' | 'standings' | string;

export function normalizeFootballText(input?: string | null): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBarcaOrRealMadridMatch(match: { homeTeam?: string; awayTeam?: string; title?: string }): boolean {
  const txt = normalizeFootballText(`${match.homeTeam || ''} ${match.awayTeam || ''} ${match.title || ''}`);
  return /\b(barcelona|barca|real madrid)\b/.test(txt);
}

export function isSpainNationalTeamMatch(match: { homeTeam?: string; awayTeam?: string; league?: string }): boolean {
  const txt = normalizeFootballText(`${match.homeTeam || ''} ${match.awayTeam || ''}`);
  return /\b(espana|spain)\b/.test(txt);
}

export function isPrioritySpanishHighlightMatch(match: { homeTeam?: string; awayTeam?: string; league?: string }): boolean {
  return isBarcaOrRealMadridMatch(match) || isSpainNationalTeamMatch(match) || /laliga|champions/i.test(match.league || '');
}

export function getClubHighlightTier(match: { homeTeam?: string; awayTeam?: string; league?: string }): number {
  if (isBarcaOrRealMadridMatch(match)) return 3;
  if (isSpainNationalTeamMatch(match)) return 2;
  if (/champions|laliga|premier/i.test(match.league || '')) return 1;
  return 0;
}

export function getLeaguePriorityRank(league?: string): number {
  const n = normalizeFootballText(league);
  if (n.includes('champions')) return 1;
  if (n.includes('laliga') || n.includes('primera')) return 2;
  if (n.includes('copa del rey')) return 3;
  if (n.includes('premier')) return 4;
  if (n.includes('europa')) return 5;
  if (n.includes('serie a') || n.includes('bundesliga') || n.includes('ligue 1')) return 6;
  return 50;
}

export function formatOffsetDateKey(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeDayOffsetFromIsoDate(isoDate?: string): number {
  if (!isoDate) return 0;
  const target = new Date(isoDate);
  if (Number.isNaN(target.getTime())) return 0;
  const now = new Date();
  const diff = Math.round((target.setHours(0, 0, 0, 0) - now.setHours(0, 0, 0, 0)) / 86_400_000);
  return diff;
}

export function resolveActiveCalendarScope(offsetDays: number): 'past' | 'today' | 'upcoming' {
  if (offsetDays < 0) return 'past';
  if (offsetDays > 0) return 'upcoming';
  return 'today';
}

export function matchesFootballSearchFilter(
  match: { homeTeam?: string; awayTeam?: string; league?: string; title?: string },
  query: string
): boolean {
  const q = normalizeFootballText(query);
  if (!q) return true;
  const hay = normalizeFootballText(`${match.homeTeam || ''} ${match.awayTeam || ''} ${match.league || ''} ${match.title || ''}`);
  return hay.includes(q);
}

export function pickPreferredChannelIndex(channels: Array<{ name?: string; quality?: string }> = []): number {
  const idx = channels.findIndex((c) => /m\+|movistar|dazn|laliga|es|hd|1080/i.test(`${c.name || ''} ${c.quality || ''}`));
  return idx >= 0 ? idx : 0;
}

export function hasValidScore(match: { homeScore?: unknown; awayScore?: unknown } | null | undefined): boolean {
  if (!match) return false;
  const h = Number(match.homeScore);
  const a = Number(match.awayScore);
  return Number.isFinite(h) && Number.isFinite(a) && match.homeScore !== '' && match.awayScore !== '';
}

export function toSportsMatch(raw: Record<string, any>): Record<string, any> {
  return {
    ...raw,
    id: String(raw.id || raw.eventId || `${raw.homeTeam || 'h'}-${raw.awayTeam || 'a'}`),
    homeTeam: raw.homeTeam || raw.home || 'Local',
    awayTeam: raw.awayTeam || raw.away || 'Visitante',
  };
}

export const TeamCrestImg: React.FC<{ src?: string; alt?: string; name?: string; className?: string }> = ({
  src,
  alt,
  name,
  className = 'w-5 h-5',
}) =>
  src ? (
    <img src={src} alt={alt || name || ''} className={`object-contain ${className}`} loading="lazy" />
  ) : (
    <span className={`inline-flex items-center justify-center rounded-full bg-white/10 text-slate-300 ${className}`}>
      <Shield className="w-3 h-3" />
    </span>
  );

export const RegionFlagImg: React.FC<{ code?: string; src?: string; className?: string }> = ({
  src,
  code,
  className = 'w-4 h-3',
}) =>
  src ? (
    <img src={src} alt={code || ''} className={`object-cover rounded-sm ${className}`} loading="lazy" />
  ) : (
    <span className="text-[10px] font-mono uppercase text-slate-400">{code || 'INT'}</span>
  );

export const FootballMatchRow: React.FC<{
  match: Record<string, any>;
  onSelect?: (m: any) => void;
  onWatch?: (m: any) => void;
  [key: string]: any;
}> = ({ match, onSelect, onWatch }) => {
  const showNumericScore = hasValidScore(match);
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 hover:bg-white/[0.06] transition-colors">
      <button type="button" onClick={() => onSelect?.(match)} className="flex-1 flex items-center justify-between gap-2 text-left min-w-0">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-white truncate">
          <TeamCrestImg src={match.homeLogo} name={match.homeTeam} />
          <span className="truncate">{match.homeTeam}</span>
        </span>
        <span className="px-2 py-0.5 rounded-md bg-black/40 font-mono text-xs font-bold text-emerald-300 shrink-0 inline-flex items-center gap-1 tabular-nums">
          {showNumericScore ? (
            <>
              <NumberFlow value={Number(match.homeScore)} />
              <span>-</span>
              <NumberFlow value={Number(match.awayScore)} />
            </>
          ) : (
            match.kickoffLabel || match.time || 'vs'
          )}
        </span>
        <span className="flex items-center justify-end gap-1.5 text-xs font-semibold text-white truncate">
          <span className="truncate">{match.awayTeam}</span>
          <TeamCrestImg src={match.awayLogo} name={match.awayTeam} />
        </span>
      </button>
      {onWatch && (
        <button
          type="button"
          onClick={() => onWatch(match)}
          className="rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 p-1.5 text-emerald-300 shrink-0"
          aria-label="Ver partido"
        >
          <Tv className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

export const FootballMatchDetailSheet: React.FC<{
  match?: Record<string, any> | null;
  onClose?: () => void;
  [key: string]: any;
}> = ({ match, onClose }) => (
  <RiffanBottomSheet
    open={Boolean(match)}
    onOpenChange={(open) => {
      if (!open) onClose?.();
    }}
    title={match ? `${match.homeTeam} vs ${match.awayTeam}` : undefined}
    subtitle={match?.league || 'Partido en directo'}
  >
    {match && (
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-xl bg-white/[0.04] px-4 py-3 text-sm font-bold text-white">
          <span className="truncate">{match.homeTeam}</span>
          <span className="font-mono text-emerald-300 tabular-nums">
            {hasValidScore(match) ? `${match.homeScore} - ${match.awayScore}` : match.kickoffLabel || 'vs'}
          </span>
          <span className="truncate text-right">{match.awayTeam}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            notifyRiffanToast.info('Seguimiento activado', `${match.homeTeam} vs ${match.awayTeam}`);
            onClose?.();
          }}
          className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2 text-xs font-bold text-white transition-colors"
        >
          Seguir marcador en vivo
        </button>
      </div>
    )}
  </RiffanBottomSheet>
);

export const QuickAddMatchSheet: React.FC<{
  isOpen?: boolean;
  onClose?: () => void;
  onSelectMatch?: (query: string) => void;
  [key: string]: any;
}> = ({ isOpen = false, onClose, onSelectMatch }) => {
  const [rawQuery, setRawQuery] = React.useState('');
  const pacedQuery = usePacedSearchValue(rawQuery, 200);
  return (
    <RiffanBaseDialog
      open={Boolean(isOpen)}
      onOpenChange={(open) => {
        if (!open) onClose?.();
      }}
      title="Añadir partido rápido"
      description="Busca un equipo o competición para anclarlo al reproductor."
    >
      <div className="space-y-3">
        <input
          value={rawQuery}
          onChange={(e) => setRawQuery(e.target.value)}
          placeholder="Ej. Barça, Real Madrid, Champions..."
          className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
        />
        {pacedQuery && (
          <button
            type="button"
            onClick={() => {
              onSelectMatch?.(pacedQuery);
              notifyRiffanToast.success('Filtro aplicado', pacedQuery);
              onClose?.();
            }}
            className="w-full rounded-xl bg-violet-600 hover:bg-violet-500 py-2 text-xs font-bold text-white transition-colors"
          >
            Buscar «{pacedQuery}»
          </button>
        )}
      </div>
    </RiffanBaseDialog>
  );
};

export default QuickAddMatchSheet;
