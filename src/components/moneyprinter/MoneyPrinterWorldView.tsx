import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Loader2, Sparkles, Trash2, Wand2 } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import './moneyprinter.css';

type Aspect = '9:16' | '16:9' | '1:1';
type DurationSec = 15 | 30 | 45 | 60;
type SubPos = 'bottom' | 'center' | 'top';

interface VoiceOption {
  id: string;
  label: string;
}

interface MoneyPrinterJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  step: string;
  stage: string;
  outputUrl?: string;
  outputFileName?: string;
  durationSec?: number;
  title?: string;
  topic?: string;
  error?: string;
  createdAt: string;
}

export interface MoneyPrinterWorldViewProps {
  lang?: AppLanguage;
}

export function MoneyPrinterWorldView({ lang = 'es' }: MoneyPrinterWorldViewProps = {}) {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });

  const [topic, setTopic] = useState('');
  const [title, setTitle] = useState('');
  const [script, setScript] = useState('');
  const [terms, setTerms] = useState<string[]>([]);
  const [termDraft, setTermDraft] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [aspect, setAspect] = useState<Aspect>('9:16');
  const [durationSec, setDurationSec] = useState<DurationSec>(30);
  const [voice, setVoice] = useState('es-ES-AlvaroNeural');
  const [clipPace, setClipPace] = useState<3 | 4 | 5>(4);
  const [subPos, setSubPos] = useState<SubPos>('bottom');
  const [subSize, setSubSize] = useState(68);
  const [subColor, setSubColor] = useState('#FFFFFF');
  const [bgmOn, setBgmOn] = useState(true);
  const [bgmVol, setBgmVol] = useState(0.12);
  const [aiModel, setAiModel] = useState('auto');
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [jobs, setJobs] = useState<MoneyPrinterJob[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [renderLoading, setRenderLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const activeJob = useMemo(
    () => jobs.find((j) => j.id === activeJobId) || jobs.find((j) => j.status === 'running') || null,
    [jobs, activeJobId]
  );

  const loadVoicesAndHistory = useCallback(async () => {
    try {
      const [vRes, jRes] = await Promise.all([fetch('/api/moneyprinter/voices'), fetch('/api/moneyprinter/jobs')]);
      const vJson = await vRes.json();
      const jJson = await jRes.json();
      if (vJson.ok && Array.isArray(vJson.voices)) setVoices(vJson.voices);
      if (jJson.ok && Array.isArray(jJson.jobs)) setJobs(jJson.jobs);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadVoicesAndHistory();
  }, [loadVoicesAndHistory]);

  const pollJob = useCallback(
    (jobId: string) => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(async () => {
        try {
          const res = await fetch(`/api/moneyprinter/jobs/${encodeURIComponent(jobId)}`);
          const json = await res.json();
          if (!json.ok || !json.job) return;
          const job = json.job as MoneyPrinterJob;
          setJobs((prev) => {
            const rest = prev.filter((j) => j.id !== job.id);
            return [job, ...rest];
          });
          if (job.status === 'completed' || job.status === 'failed') {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            setRenderLoading(false);
          }
        } catch {
          // keep polling
        }
      }, 1800);
    },
    []
  );

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    []
  );

  const addTerm = () => {
    const v = termDraft.trim();
    if (!v || terms.includes(v)) return;
    setTerms((prev) => [...prev, v].slice(0, 12));
    setTermDraft('');
  };

  const generateScript = async () => {
    setError(null);
    setScriptLoading(true);
    try {
      const res = await fetch('/api/moneyprinter/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic,
          language: lang,
          durationSec,
          model: aiModel,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Error generando guion.');
      const s = json.script;
      setTitle(String(s.title || ''));
      setScript(String(s.script || ''));
      setTerms(Array.isArray(s.searchTerms) ? s.searchTerms : []);
      setHashtags(Array.isArray(s.hashtags) ? s.hashtags : []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setScriptLoading(false);
    }
  };

  const startRender = async () => {
    setError(null);
    setRenderLoading(true);
    try {
      const res = await fetch('/api/moneyprinter/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic || title,
          title,
          script,
          searchTerms: terms,
          hashtags,
          language: lang,
          aspect,
          durationSec,
          voice,
          clipPaceSec: clipPace,
          subtitlePosition: subPos,
          subtitleFontSize: subSize,
          subtitleColor: subColor,
          bgmEnabled: bgmOn,
          bgmVolume: bgmVol,
          model: aiModel,
        }),
      });
      const json = await res.json();
      if (!json.ok || !json.job?.id) throw new Error(json.error || 'No se pudo iniciar el render.');
      setActiveJobId(json.job.id);
      setJobs((prev) => [json.job, ...prev.filter((j) => j.id !== json.job.id)]);
      pollJob(json.job.id);
    } catch (err) {
      setRenderLoading(false);
      setError((err as Error).message);
    }
  };

  const deleteJob = async (jobId: string) => {
    await fetch(`/api/moneyprinter/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    if (activeJobId === jobId) setActiveJobId(null);
  };

  const videoSrc =
    activeJob?.status === 'completed' && activeJob.outputUrl
      ? `${activeJob.outputUrl}?t=${encodeURIComponent(activeJob.createdAt)}`
      : '';

  return (
    <div className="mpt-root">
      <header className="mpt-header">
        <Film className="w-6 h-6 text-emerald-400" aria-hidden />
        <MotionTitleBlock lang={lang} />
      </header>

      {error ? (
        <div className="mpt-card text-sm text-red-300" role="alert">
          {error}
        </div>
      ) : null}

      <section className="mpt-card">
        <label className="mpt-label" htmlFor="mpt-topic">
          {t('Tema del vídeo', 'Tema del vídeo', 'Video topic')}
        </label>
        <input
          id="mpt-topic"
          className="mpt-input"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={t('Ej. hábitos matutinos en 60 segundos', 'Ex. hàbits matutins en 60 segons', 'E.g. morning habits in 60s')}
        />
        <button
          type="button"
          className="mpt-btn mpt-btn-secondary"
          style={{ marginTop: '0.65rem', width: '100%' }}
          disabled={scriptLoading || topic.trim().length < 3}
          onClick={() => void generateScript()}
        >
          {scriptLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {t('Generar guion con IA gratis', 'Generar guió amb IA gratuïta', 'Generate script with free AI')}
        </button>
      </section>

      <section className="mpt-card">
        <label className="mpt-label" htmlFor="mpt-title">
          {t('Título', 'Títol', 'Title')}
        </label>
        <input id="mpt-title" className="mpt-input" value={title} onChange={(e) => setTitle(e.target.value)} />

        <label className="mpt-label" htmlFor="mpt-script" style={{ marginTop: '0.75rem' }}>
          {t('Guion (editable)', 'Guió (editable)', 'Script (editable)')}
        </label>
        <textarea id="mpt-script" className="mpt-textarea" value={script} onChange={(e) => setScript(e.target.value)} />

        <p className="mpt-label" style={{ marginTop: '0.75rem' }}>
          {t('Palabras clave stock (inglés)', 'Paraules clau stock (anglès)', 'Stock keywords (English)')}
        </p>
        <div className="mpt-chips" style={{ marginBottom: '0.5rem' }}>
          {terms.map((term) => (
            <span key={term} className="mpt-chip">
              {term}
              <button type="button" aria-label="remove" onClick={() => setTerms((prev) => prev.filter((x) => x !== term))}>
                ×
              </button>
            </span>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <input
            className="mpt-input"
            value={termDraft}
            onChange={(e) => setTermDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTerm();
              }
            }}
            placeholder="city skyline"
          />
          <button type="button" className="mpt-btn mpt-btn-secondary" onClick={addTerm}>
            +
          </button>
        </div>
      </section>

      <details className="mpt-card mpt-details">
        <summary>{t('Opciones de formato y voz', 'Opcions de format i veu', 'Format & voice options')}</summary>
        <div className="mpt-options" style={{ marginTop: '0.65rem' }}>
          <div>
            <span className="mpt-label">{t('Aspecto', 'Aspecte', 'Aspect')}</span>
            <select className="mpt-select" value={aspect} onChange={(e) => setAspect(e.target.value as Aspect)}>
              <option value="9:16">9:16 Shorts</option>
              <option value="16:9">16:9 YouTube</option>
              <option value="1:1">1:1 Square</option>
            </select>
          </div>
          <div>
            <span className="mpt-label">{t('Duración', 'Durada', 'Duration')}</span>
            <select
              className="mpt-select"
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value) as DurationSec)}
            >
              <option value={15}>15s</option>
              <option value={30}>30s</option>
              <option value={45}>45s</option>
              <option value={60}>60s</option>
            </select>
          </div>
          <div>
            <span className="mpt-label">{t('Voz', 'Veu', 'Voice')}</span>
            <select className="mpt-select" value={voice} onChange={(e) => setVoice(e.target.value)}>
              {(voices.length ? voices : [{ id: voice, label: voice }]).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="mpt-label">{t('Ritmo clip', 'Ritme clip', 'Clip pace')}</span>
            <select
              className="mpt-select"
              value={clipPace}
              onChange={(e) => setClipPace(Number(e.target.value) as 3 | 4 | 5)}
            >
              <option value={3}>3s</option>
              <option value={4}>4s</option>
              <option value={5}>5s</option>
            </select>
          </div>
          <div>
            <span className="mpt-label">{t('Subtítulos', 'Subtítols', 'Subtitles')}</span>
            <select className="mpt-select" value={subPos} onChange={(e) => setSubPos(e.target.value as SubPos)}>
              <option value="bottom">{t('Abajo', 'A baix', 'Bottom')}</option>
              <option value="center">{t('Centro', 'Centre', 'Center')}</option>
              <option value="top">{t('Arriba', 'A dalt', 'Top')}</option>
            </select>
          </div>
          <div>
            <span className="mpt-label">{t('Tamaño', 'Mida', 'Size')}</span>
            <input
              className="mpt-input"
              type="number"
              min={42}
              max={92}
              value={subSize}
              onChange={(e) => setSubSize(Number(e.target.value) || 68)}
            />
          </div>
          <div>
            <span className="mpt-label">{t('Color texto', 'Color text', 'Text color')}</span>
            <input className="mpt-input" type="color" value={subColor} onChange={(e) => setSubColor(e.target.value)} />
          </div>
          <div>
            <span className="mpt-label">BGM</span>
            <select
              className="mpt-select"
              value={bgmOn ? 'on' : 'off'}
              onChange={(e) => setBgmOn(e.target.value === 'on')}
            >
              <option value="on">{t('Sí (gratis)', 'Sí (gratuït)', 'On (free)')}</option>
              <option value="off">{t('No', 'No', 'Off')}</option>
            </select>
          </div>
          <div>
            <span className="mpt-label">{t('Volumen BGM', 'Volum BGM', 'BGM volume')}</span>
            <input
              className="mpt-input"
              type="range"
              min={0}
              max={0.35}
              step={0.01}
              value={bgmVol}
              onChange={(e) => setBgmVol(Number(e.target.value))}
            />
          </div>
          <div>
            <span className="mpt-label">{t('Modelo IA', 'Model IA', 'AI model')}</span>
            <select className="mpt-select" value={aiModel} onChange={(e) => setAiModel(e.target.value)}>
              <option value="auto">Auto</option>
            </select>
          </div>
        </div>
      </details>

      <button
        type="button"
        className="mpt-btn mpt-btn-primary"
        disabled={renderLoading || script.trim().length < 20 || terms.length < 2}
        onClick={() => void startRender()}
      >
        {renderLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
        {t('Generar vídeo', 'Generar vídeo', 'Generate video')}
      </button>

      {activeJob ? (
        <section className="mpt-card" style={{ marginTop: '1rem' }}>
          <p className="text-sm text-zinc-300">{activeJob.stage}</p>
          <div className="mpt-progress" aria-hidden>
            <span style={{ width: `${Math.max(2, activeJob.progress)}%` }} />
          </div>
          {videoSrc ? (
            <>
              <video className="mpt-video" src={videoSrc} controls playsInline />
              <a
                className="mpt-btn mpt-btn-secondary"
                style={{ marginTop: '0.5rem', width: '100%', textDecoration: 'none' }}
                href={`${activeJob.outputUrl}?download=1`}
              >
                <Download className="w-4 h-4" />
                {t('Descargar MP4', 'Descarregar MP4', 'Download MP4')}
              </a>
            </>
          ) : null}
          {activeJob.status === 'failed' && activeJob.error ? (
            <p className="text-sm text-red-300 mt-2">{activeJob.error}</p>
          ) : null}
        </section>
      ) : null}

      {jobs.length > 0 ? (
        <section className="mpt-card">
          <h2 className="text-sm font-semibold text-white mb-2">
            {t('Historial', 'Historial', 'History')}
          </h2>
          {jobs.slice(0, 12).map((job) => (
            <div key={job.id} className="mpt-history-item">
              <button
                type="button"
                className="text-left text-zinc-200 hover:text-white"
                onClick={() => {
                  setActiveJobId(job.id);
                  if (job.status === 'running' || job.status === 'queued') pollJob(job.id);
                }}
              >
                {job.title || job.topic || job.id} · {job.status}
              </button>
              <button
                type="button"
                className="text-zinc-500 hover:text-red-300"
                aria-label={t('Eliminar', 'Eliminar', 'Delete')}
                onClick={() => void deleteJob(job.id)}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function MotionTitleBlock({ lang }: { lang: AppLanguage }) {
  return (
    <div>
      <h1>{pickLang(lang, { es: 'MoneyPrinter Turbo', ca: 'MoneyPrinter Turbo', en: 'MoneyPrinter Turbo' })}</h1>
      <span className="mpt-badge">
        {pickLang(lang, { es: '100% IA gratis', ca: '100% IA gratuïta', en: '100% free AI' })}
      </span>
    </div>
  );
}

export default MoneyPrinterWorldView;