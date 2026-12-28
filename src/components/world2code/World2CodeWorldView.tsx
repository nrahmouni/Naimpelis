import React, { useEffect, useMemo, useState } from 'react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import {
  WORLD2CODE_DEMOS,
  WORLD2CODE_GITHUB_URL,
  WORLD2CODE_PAPER_URL,
  WORLD2CODE_PROJECT_URL,
  WORLD2CODE_STARTER_HTML,
  world2CodeFirstFrameUrl,
  world2CodePlayerUrl,
  world2CodePreviewUrl,
  world2CodeProxyVideoUrl,
  type World2CodeDemoId,
} from '../../../shared/world2code';
import './world2code.css';

interface World2CodeWorldViewProps {
  lang: AppLanguage;
}

type SectionTab = 'worlds' | 'studio';
type InspectTab = 'prompts' | 'frame' | 'code' | 'video';

interface CodeFileMeta {
  path: string;
  bytes: number;
  truncated: boolean;
}

export const World2CodeWorldView: React.FC<World2CodeWorldViewProps> = ({ lang }) => {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const [section, setSection] = useState<SectionTab>('worlds');
  const [activeId, setActiveId] = useState<World2CodeDemoId | null>(null);
  const [inspect, setInspect] = useState<InspectTab>('prompts');
  const [prompts, setPrompts] = useState<string>('');
  const [codeFiles, setCodeFiles] = useState<CodeFileMeta[]>([]);
  const [codePath, setCodePath] = useState<string>('');
  const [codePreview, setCodePreview] = useState<string>('');
  const [inspectError, setInspectError] = useState<string>('');
  const [studioPrompt, setStudioPrompt] = useState('');
  const [studioHtml, setStudioHtml] = useState(WORLD2CODE_STARTER_HTML);
  const [studioBusy, setStudioBusy] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [studioMeta, setStudioMeta] = useState('');

  const active = useMemo(
    () => WORLD2CODE_DEMOS.find((demo) => demo.id === activeId) || null,
    [activeId]
  );

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    setInspectError('');
    setPrompts('');
    setCodeFiles([]);
    setCodePath('');
    setCodePreview('');
    void (async () => {
      try {
        const [promptRes, codeRes] = await Promise.all([
          fetch(`/api/world2code/worlds/${encodeURIComponent(activeId)}/prompts`),
          fetch(`/api/world2code/worlds/${encodeURIComponent(activeId)}/code`),
        ]);
        const promptJson = await promptRes.json();
        const codeJson = await codeRes.json();
        if (cancelled) return;
        if (!promptRes.ok || !promptJson?.ok) {
          throw new Error(promptJson?.error || t('No se pudieron cargar los prompts', 'No s\'han pogut carregar els prompts', 'Could not load prompts'));
        }
        setPrompts(JSON.stringify(promptJson.prompts, null, 2));
        const files = Array.isArray(codeJson?.files) ? (codeJson.files as CodeFileMeta[]) : [];
        setCodeFiles(files);
        if (files[0]) setCodePath(files[0].path);
      } catch (error) {
        if (!cancelled) setInspectError(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, lang]);

  useEffect(() => {
    if (!activeId || !codePath) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/world2code/worlds/${encodeURIComponent(activeId)}/code-file?path=${encodeURIComponent(codePath)}`
        );
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json?.ok) throw new Error(json?.error || 'code');
        const suffix = json.file?.truncated
          ? `\n\n/* ${t('Vista previa truncada', 'Vista prèvia truncada', 'Preview truncated')} */`
          : '';
        setCodePreview(String(json.file?.preview || '') + suffix);
      } catch (error) {
        if (!cancelled) setCodePreview(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, codePath, lang]);

  const openWorld = (id: World2CodeDemoId) => {
    setActiveId(id);
    setInspect('prompts');
    setSection('worlds');
  };

  const loadWorldCodeIntoStudio = () => {
    if (!codePreview) return;
    const htmlFile = codeFiles.find((file) => file.path.endsWith('.html'));
    if (htmlFile && codePath.endsWith('.html')) {
      setStudioHtml(codePreview.replace(/\n\n\/\*[\s\S]*$/, ''));
    } else {
      setStudioHtml(
        WORLD2CODE_STARTER_HTML.replace(
          '</body>',
          `<script type="module">\n/* ${active?.name || 'world'} · ${codePath} */\n${codePreview.slice(0, 12000)}\n</script>\n</body>`
        )
      );
    }
    setSection('studio');
  };

  const runStudio = async (mode: 'create' | 'edit') => {
    setStudioBusy(true);
    setStudioError('');
    try {
      let json: { ok?: boolean; error?: string; html?: string; provider?: string; model?: string } | null = null;
      let lastStatus = 0;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        const res = await fetch('/api/world2code/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: studioPrompt,
            existingHtml: mode === 'edit' ? studioHtml : undefined,
            mode,
          }),
        });
        lastStatus = res.status;
        json = await res.json().catch(() => null);
        if (res.ok && json?.ok) break;
        if (attempt < 2 && (res.status === 502 || res.status === 503 || res.status === 429)) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          continue;
        }
        break;
      }
      if (!json?.ok) {
        throw new Error(json?.error || `${t('No se pudo generar el mundo', 'No s\'ha pogut generar el món', 'Could not generate the world')} (${lastStatus})`);
      }
      setStudioHtml(String(json.html || ''));
      const usedFallback = json.provider === 'local-fallback';
      setStudioMeta(
        usedFallback
          ? t(
              'Los proveedores de IA no respondieron; se generó un mundo jugable local de respaldo.',
              'Els proveïdors d’IA no han respost; s’ha generat un món jugable local de reserva.',
              'AI providers did not respond; a local playable fallback world was generated.'
            )
          : `${json.provider || 'auto'} · ${json.model || ''}`.trim()
      );
    } catch (error) {
      setStudioError(error instanceof Error ? error.message : String(error));
    } finally {
      setStudioBusy(false);
    }
  };

  return (
    <div className="w2c-root" data-testid="world2code-root">
      <section className="w2c-hero">
        <div className="w2c-kicker">World2Code · Westlake AGI Lab</div>
        <h1>{t('Mundos 3D ejecutables', 'Mons 3D executables', 'Executable 3D worlds')}</h1>
        <p>
          {t(
            'Seis mundos WebGL 2 jugables (Three.js + Rapier) con Replay y Take over. El agente oficial de vídeo a mundo sigue marcado como “Coming soon” en el repositorio original.',
            'Sis mons WebGL 2 jugables (Three.js + Rapier) amb Replay i Take over. L’agent oficial de vídeo a món continua marcat com a “Coming soon” al repositori original.',
            'Six playable WebGL 2 worlds (Three.js + Rapier) with Replay and Take over. The official video-to-world agent is still marked “Coming soon” upstream.'
          )}
        </p>
        <div className="w2c-links">
          <a href={WORLD2CODE_GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
          <a href={WORLD2CODE_PROJECT_URL} target="_blank" rel="noreferrer">{t('Página del proyecto', 'Pàgina del projecte', 'Project page')}</a>
          <a href={WORLD2CODE_PAPER_URL} target="_blank" rel="noreferrer">arXiv</a>
        </div>
      </section>

      <div className="w2c-tabs" role="tablist" aria-label="World2Code">
        <button type="button" className="w2c-btn" role="tab" aria-selected={section === 'worlds'} onClick={() => setSection('worlds')}>
          {t('6 mundos jugables', '6 mons jugables', '6 playable worlds')}
        </button>
        <button type="button" className="w2c-btn" role="tab" aria-selected={section === 'studio'} onClick={() => setSection('studio')}>
          {t('Crear / Editar Mundo 3D con IA', 'Crear / Editar Món 3D amb IA', 'Create / Edit 3D World with AI')}
        </button>
      </div>

      {section === 'worlds' && !active && (
        <div className="w2c-grid" data-testid="world2code-gallery">
          {WORLD2CODE_DEMOS.map((demo) => (
            <button key={demo.id} type="button" className="w2c-card" onClick={() => openWorld(demo.id)}>
              <img src={world2CodePreviewUrl(demo.id)} alt={demo.name} />
              <div>
                <strong>{pickLang(lang, { es: demo.nameEs, ca: demo.nameEs, en: demo.name })}</strong>
                <span>
                  {demo.mode === 'duel'
                    ? t('Duelo en vivo', 'Duel en viu', 'Live duel')
                    : t('Replay y Take over', 'Replay i Take over', 'Replay and Take over')}
                  {' · '}
                  {demo.durationSec.toFixed(1)} s
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {section === 'worlds' && active && (
        <div className="w2c-inspect">
          <div className="w2c-links">
            <button type="button" className="w2c-btn" onClick={() => setActiveId(null)}>
              {t('Volver a la galería', 'Tornar a la galeria', 'Back to gallery')}
            </button>
            <button type="button" className="w2c-btn" onClick={loadWorldCodeIntoStudio}>
              {t('Editar este mundo con IA', 'Editar aquest món amb IA', 'Edit this world with AI')}
            </button>
          </div>
          <p className="w2c-note">
            {pickLang(lang, { es: active.controlsEs, ca: active.controlsEs, en: active.controlsEn })}
            {' · '}
            {t(
              'Pulsa Take over dentro del reproductor para pasar de Replay a la simulación en vivo.',
              'Prem Take over dins del reproductor per passar de Replay a la simulació en viu.',
              'Press Take over inside the player to switch from Replay to the live simulation.'
            )}
          </p>
          <iframe
            key={active.id}
            className="w2c-player"
            title={active.name}
            src={world2CodePlayerUrl(active.id)}
            allow="fullscreen"
            data-testid="world2code-player"
          />
          <div className="w2c-tabs" role="tablist">
            {([
              ['prompts', t('Prompts', 'Prompts', 'Prompts')],
              ['frame', t('Primer fotograma', 'Primer fotograma', 'First frame')],
              ['code', t('Código 3D', 'Codi 3D', '3D code')],
              ['video', t('Vídeo proxy', 'Vídeo proxy', 'Proxy video')],
            ] as Array<[InspectTab, string]>).map(([id, label]) => (
              <button key={id} type="button" className="w2c-btn" role="tab" aria-selected={inspect === id} onClick={() => setInspect(id)}>
                {label}
              </button>
            ))}
          </div>
          {inspectError && <p className="w2c-note">{inspectError}</p>}
          {inspect === 'prompts' && <pre className="w2c-code">{prompts || t('Cargando prompts…', 'Carregant prompts…', 'Loading prompts…')}</pre>}
          {inspect === 'frame' && (
            <img src={world2CodeFirstFrameUrl(active.id)} alt={t('Primer fotograma', 'Primer fotograma', 'First frame')} />
          )}
          {inspect === 'video' && (
            <video src={world2CodeProxyVideoUrl(active.id)} controls playsInline preload="metadata" />
          )}
          {inspect === 'code' && (
            <>
              <div className="w2c-links">
                {codeFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    className="w2c-btn"
                    aria-pressed={codePath === file.path}
                    onClick={() => setCodePath(file.path)}
                  >
                    {file.path}
                  </button>
                ))}
              </div>
              <pre className="w2c-code">{codePreview || t('Cargando código…', 'Carregant codi…', 'Loading code…')}</pre>
            </>
          )}
        </div>
      )}

      {section === 'studio' && (
        <div className="w2c-studio" data-testid="world2code-studio">
          <div className="w2c-inspect">
            <p className="w2c-note">
              {t(
                'Describe un mundo o pide cambios sobre el código actual. Se usan los proveedores de IA ya activos en RiffanTV (NVIDIA, Groq, Cloudflare, FreeAI, AMD, OVHcloud, Kilo y el resto de la cascada). No hace falta GEMINI_API_KEY. El agente oficial World2Code de vídeo a mundo aún no está publicado.',
                'Descriu un món o demana canvis sobre el codi actual. S’usen els proveïdors d’IA ja actius a RiffanTV (NVIDIA, Groq, Cloudflare, FreeAI, AMD, OVHcloud, Kilo i la resta de la cascada). No cal GEMINI_API_KEY. L’agent oficial World2Code de vídeo a món encara no està publicat.',
                'Describe a world or request edits to the current code. This uses the AI providers already active in RiffanTV (NVIDIA, Groq, Cloudflare, FreeAI, AMD, OVHcloud, Kilo and the rest of the cascade). GEMINI_API_KEY is not required. The official World2Code video-to-world agent is not published yet.'
              )}
            </p>
            <textarea
              value={studioPrompt}
              onChange={(e) => setStudioPrompt(e.target.value)}
              placeholder={t(
                'Ejemplo: una plaza nocturna con un personaje cápsula que se mueve con WASD',
                'Exemple: una plaça nocturna amb un personatge càpsula que es mou amb WASD',
                'Example: a night plaza with a capsule character moved with WASD'
              )}
            />
            <div className="w2c-links">
              <button type="button" className="w2c-btn primary" disabled={studioBusy} onClick={() => void runStudio('create')}>
                {studioBusy ? t('Generando…', 'Generant…', 'Generating…') : t('Crear mundo', 'Crear món', 'Create world')}
              </button>
              <button type="button" className="w2c-btn" disabled={studioBusy} onClick={() => void runStudio('edit')}>
                {t('Editar mundo actual', 'Editar món actual', 'Edit current world')}
              </button>
            </div>
            {studioMeta && <p className="w2c-note">{studioMeta}</p>}
            {studioError && <p className="w2c-note">{studioError}</p>}
            <textarea
              value={studioHtml}
              onChange={(e) => setStudioHtml(e.target.value)}
              spellCheck={false}
              aria-label={t('Código del mundo', 'Codi del món', 'World code')}
            />
          </div>
          <iframe
            className="w2c-player"
            title={t('Vista previa del mundo generado', 'Vista prèvia del món generat', 'Generated world preview')}
            sandbox="allow-scripts"
            srcDoc={studioHtml}
            data-testid="world2code-studio-preview"
          />
        </div>
      )}
    </div>
  );
};
