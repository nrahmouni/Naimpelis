import React from 'react';
import { Trophy } from 'lucide-react';
import type { AppLanguage, FootballStandingsData } from '../../types';
import { pickLang } from '../../utils/i18n';
import { TeamCrestImg } from '../sports/FootballMatchboardParts';

interface ChampionsStandingsPanelProps {
  lang: AppLanguage;
  standings: FootballStandingsData | null;
  loading?: boolean;
}

export const ChampionsStandingsPanel: React.FC<ChampionsStandingsPanelProps> = ({
  lang,
  standings,
  loading = false,
}) => {
  if (loading && !standings) {
    return (
      <div
        role="status" aria-busy="true" aria-live="polite"
        className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-2.5"
      >
        <div className="h-4 w-48 rounded bg-[var(--border-strong)] skeleton-shimmer" />
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="h-10 rounded-xl bg-[var(--bg-elevated)] skeleton-shimmer" />
        ))}
      </div>
    );
  }

  const groups = standings?.groups?.filter((g) => Array.isArray(g.all) && g.all.length > 0) || [];
  if (groups.length === 0) {
    return (
      <div
        role="status" aria-live="polite"
        className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center space-y-1.5"
      >
        <Trophy className="w-5 h-5 text-[var(--brand-primary)] mx-auto" aria-hidden="true" />
        <p className="text-sm font-semibold text-[var(--text-secondary)]">
          {pickLang(lang, {
            es: 'Clasificación de la Champions League no disponible en este momento.',
            ca: 'Classificació de la Champions League no disponible en aquest moment.',
            en: 'Champions League standings are currently unavailable.',
          })}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map((grp, gIdx) => (
        <section
          key={`${grp.groupName}-${gIdx}`}
          aria-label={grp.groupName || standings?.leagueName || 'UEFA Champions League'}
          className="rounded-lg overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-elevation-1)]"
        >
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--brand-primary)_12%,var(--bg-surface)),var(--bg-surface))]">
            <div className="flex items-center gap-2 min-w-0">
              <Trophy className="w-4 h-4 text-[var(--brand-primary)] shrink-0" aria-hidden="true" />
              <h3 className="font-display font-bold text-sm text-[var(--text-primary)] truncate">
                {grp.groupName || standings?.leagueName || 'UEFA Champions League'}
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-[var(--text-muted)] shrink-0">
              {pickLang(lang, { es: 'Fase de Liga', ca: 'Fase de Lliga', en: 'League Phase' })}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <caption className="sr-only">{grp.groupName || standings?.leagueName || 'UEFA Champions League'}</caption>
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th scope="col" className="py-2.5 pl-4 pr-2 w-10">#</th>
                  <th scope="col" className="py-2.5 px-2">
                    {pickLang(lang, { es: 'Club', ca: 'Club', en: 'Club' })}
                  </th>
                  <th scope="col" className="py-2.5 px-2 text-center tabular-nums">PJ</th>
                  <th scope="col" className="py-2.5 px-2 text-center tabular-nums hidden sm:table-cell">G</th>
                  <th scope="col" className="py-2.5 px-2 text-center tabular-nums hidden sm:table-cell">E</th>
                  <th scope="col" className="py-2.5 px-2 text-center tabular-nums hidden sm:table-cell">P</th>
                  <th scope="col" className="py-2.5 px-2 text-center tabular-nums">DG</th>
                  <th scope="col" className="py-2.5 pl-2 pr-4 text-right font-bold text-[var(--text-primary)] tabular-nums">
                    PTS
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {grp.all.map((row) => {
                  const defaultAccent =
                    row.rank <= 8
                      ? 'var(--semantic-win)'
                      : row.rank <= 24
                      ? 'var(--brand-primary)'
                      : 'transparent';
                  const barColor = row.qualColor || defaultAccent;
                  return (
                    <tr
                      key={`${row.rank}-${row.teamName}`}
                      className="hover:bg-[color-mix(in_srgb,var(--text-primary)_6%,transparent)] focus-within:bg-[color-mix(in_srgb,var(--text-primary)_9%,transparent)] transition-colors"
                    >
                      <td className="py-2.5 pl-3 pr-2 font-bold tabular-nums text-[var(--text-secondary)] relative">
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r"
                          style={{ backgroundColor: barColor }}
                        />
                        <span className="pl-1.5">{row.rank}</span>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <TeamCrestImg
                            src={row.logo}
                            shortCode={row.shortName || row.teamName}
                            alt={row.teamName}
                          />
                          <span className="font-semibold text-[var(--text-primary)] truncate max-w-[160px] sm:max-w-none">
                            {row.teamName}
                          </span>
                          {row.isPlayingLive && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--semantic-live)]/20 border border-[var(--semantic-live)]/45 text-[var(--text-primary)] text-[10px] font-bold shrink-0">
                              LIVE
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums text-[var(--text-secondary)]">
                        {row.played}
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums text-[var(--text-muted)] hidden sm:table-cell">
                        {row.wins}
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums text-[var(--text-muted)] hidden sm:table-cell">
                        {row.draws}
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums text-[var(--text-muted)] hidden sm:table-cell">
                        {row.losses}
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums text-[var(--text-secondary)]">
                        {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-extrabold tabular-nums text-[var(--text-primary)]">
                        {row.pts}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-muted)]">
            {standings?.legend && standings.legend.length > 0 ? (
              standings.legend.map((item) => (
                <span key={item.title} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0" aria-hidden="true"
                    style={{ backgroundColor: item.color || 'var(--brand-primary)' }}
                  />
                  <span>{item.title}</span>
                </span>
              ))
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--semantic-win)] shrink-0" aria-hidden="true" />
                  <span>
                    {pickLang(lang, {
                      es: '1º–8º Octavos directos',
                      ca: '1r–8è Vuitens directes',
                      en: '1–8 Round of 16 direct',
                    })}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--brand-primary)] shrink-0" aria-hidden="true" />
                  <span>
                    {pickLang(lang, {
                      es: '9º–24º Play-off eliminatorio',
                      ca: '9è–24è Play-off eliminatori',
                      en: '9–24 Knockout play-offs',
                    })}
                  </span>
                </span>
              </>
            )}
          </div>
        </section>
      ))}
    </div>
  );
};
