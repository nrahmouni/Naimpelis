import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Code2, Download, Loader2, Music2, Sparkles, Wand2 } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import './cinetic.css';

type Aspect = '16:9' | '9:16';

interface CineticScene {
  headline: string;
  subline: string;
  motion: string;
}

interface CineticProject {
  id: string;
  brief: string;
  provider: string;
  html: string;
  spec: {
    title: string;
    logline: string;
    durationSec: number;
    aspect: Aspect;
    musicMood: string;
    scenes: CineticScene[];
  };
}

interface CineticJob {
  id: string;
  projectId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  step: string;
  renderer?: string;
  outputUrl?: string;
  error?: string;
}

interface CineticStatus {
  ffmpeg: boolean;
  chrome: string | null;
  cascade: boolean;
  geminiRequired: boolean;
}

export interface CineticWorldViewProps {
  lang?: AppLanguage;
}

export function CineticWorldView({ lang = 'es' }: CineticWorldViewProps = {}) {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const [brief, setBrief] = useState('');
  const [durationSec, setDurationSec] = useState(12);
  const [aspect, setAspect] = useState<Aspect>('16:9');
  const [project, setProject] = useState<CineticProject | null>(null);
  const [html, setHtml] = useState('');
  const [status, setStatus] = useState<CineticStatus | null>(null);
  const [job, setJob] = useState<CineticJob | null>(null);
  const [busy, setBusy] = useState<'generate' | 'save' | 'render' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const previewSrc = useMemo(() => {
    if (!project) return '';
    return `/api/cinetic/projects/${encodeURIComponent(project.id)}/preview?v=${previewNonce}`;
  }, [project, previewNonce]);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/cinetic/status');
      const json = await res.json();
      if (json.ok) setStatus(json.status as CineticStatus);
    } catch {
      // status is informational
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    []
  );

  const generate = async () => {
    setError(null);
    setBusy('generate');
    setJob(null);
    try {
      const res = await fetch('/api/cinetic/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brief, language: lang === 'ca' ? 'ca' : lang === 'en' ? 'en' : 'es', durationSec, aspect }),
      });
      const json = await res.json();
      if (!json.ok || !json.project) throw new Error(json.error || t('No se pudo generar.', 'No s’ha pogut generar.', 'Could not generate.'));
      const next = json.project as CineticProject;
      setProject(next);
      setHtml(next.html);
      setPreviewNonce((n) => n + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const saveHtml = async () => {
    if (!project) return;
    setError(null);
    setBusy('save');
    try {
      const res = await fetch(`/api/cinetic/projects/${encodeURIComponent(project.id)}/html`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html }),
      });
      const json = await res.json();
      if (!json.ok || !json.project) throw new Error(json.error || t('No se pudo guardar el código.', 'No s’ha pogut desar el codi.', 'Could not save the code.'));
      setProject(json.project as CineticProject);
      setPreviewNonce((n) => n + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const pollJob = (jobId: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/cinetic/jobs/${encodeURIComponent(jobId)}`);
        const json = await res.json();
        if (!json.ok || !json.job) return;
        const next = json.job as CineticJob;
        setJob(next);
        if (next.status === 'completed' || next.status === 'failed') {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy(null);
          if (next.status === 'failed') setError(next.error || t('El render falló.', 'El render ha fallat.', 'Render failed.'));
        }
      } catch {
        // keep polling
      }
    }, 1200);
  };

  const renderFilm = async () => {
    if (!project) return;
    setError(null);
    setBusy('render');
    try {
      if (html !== project.html) {
        const saveRes = await fetch(`/api/cinetic/projects/${encodeURIComponent(project.id)}/html`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ html }),
        });
        const saveJson = await saveRes.json();
        if (!saveJson.ok) throw new Error(saveJson.error || t('Revisa el código antes de exportar.', 'Revisa el codi abans d’exportar.', 'Check the code before export.'));
        setProject(saveJson.project as CineticProject);
      }
      const res = await fetch(`/api/cinetic/projects/${encodeURIComponent(project.id)}/render`, { method: 'POST' });
      const json = await res.json();
      if (!json.ok || !json.job) throw new Error(json.error || t('No se pudo iniciar el render.', 'No s’ha pogut iniciar el render.', 'Could not start render.'));
      setJob(json.job as CineticJob);
      pollJob((json.job as CineticJob).id);
    } catch (err) {
      setBusy(null);
      setError((err as Error).message);
    }
  };

  return (
    <div className="cinetic-root">
      <header className="cinetic-header">
        <div>
          <h1>{t('Cinetic Studio', 'Cinetic Studio', 'Cinetic Studio')}</h1>
          <p className="cinetic-kicker">
            {t(
              'Cuéntale la idea a la IA. Cinetic anima el vídeo, lo monta con música y te deja el código para cambiarlo.',
              'Explica la idea a la IA. Cinetic anima el vídeo, el munta amb música i et deixa el codi per canviar-lo.',
              'Describe the idea. Cinetic animates the film, scores it with music, and leaves the code for you to edit.'
            )}
          </p>
        </div>
        <span className="cinetic-badge">MIT · Leonxlnx/cinetic</span>
      </header>

      <div className="cinetic-grid">
        <section className="cinetic-card">
          <h2>{t('1. Idea y dirección', '1. Idea i direcció', '1. Idea and direction')}</h2>
          <label className="cinetic-label" htmlFor="cinetic-brief">
            {t('Brief del vídeo', 'Brief del vídeo', 'Video brief')}
          </label>
          <textarea
            id="cinetic-brief"
            className="cinetic-textarea"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder={t(
              'Ej. Un lanzamiento de 12 segundos: una mariposa sale de la palabra VIDEO y las letras siguen el cursor.',
              'Ex. Un llançament de 12 segons: una papallona surt de la paraula VIDEO i les lletres segueixen el cursor.',
              'E.g. A 12-second launch: a butterfly leaves the word VIDEO and the letters follow the cursor.'
            )}
          />
          <div className="cinetic-row">
            <label className="cinetic-label">
              {t('Duración', 'Durada', 'Duration')}
              <select className="cinetic-select" value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value))}>
                {[8, 12, 16, 20, 24].map((value) => (
                  <option key={value} value={value}>
                    {value}s
                  </option>
                ))}
              </select>
            </label>
            <label className="cinetic-label">
              {t('Formato', 'Format', 'Format')}
              <select className="cinetic-select" value={aspect} onChange={(e) => setAspect(e.target.value as Aspect)}>
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
              </select>
            </label>
          </div>
          <div className="cinetic-row">
            <button className="cinetic-btn cinetic-btn-primary" type="button" onClick={() => void generate()} disabled={busy !== null || brief.trim().length < 8}>
              {busy === 'generate' ? <Loader2 className="inline w-4 h-4 animate-spin" /> : <Wand2 className="inline w-4 h-4" />}{' '}
              {t('Generar película', 'Generar pel·lícula', 'Generate film')}
            </button>
            <button className="cinetic-btn cinetic-btn-ghost" type="button" onClick={() => void saveHtml()} disabled={!project || busy !== null}>
              <Code2 className="inline w-4 h-4" /> {t('Guardar código', 'Desar codi', 'Save code')}
            </button>
            <button className="cinetic-btn cinetic-btn-ghost" type="button" onClick={() => void renderFilm()} disabled={!project || busy !== null}>
              {busy === 'render' ? <Loader2 className="inline w-4 h-4 animate-spin" /> : <Clapperboard className="inline w-4 h-4" />}{' '}
              {t('Montar y exportar', 'Muntar i exportar', 'Assemble and export')}
            </button>
          </div>
          {status && (
            <div className="cinetic-meta">
              <span className="cinetic-chip">FFmpeg {status.ffmpeg ? 'OK' : '—'}</span>
              <span className="cinetic-chip">{status.chrome ? t('Chrome listo', 'Chrome llest', 'Chrome ready') : t('Chrome ausente · respaldo FFmpeg', 'Chrome absent · suport FFmpeg', 'No Chrome · FFmpeg fallback')}</span>
              <span className="cinetic-chip">{status.cascade ? t('Cascada IA activa', 'Cascada IA activa', 'AI cascade on') : t('Sin claves IA · guion local', 'Sense claus IA · guió local', 'No AI keys · local spec')}</span>
              <span className="cinetic-chip">Gemini {t('no requerido', 'no requerit', 'not required')}</span>
            </div>
          )}
          {error && <p className="cinetic-error">{error}</p>}
          {project && (
            <div className="cinetic-meta">
              <span className="cinetic-chip">
                <Sparkles className="inline w-3 h-3" /> {project.spec.title}
              </span>
              <span className="cinetic-chip">
                <Music2 className="inline w-3 h-3" /> {project.spec.musicMood}
              </span>
              <span className="cinetic-chip">{project.provider}</span>
            </div>
          )}
        </section>

        <section className="cinetic-card">
          <h2>{t('2. Vista previa', '2. Vista prèvia', '2. Preview')}</h2>
          {previewSrc ? (
            <iframe
              title={t('Vista previa Cinetic', 'Vista prèvia Cinetic', 'Cinetic preview')}
              className={`cinetic-preview${project?.spec.aspect === '9:16' ? ' is-portrait' : ''}`}
              src={previewSrc}
              sandbox="allow-scripts"
            />
          ) : (
            <div className="cinetic-preview" />
          )}
          {job && (
            <>
              <div className="cinetic-progress" aria-label={job.step}>
                <span style={{ width: `${Math.max(4, job.progress)}%` }} />
              </div>
              <p className="cinetic-kicker">
                {job.step} · {job.progress}%
              </p>
            </>
          )}
          {job?.status === 'completed' && job.outputUrl && (
            <>
              <video className="cinetic-video" src={job.outputUrl} controls playsInline />
              <div className="cinetic-row">
                <a className="cinetic-btn cinetic-btn-primary" href={`${job.outputUrl}?download=1`}>
                  <Download className="inline w-4 h-4" /> {t('Descargar MP4', 'Descarregar MP4', 'Download MP4')}
                </a>
              </div>
            </>
          )}
        </section>
      </div>

      <section className="cinetic-card" style={{ marginTop: '1rem' }}>
        <h2>{t('3. Código de animación editable', '3. Codi d’animació editable', '3. Editable animation code')}</h2>
        <p className="cinetic-kicker" style={{ marginBottom: '0.7rem' }}>
          {t(
            'El contrato Cinetic exige window.cinetic.draw(tiempo, fotograma). Cambia el código, guarda y vuelve a previsualizar.',
            'El contracte Cinetic exigeix window.cinetic.draw(temps, fotograma). Canvia el codi, desa i torna a previsualitzar.',
            'The Cinetic contract requires window.cinetic.draw(time, frame). Edit, save, then preview again.'
          )}
        </p>
        <textarea
          className="cinetic-code"
          spellCheck={false}
          value={html}
          onChange={(e) => setHtml(e.target.value)}
          placeholder={t('Aquí aparecerá el HTML/JS generado.', 'Aquí apareixerà l’HTML/JS generat.', 'Generated HTML/JS will appear here.')}
        />
      </section>
    </div>
  );
}

export default CineticWorldView;
