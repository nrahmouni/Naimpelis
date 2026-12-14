import React, { useEffect, useState } from 'react';
import { Flame, History, Sparkles, Trophy } from 'lucide-react';
import type { AppLanguage, FootballMatchboardItem } from '../../types';
import { pickLang } from '../../utils/i18n';

interface InsightsResponse {
  homeForm: Array<'W' | 'D' | 'L'>;
  awayForm: Array<'W' | 'D' | 'L'>;
  h2h: Array<{
    dateLabel: string;
    competition: string;
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
  }>;
  h2hSummary: { homeWins: number; draws: number; awayWins: number };
  momentum: Array<{ minute: number; homePressure: number; awayPressure: number }>;
  facts: string[];
  contextualStandings: Array<{
    rank: number;
    teamName: string;
    played: number;
    goalDiff: number;
    pts: number;
    isHomeTeam?: boolean;
    isAwayTeam?: boolean;
  }>;
}

const FormRow: React.FC<{ label: string; form: Array<'W' | 'D' | 'L'> }> = ({ label, form }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-xs font-semibold text-zinc-200 truncate">{label}</span>
    <div className="flex items-center gap-1 shrink-0">
      {form.slice(0, 5).map((r, i) => (
        <span
          key={i}
          className={`w-5 h-5 rounded text-[10px] font-bold inline-flex items-center justify-center ${
            r === 'W'
              ? 'bg-emerald-500/25 text-emerald-300'
              : r === 'D'
                ? 'bg-zinc-600/30 text-zinc-300'
                : 'bg-rose-500/25 text-rose-300'
          }`}
        >
          {r}
        </span>
      ))}
    </div>
  </div>
);

interface MatchCenterSofascoreOverviewProps {
  lang: AppLanguage;
  match: FootballMatchboardItem;
}

export const MatchCenterSofascoreOverview: React.FC<MatchCenterSofascoreOverviewProps> = ({
  lang,
  match,
}) => {
  const [insights, setInsights] = useState<InsightsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    setLoading(true);
    const qs = new URLSearchParams({
      eventId: match.eventId || match.id,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      leagueSlug: match.leagueSlug || 'esp.1',
    });
    void fetch(`/api/sports/match-insights?${qs.toString()}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.insights) setInsights(d.insights);
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timer);
        setLoading(false);
      });
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [match.id, match.eventId, match.homeTeam, match.awayTeam, match.leagueSlug]);

  if (loading && !insights) {
    return (
      <div className="space-y-2.5">
        <div className="h-20 rounded-xl bg-[#151518] skeleton-shimmer" />
        <div className="h-24 rounded-xl bg-[#151518] skeleton-shimmer" />
      </div>
    );
  }

  if (!insights) return null;

  return (
    <div className="space-y-3">
      {/* Form last 5 matches */}
      <div className="p-3.5 rounded-xl border border-white/[0.08] bg-[#0B0B0D] space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 text-amber-400" />
          <span>{pickLang(lang, { es: 'Racha reciente (Últimos 5)', ca: 'Ratxa recent (Últims 5)', en: 'Recent form (Last 5)' })}</span>
        </div>
        <FormRow label={match.homeTeam} form={insights.homeForm} />
        <FormRow label={match.awayTeam} form={insights.awayForm} />
      </div>

      {/* Momentum / Attack pressure curve */}
      {insights.momentum.length > 0 && (
        <div className="p-3.5 rounded-xl border border-white/[0.08] bg-[#0B0B0D] space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            <span>{pickLang(lang, { es: 'Pulso de ataque por minutos', ca: 'Pols d’atac per minuts', en: 'Attack momentum' })}</span>
            <span className="font-mono text-[10px] text-zinc-500">0’ — 90’</span>
          </div>
          <div className="h-14 flex items-center gap-1 px-1">
            {insights.momentum.map((pt) => {
              const diff = pt.homePressure - pt.awayPressure;
              const isHome = diff >= 0;
              const pct = Math.min(100, Math.max(18, Math.abs(diff) * 2.2));
              return (
                <div key={pt.minute} className="flex-1 h-full flex flex-col justify-center items-center">
                  <div className="w-full h-1/2 flex items-end justify-center">
                    {isHome && (
                      <span
                        className="w-full rounded-t bg-[#9146FF]"
                        style={{ height: `${pct}%` }}
                        title={`${pt.minute}' ${match.homeTeam}`}
                      />
                    )}
                  </div>
                  <div className="w-full h-px bg-white/15" />
                  <div className="w-full h-1/2 flex items-start justify-center">
                    {!isHome && (
                      <span
                        className="w-full rounded-b bg-sky-400"
                        style={{ height: `${pct}%` }}
                        title={`${pt.minute}' ${match.awayTeam}`}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Historical Head-to-Head (H2H) */}
      <div className="p-3.5 rounded-xl border border-white/[0.08] bg-[#0B0B0D] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#A78BFA]" />
            <span>{pickLang(lang, { es: 'Cara a cara histórico (H2H)', ca: 'Cara a cara històric (H2H)', en: 'Head-to-head (H2H)' })}</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="text-violet-300 font-bold">{insights.h2hSummary.homeWins}G</span>
            <span className="text-zinc-400">{insights.h2hSummary.draws}E</span>
            <span className="text-sky-300 font-bold">{insights.h2hSummary.awayWins}G</span>
          </div>
        </div>
        <div className="divide-y divide-white/[0.05] text-xs">
          {insights.h2h.map((m, idx) => (
            <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
              <span className="text-[10px] text-zinc-500 w-24 shrink-0 truncate">{m.dateLabel}</span>
              <span className="text-zinc-200 truncate flex-1 text-right">{m.homeTeam}</span>
              <span className="px-2 py-0.5 rounded bg-[#151518] font-mono font-bold text-white shrink-0">
                {m.homeScore} - {m.awayScore}
              </span>
              <span className="text-zinc-200 truncate flex-1">{m.awayTeam}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Interesting Pre-Match Facts */}
      {insights.facts.length > 0 && (
        <div className="p-3.5 rounded-xl border border-white/[0.08] bg-[#0B0B0D] space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>{pickLang(lang, { es: 'Datos clave del duelo', ca: 'Dades clau del duel', en: 'Key match facts' })}</span>
          </div>
          <ul className="space-y-1.5 text-xs text-zinc-300">
            {insights.facts.map((fact, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#A78BFA] mt-1.5 shrink-0" />
                <span>{fact}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Contextual Mini-Standings */}
      {insights.contextualStandings.length > 0 && (
        <div className="p-3.5 rounded-xl border border-white/[0.08] bg-[#0B0B0D] space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>{pickLang(lang, { es: 'Clasificación contextual', ca: 'Classificació contextual', en: 'Contextual standings' })}</span>
          </div>
          <div className="divide-y divide-white/[0.05] text-xs">
            {insights.contextualStandings.map((row) => {
              const highlight = Boolean(row.isHomeTeam || row.isAwayTeam);
              return (
                <div
                  key={`${row.rank}-${row.teamName}`}
                  className={`py-1.5 px-2 rounded flex items-center justify-between gap-2 ${
                    highlight ? 'bg-[#9146FF]/15 text-white font-bold' : 'text-zinc-400'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono w-5 text-zinc-500">{row.rank}</span>
                    <span className="truncate">{row.teamName}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span className="text-[11px]">{row.played} PJ</span>
                    <span className="text-[11px]">{row.goalDiff >= 0 ? `+${row.goalDiff}` : row.goalDiff}</span>
                    <span className="text-white font-bold w-8 text-right">{row.pts}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
