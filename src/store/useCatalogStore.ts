import { useAppStore } from './useAppStore';

type AppState = ReturnType<typeof useAppStore.getState>;

export type CatalogStoreSlice = Pick<
  AppState,
  | 'tvRegion'
  | 'tdtCategory'
  | 'adrarCountryFilter'
  | 'futbolLeagueFilter'
  | 'footballLiveBrand'
  | 'futbolSearchQuery'
  | 'futbolDayOffset'
  | 'futbolStatusTab'
  | 'futbolFavOnly'
  | 'homeSearchQuery'
  | 'homeSearchCategory'
  | 'homeSearchOverlayDismissed'
  | 'worldSearchQueries'
  | 'cineTab'
  | 'cineCastellano'
  | 'cineSpecialPortal'
  | 'cineMovieSort'
  | 'cineMovieGenre'
  | 'cineSeriesSort'
  | 'cineSeriesGenre'
  | 'cineSeriesLangMode'
  | 'cineAudioOverride'
  | 'tvFavOnly'
  | 'tvEpgFilter'
  | 'futbolLangFilter'
  | 'futbolTab'
  | 'clipboxTab'
  | 'rbtvTab'
  | 'belixTab'
  | 'atresplayerCategory'
  | 'movistarDaznOperator'
  | 'movistarDaznCategory'
  | 'serverTab'
  | 'setTvRegion'
  | 'setTdtCategory'
  | 'setAdrarCountryFilter'
  | 'setFutbolLeagueFilter'
  | 'setFootballLiveBrand'
  | 'setFutbolSearchQuery'
  | 'setFutbolDayOffset'
  | 'setFutbolStatusTab'
  | 'setFutbolFavOnly'
  | 'setHomeSearchQuery'
  | 'setHomeSearchCategory'
  | 'setHomeSearchOverlayDismissed'
  | 'setWorldSearchQuery'
  | 'setCineTab'
  | 'setCineCastellano'
  | 'setCineSpecialPortal'
  | 'setCineMovieSort'
  | 'setCineMovieGenre'
  | 'setCineSeriesSort'
  | 'setCineSeriesGenre'
  | 'setCineSeriesLangMode'
  | 'setCineAudioOverride'
  | 'setTvFavOnly'
  | 'setTvEpgFilter'
  | 'setFutbolLangFilter'
  | 'setFutbolTab'
  | 'setClipboxTab'
  | 'setRbtvTab'
  | 'setBelixTab'
  | 'setAtresplayerCategory'
  | 'setMovistarDaznOperator'
  | 'setMovistarDaznCategory'
  | 'setServerTab'
>;

export function useCatalogStore<T = CatalogStoreSlice>(
  selector?: (state: CatalogStoreSlice) => T
): T {
  return useAppStore((s) => (selector ? selector(s) : (s as unknown as T)));
}

useCatalogStore.getState = (): CatalogStoreSlice => useAppStore.getState();
useCatalogStore.subscribe = useAppStore.subscribe;
