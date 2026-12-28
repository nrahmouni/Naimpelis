import React from 'react';
import {Film,X} from 'lucide-react';
import {safeFetchJson} from '../../utils/safeFetchJson';
import {acquireSingleHardwareDecoder,getActiveHardwareDecoderSlot,normalizeAndValidateVideoSource,releaseIframeElement} from '../../utils/videoPlaybackStateMachine';
import type {AppLanguage,CatalogMovie} from '../../types';
import {pickLang} from '../../utils/i18n';
// Only load a verified official trailer after an intentional user action.
export function CinematicTrailerPreview({ item, kind, lang, compact=false, onActiveChange }: { item: CatalogMovie; kind: 'movie' | 'tv'; lang: AppLanguage; compact?:boolean; onActiveChange?:(active:boolean)=>void }) {
  const [phase, setPhase] = React.useState<'idle' | 'loading' | 'playing' | 'unavailable'>('idle');
  const [src, setSrc] = React.useState('');
  const button = React.useRef<HTMLButtonElement>(null);
  const iframe = React.useRef<HTMLIFrameElement>(null);
  const request = React.useRef<AbortController | null>(null);
  const release = React.useRef<(() => void) | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = React.useRef(false);
  const slot = 'cine-hero-preview-' + React.useId();
  const stop = React.useCallback(() => {
    request.current?.abort();
    request.current = null;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const dispose = release.current;
    release.current = null;
    dispose?.();
    releaseIframeElement(iframe.current);
    if (mounted.current) { setSrc(''); setPhase('idle'); }
  }, []);
  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stop(); };
  }, [stop]);
  React.useEffect(() => {
    if (phase !== 'loading' && phase !== 'playing') return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !button.current?.contains(event.target)) stop();
    };
    const onVisibility = () => { if (document.hidden) stop(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !button.current?.contains(event.target)) stop();
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('keydown', onKey);
    };
  }, [phase, stop]);
  const start = async () => {
    if (phase === 'playing' || phase === 'loading') { stop(); return; }
    if (!item.tmdbId || getActiveHardwareDecoderSlot()) { setPhase('unavailable'); return; }
    const ctrl = new AbortController();
    request.current = ctrl;
    setPhase('loading');
    try {
      const { data } = await safeFetchJson<{ success?: boolean; details?: { trailerKey?: string } }>(
        '/api/catalog/details/' + kind + '/' + encodeURIComponent(String(item.tmdbId)) +
          '?lang=' + encodeURIComponent(lang) + '&title=' + encodeURIComponent(item.title || ''),
        { signal: ctrl.signal, retries: 0, timeoutMs: 6500 }
      );
      if (ctrl.signal.aborted || !mounted.current) return;
      const verified = normalizeAndValidateVideoSource(data?.success ? data.details?.trailerKey : null, 'youtube');
      if (!verified.valid || getActiveHardwareDecoderSlot()) { setPhase('unavailable'); return; }
      release.current = acquireSingleHardwareDecoder(slot, () => {
        releaseIframeElement(iframe.current);
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = null;
        if (mounted.current) { setSrc(''); setPhase('idle'); }
      });
      setSrc('https://www.youtube.com/embed/' + encodeURIComponent(verified.normalizedUrl) +
        '?autoplay=1&mute=1&controls=0&playsinline=1&rel=0');
      setPhase('playing');
      timer.current = setTimeout(stop, 25000);
    } catch {
      if (!ctrl.signal.aborted && mounted.current) setPhase('unavailable');
    } finally {
      if (request.current === ctrl) request.current = null;
    }
  };
  const active = phase === 'loading' || phase === 'playing';
  const notify=React.useRef(onActiveChange);notify.current=onActiveChange;
  React.useEffect(()=>{notify.current?.(active);return()=>notify.current?.(false);},[active]);
  if (!item.tmdbId) return null;
  const label = active
    ? pickLang(lang, { es: 'Cerrar avance', ca: 'Tancar avanç', en: 'Close preview' })
    : pickLang(lang, { es: 'Ver avance', ca: 'Veure avanç', en: 'Preview' });
  return <>
    {src && <iframe ref={iframe} src={src} title={pickLang(lang, { es: 'Avance silenciado', ca: 'Avanç silenciat', en: 'Muted preview' })}
      tabIndex={-1} aria-hidden="true" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin"
      className={compact?'rtv-card-preview-video':'pointer-events-none absolute inset-0 w-full h-full border-0 bg-black'}
      onError={stop} />}
    <div className={compact?'rtv-card-preview-control':'absolute top-3 right-3 z-20 flex max-w-[85%] flex-col items-end gap-1'}>
      <button ref={button} type="button" onClick={start} aria-pressed={active} aria-label={label+': '+item.title}
        className="rtv-preview-button min-h-11 rounded-full bg-black/72 backdrop-blur-md border border-white/[0.18] px-3.5 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-black/82 hover:text-white hover:border-white/25 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-white">
        {active ? <X size={14} aria-hidden="true" /> : <Film size={14} aria-hidden="true" />}
        {compact ? <span className="sr-only">{label}</span> : phase === 'loading' ? pickLang(lang, { es: 'Cargando…', ca: 'Carregant…', en: 'Loading…' }) : label}
      </button>
      {phase === 'unavailable' && <span role="status" className="rounded-lg bg-black/90 px-2 py-1 text-xs text-white">
        {pickLang(lang, { es: 'Avance no disponible. Abre la ficha para más información.', ca: 'Avanç no disponible. Obre la fitxa per a més informació.', en: 'Preview unavailable. Open details for more information.' })}
      </span>}
    </div>
  </>;
}

