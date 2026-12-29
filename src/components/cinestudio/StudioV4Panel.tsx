import { useEffect, useState } from 'react';
import { Copy, Download, FileArchive, FileCode2, FileText, RefreshCw, Square, Wand2 } from 'lucide-react';
import { CINE_STUDIO_VOICES, getCineStudioVoiceLabel } from '../../../shared/cineStudioTypes';
import type { MusicMood } from '../../../server/services/cineStudioV4/types';
import { useCineStudioLang } from './cineStudioLangContext';
import type { StudioController, StudioItem } from './useCineStudioV4';

function musicMoodLabel(mood: MusicMood, t: (es: string, en: string) => string): string {
  switch (mood) {
    case 'dark_thriller':
      return t('Thriller oscuro', 'Dark thriller');
    case 'emotional_drama':
      return t('Drama emocional', 'Emotional drama');
    case 'epic_tension':
      return t('Tensión épica', 'Epic tension');
    case 'none':
      return t('Sin música', 'No music');
    default:
      return t('Automática', 'Auto');
  }
}

function Output({ item, studio }: { item: StudioItem; studio: StudioController }) {
  const { t, isEn } = useCineStudioLang();
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const { pending, running, update } = studio;
  const [kind, index] = item.id.split('-');
  const endpoint = 'items/' + encodeURIComponent(item.id);
  const stats = [
    ['views', t('Vistas', 'Views')],
    ['likes', t('Me gusta', 'Likes')],
    ['shares', t('Compartidos', 'Shares')],
    ['completionPct', t('Visto entero (%)', 'Completion (%)')],
  ] as const;

  const qaWidth = item.quality?.width ?? 1080;
  const qaHeight = item.quality?.height ?? 1920;
  const hasAudioQa =
    typeof item.quality?.lufs === 'number' ||
    typeof item.quality?.truePeakDb === 'number' ||
    typeof item.quality?.avDriftMs === 'number';

  return (
    <article className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-black/30 p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <strong className="text-zinc-300">
          {kind === 'part' ? t('Parte', 'Part') : 'Clip'} {index}
        </strong>
        {item.error ? (
          <span className="text-amber-300">{t('Revisar', 'Review')}</span>
        ) : item.durationMs ? (
          <span className="text-emerald-400 tabular-nums">
            {t('Listo', 'Ready')} · {(item.durationMs / 1000).toFixed(1)} s
          </span>
        ) : null}
      </div>
      <h3 className="text-sm font-bold break-words">{item.title}</h3>
      {item.error && <p className="text-amber-200 text-sm break-words">{item.error}</p>}
      {item.previousVersion && (
        <p className="text-sm text-zinc-300">
          {t('Versión anterior verificada', 'Previous verified version')}
        </p>
      )}
      {item.videoUrl && (!item.error || item.previousVersion) && (
        <>
          <video
            src={item.videoUrl}
            aria-label={item.title}
            poster={item.coverUrl}
            controls
            playsInline
            preload="none"
            className="mx-auto aspect-[9/16] max-h-[55vh] w-full rounded-lg bg-black object-contain"
          />
          <div className="flex flex-wrap gap-2">
            <a
              className="cs-btn cs-btn-primary"
              href={item.videoUrl + (item.videoUrl.includes('?') ? '&' : '?') + 'download=1'}
              download
            >
              <Download size={15} /> MP4
            </a>
            {item.coverUrl && (
              <a className="cs-btn" href={item.coverUrl} download>
                <Download size={15} /> {t('Portada', 'Cover')}
              </a>
            )}
          </div>
          <details className="text-xs text-zinc-300 space-y-1.5">
            <summary className="py-2 cursor-pointer">
              {t('Calidad verificada', 'Quality checks passed')}
            </summary>
            <p className="tabular-nums">
              {qaWidth} × {qaHeight} · 30 fps · H.264 / AAC
            </p>
            {hasAudioQa ? (
              <p className="tabular-nums">
                {[
                  typeof item.quality?.lufs === 'number' ? `${item.quality.lufs.toFixed(1)} LUFS` : null,
                  typeof item.quality?.truePeakDb === 'number'
                    ? `${item.quality.truePeakDb.toFixed(1)} dBTP`
                    : null,
                  typeof item.quality?.avDriftMs === 'number'
                    ? `${t('Drift A/V', 'A/V drift')} ${Math.round(item.quality.avDriftMs)} ms`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : (
              <p>{t('Voz e imagen revisadas', 'Audio and video reviewed')}</p>
            )}
            {item.framing && (
              <p>
                {t('Encuadre', 'Framing')} · {item.framing === 'smart' ? 'Smart Vertical' : 'Cinema Frame'}
              </p>
            )}
            {kind === 'part' && item.musicMood && (
              <p>
                {t('Música', 'Music')} · {musicMoodLabel(item.musicMood, t)}
              </p>
            )}
            {typeof item.score === 'number' && (
              <p>
                {t('Puntuación editorial', 'Editorial score')} · {item.score}/100
              </p>
            )}
            {item.hook && (
              <p>
                {t('Gancho', 'Hook')} · {item.hook}
              </p>
            )}
          </details>
          {item.copy && (
            <>
              <p className="text-sm leading-relaxed text-zinc-300 break-words select-text">{item.copy}</p>
              <button
                type="button"
                className="cs-btn cs-btn-sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(item.copy);
                    setCopied(true);
                  } catch {
                    setManualCopy(true);
                  }
                }}
              >
                <Copy size={14} /> {copied ? t('Copiado', 'Copied') : t('Copiar descripción', 'Copy caption')}
              </button>
              {manualCopy && (
                <textarea
                  readOnly
                  value={item.copy}
                  className="cs-select"
                  onFocus={(e) => e.currentTarget.select()}
                />
              )}
            </>
          )}
          <details className="text-xs text-zinc-300">
            <summary className="py-2 cursor-pointer">
              {t('Resultados en TikTok', 'TikTok performance')}
            </summary>
            <form
              className="grid grid-cols-2 gap-2 pt-2"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void update(
                  endpoint + '/metrics',
                  Object.fromEntries(stats.map(([field]) => [field, Number(data.get(field))]))
                );
              }}
            >
              {stats.map(([field, label]) => (
                <label key={field}>
                  {label}
                  <input
                    className="cs-select mt-1"
                    name={field}
                    type="number"
                    min={0}
                    required
                    max={field === 'completionPct' ? 100 : undefined}
                    step={field === 'completionPct' ? 'any' : 1}
                    defaultValue={item.metrics?.[field]}
                  />
                </label>
              ))}
              <button className="cs-btn col-span-2" disabled={pending || running}>
                {item.metrics
                  ? t('Actualizar métricas', 'Update metrics')
                  : t('Guardar métricas', 'Save metrics')}
              </button>
            </form>
          </details>
        </>
      )}
      <details className="text-sm">
        <summary className="py-2 cursor-pointer">{t('Ajustar y regenerar', 'Edit and regenerate')}</summary>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const overrides = Object.fromEntries([...fields].filter(([, value]) => String(value).trim()));
            void update(endpoint + '/regenerate', overrides);
          }}
        >
          <label className="block">
            {t('Gancho opcional', 'Optional hook')}
            <input
              name="hook"
              maxLength={70}
              className="cs-select mt-1"
              placeholder={item.hook || item.title}
            />
          </label>
          {kind === 'part' && (
            <>
              <label className="block">
                {t('Voz', 'Voice')}
                <select name="voiceId" className="cs-select mt-1">
                  <option value="">{t('Mantener voz', 'Keep voice')}</option>
                  {CINE_STUDIO_VOICES.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {getCineStudioVoiceLabel(voice, isEn)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                {t('Música de fondo', 'Background music')}
                <select name="musicMood" className="cs-select mt-1">
                  <option value="">{t('Mantener música', 'Keep music')}</option>
                  <option value="auto">{t('Automática (según género)', 'Auto (by genre)')}</option>
                  <option value="dark_thriller">{t('Thriller oscuro', 'Dark thriller')}</option>
                  <option value="emotional_drama">{t('Drama emocional', 'Emotional drama')}</option>
                  <option value="epic_tension">{t('Tensión épica', 'Epic tension')}</option>
                  <option value="none">{t('Sin música', 'No music')}</option>
                </select>
              </label>
            </>
          )}
          <label className="block">
            {t('Encuadre', 'Framing')}
            <select name="framing" className="cs-select mt-1">
              <option value="">{t('Mantener encuadre', 'Keep framing')}</option>
              <option value="cinema">Cinema Frame</option>
              <option value="smart">Smart Vertical</option>
            </select>
          </label>
          <button type="submit" className="cs-btn w-full" disabled={pending || running}>
            <RefreshCw size={14} />{' '}
            {kind === 'part'
              ? t('Regenerar parte', 'Regenerate part')
              : t('Regenerar clip', 'Regenerate clip')}
          </button>
        </form>
      </details>
    </article>
  );
}

export function StudioV4Panel({
  studio,
  defaultOpen = false,
  hideDuplicateActions = false,
}: {
  studio: StudioController;
  defaultOpen?: boolean;
  hideDuplicateActions?: boolean;
}) {
  const { t } = useCineStudioLang();
  const { project, history, pending, running, error, errorKind, offline, select, update } = studio;
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (running || pending || error) setOpen(true);
  }, [running, pending, error]);
  if (!project && !error) return null;
  const expanded = running || open;
  const states = {
    idle: t('Preparado', 'Draft'),
    queued: t('En cola', 'Queued'),
    running: t('En proceso', 'In progress'),
    completed: t('Completado', 'Completed'),
    incomplete: t('Necesita revisión', 'Needs review'),
    failed: t('Error', 'Failed'),
    cancelled: t('Cancelado', 'Cancelled'),
  };
  const llmLabel =
    project?.llmProvider === 'gemini'
      ? 'Gemini'
      : project?.llmProvider === 'amd'
        ? t('IA', 'AI')
        : null;
  return (
    <section className={"cs-panel mx-auto mb-4 space-y-3 " + (defaultOpen ? "max-w-none" : "max-w-[880px]")}>
      {error && (
        <p role="alert" className="text-red-300 text-sm break-words">
          {errorKind === 'source_not_verified'
            ? t(
                'No hay fuente verificada para este título e idioma. Prueba con otro título o idioma.',
                'No verified source for this title and language. Try another title or language.'
              )
            : error.replace(/CineStudio V[34]/g, 'CineStudio').replace(/\b(?:AMD TokenLab|TokenLab|AMD)\b/g, t('IA', 'AI'))}
        </p>
      )}
      {project && (
        <>
          <button
            type="button"
            className="flex items-center gap-3 text-left w-full"
            disabled={running}
            aria-expanded={expanded}
            onClick={() => setOpen(!open)}
          >
            <div className="grow min-w-0">
              <div className="cs-muted font-semibold text-xs">
                {t('Generación automática', 'Automatic generation')} · {states[project.status]}
              </div>
              <h2 className="cs-heading truncate">{project.title}</h2>
            </div>
            <span className="text-zinc-300 text-sm shrink-0">
              {running
                ? Math.round(project.progress) + '%'
                : expanded
                  ? t('Ocultar', 'Hide')
                  : t('Ver proyectos', 'View projects')}
            </span>
          </button>
          {expanded && (
            <>
              {running && (
                <progress className="block h-2 w-full accent-zinc-100" max={100} value={project.progress} />
              )}
              <p className="text-sm text-zinc-300 break-words" role="status">
                {offline
                  ? t(
                      'Reconectando… El trabajo sigue en el servidor.',
                      'Reconnecting… Your job continues on the server.'
                    )
                  : project.message}
              </p>
              {(project.provider || llmLabel) && (
                <p className="text-xs text-zinc-400">
                  {[
                    project.provider ? `${t('Fuente', 'Source')} · ${project.provider}` : null,
                    llmLabel ? `${t('Motor IA', 'AI engine')} · ${llmLabel}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {!running && history.length > 1 && (
                <select
                  className="cs-select"
                  aria-label={t('Proyectos anteriores', 'Previous projects')}
                  value={project.id}
                  disabled={pending}
                  onChange={(event) => void select(event.target.value)}
                >
                  {history.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} · {states[p.status]} · {p.id.slice(0, 5)}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex flex-wrap gap-2">
                {running ? (
                  <button
                    type="button"
                    className={'cs-btn' + (hideDuplicateActions ? ' cs-desktop-action' : '')}
                    disabled={pending}
                    onClick={() => void update('cancel')}
                  >
                    <Square size={13} /> {t('Cancelar generación', 'Cancel job')}
                  </button>
                ) : (
                  project.status !== 'completed' && (
                    <button
                      type="button"
                      className="cs-btn"
                      disabled={pending}
                      onClick={() => void update('generate')}
                    >
                      <Wand2 size={15} /> {t('Continuar generación', 'Resume generation')}
                    </button>
                  )
                )}
                {project.zipUrl && (
                  <a className={'cs-btn cs-btn-primary' + (hideDuplicateActions ? ' cs-desktop-action' : '')} href={project.zipUrl} download>
                    <FileArchive size={16} /> {t('Descargar ZIP', 'Download ZIP')}
                  </a>
                )}
                {project.scriptUrl && (
                  <a className="cs-btn" href={project.scriptUrl} download>
                    <FileText size={15} /> {t('Guion (.md)', 'Script (.md)')}
                  </a>
                )}
                {project.matchesUrl && (
                  <a className="cs-btn" href={project.matchesUrl} download>
                    <FileCode2 size={15} /> {t('Cortes (.json)', 'Cuts (.json)')}
                  </a>
                )}
              </div>
              <div className="grid items-start grid-cols-1 sm:grid-cols-2 gap-3">
                {project.items.map((item) => (
                  <Output key={project.id + item.id + item.videoUrl} item={item} studio={studio} />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
