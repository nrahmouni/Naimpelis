import React, { useEffect, useRef, useState } from 'react';
import {
  Code2,
  Copy,
  Check,
  Film,
  Image as ImageIcon,
  MessageSquareText,
  RotateCcw,
  Video,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  world2CodeFirstFrameUrl,
  world2CodePreviewUrl,
  world2CodeProxyVideoUrl,
  type World2CodeDemoId,
} from '../../../shared/world2code';
import {
  fetchWorld2CodeCodeFile,
  fetchWorld2CodeCodeFiles,
  fetchWorld2CodePrompts,
  type World2CodeCodeFile,
  type World2CodeCodeFileMeta,
} from './world2codeApi';

interface World2CodeInspectorProps {
  demoId: World2CodeDemoId;
  lang: AppLanguage;
}

type InspectTab = 'prompts' | 'frame' | 'code' | 'video';

type LoadState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const World2CodeInspector: React.FC<World2CodeInspectorProps> = ({ demoId, lang }) => {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const [tab, setTab] = useState<InspectTab>('prompts');
  const [promptsState, setPromptsState] = useState<LoadState<string>>({ status: 'loading' });
  const [filesState, setFilesState] = useState<LoadState<World2CodeCodeFileMeta[]>>({ status: 'loading' });
  const [codePath, setCodePath] = useState('');
  const [codeState, setCodeState] = useState<LoadState<World2CodeCodeFile>>({ status: 'loading' });
  const [copied, setCopied] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const copiedTimer = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Prompts: load once per demo (not tied to the active language).
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setPromptsState({ status: 'loading' });
    fetchWorld2CodePrompts(demoId, controller.signal)
      .then((prompts) => {
        if (cancelled) return;
        setPromptsState({ status: 'ready', data: JSON.stringify(prompts, null, 2) });
      })
      .catch((error) => {
        if (cancelled || controller.signal.aborted) return;
        setPromptsState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [demoId, reloadTick]);

  // Code file list.
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setFilesState({ status: 'loading' });
    setCodeState({ status: 'loading' });
    setCodePath('');
    fetchWorld2CodeCodeFiles(demoId, controller.signal)
      .then((files) => {
        if (cancelled) return;
        setFilesState({ status: 'ready', data: files });
        const preferred =
          files.find((file) => file.path.endsWith('.html')) ||
          files.find((file) => file.path.endsWith('.js')) ||
          files[0];
        if (preferred) {
          setCodePath(preferred.path);
        } else {
          setCodeState({ status: 'ready', data: { path: '', bytes: 0, truncated: false, preview: '' } });
        }
      })
      .catch((error) => {
        if (cancelled || controller.signal.aborted) return;
        setFilesState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
        setCodeState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [demoId, reloadTick]);

  // Single code file.
  useEffect(() => {
    if (!codePath) return;
    let cancelled = false;
    const controller = new AbortController();
    setCodeState({ status: 'loading' });
    fetchWorld2CodeCodeFile(demoId, codePath, controller.signal)
      .then((file) => {
        if (cancelled) return;
        setCodeState({ status: 'ready', data: file });
      })
      .catch((error) => {
        if (cancelled || controller.signal.aborted) return;
        setCodeState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [demoId, codePath, reloadTick]);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    };
  }, []);

  const copyCode = async () => {
    if (codeState.status !== 'ready') return;
    try {
      await navigator.clipboard.writeText(codeState.data.preview);
      setCopied(true);
      triggerHaptic('success');
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard not available
    }
  };

  const tabs: Array<{ id: InspectTab; label: string; icon: React.ReactNode }> = [
    { id: 'prompts', label: t('Prompts', 'Prompts', 'Prompts'), icon: <MessageSquareText className="w-4 h-4" aria-hidden="true" /> },
    { id: 'frame', label: t('Fotograma', 'Fotograma', 'First frame'), icon: <ImageIcon className="w-4 h-4" aria-hidden="true" /> },
    { id: 'code', label: t('Código 3D', 'Codi 3D', '3D code'), icon: <Code2 className="w-4 h-4" aria-hidden="true" /> },
    { id: 'video', label: t('Vídeo', 'Vídeo', 'Video'), icon: <Video className="w-4 h-4" aria-hidden="true" /> },
  ];

  const renderError = (message: string) => (
    <div className="w2c-inspector-error" role="alert">
      <p>{message}</p>
      <button type="button" className="w2c-ghost-btn" onClick={() => setReloadTick((v) => v + 1)}>
        <RotateCcw className="w-4 h-4" aria-hidden="true" />
        {t('Reintentar', 'Reintentar', 'Retry')}
      </button>
    </div>
  );

  const renderSkeleton = (label: string) => (
    <div className="w2c-inspector-loading" role="status">
      <span className="w2c-spinner" aria-hidden="true" />
      {label}
    </div>
  );

  const activateTab = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    if (!next) return;
    setTab(next.id);
    tabRefs.current[tabs.findIndex((item) => item.id === next.id)]?.focus();
  };

  return (
    <div className="w2c-inspector" data-testid="world2code-inspector">
      <div
        className="w2c-inspector-tabs"
        role="tablist"
        aria-label={t('Inspeccionar mundo', 'Inspeccionar món', 'Inspect world')}
        onKeyDown={(event) => {
          const current = tabs.findIndex((item) => item.id === tab);
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            activateTab(current + 1);
          } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            activateTab(current - 1);
          } else if (event.key === 'Home') {
            event.preventDefault();
            activateTab(0);
          } else if (event.key === 'End') {
            event.preventDefault();
            activateTab(tabs.length - 1);
          }
        }}
      >
        {tabs.map((item, index) => (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            id={`w2c-inspect-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`w2c-inspect-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            className={`w2c-inspector-tab ${tab === item.id ? 'is-active' : ''}`}
            onClick={() => {
              triggerHaptic('light');
              setTab(item.id);
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="w2c-inspector-body">
        {tab === 'prompts' && (
          <div
            role="tabpanel"
            id="w2c-inspect-panel-prompts"
            aria-labelledby="w2c-inspect-tab-prompts"
          >
            {promptsState.status === 'loading' && renderSkeleton(t('Cargando prompts…', 'Carregant prompts…', 'Loading prompts…'))}
            {promptsState.status === 'error' && renderError(promptsState.message)}
            {promptsState.status === 'ready' && (
              <pre className="w2c-code-block">{promptsState.data}</pre>
            )}
          </div>
        )}

        {tab === 'frame' && (
          <div
            role="tabpanel"
            id="w2c-inspect-panel-frame"
            aria-labelledby="w2c-inspect-tab-frame"
            className="w2c-frame-panel"
          >
            <img
              src={world2CodeFirstFrameUrl(demoId)}
              alt={t('Primer fotograma del mundo', 'Primer fotograma del món', 'First frame of the world')}
              loading="lazy"
              decoding="async"
              onError={(event) => {
                const img = event.currentTarget;
                const fallback = world2CodePreviewUrl(demoId);
                if (!img.src.endsWith(fallback)) img.src = fallback;
              }}
            />
            <p className="w2c-hint">
              {t(
                'El fotograma original se carga desde el repositorio oficial; si falla se muestra la vista previa local.',
                'El fotograma original es carrega des del repositori oficial; si falla es mostra la vista prèvia local.',
                'The original frame streams from the upstream repository; if it fails the local preview is shown.'
              )}
            </p>
          </div>
        )}

        {tab === 'code' && (
          <div
            role="tabpanel"
            id="w2c-inspect-panel-code"
            aria-labelledby="w2c-inspect-tab-code"
            className="w2c-code-panel"
          >
            {filesState.status === 'loading' && renderSkeleton(t('Cargando código…', 'Carregant codi…', 'Loading code…'))}
            {filesState.status === 'error' && renderError(filesState.message)}
            {filesState.status === 'ready' && filesState.data.length === 0 && (
              <p className="w2c-hint">
                {t(
                  'Este mundo no expone archivos de código.',
                  'Aquest món no exposa fitxers de codi.',
                  'This world does not expose code files.'
                )}
              </p>
            )}
            {filesState.status === 'ready' && filesState.data.length > 0 && (
              <>
                <div className="w2c-file-scroll">
                  {filesState.data.map((file) => (
                    <button
                      key={file.path}
                      type="button"
                      className={`w2c-chip ${codePath === file.path ? 'is-active' : ''}`}
                      aria-pressed={codePath === file.path}
                      onClick={() => setCodePath(file.path)}
                    >
                      {file.path}
                      <span className="w2c-chip-meta">{formatBytes(file.bytes)}</span>
                    </button>
                  ))}
                </div>
                {codeState.status === 'loading' && renderSkeleton(t('Cargando archivo…', 'Carregant fitxer…', 'Loading file…'))}
                {codeState.status === 'error' && renderError(codeState.message)}
                {codeState.status === 'ready' && codeState.data.path === '' && (
                  <p className="w2c-hint">
                    {t(
                      'No hay ningún archivo de código disponible.',
                      'No hi ha cap fitxer de codi disponible.',
                      'No code file is available.'
                    )}
                  </p>
                )}
                {codeState.status === 'ready' && codeState.data.path !== '' && (
                  <>
                    <div className="w2c-code-toolbar">
                      <span className="w2c-code-path">{codeState.data.path}</span>
                      <button type="button" className="w2c-ghost-btn" onClick={() => void copyCode()}>
                        {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                        {copied ? t('Copiado', 'Copiat', 'Copied') : t('Copiar', 'Copiar', 'Copy')}
                      </button>
                    </div>
                    {codeState.data.truncated && (
                      <p className="w2c-hint">
                        {t(
                          'Vista previa truncada por tamaño. El archivo completo sigue disponible en el reproductor.',
                          'Vista prèvia truncada per mida. El fitxer complet segueix disponible al reproductor.',
                          'Preview truncated for size. The full file is still available in the player.'
                        )}
                      </p>
                    )}
                    <pre className="w2c-code-block">{codeState.data.preview}</pre>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'video' && (
          <div
            role="tabpanel"
            id="w2c-inspect-panel-video"
            aria-labelledby="w2c-inspect-tab-video"
            className="w2c-video-panel"
          >
            <video
              src={world2CodeProxyVideoUrl(demoId)}
              poster={world2CodePreviewUrl(demoId)}
              controls
              playsInline
              preload="none"
            />
            <p className="w2c-hint">
              <Film className="w-3.5 h-3.5 inline-block -mt-0.5" aria-hidden="true" />{' '}
              {t(
                'Vídeo proxy del proceso de generación (se descarga solo al pulsar reproducir).',
                'Vídeo proxy del procés de generació (es descarrega només en prémer reproduir).',
                'Proxy video of the generation process (downloads only when you press play).'
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
