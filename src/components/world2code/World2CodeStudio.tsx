import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  Loader2,
  Pencil,
  Play,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { requestLocalAuthModal } from '../../firebase';
import { useIsOwnerFullAccess } from '../../hooks/useOwnerAccess';
import {
  WORLD2CODE_STARTER_HTML,
  buildStudioPreviewDocument,
  findWorld2CodeDemo,
  type World2CodeDemoId,
} from '../../../shared/world2code';
import { requestWorld2CodeGeneration, World2CodeApiError } from './world2codeApi';
import { previewWindowOf } from './world2codeBridge';
import { World2CodeTouchControls } from './World2CodeTouchControls';

interface World2CodeStudioProps {
  lang: AppLanguage;
  /** HTML injected when the user chooses "Edit this world with AI". */
  seedHtml?: string | null;
  seedPrompt?: string | null;
  onSeedConsumed?: () => void;
}

const SUGGESTIONS: Array<{ es: string; ca: string; en: string }> = [
  { es: 'Una plaza nocturna con un personaje cápsula que se mueve con WASD', ca: 'Una plaça nocturna amb un personatge càpsula que es mou amb WASD', en: 'A night plaza with a capsule character moved with WASD' },
  { es: 'Un templo flotante con escaleras y luces doradas', ca: 'Un temple flotant amb escales i llums daurades', en: 'A floating temple with stairs and golden lights' },
  { es: 'Un circuito desértico con rampas y montañas', ca: 'Un circuit desèrtic amb rampes i muntanyes', en: 'A desert circuit with ramps and mountains' },
  { es: 'Un acuario oscuro con medusas que brillan', ca: 'Un aquari fosc amb meduses que brillen', en: 'A dark aquarium with glowing jellyfish' },
];

type Phase = 'idle' | 'generating' | 'ready' | 'error';

export const World2CodeStudio: React.FC<World2CodeStudioProps> = ({
  lang,
  seedHtml,
  seedPrompt,
  onSeedConsumed,
}) => {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const isOwner = useIsOwnerFullAccess();
  const [prompt, setPrompt] = useState('');
  const [html, setHtml] = useState(WORLD2CODE_STARTER_HTML);
  const [previewHtml, setPreviewHtml] = useState(WORLD2CODE_STARTER_HTML);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [meta, setMeta] = useState<{ provider: string; model: string } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [usedFallback, setUsedFallback] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const previewRef = useRef<HTMLIFrameElement | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  const mountedRef = useRef(true);

  // Sample demo metadata purely for the touch controls (generic world).
  const touchDemo = useMemo(
    () => ({
      ...(findWorld2CodeDemo('cafe')!),
      id: 'cafe' as World2CodeDemoId,
      chapters: [],
      defaultChapter: null,
      touchLayout: 'walk' as const,
      touchKeys: [
        { code: 'KeyE', labelEs: 'Acción', labelCa: 'Acció', labelEn: 'Action', hold: false },
        { code: 'KeyX', labelEs: 'Salir', labelCa: 'Sortir', labelEn: 'Leave', hold: false },
      ],
      needsArenaClick: false,
    }),
    []
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    };
  }, []);

  // Consume the seed (HTML and/or prompt) exactly once.
  useEffect(() => {
    if (seedHtml == null && seedPrompt == null) return;
    if (seedHtml) {
      setHtml(seedHtml);
      setPhase('idle');
      setMeta(null);
      setWarnings([]);
      setUsedFallback(false);
      setCodeOpen(false);
    }
    if (seedPrompt) setPrompt(seedPrompt);
    onSeedConsumed?.();
  }, [seedHtml, seedPrompt, onSeedConsumed]);

  // Debounce the preview document so typing in the editor does not reload WebGL on every keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreviewHtml(html);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [html]);

  useEffect(() => {
    setPreviewReady(false);
  }, [previewHtml]);

  const run = useCallback(
    async (mode: 'create' | 'edit') => {
      if (busyRef.current) return;
      const cleanPrompt = prompt.trim();
      if (cleanPrompt.length < 4) {
        setError(t('Describe el mundo con al menos 4 caracteres.', 'Descriu el món amb almenys 4 caràcters.', 'Describe the world with at least 4 characters.'));
        setPhase('error');
        return;
      }
      if (mode === 'edit' && !html.trim()) {
        setError(t('No hay código que editar.', 'No hi ha codi per editar.', 'There is no code to edit.'));
        setPhase('error');
        return;
      }
      busyRef.current = true;
      setPhase('generating');
      setError('');
      setMeta(null);
      setWarnings([]);
      setUsedFallback(false);
      setCodeOpen(false);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      triggerHaptic('medium');
      try {
        const result = await requestWorld2CodeGeneration({
          prompt: cleanPrompt,
          existingHtml: html,
          mode,
          signal: controller.signal,
        });
        if (!mountedRef.current) return;
        if (controller.signal.aborted) {
          setPhase('idle');
          return;
        }
        if (result.html) setHtml(result.html);
        setMeta({ provider: result.provider || 'auto', model: result.model || '' });
        setUsedFallback(Boolean(result.usedFallback));
        setWarnings(Array.isArray(result.warnings) ? result.warnings : []);
        setPhase('ready');
        triggerHaptic(result.usedFallback ? 'warning' : 'success');
      } catch (caught) {
        if (!mountedRef.current) return;
        if (controller.signal.aborted) {
          setPhase('idle');
          return;
        }
        const message = caught instanceof Error ? caught.message : String(caught);
        setError(message);
        setPhase('error');
        if (caught instanceof World2CodeApiError && (caught.status === 401 || caught.status === 403)) {
          setPhase('error');
        }
      } finally {
        busyRef.current = false;
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [prompt, html, t]
  );

  const cancelGeneration = () => {
    abortRef.current?.abort();
    setPhase('idle');
    triggerHaptic('light');
  };

  const resetWorld = () => {
    abortRef.current?.abort();
    setHtml(WORLD2CODE_STARTER_HTML);
    setPhase('idle');
    setMeta(null);
    setWarnings([]);
    setUsedFallback(false);
    setError('');
    setPrompt('');
    triggerHaptic('light');
  };

  const copyHtml = async () => {
    try {
      await navigator.clipboard.writeText(html);
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const downloadHtml = () => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'riffan-world.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const previewDoc = useMemo(() => buildStudioPreviewDocument(previewHtml), [previewHtml]);
  const postTarget = previewReady ? previewWindowOf(previewRef.current) : null;
  const busy = phase === 'generating';

  const loginGate = !isOwner;

  return (
    <div className="w2c-studio-wrap" data-testid="world2code-studio">
      {loginGate && (
        <div className="w2c-gate" role="alert">
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <div>
            <strong>{t('El estudio con IA requiere tu cuenta propietaria', 'L\'estudi amb IA requereix el teu compte propietari', 'The AI studio requires your owner account')}</strong>
            <p>
              {t(
                'Los seis mundos jugables siguen disponibles. Para crear o editar mundos con la cascada de IA, inicia sesión.',
                'Els sis mons jugables segueixen disponibles. Per crear o editar mons amb la cascada d\'IA, inicia sessió.',
                'The six playable worlds stay available. To create or edit worlds with the AI cascade, sign in.'
              )}
            </p>
            <button
              type="button"
              className="w2c-primary-btn"
              onClick={() => void requestLocalAuthModal('login')}
              style={{ marginTop: '0.6rem' }}
              data-testid="world2code-login"
            >
              {t('Iniciar sesión', 'Iniciar sessió', 'Sign in')}
            </button>
          </div>
        </div>
      )}

      <div className="w2c-studio-preview-col">
        <div className="w2c-studio-preview-head">
          <div className="w2c-studio-preview-title">
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>{t('Vista previa en vivo', 'Vista prèvia en directe', 'Live preview')}</span>
          </div>
          <div className="w2c-studio-preview-actions">
            <button type="button" className="w2c-touch-icon" onClick={() => void copyHtml()} aria-label={t('Copiar HTML', 'Copiar HTML', 'Copy HTML')}>
              {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
            </button>
            <button type="button" className="w2c-touch-icon" onClick={downloadHtml} aria-label={t('Descargar HTML', 'Descarregar HTML', 'Download HTML')}>
              <Download className="w-4 h-4" aria-hidden="true" />
            </button>
            <button type="button" className="w2c-touch-icon" onClick={resetWorld} aria-label={t('Vaciar mundo', 'Buidar món', 'Clear world')}>
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="w2c-studio-stage">
          <iframe
            ref={previewRef}
            className="w2c-studio-frame"
            title={t('Vista previa del mundo generado', 'Vista prèvia del món generat', 'Generated world preview')}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={previewDoc}
            onLoad={() => setPreviewReady(true)}
            data-testid="world2code-studio-preview"
          />
          {busy && (
            <div className="w2c-stage-loading is-busy" role="status">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              {t('Generando mundo con IA…', 'Generant món amb IA…', 'Generating world with AI…')}
            </div>
          )}
        </div>

        <World2CodeTouchControls
          demo={touchDemo}
          lang={lang}
          postTarget={postTarget}
          compact
          showTransport={false}
          className="w2c-studio-touch"
        />

        <details
          className="w2c-code-details"
          open={codeOpen}
          onToggle={(event) => setCodeOpen((event.currentTarget as HTMLDetailsElement).open)}
        >
          <summary>
            <Code2 className="w-4 h-4" aria-hidden="true" />
            {t('Ver y editar el código HTML', 'Veure i editar el codi HTML', 'View and edit the HTML code')}
            <span className="w2c-chip-meta">{html.length.toLocaleString()} chars</span>
          </summary>
          <textarea
            className="w2c-code-editor"
            value={html}
            onChange={(event) => setHtml(event.target.value)}
            spellCheck={false}
            aria-label={t('Código del mundo', 'Codi del món', 'World code')}
          />
        </details>
      </div>

      <div className="w2c-studio-composer">
        {(meta || usedFallback) && phase !== 'idle' && (
          <div className={`w2c-studio-meta ${usedFallback ? 'is-warning' : ''}`} role="status">
            {usedFallback ? (
              <>
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {t(
                    'Ningún proveedor de IA respondió; se generó un mundo jugable local de respaldo.',
                    'Cap proveïdor d\'IA no ha respost; s\'ha generat un món jugable local de reserva.',
                    'No AI provider responded; a local playable fallback world was generated.'
                  )}
                </span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{meta?.provider} · {meta?.model}</span>
              </>
            )}
          </div>
        )}

        {warnings.length > 0 && (
          <ul className="w2c-warnings">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}

        {error && (
          <p className="w2c-studio-error" role="alert">
            {error}
          </p>
        )}

        <div className="w2c-suggestions">
          {SUGGESTIONS.map((item) => (
            <button
              key={item.es}
              type="button"
              className="w2c-chip"
              onClick={() => setPrompt(pickLang(lang, item))}
            >
              {pickLang(lang, item)}
            </button>
          ))}
        </div>

        <div className="w2c-composer-box">
          <textarea
            className="w2c-prompt-input"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={t(
              'Describe el mundo que quieres crear…',
              'Descriu el món que vols crear…',
              'Describe the world you want to create…'
            )}
            aria-label={t('Describe el mundo 3D', 'Descriu el món 3D', 'Describe the 3D world')}
            maxLength={4000}
            rows={2}
            onFocus={(event) => {
              const el = event.currentTarget;
              if (window.innerWidth < 768) {
                window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
              }
            }}
          />
          <div className="w2c-composer-actions">
            <button
              type="button"
              className="w2c-primary-btn"
              disabled={busy || loginGate}
              onClick={() => void run('create')}
              data-testid="world2code-create"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Sparkles className="w-4 h-4" aria-hidden="true" />}
              {t('Crear mundo', 'Crear món', 'Create world')}
            </button>
            <button
              type="button"
              className="w2c-ghost-btn"
              disabled={busy || loginGate}
              onClick={() => void run('edit')}
              data-testid="world2code-edit"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
              {t('Editar código actual', 'Editar codi actual', 'Edit current code')}
            </button>
            {busy && (
              <button type="button" className="w2c-ghost-btn is-danger" onClick={cancelGeneration}>
                <Square className="w-4 h-4" aria-hidden="true" />
                {t('Cancelar', 'Cancel·lar', 'Cancel')}
              </button>
            )}
          </div>
        </div>
        <p className="w2c-hint">
          {t(
            'La IA genera un documento Three.js autocontenido. El agente oficial World2Code de vídeo a mundo aún no está publicado.',
            'La IA genera un document Three.js autocontingut. L\'agent oficial World2Code de vídeo a món encara no està publicat.',
            'The AI generates a self-contained Three.js document. The official World2Code video-to-world agent is not published yet.'
          )}
        </p>
      </div>
    </div>
  );
};
