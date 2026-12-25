import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Eye,
  FileArchive,
  FileJson,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  estimateTextTokens,
  getContextModeLabel,
  resolveScreenplayContextMode,
  type SceneContextEntry,
  type ScreenplayAlignmentReport,
  type ScreenplayCandidate,
  type ScreenplayContextMode,
  type ScreenplayProviderStatus,
  type ScreenplaySearchResult,
  type ScreenplaySourceQualityReport,
  type ScreenplaySummaryView,
} from '../../../shared/screenplayTypes';

export interface ScreenplaySelectionState {
  doc: ScreenplaySummaryView | null;
  alignment: ScreenplayAlignmentReport | null;
  qualityReport: ScreenplaySourceQualityReport | null;
  contextMode: ScreenplayContextMode;
  includeScreenplay: boolean;
  includeVisualRefs: boolean;
}

interface ScreenplayPreviewScene {
  sceneId: string;
  sceneNumber: number;
  heading: string;
  location: string;
  characters: string[];
  actionSummary: string;
  dialogueCount: number;
  emotionalNotes: string[];
  nonDialogueBeats: string[];
}

interface ScreenplayContextPanelProps {
  title: string;
  originalTitle?: string;
  altTitle?: string;
  year?: string;
  tmdbId?: string | number;
  imdbId?: string;
  preferredLang: 'ES' | 'LAT' | 'VOSE' | 'EN';
  srtText: string;
  srtFileName?: string | null;
  durationMs?: number;
  includeScreenplay: boolean;
  includeVisualRefs: boolean;
  onChangeIncludeScreenplay: (val: boolean) => void;
  onChangeIncludeVisualRefs: (val: boolean) => void;
  onStateChange: (state: ScreenplaySelectionState) => void;
  onDownloadLightPack: (format: 'md' | 'zip') => void;
  downloadingLightFormat: 'md' | 'zip' | null;
  onCopyPrompt: () => void;
  promptCopied: boolean;
  onGoImportJson: () => void;
  hideFooterActions?: boolean;
  notify: (msg: string) => void;
}

const PROVIDER_STATUS_STYLES: Record<ScreenplayProviderStatus['status'], string> = {
  ok: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
  empty: 'bg-white/[0.04] border-white/[0.1] text-zinc-400',
  blocked: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
  timeout: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
  error: 'bg-rose-500/15 border-rose-400/35 text-rose-200',
  skipped: 'bg-white/[0.04] border-white/[0.1] text-zinc-500',
  cancelled: 'bg-zinc-500/15 border-zinc-400/30 text-zinc-300',
};

const PROVIDER_STATUS_LABELS: Record<ScreenplayProviderStatus['status'], string> = {
  ok: 'OK',
  empty: 'Sin resultados',
  blocked: 'Restringido',
  timeout: 'Timeout',
  error: 'Error',
  skipped: 'Omitido',
  cancelled: 'Cancelado',
};

const QUALITY_LABELS: Record<ScreenplaySourceQualityReport['narrativeContextQuality'], string> = {
  high: 'Alta',
  medium: 'Media',
  basic: 'Básica',
  limited: 'Limitada',
};

const ACTION_ORIGIN_LABELS: Record<SceneContextEntry['actionOrigin'], string> = {
  script_described: 'Descrito en guion',
  script_inferred: 'Inferido del guion',
  srt_dialogue: 'Diálogo SRT',
  frame_verified: 'Verificado en fotograma',
  unverified: 'Sin verificar',
};

const DIFF_TYPE_LABELS: Record<string, string> = {
  deleted_scene: 'Escena eliminada',
  modified_dialogue: 'Diálogo modificado',
  reordered_scene: 'Escena reordenada',
  added_sequence: 'Secuencia añadida',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ScreenplayContextPanel: React.FC<ScreenplayContextPanelProps> = ({
  title,
  originalTitle,
  altTitle,
  year,
  tmdbId,
  imdbId,
  preferredLang,
  srtText,
  srtFileName,
  durationMs,
  includeScreenplay,
  includeVisualRefs,
  onChangeIncludeScreenplay,
  onChangeIncludeVisualRefs,
  onStateChange,
  onDownloadLightPack,
  downloadingLightFormat,
  onCopyPrompt,
  promptCopied,
  onGoImportJson,
  hideFooterActions = false,
  notify,
}) => {
  const [searching, setSearching] = useState(false);
  const [activeSearchId, setActiveSearchId] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<ScreenplaySearchResult | null>(null);
  const [cachedDocs, setCachedDocs] = useState<ScreenplaySummaryView[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<ScreenplaySummaryView | null>(null);
  const [selectingCandidateId, setSelectingCandidateId] = useState<string | null>(null);
  const [importingFile, setImportingFile] = useState(false);
  const [aligning, setAligning] = useState(false);
  const [alignment, setAlignment] = useState<ScreenplayAlignmentReport | null>(null);
  const [sceneContext, setSceneContext] = useState<SceneContextEntry[]>([]);
  const [qualityReport, setQualityReport] = useState<ScreenplaySourceQualityReport | null>(null);
  const [previewMarkdown, setPreviewMarkdown] = useState('');
  const [previewScenes, setPreviewScenes] = useState<ScreenplayPreviewScene[]>([]);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showScenesDrawer, setShowScenesDrawer] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Optional manual metadata overrides (director/writer improve scoring accuracy)
  const [director, setDirector] = useState('');
  const [writer, setWriter] = useState('');
  const [bridgeSrtText, setBridgeSrtText] = useState('');
  const [bridgeSrtName, setBridgeSrtName] = useState<string | null>(null);

  const searchAbortRef = useRef<AbortController | null>(null);
  const actionAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveContextMode = useMemo<ScreenplayContextMode>(() => {
    const hasSp = Boolean(includeScreenplay && selectedDoc && !selectedDoc.referenceOnly);
    return resolveScreenplayContextMode({
      hasScreenplay: hasSp,
      hasSrt: Boolean(srtText.trim()),
      hasResearch: true,
      hasVisualRefs: includeVisualRefs,
    });
  }, [includeScreenplay, selectedDoc, srtText, includeVisualRefs]);

  const estimatedPackStats = useMemo(() => {
    const baseOverhead = 14_000; // prompt + schema + metadata + example
    const srtBytes = srtText ? new Blob([srtText]).size : 0;
    const spBytes =
      includeScreenplay && selectedDoc && !selectedDoc.referenceOnly
        ? Math.min(50_000, selectedDoc.wordCount * 6)
        : 0;
    const totalBytes = baseOverhead + srtBytes + spBytes;
    const estTokens = estimateTextTokens('x'.repeat(Math.round(totalBytes)));
    return { totalBytes, estTokens };
  }, [includeScreenplay, selectedDoc, srtText]);

  const combinedWarnings = useMemo(() => {
    const list: string[] = [];
    if (searchResult?.warnings?.length) list.push(...searchResult.warnings);
    if (selectedDoc?.warnings?.length) list.push(...selectedDoc.warnings);
    if (alignment?.warnings?.length) list.push(...alignment.warnings);
    if (qualityReport?.warnings?.length) list.push(...qualityReport.warnings);
    return Array.from(new Set(list)).slice(0, 8);
  }, [searchResult, selectedDoc, alignment, qualityReport]);

  useEffect(() => {
    onStateChange({
      doc: selectedDoc,
      alignment,
      qualityReport,
      contextMode: effectiveContextMode,
      includeScreenplay,
      includeVisualRefs,
    });
  }, [
    selectedDoc,
    alignment,
    qualityReport,
    effectiveContextMode,
    includeScreenplay,
    includeVisualRefs,
    onStateChange,
  ]);

  // Reset transient state when switching movie & load any cached docs
  useEffect(() => {
    searchAbortRef.current?.abort();
    actionAbortRef.current?.abort();
    setSearchResult(null);
    setSelectedDoc(null);
    setAlignment(null);
    setSceneContext([]);
    setQualityReport(null);
    setPreviewMarkdown('');
    setPreviewScenes([]);
    setShowPreviewModal(false);
    setShowScenesDrawer(false);
    setErrorMsg(null);
    setBridgeSrtText('');
    setBridgeSrtName(null);

    if (!title.trim()) {
      setCachedDocs([]);
      return;
    }

    const ctrl = new AbortController();
    const qs = new URLSearchParams({ title });
    if (originalTitle) qs.set('originalTitle', originalTitle);
    if (year) qs.set('year', year);
    if (tmdbId !== undefined) qs.set('tmdbId', String(tmdbId));
    if (imdbId) qs.set('imdbId', imdbId);

    void fetch(`/api/cinestudio/screenplay/cache?${qs.toString()}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { docs?: ScreenplaySummaryView[] } | null) => {
        if (!ctrl.signal.aborted && data?.docs) {
          setCachedDocs(data.docs);
          if (data.docs.length > 0) {
            setSelectedDoc(data.docs[0]);
          }
        }
      })
      .catch(() => {
        // Silent cache probe failure
      });

    return () => {
      ctrl.abort();
    };
  }, [title, originalTitle, year, tmdbId, imdbId]);

  // Cleanup all active requests on unmount
  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      actionAbortRef.current?.abort();
    };
  }, []);

  const buildQueryPayload = useCallback(() => {
    const alternativeTitles = [altTitle, originalTitle].filter(
      (t): t is string => Boolean(t && t.trim() && t.trim().toLowerCase() !== title.trim().toLowerCase())
    );
    return {
      title: title.trim(),
      originalTitle: originalTitle?.trim() || undefined,
      translatedTitle: title.trim(),
      year: year?.trim() || undefined,
      tmdbId: tmdbId !== undefined ? String(tmdbId) : undefined,
      imdbId: imdbId?.trim() || undefined,
      director: director.trim() || undefined,
      writer: writer.trim() || undefined,
      alternativeTitles: alternativeTitles.length > 0 ? alternativeTitles : undefined,
      preferredLang,
    };
  }, [title, originalTitle, altTitle, year, tmdbId, imdbId, director, writer, preferredLang]);

  const handleRunSearch = useCallback(
    async (forceRefresh: boolean) => {
      if (!title.trim()) return;
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      const searchId = `sp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      setActiveSearchId(searchId);
      setSearching(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/cinestudio/screenplay/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...buildQueryPayload(),
            searchId,
            forceRefresh,
          }),
          signal: ctrl.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          result?: ScreenplaySearchResult;
          cachedDocs?: ScreenplaySummaryView[];
        };
        if (ctrl.signal.aborted) return;
        if (!res.ok || !data.result) {
          setErrorMsg(data.error || 'No se pudo completar la búsqueda de guiones.');
          return;
        }
        setSearchResult(data.result);
        if (data.cachedDocs) setCachedDocs(data.cachedDocs);
        if (data.result.candidates.length === 0) {
          notify('No se encontraron guiones públicos. Puedes importar uno o continuar en Modo C.');
        } else {
          notify(`${data.result.candidates.length} candidato(s) encontrados en proveedores públicos.`);
        }
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setErrorMsg(err instanceof Error ? err.message : 'Error de red buscando guiones.');
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setSearching(false);
          setActiveSearchId(null);
        }
      }
    },
    [title, buildQueryPayload, notify]
  );

  const handleCancelSearch = useCallback(async () => {
    const id = activeSearchId;
    searchAbortRef.current?.abort();
    setSearching(false);
    setActiveSearchId(null);
    if (id) {
      void fetch(`/api/cinestudio/screenplay/search/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
      }).catch(() => {});
    }
    notify('Búsqueda de guiones cancelada.');
  }, [activeSearchId, notify]);

  const handleSyncWithSrt = useCallback(
    async (docIdOverride?: string, force = false) => {
      const targetDocId = docIdOverride || selectedDoc?.docId;
      if (!targetDocId) return;
      if (!srtText.trim()) {
        notify('Carga primero un archivo .SRT para sincronizar con el guion.');
        return;
      }
      actionAbortRef.current?.abort();
      const ctrl = new AbortController();
      actionAbortRef.current = ctrl;
      setAligning(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/cinestudio/screenplay/align', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            docId: targetDocId,
            srtText,
            bridgeSrtText: bridgeSrtText.trim() || undefined,
            srtLanguage: preferredLang,
            durationMs,
            hasVisualRefs: includeVisualRefs,
            force,
          }),
          signal: ctrl.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          alignment?: ScreenplayAlignmentReport;
          sceneContext?: SceneContextEntry[];
          qualityReport?: ScreenplaySourceQualityReport;
        };
        if (ctrl.signal.aborted) return;
        if (!res.ok || !data.alignment) {
          setErrorMsg(data.error || 'No se pudo alinear el guion con los subtítulos.');
          return;
        }
        setAlignment(data.alignment);
        setSceneContext(data.sceneContext || []);
        setQualityReport(data.qualityReport || null);
        notify(`Alineación completada: ${data.alignment.alignmentPercent}% (${data.alignment.alignedScenes}/${data.alignment.totalScenes} escenas).`);
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setErrorMsg(err instanceof Error ? err.message : 'Error sincronizando guion y SRT.');
        }
      } finally {
        if (!ctrl.signal.aborted) setAligning(false);
      }
    },
    [selectedDoc, srtText, bridgeSrtText, preferredLang, durationMs, includeVisualRefs, notify]
  );

  const handleSelectCandidate = useCallback(
    async (candidate: ScreenplayCandidate) => {
      actionAbortRef.current?.abort();
      const ctrl = new AbortController();
      actionAbortRef.current = ctrl;
      setSelectingCandidateId(candidate.candidateId);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/cinestudio/screenplay/select', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...buildQueryPayload(),
            candidate,
          }),
          signal: ctrl.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          doc?: ScreenplaySummaryView;
          previewMarkdown?: string;
        };
        if (ctrl.signal.aborted) return;
        if (!res.ok || !data.doc) {
          setErrorMsg(data.error || 'No se pudo procesar el guion seleccionado.');
          return;
        }
        setSelectedDoc(data.doc);
        setPreviewMarkdown(data.previewMarkdown || '');
        setAlignment(null);
        setSceneContext([]);
        setCachedDocs((prev) => [data.doc as ScreenplaySummaryView, ...prev.filter((d) => d.docId !== data.doc?.docId)]);
        onChangeIncludeScreenplay(true);
        if (data.doc.referenceOnly) {
          notify('Guardado solo como referencia (el proveedor no permite descarga directa).');
        } else {
          notify(`Guion cargado: ${data.doc.documentTypeLabel} (${data.doc.sceneCount} escenas).`);
          if (srtText.trim()) {
            void handleSyncWithSrt(data.doc.docId, false);
          }
        }
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setErrorMsg(err instanceof Error ? err.message : 'Error descargando el candidato.');
        }
      } finally {
        if (!ctrl.signal.aborted) setSelectingCandidateId(null);
      }
    },
    [buildQueryPayload, onChangeIncludeScreenplay, notify, srtText, handleSyncWithSrt]
  );

  const handleImportFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      if (file.size > 18 * 1024 * 1024) {
        setErrorMsg('El archivo excede el límite máximo de 18 MB.');
        return;
      }
      actionAbortRef.current?.abort();
      const ctrl = new AbortController();
      actionAbortRef.current = ctrl;
      setImportingFile(true);
      setErrorMsg(null);
      try {
        const contentBase64 = await readFileAsBase64(file);
        const res = await fetch('/api/cinestudio/screenplay/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...buildQueryPayload(),
            fileName: file.name,
            mimeType: file.type || undefined,
            contentBase64,
            author: writer.trim() || undefined,
          }),
          signal: ctrl.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          doc?: ScreenplaySummaryView;
          previewMarkdown?: string;
        };
        if (ctrl.signal.aborted) return;
        if (!res.ok || !data.doc) {
          setErrorMsg(data.error || 'No se pudo procesar el archivo importado.');
          return;
        }
        setSelectedDoc(data.doc);
        setPreviewMarkdown(data.previewMarkdown || '');
        setAlignment(null);
        setSceneContext([]);
        setCachedDocs((prev) => [data.doc as ScreenplaySummaryView, ...prev.filter((d) => d.docId !== data.doc?.docId)]);
        onChangeIncludeScreenplay(true);
        notify(`Guion importado: ${data.doc.documentTypeLabel} (${data.doc.sceneCount} escenas, puntuación ${data.doc.relevanceScore}/100).`);
        if (srtText.trim() && !data.doc.referenceOnly) {
          void handleSyncWithSrt(data.doc.docId, false);
        }
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setErrorMsg(err instanceof Error ? err.message : 'Error importando el guion.');
        }
      } finally {
        if (!ctrl.signal.aborted) setImportingFile(false);
      }
    },
    [buildQueryPayload, writer, onChangeIncludeScreenplay, notify, srtText, handleSyncWithSrt]
  );

  const handleLoadPreview = useCallback(async () => {
    if (!selectedDoc) return;
    setLoadingPreview(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/cinestudio/screenplay/${encodeURIComponent(selectedDoc.docId)}/preview`);
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        previewMarkdown?: string;
        scenes?: ScreenplayPreviewScene[];
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo cargar la previsualización.');
        return;
      }
      setPreviewMarkdown(data.previewMarkdown || '');
      setPreviewScenes(data.scenes || []);
      setShowPreviewModal(true);
    } catch {
      setErrorMsg('Error cargando la previsualización del guion.');
    } finally {
      setLoadingPreview(false);
    }
  }, [selectedDoc]);

  const handleLoadBridgeSrt = useCallback(async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('El SRT puente excede el límite de 2 MB.');
      return;
    }
    const text = await file.text();
    setBridgeSrtText(text);
    setBridgeSrtName(file.name);
    notify(`SRT puente cargado: ${file.name}`);
  }, [notify]);

  const statusText = searching
    ? 'Buscando en proveedores públicos…'
    : importingFile
      ? 'Procesando archivo importado…'
      : aligning
        ? 'Sincronizando guion con subtítulos…'
        : selectedDoc
          ? selectedDoc.referenceOnly
            ? 'Referencia guardada (sin descarga directa)'
            : 'Guion activo y listo'
          : searchResult
            ? searchResult.candidates.length > 0
              ? `${searchResult.candidates.length} candidato(s) listos para seleccionar`
              : 'Sin coincidencias públicas (respaldo activo)'
            : 'Sin guion seleccionado (funciona en Modo C/D)';

  return (
    <section
      aria-label="Guion y contexto cinematográfico"
      className="rounded-xl bg-[#07080D]/95 backdrop-blur-md border border-white/[0.1] p-4 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <BookOpen className="w-4 h-4 text-emerald-300 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-white">
              Guion y contexto cinematográfico
            </h3>
            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border bg-indigo-500/15 border-indigo-400/35 text-indigo-200">
              Modo {effectiveContextMode}
            </span>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            {getContextModeLabel(effectiveContextMode)} · Sin IA interna ni APIs de pago.
          </p>
        </div>
        <span className="text-[11px] font-semibold text-zinc-300 bg-white/[0.05] border border-white/[0.1] rounded-lg px-2.5 py-1.5 shrink-0">
          {statusText}
        </span>
      </div>

      {/* Metrics summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">Escenas guion</p>
          <p className="text-sm font-bold text-white mt-0.5">
            {selectedDoc ? selectedDoc.sceneCount : 0}
          </p>
        </div>
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">Alineación SRT</p>
          <p className="text-sm font-bold text-white mt-0.5">
            {alignment ? `${alignment.alignmentPercent}%` : srtText.trim() ? 'Pendiente' : 'Sin SRT'}
          </p>
        </div>
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">Calidad contexto</p>
          <p className="text-sm font-bold text-white mt-0.5">
            {qualityReport
              ? QUALITY_LABELS[qualityReport.narrativeContextQuality]
              : effectiveContextMode === 'A' || effectiveContextMode === 'B'
                ? 'Media'
                : effectiveContextMode === 'C'
                  ? 'Básica'
                  : 'Limitada'}
          </p>
        </div>
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">Tamaño / Tokens</p>
          <p className="text-sm font-bold text-white mt-0.5">
            {formatBytesCompact(estimatedPackStats.totalBytes)} · ~{Math.round(estimatedPackStats.estTokens / 1000)}k
          </p>
        </div>
      </div>

      {/* Primary actions row */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={searching}
          onClick={() => void handleRunSearch(false)}
          className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>Buscar guion automáticamente</span>
        </button>

        <button
          type="button"
          disabled={searching}
          onClick={() => void handleRunSearch(true)}
          className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Buscar en todas las fuentes</span>
        </button>

        {searching && (
          <button
            type="button"
            onClick={() => void handleCancelSearch()}
            className="min-h-[42px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Cancelar</span>
          </button>
        )}

        <button
          type="button"
          disabled={importingFile}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {importingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          <span>Importar guion manualmente</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.html,.htm,.txt,.fdx,.fountain,.docx"
          className="hidden"
          onChange={(e) => {
            void handleImportFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {/* Optional director / writer & bridge SRT for better scoring/alignment */}
      <details className="rounded-lg bg-white/[0.02] border border-white/[0.08] p-2.5">
        <summary className="text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer">
          Ajustes opcionales de búsqueda y alineación (director, guionista, SRT puente)
        </summary>
        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={director}
            onChange={(e) => setDirector(e.target.value)}
            placeholder="Director (opcional)"
            aria-label="Director de la película"
            className="w-full min-h-[38px] px-3 rounded-lg bg-[#04050A] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500"
          />
          <input
            type="text"
            value={writer}
            onChange={(e) => setWriter(e.target.value)}
            placeholder="Guionista (opcional)"
            aria-label="Guionista de la película"
            className="w-full min-h-[38px] px-3 rounded-lg bg-[#04050A] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500"
          />
          <label className="min-h-[38px] px-3 rounded-lg bg-[#04050A] border border-white/[0.1] text-xs text-zinc-300 flex items-center justify-between gap-2 cursor-pointer hover:border-white/[0.2]">
            <span className="truncate">{bridgeSrtName || 'SRT puente (otro idioma)'}</span>
            <Upload className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
            <input
              type="file"
              accept=".srt,.vtt"
              className="hidden"
              onChange={(e) => {
                void handleLoadBridgeSrt(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </details>

      {/* Error banner */}
      {errorMsg && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-400/35 px-3 py-2 flex items-start gap-2 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{errorMsg}</span>
          <button
            type="button"
            aria-label="Cerrar error"
            onClick={() => setErrorMsg(null)}
            className="text-rose-200/80 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Providers consulted */}
      {searchResult && searchResult.providers.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Proveedores consultados ({searchResult.providers.length})
            {searchResult.fromCache ? ' · caché' : ''}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {searchResult.providers.map((p) => (
              <div
                key={p.providerId}
                className="rounded-lg bg-white/[0.02] border border-white/[0.08] px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-200 truncate">{p.name}</p>
                  <p className="text-[10px] text-zinc-500 truncate">
                    {p.resultsCount} hallados · {p.latencyMs}ms{p.message ? ` · ${p.message}` : ''}
                  </p>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${PROVIDER_STATUS_STYLES[p.status]}`}
                >
                  {PROVIDER_STATUS_LABELS[p.status]}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Candidates list */}
      {searchResult && searchResult.candidates.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Guiones encontrados ({searchResult.candidates.length})
          </p>
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {searchResult.candidates.map((cand) => {
              const isSelected = selectedDoc?.sourceUrl === cand.sourceUrl;
              const isBusy = selectingCandidateId === cand.candidateId;
              return (
                <div
                  key={cand.candidateId}
                  className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                    isSelected
                      ? 'bg-emerald-500/10 border-emerald-400/40'
                      : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className="text-xs font-bold text-white truncate">{cand.title}</span>
                      {cand.year && <span className="text-[10px] text-zinc-400">({cand.year})</span>}
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-semibold text-emerald-200">
                        {cand.relevanceScore}/100
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-zinc-300">
                        {cand.documentTypeLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {cand.providerName} · {cand.language.toUpperCase()} · {cand.format.toUpperCase()}
                      {cand.author ? ` · ${cand.author}` : ''}
                      {' · '}
                      {cand.downloadAllowed ? 'Descarga permitida' : 'Solo referencia'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSelectCandidate(cand)}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-white'
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isSelected ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{isSelected ? 'Seleccionado' : 'Seleccionar guion'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Cached docs quick selector */}
      {cachedDocs.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Guiones guardados en caché ({cachedDocs.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {cachedDocs.map((doc) => {
              const active = selectedDoc?.docId === doc.docId;
              return (
                <button
                  key={doc.docId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedDoc(doc);
                    setAlignment(null);
                    setSceneContext([]);
                    onChangeIncludeScreenplay(true);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                      : 'bg-white/[0.03] border-white/[0.1] text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  <span className="truncate max-w-[200px]">
                    {doc.documentTypeLabel} · {doc.relevanceScore}/100
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Active selected screenplay summary + actions */}
      {selectedDoc && (
        <div className="rounded-xl bg-[#05080B] border border-emerald-400/30 p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-bold text-emerald-200">
                {selectedDoc.documentTypeLabel} — {selectedDoc.title}
                {selectedDoc.year ? ` (${selectedDoc.year})` : ''}
              </p>
              <p className="text-[11px] text-zinc-400">
                Fuente: {selectedDoc.providerName} · Idioma: {selectedDoc.language.toUpperCase()} ·
                Puntuación: {selectedDoc.relevanceScore}/100 · {selectedDoc.sceneCount} escenas ·{' '}
                {selectedDoc.dialogueCount} diálogos · {selectedDoc.characterCount} personajes
                {selectedDoc.author ? ` · Autor: ${selectedDoc.author}` : ''}
                {selectedDoc.ocrUsed ? ' · OCR local' : ''}
              </p>
              {selectedDoc.licenseNote && (
                <p className="text-[10px] text-zinc-500">{selectedDoc.licenseNote}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDoc(null);
                setAlignment(null);
                setSceneContext([]);
              }}
              className="text-[11px] text-zinc-400 hover:text-white underline shrink-0 cursor-pointer"
            >
              Quitar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingPreview}
              onClick={() => void handleLoadPreview()}
              className="min-h-[38px] px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {loadingPreview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
              <span>Previsualizar guion</span>
            </button>

            <button
              type="button"
              disabled={aligning || selectedDoc.referenceOnly}
              onClick={() => void handleSyncWithSrt(selectedDoc.docId, false)}
              className="min-h-[38px] px-3 rounded-lg bg-emerald-600/80 hover:bg-emerald-600 disabled:opacity-45 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {aligning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
              <span>Sincronizar con subtítulos</span>
            </button>

            {alignment && (
              <>
                <button
                  type="button"
                  onClick={() => setShowScenesDrawer((v) => !v)}
                  className="min-h-[38px] px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{showScenesDrawer ? 'Ocultar escenas' : 'Revisar escenas'}</span>
                </button>
                <button
                  type="button"
                  disabled={aligning}
                  onClick={() => void handleSyncWithSrt(selectedDoc.docId, true)}
                  className="min-h-[38px] px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerar alineación</span>
                </button>
              </>
            )}
          </div>

          {alignment && (
            <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2.5 text-[11px] text-zinc-300 flex flex-wrap gap-x-4 gap-y-1">
              <span>Escenas alineadas: <strong>{alignment.alignedScenes}/{alignment.totalScenes}</strong> ({alignment.alignmentPercent}%)</span>
              <span>Diálogos emparejados: <strong>{alignment.matchedDialogues}/{alignment.totalScriptDialogues}</strong></span>
              <span>Confianza media: <strong>{Math.round(alignment.averageConfidence * 100)}%</strong></span>
              <span>Eliminadas: <strong>{alignment.deletedScenesCount}</strong></span>
              <span>Modificados: <strong>{alignment.modifiedDialoguesCount}</strong></span>
              <span>Reordenadas: <strong>{alignment.reorderedScenesCount}</strong></span>
              <span>Añadidas: <strong>{alignment.addedSequencesCount}</strong></span>
              {alignment.usedBridgeSrt && <span className="text-emerald-300">Con SRT puente</span>}
            </div>
          )}

          {showScenesDrawer && alignment && (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 border-t border-white/[0.08] pt-2.5">
              {alignment.diffs.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Diferencias detectadas (guion vs corte final)
                  </p>
                  {alignment.diffs.slice(0, 12).map((d) => (
                    <div
                      key={d.diffId}
                      className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-2.5 py-1.5 text-[11px] text-amber-100"
                    >
                      <strong>{DIFF_TYPE_LABELS[d.type] || d.type}:</strong> {d.explanation}
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Contexto por escena ({sceneContext.length})
              </p>
              {sceneContext.slice(0, 30).map((sc) => (
                <div
                  key={sc.sceneId}
                  className="rounded-lg bg-white/[0.02] border border-white/[0.08] px-2.5 py-2 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold text-white truncate">
                      #{sc.sceneNumber} {sc.heading}
                    </span>
                    <span className="text-zinc-400 shrink-0">{sc.timestampRangeLabel}</span>
                  </div>
                  <p className="text-[11px] text-zinc-300 line-clamp-2">{sc.describedAction || 'Sin descripción de acción.'}</p>
                  <p className="text-[10px] text-zinc-500">
                    Origen: {ACTION_ORIGIN_LABELS[sc.actionOrigin]} ·{' '}
                    {sc.visuallyVerified ? 'Verificado visualmente' : 'Timestamp estimado (no verificado visualmente)'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Warnings */}
      {combinedWarnings.length > 0 && (
        <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 p-2.5 space-y-1">
          {combinedWarnings.map((w, idx) => (
            <p key={idx} className="text-[11px] text-amber-200 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {/* LightPack export configuration & actions */}
      <div className="rounded-xl bg-white/[0.02] border border-white/[0.08] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeScreenplay}
              onChange={(e) => onChangeIncludeScreenplay(e.target.checked)}
              className="rounded border-white/20 bg-black/40 accent-emerald-500"
            />
            <span>Incluir guion y contexto en LightPack</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeVisualRefs}
              onChange={(e) => onChangeIncludeVisualRefs(e.target.checked)}
              className="rounded border-white/20 bg-black/40 accent-emerald-500"
            />
            <span>Marcar referencias visuales (Modo A)</span>
          </label>
          {srtFileName && (
            <span className="text-[11px] text-zinc-500 truncate max-w-[220px]">
              SRT: {srtFileName}
            </span>
          )}
        </div>

        {!hideFooterActions && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingLightFormat !== null}
              onClick={() => onDownloadLightPack('md')}
              className="min-h-[40px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {downloadingLightFormat === 'md' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>Descargar LightPack enriquecido (.MD)</span>
            </button>

            <button
              type="button"
              disabled={downloadingLightFormat !== null}
              onClick={() => onDownloadLightPack('zip')}
              className="min-h-[40px] px-3.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {downloadingLightFormat === 'zip' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileArchive className="w-3.5 h-3.5" />
              )}
              <span>Descargar LightPack (.ZIP)</span>
            </button>

            <button
              type="button"
              onClick={onCopyPrompt}
              className="min-h-[40px] px-3.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {promptCopied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{promptCopied ? 'Prompt copiado' : 'Copiar prompt para IA externa'}</span>
            </button>

            <button
              type="button"
              onClick={onGoImportJson}
              className="min-h-[40px] px-3.5 rounded-lg bg-rose-600/85 hover:bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Importar JSON V3</span>
            </button>
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {showPreviewModal && selectedDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Previsualización de guion"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-[#090B12] border border-white/[0.14] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.1] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {selectedDoc.documentTypeLabel} — {selectedDoc.title}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {selectedDoc.sceneCount} escenas · {selectedDoc.wordCount.toLocaleString('es-ES')} palabras · {selectedDoc.relevanceScore}/100
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar previsualización"
                onClick={() => setShowPreviewModal(false)}
                className="min-h-[36px] min-w-[36px] rounded-lg bg-white/[0.06] hover:bg-white/[0.12] inline-flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs text-zinc-200">
              {previewScenes.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    Escenas estructuradas ({previewScenes.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {previewScenes.slice(0, 12).map((sc) => (
                      <div key={sc.sceneId} className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-2">
                        <p className="font-semibold text-white truncate">#{sc.sceneNumber} {sc.heading}</p>
                        <p className="text-[10px] text-zinc-400 truncate">
                          {sc.characters.join(', ') || 'Sin personajes'} · {sc.dialogueCount} diálogos
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-zinc-300 bg-black/50 rounded-xl p-3 border border-white/[0.08]">
                {previewMarkdown || 'Este documento está guardado solo como referencia (sin texto completo descargable).'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
