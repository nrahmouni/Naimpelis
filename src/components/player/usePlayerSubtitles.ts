import React, { useEffect, useRef, useState } from 'react';
import type { AppLanguage, SubtitleTrackItem, VideoState } from '../../types';
import { pickLang } from '../../utils/i18n';
import {
  ParsedSubtitleCue,
  parseSubtitleText,
  translateSubtitleCues,
} from '../../utils/subtitles';
import {
  attachJassubSubtitleRenderer,
  isAssOrSsaSubtitle,
  type JassubRendererHandle,
} from './jassubSubtitleEngine';

interface UsePlayerSubtitlesParams {
  videoState: VideoState;
  lang: AppLanguage;
  showTransientToast: (msg: string) => void;
  onResetMenus: () => void;
  videoRef?: React.MutableRefObject<HTMLVideoElement | null>;
}

export function usePlayerSubtitles({
  videoState,
  lang,
  showTransientToast,
  onResetMenus,
  videoRef,
}: UsePlayerSubtitlesParams) {
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrackItem[]>([]);
  const [activeSubId, setActiveSubId] = useState<string>('off');
  const [parsedCues, setParsedCues] = useState<ParsedSubtitleCue[]>([]);
  const [activeAssContent, setActiveAssContent] = useState<string | null>(null);
  const [jassubActive, setJassubActive] = useState<boolean>(false);
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState<number>(0);
  const [subtitleSize, setSubtitleSize] = useState<'sm' | 'md' | 'lg'>('sm');
  const [isTranslatingSubtitles, setIsTranslatingSubtitles] = useState<boolean>(false);
  const subtitleFileInputRef = useRef<HTMLInputElement | null>(null);
  const jassubHandleRef = useRef<JassubRendererHandle | null>(null);
  const autoLoadedKeyRef = useRef<string>('');
  const manualSelectionRef = useRef<boolean>(false);
  const prevMediaKeyRef = useRef<string>('');
  const selectReqIdRef = useRef<number>(0);
  const selectAbortRef = useRef<AbortController | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const fileReaderRef = useRef<FileReader | null>(null);
  const activeSubIdRef = useRef<string>(activeSubId);
  activeSubIdRef.current = activeSubId;

  const onResetMenusRef = useRef(onResetMenus);
  onResetMenusRef.current = onResetMenus;

  // Mount/unmount JASSUB WebAssembly Worker renderer for .ass/.ssa cinema & anime subtitles
  useEffect(() => {
    const videoEl = videoRef?.current ?? null;
    if (!activeAssContent || activeSubId === 'off' || !videoEl) {
      if (jassubHandleRef.current) {
        jassubHandleRef.current.destroy();
        jassubHandleRef.current = null;
      }
      setJassubActive(false);
      return;
    }
    let cancelled = false;
    void attachJassubSubtitleRenderer({
      video: videoEl,
      subContent: activeAssContent,
      timeOffsetSec: subtitleOffsetSec,
    }).then((handle) => {
      if (cancelled) {
        handle?.destroy();
        return;
      }
      if (jassubHandleRef.current) {
        jassubHandleRef.current.destroy();
      }
      jassubHandleRef.current = handle;
      setJassubActive(Boolean(handle));
    });
    return () => {
      cancelled = true;
      if (jassubHandleRef.current) {
        jassubHandleRef.current.destroy();
        jassubHandleRef.current = null;
      }
      setJassubActive(false);
    };
  }, [activeAssContent, activeSubId, videoRef]);

  useEffect(() => {
    if (jassubHandleRef.current) {
      jassubHandleRef.current.setTimeOffset(subtitleOffsetSec);
    }
  }, [subtitleOffsetSec]);

  useEffect(() => {
    return () => {
      jassubHandleRef.current?.destroy();
      jassubHandleRef.current = null;
      selectAbortRef.current?.abort();
      translateAbortRef.current?.abort();
      if (fileReaderRef.current && fileReaderRef.current.readyState === FileReader.LOADING) {
        try {
          fileReaderRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const normalizeSubCode = (rawLang?: string, rawLabel?: string): string => {
    const code = String(rawLang || '').trim().toUpperCase();
    const lbl = String(rawLabel || '').trim().toUpperCase();
    if (/^(ES|SPA|ESP|CASTELLANO)$/.test(code) || /ESPAÑOL|CASTELLANO|SPANISH/.test(lbl)) return 'ES';
    if (/^(LAT)$/.test(code) || /LATIN/.test(lbl)) return 'LAT';
    if (/^(CAT|CA)$/.test(code) || /CATAL/.test(lbl)) return 'CAT';
    if (/^(EN|ENG|US|UK)$/.test(code) || /ENGLISH|INGL/.test(lbl)) return 'EN';
    return code || 'SUB';
  };

  useEffect(() => {
    const mediaKey =
      videoState.mode !== 'hls' && videoState.mode !== 'direct'
        ? 'idle'
        : [
            videoState.mode,
            videoState.tmdbId ?? videoState.seriesMeta?.tmdbId ?? '',
            videoState.seriesMeta?.season ?? '',
            videoState.seriesMeta?.episode ?? '',
            videoState.rawSourceUrl || videoState.url || '',
          ].join('|');

    const isSameMedia = prevMediaKeyRef.current === mediaKey;
    prevMediaKeyRef.current = mediaKey;

    if (!isSameMedia) {
      selectReqIdRef.current += 1;
      selectAbortRef.current?.abort();
      translateAbortRef.current?.abort();
      setActiveSubId('off');
      setParsedCues([]);
      setSubtitleOffsetSec(0);
      autoLoadedKeyRef.current = '';
      manualSelectionRef.current = false;
      onResetMenusRef.current();
    }

    if (videoState.mode !== 'hls' && videoState.mode !== 'direct') {
      setSubtitleTracks([]);
      return;
    }

    const builtInSubs: SubtitleTrackItem[] = Array.isArray(videoState.subtitles)
      ? videoState.subtitles
      : [];

    let detectedTmdbId = videoState.tmdbId ?? videoState.seriesMeta?.tmdbId;
    if (!detectedTmdbId && videoState.rawSourceUrl) {
      const m = videoState.rawSourceUrl.match(/(?:watch|movie|tv|-|\/)(\d{2,9})(?:$|\/|\?)/i);
      if (m) detectedTmdbId = Number(m[1]);
    }
    const cleanTitle = String(videoState.seriesMeta?.seriesTitle || videoState.title || '')
      .replace(/\s*·\s*\d+x\d+.*$/i, '')
      .trim();

    const mergeIntoTracks = (incoming: SubtitleTrackItem[]) => {
      if (incoming.length === 0) return;
      setSubtitleTracks((prev) => {
        const base = isSameMedia ? [...prev] : [];
        const seenKeys = new Set(base.map((s) => s.url || s.id));
        let changed = !isSameMedia && base.length === 0;
        for (const tr of incoming) {
          const key = tr?.url || tr?.id;
          if (key && !seenKeys.has(key)) {
            seenKeys.add(key);
            base.push(tr);
            changed = true;
          }
        }
        return changed ? base : prev;
      });
    };

    if (!isSameMedia) {
      setSubtitleTracks(builtInSubs);
    } else {
      mergeIntoTracks(builtInSubs);
    }

    if (!detectedTmdbId && (!cleanTitle || videoState.isLive)) {
      return;
    }

    const searchCtrl = new AbortController();
    const qs = new URLSearchParams();
    if (detectedTmdbId) qs.set('tmdbId', String(detectedTmdbId));
    if (cleanTitle) qs.set('title', cleanTitle);
    if (videoState.seriesMeta?.season && videoState.seriesMeta?.episode) {
      qs.set('mediaType', 'tv');
      qs.set('season', String(videoState.seriesMeta.season));
      qs.set('episode', String(videoState.seriesMeta.episode));
    }

    const getOrderedCandidates = (tracks: SubtitleTrackItem[]): SubtitleTrackItem[] => {
      const order =
        lang === 'ca'
          ? ['CAT', 'ES', 'LAT', 'EN']
          : lang === 'en'
          ? ['EN', 'ES', 'LAT', 'CAT']
          : ['ES', 'LAT', 'CAT', 'EN'];
      return [...tracks].sort((a, b) => {
        const ai = order.indexOf(normalizeSubCode(a.lang, a.label));
        const bi = order.indexOf(normalizeSubCode(b.lang, b.label));
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
    };

    const applyBestDefaultIfForeign = async (tracks: SubtitleTrackItem[]) => {
      if (
        searchCtrl.signal.aborted ||
        tracks.length === 0 ||
        manualSelectionRef.current ||
        activeSubIdRef.current !== 'off'
      ) {
        return;
      }
      const streamIdentity = `${mediaKey}|${videoState.activeTrackIndex}`;
      if (autoLoadedKeyRef.current === streamIdentity) return;

      const activeTrack = videoState.tracks?.[videoState.activeTrackIndex];
      const activeTrackLang = String(activeTrack?.lang || '').toUpperCase();
      const activeTrackLabel = String(activeTrack?.label || '').toUpperCase();
      const isPureSpanishAudio =
        activeTrackLang === 'ES' ||
        activeTrackLang === 'LAT' ||
        activeTrackLang === 'CAT' ||
        /CASTELLANO|ESPAÑOL AUDIO|LATINO/.test(activeTrackLabel);
      const isClipboxSource = String(videoState.rawSourceUrl || '').startsWith('clipbox:');
      const needsAutoSub =
        !isPureSpanishAudio &&
        (isClipboxSource ||
          /^(VOSE|VOS|SUB|VO|MULTI|ORIGINAL|EN|JA|JP|KO|FR|IT|DE|PT|ZH)/.test(activeTrackLang) ||
          /VOSE|SUBTITUL|ENGLISH|JAPON|ANIME/.test(activeTrackLabel));
      if (!needsAutoSub) return;

      const candidates = getOrderedCandidates(tracks).slice(0, 5);
      for (const candidate of candidates) {
        if (searchCtrl.signal.aborted || manualSelectionRef.current) return;
        if (candidate.rawContent) {
          const cues = parseSubtitleText(candidate.rawContent);
          if (cues.length > 0 && !searchCtrl.signal.aborted && !manualSelectionRef.current) {
            autoLoadedKeyRef.current = streamIdentity;
            setActiveSubId(candidate.id);
            setParsedCues(cues);
            return;
          }
        } else if (candidate.url) {
          try {
            const r = await fetch(candidate.url, { signal: searchCtrl.signal });
            if (!r.ok) continue;
            const text = await r.text();
            const cues = parseSubtitleText(text);
            if (cues.length > 0 && !searchCtrl.signal.aborted && !manualSelectionRef.current) {
              autoLoadedKeyRef.current = streamIdentity;
              setActiveSubId(candidate.id);
              setParsedCues(cues);
              return;
            }
          } catch {
            if (searchCtrl.signal.aborted) return;
          }
        }
      }
    };

    if (builtInSubs.length > 0) {
      void applyBestDefaultIfForeign(builtInSubs);
    }

    fetch(`/api/subtitles/search?${qs.toString()}`, { signal: searchCtrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!searchCtrl.signal.aborted && Array.isArray(data?.tracks)) {
          const incoming = data.tracks as SubtitleTrackItem[];
          const merged = [...builtInSubs];
          const seenKeys = new Set(merged.map((s) => s.url || s.id));
          for (const tr of incoming) {
            const key = tr?.url || tr?.id;
            if (key && !seenKeys.has(key)) {
              seenKeys.add(key);
              merged.push(tr);
            }
          }
          mergeIntoTracks(merged);
          if (merged.length > 0) {
            void applyBestDefaultIfForeign(merged);
          }
        }
      })
      .catch(() => {});

    return () => {
      searchCtrl.abort();
    };
  }, [
    videoState.url,
    videoState.mode,
    videoState.tmdbId,
    videoState.rawSourceUrl,
    videoState.title,
    videoState.isLive,
    videoState.subtitles,
    videoState.activeTrackIndex,
    videoState.tracks,
    videoState.seriesMeta?.tmdbId,
    videoState.seriesMeta?.seriesTitle,
    videoState.seriesMeta?.season,
    videoState.seriesMeta?.episode,
  ]);

  const handleSelectSubtitleTrack = async (trackId: string) => {
    manualSelectionRef.current = true;
    const reqId = ++selectReqIdRef.current;
    selectAbortRef.current?.abort();
    const trackCtrl = new AbortController();
    selectAbortRef.current = trackCtrl;

    if (trackId === 'off') {
      setActiveSubId('off');
      setParsedCues([]);
      setActiveAssContent(null);
      return;
    }

    const found = subtitleTracks.find((s) => s.id === trackId);
    if (!found) {
      setActiveSubId('off');
      setParsedCues([]);
      setActiveAssContent(null);
      return;
    }

    setActiveSubId(trackId);
    setParsedCues([]);
    setActiveAssContent(null);

    if (found.rawContent) {
      const isAss = isAssOrSsaSubtitle(found.rawContent, found.label || found.url);
      if (isAss) setActiveAssContent(found.rawContent);
      const cues = parseSubtitleText(found.rawContent);
      if (reqId !== selectReqIdRef.current || trackCtrl.signal.aborted) return;
      if (cues.length > 0 || isAss) {
        setParsedCues(cues);
        showTransientToast(
          pickLang(lang, {
            es: `Subtítulos activados (${cues.length} líneas)`,
            ca: `Subtítols activats (${cues.length} línies)`,
            en: `Subtitles on (${cues.length} cues)`,
          })
        );
      } else {
        setActiveSubId('off');
        showTransientToast(
          pickLang(lang, {
            es: 'Este subtítulo no contiene líneas válidas',
            ca: 'Aquest subtítol no conté línies vàlides',
            en: 'This subtitle track had no valid cues',
          })
        );
      }
      return;
    }

    const targetCode = normalizeSubCode(found.lang, found.label);
    const attemptOrder = [
      found,
      ...subtitleTracks.filter(
        (s) =>
          s.id !== found.id &&
          (s.rawContent || s.url) &&
          normalizeSubCode(s.lang, s.label) === targetCode
      ),
    ];

    for (const candidate of attemptOrder) {
      if (reqId !== selectReqIdRef.current || trackCtrl.signal.aborted) return;
      try {
        let cues: ParsedSubtitleCue[] = [];
        if (candidate.rawContent) {
          cues = parseSubtitleText(candidate.rawContent);
        } else if (candidate.url) {
          const res = await fetch(candidate.url, { signal: trackCtrl.signal });
          if (!res.ok) continue;
          const text = await res.text();
          cues = parseSubtitleText(text);
        }
        if (reqId !== selectReqIdRef.current || trackCtrl.signal.aborted) return;
        if (cues.length > 0) {
          setActiveSubId(candidate.id);
          setParsedCues(cues);
          showTransientToast(
            pickLang(lang, {
              es: `Subtítulos activados (${cues.length} líneas)`,
              ca: `Subtítols activats (${cues.length} línies)`,
              en: `Subtitles on (${cues.length} cues)`,
            })
          );
          return;
        }
      } catch {
        if (trackCtrl.signal.aborted) return;
      }
    }

    if (reqId !== selectReqIdRef.current || trackCtrl.signal.aborted) return;
    setActiveSubId('off');
    setParsedCues([]);
    showTransientToast(
      pickLang(lang, {
        es: 'No se pudo cargar este subtítulo · Prueba otro o carga un .SRT',
        ca: 'No s’ha pogut carregar aquest subtítol · Prova un altre o carrega un .SRT',
        en: 'Failed to load subtitle · Try another or upload .SRT',
      })
    );
  };

  const handleUploadLocalSubtitle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileReaderRef.current && fileReaderRef.current.readyState === FileReader.LOADING) {
      try {
        fileReaderRef.current.abort();
      } catch {
        // ignore
      }
    }
    const reader = new FileReader();
    fileReaderRef.current = reader;
    reader.onload = () => {
      const content = String(reader.result || '');
      const isAss = isAssOrSsaSubtitle(content, file.name);
      const cues = parseSubtitleText(content);
      const customId = `local-${Date.now()}`;
      const newTrack: SubtitleTrackItem = {
        id: customId,
        label: file.name.slice(0, 26),
        lang: isAss ? 'ASS' : 'LOCAL',
        rawContent: content,
      };
      manualSelectionRef.current = true;
      selectReqIdRef.current += 1;
      selectAbortRef.current?.abort();
      setSubtitleTracks((prev) => [newTrack, ...prev]);
      if (cues.length > 0 || isAss) {
        setActiveSubId(customId);
        setParsedCues(cues);
        setActiveAssContent(isAss ? content : null);
        showTransientToast(
          pickLang(lang, {
            es: isAss ? 'Subtítulos .ASS/libass activados (WASM)' : `Subtítulos cargados (${cues.length} líneas)`,
            ca: isAss ? 'Subtítols .ASS/libass activats (WASM)' : `Subtítols carregats (${cues.length} línies)`,
            en: isAss ? '.ASS/libass subtitles enabled (WASM)' : `Subtitles loaded (${cues.length} cues)`,
          })
        );
      } else {
        setActiveSubId('off');
        setParsedCues([]);
        setActiveAssContent(null);
        showTransientToast(
          pickLang(lang, {
            es: 'El archivo no contiene subtítulos .SRT / .VTT / .ASS válidos',
            ca: 'El fitxer no conté subtítols .SRT / .VTT / .ASS vàlids',
            en: 'File contains no valid .SRT / .VTT / .ASS cues',
          })
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleTranslateActiveSubtitles = async () => {
    if (parsedCues.length === 0 || isTranslatingSubtitles) return;
    translateAbortRef.current?.abort();
    const ctrl = new AbortController();
    translateAbortRef.current = ctrl;
    setIsTranslatingSubtitles(true);
    try {
      const target: 'es' | 'ca' | 'en' = lang === 'ca' ? 'ca' : lang === 'en' ? 'en' : 'es';
      const translated = await translateSubtitleCues(parsedCues, target, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setParsedCues(translated);
      showTransientToast(
        pickLang(lang, {
          es: `Subtítulos traducidos (${translated.length} líneas)`,
          ca: `Subtítols traduïts (${translated.length} línies)`,
          en: `Subtitles translated (${translated.length} cues)`,
        })
      );
    } finally {
      if (!ctrl.signal.aborted) {
        setIsTranslatingSubtitles(false);
      }
    }
  };

  return {
    subtitleTracks,
    activeSubId,
    parsedCues,
    jassubActive,
    subtitleOffsetSec,
    setSubtitleOffsetSec,
    subtitleSize,
    setSubtitleSize,
    isTranslatingSubtitles,
    handleTranslateActiveSubtitles,
    subtitleFileInputRef,
    handleSelectSubtitleTrack,
    handleUploadLocalSubtitle,
  };
}
