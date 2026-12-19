import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'rtv_rbtv_personalized_v1';

export type RbtvLeaguePresetId =
  | 'all'
  | 'for_you'
  | 'live'
  | 'laliga'
  | 'champions'
  | 'premier'
  | 'seriea'
  | 'americas'
  | 'basketball'
  | 'tennis'
  | 'motorsport'
  | 'nfl'
  | 'rugby'
  | 'fighting'
  | 'cycling'
  | 'handball'
  | 'baseball'
  | 'others'
  | 'channels';

export interface RbtvPreferencesState {
  favoriteTeams: string[];
  favoriteLeagues: string[];
  activePreset: RbtvLeaguePresetId;
}

export const RBTV_SUGGESTED_TEAMS = [
  'Real Madrid',
  'FC Barcelona',
  'Atlético',
  'Athletic Club',
  'Arsenal',
  'Liverpool',
  'Manchester City',
  'Milan',
  'Inter',
  'Napoli',
  'PSG',
  'Bayern',
] as const;

export const RBTV_LEAGUE_INTERESTS = [
  { id: 'LaLiga', keywords: ['laliga', 'esp.1', 'esp.2', 'hypermotion', 'copa del rey'] },
  { id: 'Champions', keywords: ['champions', 'uefa.champions', 'europa league'] },
  { id: 'Premier League', keywords: ['premier', 'eng.1', 'fa cup'] },
  { id: 'Serie A', keywords: ['serie a', 'ita.1', 'coppa italia'] },
  { id: 'Ligue 1', keywords: ['ligue 1', 'fra.1'] },
  { id: 'Bundesliga', keywords: ['bundesliga', 'ger.1'] },
  { id: 'América y Copas', keywords: ['libertadores', 'mls', 'argentina', 'brasil', 'chile', 'ecuador', 'peru', 'conmebol'] },
] as const;

const DEFAULT_PREFS: RbtvPreferencesState = {
  favoriteTeams: [],
  favoriteLeagues: ['LaLiga', 'Champions'],
  activePreset: 'all',
};

function readStoredPrefs(): RbtvPreferencesState {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<RbtvPreferencesState>;
    return {
      favoriteTeams: Array.isArray(parsed.favoriteTeams)
        ? parsed.favoriteTeams.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 12)
        : DEFAULT_PREFS.favoriteTeams,
      favoriteLeagues: Array.isArray(parsed.favoriteLeagues)
        ? parsed.favoriteLeagues.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 8)
        : DEFAULT_PREFS.favoriteLeagues,
      activePreset:
        typeof parsed.activePreset === 'string'
          ? (parsed.activePreset as RbtvLeaguePresetId)
          : DEFAULT_PREFS.activePreset,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function useRbtvPreferences() {
  const [prefs, setPrefs] = useState<RbtvPreferencesState>(() => readStoredPrefs());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  const toggleTeam = useCallback((teamName: string) => {
    const clean = teamName.trim();
    if (!clean) return;
    setPrefs((prev) => {
      const exists = prev.favoriteTeams.some((t) => t.toLowerCase() === clean.toLowerCase());
      return {
        ...prev,
        favoriteTeams: exists
          ? prev.favoriteTeams.filter((t) => t.toLowerCase() !== clean.toLowerCase())
          : [...prev.favoriteTeams, clean].slice(0, 12),
      };
    });
  }, []);

  const addCustomTeam = useCallback((teamName: string) => {
    const clean = teamName.trim();
    if (clean.length < 2) return;
    setPrefs((prev) => {
      if (prev.favoriteTeams.some((t) => t.toLowerCase() === clean.toLowerCase())) return prev;
      return {
        ...prev,
        favoriteTeams: [...prev.favoriteTeams, clean].slice(0, 12),
      };
    });
  }, []);

  const toggleLeague = useCallback((leagueId: string) => {
    setPrefs((prev) => {
      const exists = prev.favoriteLeagues.includes(leagueId);
      return {
        ...prev,
        favoriteLeagues: exists
          ? prev.favoriteLeagues.filter((id) => id !== leagueId)
          : [...prev.favoriteLeagues, leagueId].slice(0, 8),
      };
    });
  }, []);

  const setActivePreset = useCallback((activePreset: RbtvLeaguePresetId) => {
    setPrefs((prev) => (prev.activePreset === activePreset ? prev : { ...prev, activePreset }));
  }, []);

  const resetPreferences = useCallback(() => {
    setPrefs(DEFAULT_PREFS);
  }, []);

  return {
    prefs,
    toggleTeam,
    addCustomTeam,
    toggleLeague,
    setActivePreset,
    resetPreferences,
  };
}
