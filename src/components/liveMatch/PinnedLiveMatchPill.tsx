import React, { useEffect, useState } from 'react';
import { PinOff, ChevronRight } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';

interface PinnedMatchData {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeScore?: number;
  awayScore?: number;
  minute?: string | number;
  status?: string;
  league?: string;
  streamSlug?: string;
}

export const PinnedLiveMatchPill: React.FC = () => {
  const pinnedMatchIds = useAppStore((s) => s.pinnedMatchIds);
  const togglePinMatch = useAppStore((s) => s.togglePinMatch);
  const setActiveWorld = useAppStore((s) => s.setActiveWorld);
  const setRequestedMatchSlug = useAppStore((s) => s.setRequestedMatchSlug);

  const [matches, setMatches] = useState<Record<string, PinnedMatchData>>({});

  useEffect(() => {
    if (!pinnedMatchIds || pinnedMatchIds.length === 0) return;

    let isMounted = true;
    const fetchPinnedData = async () => {
      try {
        const res = await fetch('/api/sports/matches');
        if (!res.ok) return;
        const data = await res.json();
        const list: Array<Record<string, unknown>> = Array.isArray(data?.matches) ? data.matches : [];
        if (!isMounted) return;

        const nextMap: Record<string, PinnedMatchData> = {};
        for (const m of list) {
          const id = String(m.id || m.slug || '');
          if (pinnedMatchIds.includes(id)) {
            nextMap[id] = {
              id,
              homeTeam: String(m.homeTeam || m.home || 'Local'),
              awayTeam: String(m.awayTeam || m.away || 'Visitante'),
              homeScore: typeof m.homeScore === 'number' ? m.homeScore : typeof m.score1 === 'number' ? m.score1 : 0,
              awayScore: typeof m.awayScore === 'number' ? m.awayScore : typeof m.score2 === 'number' ? m.score2 : 0,
              minute: (m.minute as string | number) || 'LIVE',
              status: String(m.status || 'live'),
              league: String(m.league || ''),
              streamSlug: (m.slug as string) || id,
            };
          }
        }
        setMatches(nextMap);
      } catch {
        // quiet fallback
      }
    };

    void fetchPinnedData();
    const timer = setInterval(() => void fetchPinnedData(), 20000);
    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [pinnedMatchIds]);

  if (!pinnedMatchIds || pinnedMatchIds.length === 0) return null;

  return (
    <div
      aria-label="Marcador en directo fijado"
      className="fixed top-14 right-3 sm:right-6 z-[160] flex flex-col gap-1.5 pointer-events-auto animate-fade-in"
    >
      {pinnedMatchIds.map((matchId) => {
        const match = matches[matchId];
        const titleHome = match?.homeTeam ? match.homeTeam.slice(0, 10) : 'Partidazo';
        const titleAway = match?.awayTeam ? match.awayTeam.slice(0, 10) : 'En vivo';
        const score = match ? `${match.homeScore ?? 0} - ${match.awayScore ?? 0}` : 'VS';
        const minute = match?.minute ? `${match.minute}'` : 'VIVO';

        return (
          <div
            key={matchId}
            className="flex items-center gap-1.5 p-1 pl-2.5 pr-1.5 rounded-full bg-[#121218]/95 backdrop-blur-md border border-emerald-500/35 shadow-[0_4px_16px_rgba(0,0,0,0.6)] text-[11px] text-white"
          >
            <div className="flex items-center gap-1.5 cursor-pointer" onClick={() => {
              triggerHaptic('light');
              setActiveWorld('futbol');
              if (match?.streamSlug) {
                setRequestedMatchSlug(match.streamSlug);
              }
            }}>
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="font-semibold text-zinc-200">{titleHome}</span>
              <span className="font-mono font-black text-emerald-400 px-1 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/25">
                {score}
              </span>
              <span className="font-semibold text-zinc-200">{titleAway}</span>
              <span className="text-[10px] font-mono text-zinc-400">({minute})</span>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                togglePinMatch(matchId);
              }}
              className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-rose-400 cursor-pointer ml-1"
              title="Desfijar marcador"
              aria-label="Desfijar partido"
            >
              <PinOff className="w-3 h-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
