import React from 'react';
import type { AppLanguage, FootballMatchLineupPlayer, FootballMatchLineupTeam } from '../../types';
import { pickLang } from '../../utils/i18n';
import { getPlayerMetricText, type LineupMetric, PlayerAvatarImg } from './matchCenterUtils';
export const LineupList: React.FC<{
  lineup: FootballMatchLineupTeam;
  side: 'home' | 'away';
  metric: LineupMetric;
  lang: AppLanguage;
  onSelectPlayer: (p: FootballMatchLineupPlayer) => void;
  hideMatchEvents?: boolean;
}> = ({ lineup, metric, lang, onSelectPlayer }) => (
  <section className="space-y-3 rounded-xl bg-[#1A1E29] p-3">
    <h3 className="font-bold text-white">{lineup.teamName} · {lineup.formation || '—'}</h3>
    {([{label:pickLang(lang,{es:'Titulares',ca:'Titulars',en:'Starting XI'}),players:lineup.starters},{label:pickLang(lang,{es:'Suplentes',ca:'Suplents',en:'Substitutes'}),players:lineup.substitutes}]).map(group=>(
      <div key={group.label} className="space-y-1">
        <h4 className="text-xs text-zinc-400">{group.label}</h4>
        {(group.players || []).map((p,i)=><button key={p.id+'-'+i} type="button" className="w-full flex items-center gap-2 rounded-lg p-2 text-left hover:bg-white/10" onClick={()=>onSelectPlayer(p)}>
          <PlayerAvatarImg src={p.photoUrl} jersey={p.jersey} name={p.name} sizeClass="w-8 h-8" />
          <span className="flex-1 text-sm">{p.jersey} · {p.name}</span><span className="text-xs text-zinc-300">{getPlayerMetricText(p,metric,lang).text}</span>
        </button>)}
      </div>
    ))}
  </section>
);
