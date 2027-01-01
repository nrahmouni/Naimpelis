/**
 * @module shared/screenplayTypes
 * @description Tipos compartidos para el motor de inteligencia de guiones (Screenplay Intelligence Engine).
 */

export interface ScreenplayCandidate {
  sourceUrl: string;
  providerId: string;
  title?: string;
  year?: string | number;
  confidence?: number;
  format?: string;
  language?: string;
}

export interface ScreenplayMovieQuery {
  title: string;
  originalTitle?: string;
  translatedTitle?: string;
  year?: string;
  tmdbId?: string;
  imdbId?: string;
  director?: string;
  writer?: string;
  alternativeTitles?: string[];
  preferredLang?: string;
}

export interface ScreenplayScene {
  index: number;
  startTimeSec: number;
  endTimeSec: number;
  slug: string;
  header: string;
  dialogue: string;
}

export interface ScreenplayCharacter {
  name: string;
  count?: number;
}

export interface ScreenplayDocument {
  id: string;
  title: string;
  query: ScreenplayMovieQuery;
  candidate?: ScreenplayCandidate;
  cleanMarkdown: string;
  scenes: ScreenplayScene[];
  characters: ScreenplayCharacter[];
  fileName?: string;
  mimeType?: string;
  author?: string;
  sourceKind?: 'tmdb' | 'subtitles' | 'manual' | 'api';
}