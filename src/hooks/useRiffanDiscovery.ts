import { useEffect, useState } from 'react';
import type { CatalogMovie } from '../types';
import { looksLikeDiscoveryQuery } from '../../shared/riffanDiscovery';

interface DiscoveryHit {
  id: string;
  tmdbId?: number;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle?: string;
  year: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  languages: string[];
  genres: string[];
}

function toCatalogMovie(hit: DiscoveryHit): CatalogMovie {
  return {
    id: hit.id,
    tmdbId: hit.tmdbId,
    mediaType: hit.mediaType,
    title: hit.title,
    originalTitle: hit.originalTitle,
    year: hit.year,
    rating: hit.rating,
    overview: hit.overview,
    poster: hit.poster,
    backdrop: hit.backdrop,
    languages: hit.languages || [],
    genres: hit.genres,
  };
}

export function useRiffanDiscovery(query: string, enabled: boolean) {
  const [movies, setMovies] = useState<CatalogMovie[]>([]);
  const [series, setSeries] = useState<CatalogMovie[]>([]);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const clean = query.trim();
    if (!enabled || clean.length < 3 || !looksLikeDiscoveryQuery(clean)) {
      setMovies([]);
      setSeries([]);
      setActive(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch('/api/v1/discovery/search?q=' + encodeURIComponent(clean) + '&limit=16', {
        credentials: 'include',
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data?.success) return;
          setMovies(Array.isArray(data.movies) ? data.movies.map(toCatalogMovie) : []);
          setSeries(Array.isArray(data.series) ? data.series.map(toCatalogMovie) : []);
          setActive(true);
        })
        .catch(() => {
          if (!controller.signal.aborted) setActive(false);
        });
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, enabled]);

  return { movies, series, active };
}

export function useRiffanRecommendations(enabled: boolean) {
  const [items, setItems] = useState<CatalogMovie[]>([]);
  useEffect(() => {
    if (!enabled) {
      setItems([]);
      return;
    }
    const controller = new AbortController();
    fetch('/api/v1/discovery/recommendations?limit=12', {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.items)) setItems(data.items.map(toCatalogMovie));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [enabled]);
  return items;
}
