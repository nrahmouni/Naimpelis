import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Shield, Trophy } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface StandingRowItem {
  rank: number;
  teamId?: string;
  teamName: string;
  shortName?: string;
  logo?: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  pts: number;
  qualColor?: string;
  zone?: 'champions' | 'europa' | 'conference' | 'relegation' | 'playoff' | null;
  form5?: Array<'W' | 'D' | 'L'>;
  isFeaturedClub?: boolean;
}

interface StandingsPayload {
  leagueSlug: string;
  leagueName: string;
  season: string;
  rows: StandingRowItem[];
  legend: Array<{ title: string; color: string }>;
  updatedAt: number;
  source: string;
}

const STANDINGS_LEAGUES = [
  { slug: 'esp.1', label: 'LaLiga' },
  { slug: 'uefa.champions', label: 'Champions' },
  { slug: 'eng.1', label: 'Premier' },
  { slug: 'ita.1', label: 'Serie A' },
  { slug: 'ger.1', label: 'Bundesliga' },
  { slug: 'fra.1', label: 'Ligue 1' },
] as const;

const FormPill: React.FC<{ val: 'W' | 'D' | 'L' }> = ({ val }) => {
  const cls =
    val === 'W'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : val === 'D'
        ? 'bg-zinc-600/25 text-zinc-300 border-zinc-500/35'
        : 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  return (
    <span
      className={`w-5 h-5 rounded-md border text-[10px] font-bold inline-flex items-center justify-center ${cls}`}
    >
      {val}
    </span>
  );
};

interface SportsStandingsViewProps {
  lang: AppLanguage;
  initialLeagueSlug?: string;
}

export const SportsStandingsView: React.FC<SportsStandingsViewProps> = ({
  lang,
  initialLeagueSlug = 'esp.1',
}) => {
  const [leagueSlug, setLeagueSlug] = useState<string>(initialLeagueSlug);
  const [data, setData] = useState<StandingsPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const abortRef = useRef<AbortController | null>(null);

  const loadStandings = async (slug: string) => {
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
      const res = await fetch(`/api/sports/standings?league=${encodeURIComponent(slug)}`, {
        signal: ctrl.signal,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.standings) {
          setData(json.standings);
        }
      }
    } catch {
      // keep previous standings safely
    } finally {
      clearTimeout(timer);
      if (abortRef.current === ctrl) abortRef.current = null;
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStandings(leagueSlug);
    return () => {
      try {
        abortRef.current?.abort();
      } catch {}
    };
  }, [leagueSlug]);

  return (
    <div className="space-y-3">
      {/* Single-level competition rail */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {STANDINGS_LEAGUES.map((lg) => {
            const active = leagueSlug === lg.slug;
            return (
              <button
                key={lg.slug}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setLeagueSlug(lg.slug);
                }}
                className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-[#121218] text-[#C2C6D4] hover:text-white hover:bg-[#1a1a22]'
                }`}
              >
                {lg.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadStandings(leagueSlug)}
          aria-label="Actualizar clasificación"
          className="min-w-10 min-h-10 rounded-xl bg-[#121218] hover:bg-[#1a1a22] flex items-center justify-center text-zinc-300 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Table Card */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B0B0D] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 text-[#A78BFA] shrink-0" />
            <h3 className="font-display font-bold text-sm sm:text-base text-white truncate">
              {data?.leagueName || 'Clasificación'}
            </h3>
          </div>
          <span className="text-[11px] font-mono text-zinc-400 shrink-0">
            {data?.season || '2025-26'}
          </span>
        </div>

        {loading && !data ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-9 rounded-lg bg-[#151518] skeleton-shimmer" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-[13px]">
              <thead className="text-[11px] uppercase tracking-wider text-zinc-400 border-b border-white/[0.07] bg-[#08080C]">
                <tr>
                  <th className="py-2.5 pl-3 pr-2 w-10">#</th>
                  <th className="py-2.5 px-2">{pickLang(lang, { es: 'Equipo', ca: 'Equip', en: 'Club' })}</th>
                  <th className="py-2.5 px-2 text-center tabular-nums">PJ</th>
                  <th className="py-2.5 px-2 text-center tabular-nums hidden sm:table-cell">G</th>
                  <th className="py-2.5 px-2 text-center tabular-nums hidden sm:table-cell">E</th>
                  <th className="py-2.5 px-2 text-center tabular-nums hidden sm:table-cell">P</th>
                  <th className="py-2.5 px-2 text-center tabular-nums">DG</th>
                  <th className="py-2.5 px-2 text-center font-bold text-white tabular-nums">PTS</th>
                  <th className="py-2.5 pl-2 pr-3 text-right hidden md:table-cell">
                    {pickLang(lang, { es: 'Últimos 5', ca: 'Últims 5', en: 'Last 5' })}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {(data?.rows || []).map((row) => {
                  const featured = Boolean(row.isFeaturedClub);
                  return (
                    <tr
                      key={`${row.rank}-${row.teamName}`}
                      className={`transition-colors ${
                        featured
                          ? 'bg-[#9146FF]/[0.12] hover:bg-[#9146FF]/[0.18]'
                          : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="py-2.5 pl-3 pr-2 font-mono font-bold tabular-nums text-zinc-300 relative">
                        {row.qualColor && (
                          <span
                            className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r"
                            style={{ backgroundColor: row.qualColor }}
                          />
                        )}
                        <span className="rtv-table-rank">{row.rank}</span>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {row.logo ? (
                            <img
                              src={row.logo}
                              alt={row.teamName}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-5 h-5 object-contain shrink-0"
                            />
                          ) : (
                            <Shield className="w-4 h-4 text-zinc-500 shrink-0" />
                          )}
                          <span
                            className={`truncate ${
                              featured ? 'font-bold text-white' : 'font-medium text-zinc-200'
                            }`}
                          >
                            {row.shortName || row.teamName}
                          </span>
                          {featured && (
                            <span className="px-1.5 py-0.5 rounded bg-[#9146FF]/25 text-[#C4B5FD] text-[10px] font-bold shrink-0">
                              TOP
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums text-zinc-300">
                        {row.played}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums text-zinc-400 hidden sm:table-cell">
                        {row.wins}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums text-zinc-400 hidden sm:table-cell">
                        {row.draws}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums text-zinc-400 hidden sm:table-cell">
                        {row.losses}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-center font-mono tabular-nums ${
                          row.goalDiff > 0
                            ? 'text-emerald-400'
                            : row.goalDiff < 0
                              ? 'text-rose-400'
                              : 'text-zinc-400'
                        }`}
                      >
                        {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-extrabold tabular-nums text-white">
                        {row.pts}
                      </td>
                      <td className="py-2.5 pl-2 pr-3 text-right hidden md:table-cell">
                        <div className="inline-flex items-center gap-1">
                          {(row.form5 || []).slice(0, 5).map((r, i) => (
                            <FormPill key={i} val={r} />
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Zone color legend */}
        {data?.legend && data.legend.length > 0 && (
          <div className="px-4 py-3 border-t border-white/[0.07] bg-[#08080C] flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
            {data.legend.map((item) => (
              <span key={item.title} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.title}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
