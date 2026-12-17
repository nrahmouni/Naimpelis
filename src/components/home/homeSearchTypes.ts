import type { CatalogMovie } from '../../types';

export type SearchCategoryFilter = 'all' | 'music' | 'movies' | 'series' | 'sports' | 'tv' | 'games';

export interface AiSearchJobState {
  status: 'idle' | 'searching' | 'verifying' | 'found' | 'not_found' | 'error';
  progressLabel: string;
  item: CatalogMovie | null;
  error?: string;
}

