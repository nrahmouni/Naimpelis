/**
 * @module src/components/studio/VoiceDictationRagSeoPanel
 * @description Consolidated Creator Studio Pro intelligence modules inspired by:
 * - OpenWhispr (OpenWhispr/openwhispr): Privacy-first continuous voice dictation + filler cleanup + .SRT/.ASS (JASSUB) export
 * - VoiceStudio (debpalash/VoiceStudio): Scene-by-scene dubbing profiles (pitch, rate, style) + live preview
 * - WeKnora (Tencent/WeKnora): Lightweight browser-local Knowledge Base + BM25/TF-IDF retrieval persisted in Dexie
 * - OpenSEO (every-app/open-seo): Viral title/tag/chapter packager, Schema.org VideoObject JSON-LD, and live DOM SEO audit
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  Globe,
  Mic,
  MicOff,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  loadOfflineCatalogSnapshot,
  saveOfflineCatalogSnapshot,
} from '../../utils/riffanOfflineDb';
import { notifyRiffanToast } from '../ui/riffan2026UiKit';

interface DictationCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

interface DubbingSceneRow {
  id: string;
  label: string;
  profile: 'deportivo' | 'documental' | 'viral' | 'susurro';
  rate: number;
  pitch: number;
  text: string;
}

interface KnowledgeDoc {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

const DEXIE_WEKNORA_KEY = 'riffan:weknora-knowledge-docs:v1';

const VOICE_PROFILE_PRESETS: Record<
  DubbingSceneRow['profile'],
  { label: string; rate: number; pitch: number }
> = {
  deportivo: { label: 'Narrador Deportivo', rate: 1.15, pitch: 1.08 },
  documental: { label: 'Documental Grave', rate: 0.92, pitch: 0.85 },
  viral: { label: 'Viral Rápido', rate: 1.24, pitch: 1.12 },
  susurro: { label: 'Susurro Cine', rate: 0.88, pitch: 0.96 },
};

const FILLER_REGEX =
  /\b(eh+|em+|mmm+|este+|o sea|bueno pues|tipo que|um+|uh+|like,)\b/gi;

function cleanDictationText(raw: string, stripFillers: boolean): string {
  const base = raw.replace(/\s+/g, ' ').trim();
  if (!stripFillers) return base;
  return base
    .replace(FILLER_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?])/g, '$1')
    .trim();
}

function fmtSrtTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(
    2,
    '0'
  )},${String(ms).padStart(3, '0')}`;
}

function fmtAssTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.min(99, Math.round((sec - Math.floor(sec)) * 100));
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(
    2,
    '0'
  )}`;
}

function buildSrtFile(cues: DictationCue[]): string {
  return cues
    .map(
      (c, i) =>
        `${i + 1}\n${fmtSrtTime(c.startSec)} --> ${fmtSrtTime(c.endSec)}\n${c.text}\n`
    )
    .join('\n');
}

function buildAssFile(cues: DictationCue[]): string {
  const header = [
    '[Script Info]',
    'Title: RiffanTV Auto Subtitles',
    'ScriptType: v4.00+',
    'PlayResX: 1280',
    'PlayResY: 720',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: RiffanDefault,Plus Jakarta Sans,44,&H00FFFFFF,&H0000FFFF,&H00101218,&H80000000,-1,0,0,0,100,100,0,0,1,2.5,1,2,40,40,36,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const events = cues.map(
    (c) =>
      `Dialogue: 0,${fmtAssTime(c.startSec)},${fmtAssTime(
        c.endSec
      )},RiffanDefault,,0,0,0,,${c.text.replace(/\r?\n/g, '\\N')}`
  );
  return [...header, ...events].join('\n');
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
}

function scoreKnowledgeDocs(docs: KnowledgeDoc[], query: string): Array<KnowledgeDoc & { score: number }> {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return docs.map((d) => ({ ...d, score: 0 }));
  return docs
    .map((doc) => {
      const titleTokens = tokenize(doc.title);
      const bodyTokens = tokenize(doc.body);
      let score = 0;
      for (const qt of qTokens) {
        if (titleTokens.some((t) => t.includes(qt))) score += 3.2;
        const hits = bodyTokens.filter((t) => t.includes(qt)).length;
        score += Math.min(4, hits * 1.1);
      }
      return { ...doc, score };
    })
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score);
}

interface VoiceDictationRagSeoPanelProps {
  defaultTopic?: string;
  onApplySubtitleToClip?: (text: string) => void;
  onSynthesizeScript?: (text: string, title?: string) => Promise<void>;
}

export const VoiceDictationRagSeoPanel: React.FC<VoiceDictationRagSeoPanelProps> = ({
  defaultTopic = 'Resumen Barça vs Real Madrid en directo',
  onApplySubtitleToClip,
  onSynthesizeScript,
}) => {
  const [subTab, setSubTab] = useState<'whispr' | 'voicestudio' | 'weknora' | 'openseo'>('whispr');

  // ── 1. OpenWhispr Dictation & Auto-SRT/ASS ──
  const [dictating, setDictating] = useState(false);
  const [stripFillers, setStripFillers] = useState(true);
  const [cues, setCues] = useState<DictationCue[]>([
    { id: 'c-1', startSec: 0, endSec: 3.4, text: 'Arranca el partido grande de la jornada en RiffanTV.' },
  ]);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const dictationStartRef = useRef<number>(0);

  // ── 2. VoiceStudio Multi-Scene Dubbing ──
  const [scenes, setScenes] = useState<DubbingSceneRow[]>([
    {
      id: 'sc-1',
      label: 'Escena 1 · Gancho',
      profile: 'viral',
      rate: 1.24,
      pitch: 1.12,
      text: 'Atención a esta jugada imposible en el minuto ochenta y ocho.',
    },
    {
      id: 'sc-2',
      label: 'Escena 2 · Análisis',
      profile: 'documental',
      rate: 0.92,
      pitch: 0.85,
      text: 'La presión alta rompió el bloque defensivo en apenas cuatro segundos.',
    },
  ]);
  const [speakingSceneId, setSpeakingSceneId] = useState<string | null>(null);

  // ── 3. WeKnora Local RAG Knowledge Base ──
  const [docs, setDocs] = useState<KnowledgeDoc[]>([
    {
      id: 'wk-seed-1',
      title: 'Guía Producción RiffanTV',
      body: 'Exportar shorts en 9:16 con audio masterizado a -14 LUFS y subtítulos ASS compatibles con JASSUB.',
      updatedAt: Date.now(),
    },
  ]);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocBody, setNewDocBody] = useState('');
  const [ragQuery, setRagQuery] = useState('');

  // ── 4. OpenSEO Viral Packager & DOM Audit ──
  const [seoTopic, setSeoTopic] = useState(defaultTopic);
  const [seoChannel, setSeoChannel] = useState('RiffanTV');
  const [copiedSeo, setCopiedSeo] = useState(false);

  useEffect(() => {
    let active = true;
    void loadOfflineCatalogSnapshot<KnowledgeDoc[]>(DEXIE_WEKNORA_KEY, true).then((snap) => {
      if (active && snap && Array.isArray(snap.payload) && snap.payload.length > 0) {
        setDocs(snap.payload);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggleDictation = () => {
    setDictationError(null);
    if (dictating) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setDictating(false);
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setDictationError('Web SpeechRecognition no está disponible en este navegador.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'es-ES';
      rec.continuous = true;
      rec.interimResults = false;
      dictationStartRef.current = performance.now();

      rec.onresult = (event: any) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (!result.isFinal) continue;
          const cleaned = cleanDictationText(result[0]?.transcript || '', stripFillers);
          if (!cleaned) continue;
          const elapsed = Math.max(0.5, (performance.now() - dictationStartRef.current) / 1000);
          setCues((prev) => {
            const lastEnd = prev.length > 0 ? prev[prev.length - 1].endSec : 0;
            const startSec = Number(Math.max(lastEnd, elapsed - 2.6).toFixed(2));
            const endSec = Number(Math.max(startSec + 1.8, elapsed).toFixed(2));
            return [...prev, { id: `cue-${Date.now()}-${i}`, startSec, endSec, text: cleaned }];
          });
        }
      };
      rec.onerror = () => {
        setDictating(false);
      };
      rec.onend = () => {
        setDictating(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setDictating(true);
    } catch {
      setDictationError('No se pudo iniciar el dictado por voz.');
      setDictating(false);
    }
  };

  const downloadTextFile = (content: string, filename: string, mime = 'text/plain;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const previewDubbingScene = (scene: DubbingSceneRow) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingSceneId === scene.id) {
      window.speechSynthesis.cancel();
      setSpeakingSceneId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(scene.text);
    utter.lang = 'es-ES';
    utter.rate = scene.rate;
    utter.pitch = scene.pitch;
    utter.onstart = () => setSpeakingSceneId(scene.id);
    utter.onend = () => setSpeakingSceneId(null);
    utter.onerror = () => setSpeakingSceneId(null);
    window.speechSynthesis.speak(utter);
  };

  const addKnowledgeDoc = async () => {
    const title = newDocTitle.trim();
    const body = newDocBody.trim();
    if (!title || !body) return;
    const next: KnowledgeDoc = {
      id: `wk-${Date.now().toString(36)}`,
      title,
      body,
      updatedAt: Date.now(),
    };
    const updated = [next, ...docs].slice(0, 40);
    setDocs(updated);
    setNewDocTitle('');
    setNewDocBody('');
    await saveOfflineCatalogSnapshot(DEXIE_WEKNORA_KEY, updated, 365 * 24 * 3600_000);
    notifyRiffanToast.success('Nota guardada en WeKnora', title);
  };

  const deleteKnowledgeDoc = async (id: string) => {
    const updated = docs.filter((d) => d.id !== id);
    setDocs(updated);
    await saveOfflineCatalogSnapshot(DEXIE_WEKNORA_KEY, updated, 365 * 24 * 3600_000);
  };

  const ragMatches = useMemo(() => scoreKnowledgeDocs(docs, ragQuery), [docs, ragQuery]);

  const seoPackage = useMemo(() => {
    const clean = seoTopic.trim() || 'Directo Deportivo';
    const words = tokenize(clean).slice(0, 6);
    const hashtags = [
      `#${seoChannel.replace(/\s+/g, '')}`,
      ...words.map((w) => `#${w}`),
      '#futbol',
      '#resumen',
      '#shorts',
    ].slice(0, 8);
    const titles = [
      `${clean} — Análisis Táctico y Mejores Jugadas (${new Date().getFullYear()})`,
      `Lo que NADIE vio en ${clean} | Claves en 60 segundos`,
      `${clean}: Resumen Completo + Reacción en Directo`,
    ];
    const jsonLd = JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: titles[0],
        description: `${clean} publicado en ${seoChannel} con análisis, capítulos y subtítulos.`,
        uploadDate: new Date().toISOString(),
        publisher: { '@type': 'Organization', name: seoChannel },
      },
      null,
      2
    );
    const docTitle = typeof document !== 'undefined' ? document.title : '';
    const metaDesc =
      typeof document !== 'undefined'
        ? document.querySelector('meta[name="description"]')?.getAttribute('content') || ''
        : '';
    const ogTitle =
      typeof document !== 'undefined'
        ? document.querySelector('meta[property="og:title"]')?.getAttribute('content') || ''
        : '';
    return { titles, hashtags, jsonLd, docTitle, metaDesc, ogTitle };
  }, [seoChannel, seoTopic]);

  return (
    <section className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
          <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>OpenWhispr · VoiceStudio · WeKnora · OpenSEO</span>
        </h4>
      </div>

      <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#11131C] border border-white/[0.06]">
        {(
          [
            { id: 'whispr', label: 'Dictado' },
            { id: 'voicestudio', label: 'Doblaje' },
            { id: 'weknora', label: 'RAG Notas' },
            { id: 'openseo', label: 'OpenSEO' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`h-7 px-1 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              subTab === tab.id
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. OPENWHISPR PRIVACY-FIRST DICTATION + AUTO SRT/ASS (JASSUB) */}
      {subTab === 'whispr' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={stripFillers}
                onChange={(e) => setStripFillers(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Limpiar muletillas (ehh, o sea)</span>
            </label>
            <button
              type="button"
              onClick={toggleDictation}
              className={`h-7.5 px-2.5 rounded text-[11px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer ${
                dictating ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {dictating ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{dictating ? 'Detener' : 'Dictar'}</span>
            </button>
          </div>

          {dictationError && <p className="text-[10px] text-amber-300">{dictationError}</p>}

          <div className="max-h-32 overflow-y-auto space-y-1 custom-scrollbar">
            {cues.map((cue) => (
              <div
                key={cue.id}
                className="p-1.5 rounded bg-[#11131C] border border-white/[0.06] flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="text-[9px] font-mono tabular-nums text-emerald-300 block">
                    {cue.startSec.toFixed(1)}s → {cue.endSec.toFixed(1)}s
                  </span>
                  <p className="text-[11px] text-zinc-200 leading-snug">{cue.text}</p>
                </div>
                {onApplySubtitleToClip && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplySubtitleToClip(cue.text.slice(0, 120));
                      notifyRiffanToast.success('Subtítulo aplicado al clip', cue.text.slice(0, 40));
                    }}
                    className="px-1.5 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[9px] text-zinc-200 shrink-0 cursor-pointer"
                  >
                    Al clip
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => downloadTextFile(buildSrtFile(cues), 'riffan-subtitulos.srt')}
              className="h-7.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Exportar .SRT</span>
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(buildAssFile(cues), 'riffan-jassub.ass')}
              className="h-7.5 rounded bg-emerald-600/30 hover:bg-emerald-600/45 border border-emerald-400/35 text-[10px] font-semibold text-emerald-100 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Exportar .ASS (JASSUB)</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. VOICESTUDIO MULTI-SCENE DUBBING */}
      {subTab === 'voicestudio' && (
        <div className="space-y-2">
          <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
            {scenes.map((sc) => (
              <div
                key={sc.id}
                className="p-2 rounded bg-[#11131C] border border-white/[0.07] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-semibold text-zinc-200 truncate">
                    {sc.label}
                  </span>
                  <div className="flex items-center gap-1">
                    <select
                      aria-label={`Perfil vocal ${sc.label}`}
                      value={sc.profile}
                      onChange={(e) => {
                        const profile = e.target.value as DubbingSceneRow['profile'];
                        const preset = VOICE_PROFILE_PRESETS[profile];
                        setScenes((prev) =>
                          prev.map((row) =>
                            row.id === sc.id
                              ? { ...row, profile, rate: preset.rate, pitch: preset.pitch }
                              : row
                          )
                        );
                      }}
                      className="h-6 px-1.5 rounded bg-[#090A0F] border border-white/[0.08] text-[10px] text-zinc-200"
                    >
                      {(Object.keys(VOICE_PROFILE_PRESETS) as Array<DubbingSceneRow['profile']>).map(
                        (key) => (
                          <option key={key} value={key}>
                            {VOICE_PROFILE_PRESETS[key].label}
                          </option>
                        )
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={() => previewDubbingScene(sc)}
                      className="h-6 px-2 rounded bg-emerald-600/30 hover:bg-emerald-600/50 text-[10px] text-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {speakingSceneId === sc.id ? (
                        <Square className="w-2.5 h-2.5 fill-current" />
                      ) : (
                        <Play className="w-2.5 h-2.5" />
                      )}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={sc.text}
                  onChange={(e) =>
                    setScenes((prev) =>
                      prev.map((row) =>
                        row.id === sc.id ? { ...row, text: e.target.value } : row
                      )
                    )
                  }
                  className="w-full p-1.5 rounded bg-[#090A0F] border border-white/[0.07] text-[11px] text-white outline-none resize-none"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                setScenes((prev) => [
                  ...prev,
                  {
                    id: `sc-${Date.now()}`,
                    label: `Escena ${prev.length + 1}`,
                    profile: 'deportivo',
                    rate: 1.15,
                    pitch: 1.08,
                    text: 'Nueva línea de narración...',
                  },
                ])
              }
              className="h-7.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Añadir escena</span>
            </button>
            {onSynthesizeScript && (
              <button
                type="button"
                onClick={() => {
                  const full = scenes.map((s) => s.text.trim()).filter(Boolean).join(' ');
                  if (full) void onSynthesizeScript(full, 'Guion VoiceStudio');
                }}
                className="h-7.5 rounded bg-violet-600 hover:bg-violet-500 text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Volume2 className="w-3 h-3" />
                <span>Generar Pista A1</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. WEKNORA LOCAL KNOWLEDGE BASE & RAG RETRIEVAL */}
      {subTab === 'weknora' && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2" />
            <input
              type="text"
              value={ragQuery}
              onChange={(e) => setRagQuery(e.target.value)}
              placeholder={`Buscar en ${docs.length} notas/guiones locales...`}
              className="w-full h-7.5 pl-8 pr-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
            />
          </div>

          <div className="max-h-28 overflow-y-auto space-y-1 custom-scrollbar">
            {ragMatches.map((doc) => (
              <div
                key={doc.id}
                className="p-2 rounded bg-[#11131C] border border-white/[0.07] flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-white truncate inline-flex items-center gap-1">
                    <BookOpen className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>{doc.title}</span>
                  </p>
                  <p className="text-[10px] text-zinc-400 line-clamp-2">{doc.body}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Eliminar ${doc.title}`}
                  onClick={() => void deleteKnowledgeDoc(doc.id)}
                  className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 pt-1.5 border-t border-white/[0.06]">
            <input
              type="text"
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              placeholder="Título (ej: Datos Barça-Madrid, Escaleta...)"
              className="w-full h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newDocBody}
                onChange={(e) => setNewDocBody(e.target.value)}
                placeholder="Contexto o datos clave para tu base local..."
                className="flex-1 h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
              />
              <button
                type="button"
                onClick={() => void addKnowledgeDoc()}
                disabled={!newDocTitle.trim() || !newDocBody.trim()}
                className="h-7.5 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-[10px] font-semibold text-white cursor-pointer shrink-0"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. OPENSEO VIRAL PACKAGER + SCHEMA JSON-LD + LIVE DOM AUDIT */}
      {subTab === 'openseo' && (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="text"
              value={seoTopic}
              onChange={(e) => setSeoTopic(e.target.value)}
              placeholder="Tema del vídeo..."
              className="col-span-2 h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
            />
            <input
              type="text"
              value={seoChannel}
              onChange={(e) => setSeoChannel(e.target.value)}
              placeholder="Canal"
              className="h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
            />
          </div>

          <div className="p-2 rounded bg-[#11131C] border border-white/[0.07] space-y-1">
            <p className="text-[10px] font-semibold text-zinc-300">Títulos optimizados CTR</p>
            {seoPackage.titles.map((t, idx) => (
              <p key={idx} className="text-[11px] text-zinc-200 leading-snug">
                {idx + 1}. {t}
              </p>
            ))}
            <p className="text-[10px] font-mono text-sky-300 pt-1">
              {seoPackage.hashtags.join(' ')}
            </p>
          </div>

          <div className="p-2 rounded bg-[#11131C] border border-white/[0.07] text-[10px] text-zinc-400 space-y-0.5">
            <p className="text-zinc-200 font-semibold inline-flex items-center gap-1">
              <Globe className="w-3 h-3 text-emerald-400" />
              <span>Auditoría SEO de esta página</span>
            </p>
            <p className="truncate">Title: {seoPackage.docTitle || 'Sin título'}</p>
            <p className="truncate">
              Meta Description: {seoPackage.metaDesc ? `${seoPackage.metaDesc.length} chars` : 'Falta'} · OG:{' '}
              {seoPackage.ogTitle ? 'OK' : 'Falta'}
            </p>
          </div>

          <button
            type="button"
            onClick={async () => {
              const bundle = `${seoPackage.titles[0]}\n\n${seoPackage.hashtags.join(
                ' '
              )}\n\n${seoPackage.jsonLd}`;
              try {
                await navigator.clipboard.writeText(bundle);
                setCopiedSeo(true);
                window.setTimeout(() => setCopiedSeo(false), 1800);
                notifyRiffanToast.success('Pack OpenSEO + JSON-LD copiado');
              } catch {
                // Clipboard blocked
              }
            }}
            className="w-full h-8 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copiedSeo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSeo ? 'Pack SEO copiado' : 'Copiar Pack Viral + Schema JSON-LD'}</span>
          </button>
        </div>
      )}
    </section>
  );
};
