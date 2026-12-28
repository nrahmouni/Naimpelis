import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  Globe,
  Menu,
  Paperclip,
  Plus,
  Power,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import {
  AICHAT_AUTO_CASCADE,
  type AiChatAttachment,
  type AiChatLiveStatus,
  type AiChatProviderHealth,
  type AiChatPublicModel,
  type AiChatWebSource,
} from '../../../shared/aichat';
import { createSseParser, extractDeltaContent } from '../../../shared/aichatSse';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { BottomSheet } from '../ui/DesignSystem';
import { AiChatMarkdown } from './AiChatMarkdown';
import { AICHAT_PRESETS, presetSystemPrompt } from './aichatPresets';
import { catalogLabel, localizeAiChatMessage, statusLabel } from './aichatI18n';
import { compressImageFile, formatBytes } from './aichatImage';
import {
  AICHAT_FILE_ACCEPT,
  extractAttachmentsFromZipBuffer,
  isImageFile,
  isSupportedTextFile,
  isZipFile,
  readTextAttachmentFile,
} from './aichatFiles';
import {
  downloadArtifactsAsZip,
  extractDownloadableArtifacts,
} from './aichatArtifacts';
import {
  createThread,
  downloadMarkdown,
  exportThreadMarkdown,
  loadThreads,
  saveThreads,
  type AiChatStoredMessage,
  type AiChatThread,
} from './aichatHistory';
import './aichat.css';

interface AiChatWorldViewProps {
  lang: AppLanguage;
}

interface ModelsPayload {
  ok: boolean;
  models: AiChatPublicModel[];
  providers: AiChatProviderHealth[];
  auto: { id: 'auto'; label: string; cascade: string[] };
}

function historyForApi(messages: AiChatStoredMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .filter((message) => !message.error)
    .map((message) => ({ role: message.role, content: message.content }));
}

export const AiChatWorldView: React.FC<AiChatWorldViewProps> = ({ lang }) => {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const lm = (message: string) => localizeAiChatMessage(lang, message);
  const newChatLabel = t('Nuevo chat', 'Nou xat', 'New chat');
  const threadTitle = (thread: AiChatThread) =>
    thread.messages.length === 0 && ['Nuevo chat', 'Nou xat', 'New chat'].includes(thread.title)
      ? newChatLabel
      : thread.title;
  const [threads, setThreads] = useState<AiChatThread[]>(() => loadThreads());
  const [activeId, setActiveId] = useState<string>(() => loadThreads()[0]?.id);
  const [models, setModels] = useState<AiChatPublicModel[]>([]);
  const [providers, setProviders] = useState<AiChatProviderHealth[]>([]);
  const [provider, setProvider] = useState('auto');
  const [model, setModel] = useState('');
  const [presetId, setPresetId] = useState('general');
  const [systemPrompt, setSystemPrompt] = useState(() => presetSystemPrompt(AICHAT_PRESETS[0], lang));
  const [temperature, setTemperature] = useState(0.6);
  const [includeCatalog, setIncludeCatalog] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [deepReasoning, setDeepReasoning] = useState(false);
  const [autoFallback, setAutoFallback] = useState(false);
  const [draft, setDraft] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageBytes, setImageBytes] = useState(0);
  const [attachments, setAttachments] = useState<AiChatAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [arena, setArena] = useState(false);
  const [arenaPicks, setArenaPicks] = useState<string[]>([]);
  const [arenaResults, setArenaResults] = useState<Array<{ providerUsed: string; modelUsed: string; reply: string; latencyMs: number; ok: boolean; error?: string }>>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingSources, setStreamingSources] = useState<AiChatWebSource[]>([]);
  const [tpuBusy, setTpuBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const active = threads.find((thread) => thread.id === activeId) || threads[0];

  const persist = useCallback((next: AiChatThread[]) => {
    setThreads(next);
    saveThreads(next);
  }, []);

  const refreshModels = useCallback(async () => {
    const fallback = pickLang(lang, { es: 'No se pudieron cargar los modelos', ca: 'No s’han pogut carregar els models', en: 'Could not load the models' });
    const res = await fetch('/api/aichat/models', { credentials: 'include', cache: 'no-store' });
    const data = (await res.json().catch(() => null)) as ModelsPayload | null;
    if (!res.ok || !data?.ok) {
      const detail = data && 'error' in data ? String((data as { error?: string }).error || '') : '';
      setErrorBanner(detail ? localizeAiChatMessage(lang, detail) : fallback);
      return;
    }
    setModels(data.models || []);
    setProviders(data.providers || []);
  }, [lang]);

  useEffect(() => {
    void refreshModels();
    const timer = window.setInterval(() => void refreshModels(), 30_000);
    return () => window.clearInterval(timer);
  }, [refreshModels]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight, behavior: 'smooth' });
  }, [active?.messages.length, busy, arenaResults.length, streamingText]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (presetId === 'custom') return;
    const preset = AICHAT_PRESETS.find((item) => item.id === presetId);
    if (preset) setSystemPrompt(presetSystemPrompt(preset, lang));
    // Only changing the language should rewrite the current preset's instructions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const groupedModels = useMemo(() => {
    const groups = new Map<string, AiChatPublicModel[]>();
    for (const item of models) {
      const list = groups.get(item.providerLabel) || [];
      list.push(item);
      groups.set(item.providerLabel, list);
    }
    return Array.from(groups.entries());
  }, [models]);

  const selectedModel = models.find((item) => item.providerId === provider && item.modelId === model) || null;
  const visibleProviders = providers.filter((item) => item.configured || !item.optional);
  const optionalUnconfigured = providers.filter((item) => item.optional && !item.configured);
  const kaggle = providers.find((item) => item.providerId === 'kaggle');
  const kagglePending = kaggle?.live === 'queued' || kaggle?.live === 'starting';
  useEffect(() => {
    if (!kagglePending) return;
    const timer = window.setInterval(() => void refreshModels().catch(() => undefined), 10_000);
    return () => window.clearInterval(timer);
  }, [kagglePending, refreshModels]);

  const applyPreset = (id: string) => {
    const preset = AICHAT_PRESETS.find((item) => item.id === id) || AICHAT_PRESETS[0];
    setPresetId(preset.id);
    if (preset.id !== 'custom') setSystemPrompt(presetSystemPrompt(preset, lang));
    setIncludeCatalog(preset.includeCatalogContext);
    if (preset.preferVision) {
      setProvider('auto');
      setModel('');
    }
  };

  const attachFiles = async (inputFiles: FileList | File[]) => {
    const files = Array.from(inputFiles || []).filter(Boolean);
    if (!files.length) return;
    const addedAttachments: AiChatAttachment[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        if (isImageFile(file)) {
          const compressed = await compressImageFile(file);
          setImageDataUrl(compressed.dataUrl);
          setImageBytes(compressed.bytes);
          setProvider('auto');
          setModel('');
        } else if (isZipFile(file)) {
          const buffer = await file.arrayBuffer();
          const { attachments: fromZip, skippedCount } = await extractAttachmentsFromZipBuffer(buffer, file.name);
          addedAttachments.push(...fromZip);
          setToast(
            t(
              `ZIP "${file.name}": ${fromZip.length} archivo(s) listos${skippedCount ? ` (${skippedCount} omitidos)` : ''}.`,
              `ZIP "${file.name}": ${fromZip.length} fitxer(s) preparats${skippedCount ? ` (${skippedCount} omesos)` : ''}.`,
              `ZIP "${file.name}": ${fromZip.length} file(s) ready${skippedCount ? ` (${skippedCount} skipped)` : ''}.`,
            ),
          );
        } else if (isSupportedTextFile(file.name, file.type)) {
          const doc = await readTextAttachmentFile(file);
          addedAttachments.push(doc);
        } else {
          errors.push(
            t(
              `Formato no compatible: ${file.name}. Usa imágenes, .zip, .md, .json, .srt, .txt o código.`,
              `Format no compatible: ${file.name}. Usa imatges, .zip, .md, .json, .srt, .txt o codi.`,
              `Unsupported format: ${file.name}. Use images, .zip, .md, .json, .srt, .txt or code.`,
            ),
          );
        }
      } catch (error) {
        errors.push(
          error instanceof Error
            ? lm(error.message)
            : t(`No se pudo adjuntar ${file.name}.`, `No s’ha pogut adjuntar ${file.name}.`, `Could not attach ${file.name}.`),
        );
      }
    }

    if (addedAttachments.length) {
      setAttachments((prev) => {
        const merged = [...prev];
        for (const item of addedAttachments) {
          const existingIdx = merged.findIndex((existing) => existing.name === item.name);
          if (existingIdx >= 0) merged[existingIdx] = item;
          else if (merged.length < 24) merged.push(item);
        }
        return merged;
      });
    }
    if (errors.length) setErrorBanner(errors[0]);
    else setErrorBanner(null);
  };

  const onFilePicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.currentTarget.files ? Array.from(event.currentTarget.files) : [];
    event.currentTarget.value = '';
    if (picked.length) void attachFiles(picked);
  };

  const controlTpu = async (action: 'start' | 'stop', confirmRestart = false) => {
    setTpuBusy(true);
    try {
      const selectedKaggle = provider === 'kaggle' ? model : models.find((item) => item.providerId === 'kaggle')?.modelId;
      const res = await fetch(`/api/aichat/kaggle/${action}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: selectedKaggle, confirmRestart }),
      });
      const data = await res.json().catch(() => null) as { ok?: boolean; live?: AiChatLiveStatus; error?: string; needsConfirmation?: boolean; detail?: string } | null;
      if (res.status === 409 && data?.needsConfirmation) {
        const detail = data.detail || data.error;
        const ok = window.confirm(detail ? lm(detail) : t('La TPU está usando otro modelo. ¿Reiniciar?', 'La TPU està utilitzant un altre model. Vols reiniciar-la?', 'The TPU is using another model. Restart it?'));
        if (ok) await controlTpu(action, true);
        return;
      }
      if (!res.ok || data?.ok === false) {
        const detail = data?.error || data?.detail;
        setToast(detail ? lm(detail) : action === 'start'
          ? t('No se pudo encender la TPU.', 'No s’ha pogut encendre la TPU.', 'Could not turn on the TPU.')
          : t('No se pudo apagar la TPU.', 'No s’ha pogut apagar la TPU.', 'Could not turn off the TPU.'));
        return;
      }
      const nextLive: AiChatLiveStatus = action === 'stop'
        ? 'stopped'
        : data?.live && ['online', 'queued', 'starting'].includes(data.live) ? data.live : 'starting';
      setProviders((prev) => prev.map((item) => item.providerId === 'kaggle' ? { ...item, live: nextLive } : item));
      setToast(action === 'start'
        ? t('Encendiendo TPU… puede tardar 6–22 min.', 'Encenent la TPU… pot trigar 6–22 min.', 'Turning on TPU… this may take 6–22 min.')
        : t('TPU detenida.', 'TPU aturada.', 'TPU stopped.'));
      await refreshModels();
    } catch (error) {
      setToast(error instanceof Error ? lm(error.message) : t('Error al controlar la TPU.', 'Error en controlar la TPU.', 'Error controlling the TPU.'));
    } finally {
      setTpuBusy(false);
    }
  };

  const sendChat = async (opts?: { regenerate?: boolean; retryProvider?: string; retryModel?: string }) => {
    if (!active || busy) return;
    const text = opts?.regenerate
      ? [...active.messages].reverse().find((message) => message.role === 'user')?.content || ''
      : draft.trim();
    const activeAttachments = opts?.regenerate ? [] : attachments;
    if (!text && !imageDataUrl && !activeAttachments.length) return;
    triggerHaptic('medium');
    setBusy(true);
    setErrorBanner(null);
    setStreamingText('');
    setStreamingSources([]);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const fallbackUserContent = imageDataUrl
      ? t('Analiza esta imagen.', 'Analitza aquesta imatge.', 'Analyze this image.')
      : t(
          'Analiza los archivos adjuntos y sigue sus instrucciones.',
          'Analitza els fitxers adjunts i segueix les seves instruccions.',
          'Analyze the attached files and follow their instructions.',
        );
    const userMessage: AiChatStoredMessage = {
      id: `m_${Date.now()}`,
      role: 'user',
      content: text || fallbackUserContent,
      createdAt: Date.now(),
      imageDataUrl: imageDataUrl || undefined,
      attachmentNames: activeAttachments.length ? activeAttachments.map((item) => item.name) : undefined,
    };

    let history = active.messages.filter((message) => !message.error);
    if (opts?.regenerate) {
      history = [...history];
      while (history.length && history[history.length - 1].role === 'assistant') history.pop();
    } else {
      history = [...history, userMessage];
    }

    persist(threads.map((thread) => (
      thread.id === active.id
        ? {
          ...thread,
          title: thread.messages.length === 0 ? text.slice(0, 42) || thread.title : thread.title,
          updatedAt: Date.now(),
          messages: history,
        }
        : thread
    )));
    if (!opts?.regenerate) setDraft('');

    const requestProvider = opts?.retryProvider || (imageDataUrl && provider !== 'auto' && !selectedModel?.vision ? 'auto' : provider);
    const requestModel = requestProvider === 'auto' ? undefined : (opts?.retryModel || model || undefined);

    try {
      if (arena && arenaPicks.length >= 2) {
        const targets = arenaPicks.slice(0, 3).map((id) => {
          const found = models.find((item) => item.id === id);
          return { provider: found?.providerId || 'nvidia', model: found?.modelId };
        });
        const res = await fetch('/api/aichat/compare', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForApi(history),
            systemPrompt,
            temperature,
            imageDataUrl,
            attachments: activeAttachments.length ? activeAttachments : undefined,
            webSearch,
            includeCatalogContext: includeCatalog,
            deepReasoning,
            targets,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) throw new Error(data?.error || t('La comparación falló.', 'La comparació ha fallat.', 'Comparison failed.'));
        setArenaResults(data.results || []);
        const winner = (data.results || []).find((item: { ok: boolean }) => item.ok);
        if (winner) {
          const assistant: AiChatStoredMessage = {
            id: `m_${Date.now()}_a`,
            role: 'assistant',
            content: winner.reply,
            createdAt: Date.now(),
            providerUsed: winner.providerUsed,
            modelUsed: winner.modelUsed,
            latencyMs: winner.latencyMs,
            webSources: Array.isArray(winner.webSources) && winner.webSources.length ? winner.webSources : undefined,
          };
          setLastLatency(winner.latencyMs);
          persist(
            loadThreads().map((thread) =>
              thread.id === active.id
                ? { ...thread, updatedAt: Date.now(), messages: [...history, assistant] }
                : thread,
            ),
          );
        }
      } else {
        const started = Date.now();
        const res = await fetch('/api/aichat/chat', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
          signal: controller.signal,
          body: JSON.stringify({
            provider: requestProvider,
            model: requestModel,
            messages: historyForApi(history),
            systemPrompt,
            temperature,
            imageDataUrl,
            attachments: activeAttachments.length ? activeAttachments : undefined,
            webSearch,
            includeCatalogContext: includeCatalog,
            stream: true,
            deepReasoning,
            autoFallback,
          }),
        });

        const contentType = String(res.headers.get('content-type') || '');
        if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
          const data = await res.json().catch(() => null) as { error?: string; retryWithAuto?: boolean } | null;
          const message = lm(data?.error || t('El modelo no pudo responder.', 'El model no ha pogut respondre.', 'The model could not respond.'));
          const assistant: AiChatStoredMessage = {
            id: `m_${Date.now()}_err`,
            role: 'assistant',
            content: message,
            createdAt: Date.now(),
            error: message,
            providerUsed: requestProvider,
            modelUsed: requestModel,
          };
          persist(
            loadThreads().map((thread) =>
              thread.id === active.id ? { ...thread, messages: [...history, assistant] } : thread,
            ),
          );
          setErrorBanner(`${message} ${t('Puedes reintentar con Auto.', 'Pots tornar-ho a provar amb Auto.', 'You can retry with Auto.')}`);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = createSseParser();
        let reply = '';
        let generatedImageDataUrl: string | null = null;
        let receivedSources: AiChatWebSource[] = [];
        let providerUsed = requestProvider;
        let modelUsed = requestModel || '';
        let streamError: string | null = null;

        const handleEvent = (event: { event: string; data: string }) => {
          if (event.event === 'meta') {
            try {
              const meta = JSON.parse(event.data) as { providerUsed?: string; modelUsed?: string };
              providerUsed = meta.providerUsed || providerUsed;
              modelUsed = meta.modelUsed || modelUsed;
            } catch {
              // ignore malformed meta
            }
            return;
          }
          if (event.event === 'sources') {
            try {
              const payload = JSON.parse(event.data) as { webSources?: AiChatWebSource[] };
              if (Array.isArray(payload.webSources) && payload.webSources.length) {
                receivedSources = payload.webSources;
                setStreamingSources(payload.webSources);
              }
            } catch {
              // ignore malformed sources event
            }
            return;
          }
          if (event.event === 'image') {
            try {
              const payload = JSON.parse(event.data) as { imageDataUrl?: string };
              if (typeof payload.imageDataUrl === 'string' && payload.imageDataUrl.startsWith('data:image/')) {
                generatedImageDataUrl = payload.imageDataUrl;
              }
            } catch {
              // ignore malformed image event
            }
            return;
          }
          if (event.event === 'error') {
            try {
              const payload = JSON.parse(event.data) as { error?: string };
              streamError = lm(payload.error || event.data);
            } catch {
              streamError = lm(event.data || t('El stream se interrumpió.', 'La resposta s’ha interromput.', 'The response was interrupted.'));
            }
            return;
          }
          if (event.event === 'done') return;
          const delta = extractDeltaContent(event.data);
          if (delta) {
            reply += delta;
            setStreamingText(reply);
          }
        };

        const consume = (chunk: string) => {
          for (const event of parser.push(chunk)) {
            handleEvent(event);
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          consume(decoder.decode(value, { stream: true }));
        }
        consume(decoder.decode());
        for (const event of parser.flush()) {
          handleEvent(event);
        }

        if (streamError && !reply.trim() && !generatedImageDataUrl) {
          const assistant: AiChatStoredMessage = {
            id: `m_${Date.now()}_err`,
            role: 'assistant',
            content: streamError,
            createdAt: Date.now(),
            error: streamError,
            providerUsed,
            modelUsed,
          };
          persist(
            loadThreads().map((thread) =>
              thread.id === active.id ? { ...thread, messages: [...history, assistant] } : thread,
            ),
          );
          setErrorBanner(`${streamError} ${t('Puedes reintentar con Auto.', 'Pots tornar-ho a provar amb Auto.', 'You can retry with Auto.')}`);
          return;
        }

        const hasOutput = Boolean(reply.trim() || generatedImageDataUrl);
        const assistant: AiChatStoredMessage = {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          content: reply.trim() || (generatedImageDataUrl ? t('Imagen generada.', 'Imatge generada.', 'Generated image.') : (streamError || t('Sin respuesta.', 'Sense resposta.', 'No response.'))),
          createdAt: Date.now(),
          providerUsed,
          modelUsed,
          latencyMs: Date.now() - started,
          imageDataUrl: generatedImageDataUrl || undefined,
          webSources: receivedSources.length ? receivedSources : undefined,
          error: hasOutput ? undefined : (streamError || 'empty'),
        };
        setLastLatency(assistant.latencyMs ?? null);
        persist(
          loadThreads().map((thread) =>
            thread.id === active.id
              ? { ...thread, updatedAt: Date.now(), messages: [...history, assistant] }
              : thread,
          ),
        );
        if (!hasOutput) setErrorBanner(t('El modelo no devolvió texto visible. Puedes reintentar con Auto.', 'El model no ha retornat text visible. Pots tornar-ho a provar amb Auto.', 'The model returned no visible text. You can retry with Auto.'));
      }
    } catch (error) {
      if ((error as { name?: string }).name !== 'AbortError') {
        setErrorBanner(error instanceof Error ? lm(error.message) : t('Error de red', 'Error de xarxa', 'Network error'));
      }
    } finally {
      setBusy(false);
      setStreamingText('');
      setStreamingSources([]);
      setImageDataUrl(null);
      setImageBytes(0);
      if (!opts?.regenerate) setAttachments([]);
    }
  };

  const startNewChat = () => {
    const thread = createThread(newChatLabel);
    persist([thread, ...threads]);
    setActiveId(thread.id);
    setHistoryOpen(false);
    setArenaResults([]);
    setErrorBanner(null);
  };

  const selectedProvider = providers.find((item) => item.providerId === provider);
  const autoProviders = providers.filter((item) => item.configured && AICHAT_AUTO_CASCADE.includes(item.providerId));
  const activeStatus: AiChatLiveStatus = provider === 'auto'
    ? autoProviders.some((item) => item.live === 'online')
      ? 'online'
      : autoProviders.some((item) => ['degraded', 'unknown', 'queued', 'starting'].includes(item.live))
        ? 'degraded'
        : autoProviders.length ? 'offline' : 'unknown'
    : selectedModel
      ? selectedModel.configured ? selectedModel.live : 'unconfigured'
      : selectedProvider?.live || 'unknown';
  const headerModelLabel = provider === 'auto'
    ? 'Auto'
    : selectedModel?.label || model || provider;

  const sidebar = (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3 flex items-center gap-2">
        <button
          type="button"
          data-tv-focusable="true"
          className="flex-1 min-h-11 rounded-xl bg-[var(--brand-primary,#9146FF)] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 tv-focus-ring"
          onClick={() => {
            startNewChat();
          }}
        >
          <Plus className="w-4 h-4" />
          {pickLang(lang, { es: 'Nuevo chat', ca: 'Nou xat', en: 'New chat' })}
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {threads.map((thread) => (
          <div key={thread.id} className={`rounded-xl border ${thread.id === active?.id ? 'border-[#9146FF]/50 bg-white/[0.06]' : 'border-transparent hover:bg-white/[0.04]'}`}>
            <button
              type="button"
              data-tv-focusable="true"
              className="w-full text-left px-3 py-2.5 tv-focus-ring"
              onClick={() => {
                setActiveId(thread.id);
                setHistoryOpen(false);
              }}
            >
              <p className="text-sm font-semibold text-white truncate">{threadTitle(thread)}</p>
              <p className="text-[11px] text-zinc-500">{new Date(thread.updatedAt).toLocaleString(lang === 'es' ? 'es-ES' : lang === 'ca' ? 'ca-ES' : lang === 'zh' ? 'zh-CN' : 'en-US')}</p>
            </button>
            <div className="flex gap-1 px-2 pb-2">
              <button
                type="button"
                data-tv-focusable="true"
                className="min-h-8 px-2 rounded-lg text-[11px] text-zinc-300 hover:bg-white/10 tv-focus-ring"
                onClick={() => {
                  const title = window.prompt(pickLang(lang, { es: 'Nuevo nombre', ca: 'Nou nom', en: 'New name' }), thread.title);
                  if (!title) return;
                  persist(threads.map((item) => (item.id === thread.id ? { ...item, title } : item)));
                }}
              >
                {pickLang(lang, { es: 'Renombrar', ca: 'Reanomenar', en: 'Rename' })}
              </button>
              <button
                type="button"
                data-tv-focusable="true"
                className="min-h-8 px-2 rounded-lg text-[11px] text-rose-300 hover:bg-white/10 tv-focus-ring"
                onClick={() => {
                  const next = threads.filter((item) => item.id !== thread.id);
                  persist(next.length ? next : [createThread(newChatLabel)]);
                  if (activeId === thread.id) setActiveId((next[0] || createThread(newChatLabel)).id);
                }}
              >
                {pickLang(lang, { es: 'Borrar', ca: 'Esborrar', en: 'Delete' })}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const toggle = (label: string, checked: boolean, onChange: (value: boolean) => void, hint?: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-tv-focusable="true"
      className="aichat-switch-row tv-focus-ring"
      onClick={() => onChange(!checked)}
    >
      <span className="min-w-0 text-left">
        <span className="block text-sm text-zinc-100">{label}</span>
        {hint ? <span className="block text-xs text-zinc-400 mt-0.5">{hint}</span> : null}
      </span>
      <span className={`aichat-switch ${checked ? 'on' : ''}`} aria-hidden="true"><span /></span>
    </button>
  );

  const isModelCompareSelectable = (item: AiChatPublicModel) =>
    item.configured && !item.imageGen && !(item.providerId === 'kaggle' && item.live !== 'online');

  const toggleArena = (enabled: boolean) => {
    setArena(enabled);
    if (enabled) {
      const cleaned = arenaPicks.filter((id) => {
        const found = models.find((item) => item.id === id);
        return found ? isModelCompareSelectable(found) : false;
      });
      if (cleaned.length >= 2) {
        setArenaPicks(cleaned);
        return;
      }
      setArenaPicks(
        models
          .filter(isModelCompareSelectable)
          .sort((a, b) => Number(b.live === 'online') - Number(a.live === 'online'))
          .slice(0, 2)
          .map((item) => item.id),
      );
    }
  };

  const tpuStarting = kaggle?.live === 'queued' || kaggle?.live === 'starting';
  const tpuAction: 'start' | 'stop' =
    kaggle?.live === 'online' || kaggle?.live === 'degraded' || tpuStarting ? 'stop' : 'start';
  const tpuButtonLabel = tpuStarting
    ? t('Iniciando… (Detener)', 'Iniciant… (Atura)', 'Starting… (Stop)')
    : tpuAction === 'stop'
      ? t('Apagar TPU', 'Apagar TPU', 'Turn off TPU')
      : t('Encender TPU', 'Encendre TPU', 'Turn on TPU');
  const currentPreset = AICHAT_PRESETS.find((item) => item.id === presetId) || AICHAT_PRESETS[0];

  const settings = (
    <div className="aichat-settings">
      {toast ? <div role="status" className="aichat-settings-toast">{toast}</div> : null}

      <section className="aichat-settings-section">
        <h4>{t('Conversación', 'Conversa', 'Conversation')}</h4>
        <div className="aichat-settings-group">
          {toggle(
            t('Buscar en internet en tiempo real', 'Cercar a internet en temps real', 'Live web search'),
            webSearch,
            setWebSearch,
            t('Investiga la web con Groq Browser Search / DuckDuckGo y cita fuentes.', 'Investiga el web amb Groq Browser Search / DuckDuckGo i cita fonts.', 'Searches the web via Groq Browser Search / DuckDuckGo and cites sources.'),
          )}
          {toggle(
            t('Modo Comparar', 'Mode Comparar', 'Compare mode'),
            arena,
            toggleArena,
            t('Compara las respuestas de 2 o 3 modelos.', 'Compara les respostes de 2 o 3 models.', 'Compare answers from 2 or 3 models.'),
          )}
          {arena ? (
            <div className="aichat-compare-options">
              <p className="text-xs text-zinc-400">
                {t('Elige entre 2 y 3 modelos', 'Tria entre 2 i 3 models', 'Choose 2 or 3 models')} ({arenaPicks.length}/3)
              </p>
              <div className="aichat-compare-list">
                {models.filter((item) => item.configured && !item.imageGen).map((item) => {
                  const checked = arenaPicks.includes(item.id);
                  const kaggleOff = item.providerId === 'kaggle' && item.live !== 'online';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-tv-focusable="true"
                      aria-pressed={checked}
                      disabled={kaggleOff || (!checked && arenaPicks.length >= 3)}
                      title={
                        kaggleOff
                          ? t('TPU de Kaggle apagada. Enciéndela abajo para compararla.', 'TPU de Kaggle apagada. Encén-la a sota per comparar-la.', 'Kaggle TPU is off. Turn it on below to compare it.')
                          : `${catalogLabel(lang, item.providerLabel)} · ${statusLabel(lang, item.live)}`
                      }
                      onClick={() =>
                        setArenaPicks((prev) =>
                          prev.includes(item.id) ? prev.filter((id) => id !== item.id) : prev.length >= 3 ? prev : [...prev, item.id],
                        )
                      }
                      className={`aichat-chip inline-flex items-center gap-1.5 tv-focus-ring ${checked ? 'active' : ''}`}
                    >
                      <span className={`aichat-dot ${item.live}`} aria-hidden="true" />
                      <span>{catalogLabel(lang, item.providerLabel)} · {item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          {toggle(
            t('Razonamiento profundo', 'Raonament profund', 'Deep reasoning'),
            deepReasoning,
            setDeepReasoning,
            t('Más detalle, pero puede tardar más.', 'Més detall, però pot trigar més.', 'More detail, but may take longer.'),
          )}
          {toggle(
            t('Usar catálogo RiffanTV', 'Usar catàleg RiffanTV', 'Use RiffanTV catalog'),
            includeCatalog,
            setIncludeCatalog,
          )}
          {toggle(
            t('Si falla el modelo, pasar a Auto', 'Si falla el model, passar a Auto', 'Switch to Auto if the model fails'),
            autoFallback,
            setAutoFallback,
          )}
        </div>
      </section>

      <section className="aichat-settings-section">
        <h4>{t('TPU de Kaggle', 'TPU de Kaggle', 'Kaggle TPU')}</h4>
        <div className="aichat-settings-group aichat-tpu-row">
          <span className="aichat-status-badge">
            <span className={`aichat-dot ${kaggle?.configured ? kaggle.live : 'unconfigured'}`} />
            {statusLabel(lang, kaggle?.configured ? kaggle.live : 'unconfigured')}
          </span>
          <button
            type="button"
            data-tv-focusable="true"
            className={`aichat-tpu-btn tv-focus-ring ${tpuAction === 'start' ? 'start' : ''}`}
            disabled={!kaggle?.configured || tpuBusy}
            onClick={() => void controlTpu(tpuAction)}
          >
            <Power className="w-4 h-4" aria-hidden="true" />
            {tpuButtonLabel}
          </button>
        </div>
        {tpuStarting ? (
          <p className="text-xs text-zinc-400">{t('El inicio puede tardar entre 6 y 22 minutos.', 'L’inici pot trigar entre 6 i 22 minuts.', 'Startup can take 6 to 22 minutes.')}</p>
        ) : null}
      </section>

      <section className="aichat-settings-section">
        <div className="aichat-section-heading">
          <h4>{t('Estado de proveedores', 'Estat dels proveïdors', 'Provider status')}</h4>
          <button
            type="button"
            data-tv-focusable="true"
            className="aichat-refresh tv-focus-ring"
            aria-label={t('Actualizar estado de proveedores', 'Actualitzar estat dels proveïdors', 'Refresh provider status')}
            title={t('Actualizar', 'Actualitzar', 'Refresh')}
            onClick={() => void refreshModels().catch(() => setErrorBanner(t('No se pudieron cargar los modelos', 'No s’han pogut carregar els models', 'Could not load the models')))}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        <ul className="aichat-settings-group aichat-provider-list">
          {visibleProviders.map((item) => {
            const live = item.configured ? item.live : 'unconfigured';
            return (
              <li key={item.providerId} title={localizeAiChatMessage(lang, item.detail || '')}>
                <span className={`aichat-dot ${live}`} aria-hidden="true" />
                <span className="aichat-provider-name">{catalogLabel(lang, item.label)}</span>
                <span className="aichat-provider-status">
                  {statusLabel(lang, live)}
                  {item.configured && item.latencyMs != null ? ` · ${item.latencyMs} ms` : ''}
                </span>
              </li>
            );
          })}
          {!visibleProviders.length ? (
            <li className="text-xs text-zinc-400">{t('No hay información de proveedores.', 'No hi ha informació dels proveïdors.', 'No provider information available.')}</li>
          ) : null}
        </ul>
        <div className="aichat-settings-meta">
          <span>{t('Todos los modelos son 100% gratuitos', 'Tots els models són 100% gratuïts', 'All models are 100% free')}</span>
          {lastLatency != null ? <span>{t('Última respuesta', 'Última resposta', 'Last response')} · {lastLatency} ms</span> : null}
        </div>
        {optionalUnconfigured.length ? (
          <details className="aichat-optional">
            <summary className="cursor-pointer text-sm text-zinc-200">
              {t('Proveedores opcionales (sin configurar)', 'Proveïdors opcionals (sense configurar)', 'Optional providers (not configured)')}
            </summary>
            <ul className="mt-2 space-y-2 text-xs text-zinc-400">
              {optionalUnconfigured.map((item) => (
                <li key={item.providerId} className="flex items-start gap-2">
                  <span className="aichat-dot unconfigured mt-1" aria-hidden="true" />
                  <span className="min-w-0 break-words">
                    {catalogLabel(lang, item.label)}: {t('configura', 'configura', 'set')}{' '}
                    <code>{(item.envHint || item.providerId).replace(' o ', ` ${t('o', 'o', 'or')} `)}</code>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <section className="aichat-settings-section">
        <h4>{t('Personalización', 'Personalització', 'Personalization')}</h4>
        <div className="aichat-settings-group aichat-settings-fields">
          <label className="aichat-field">
            {t('Perfil del asistente', 'Perfil de l’assistent', 'Assistant preset')}
            <select
              data-tv-focusable="true"
              className="aichat-settings-select tv-focus-ring"
              value={presetId}
              onChange={(e) => applyPreset(e.target.value)}
            >
              {AICHAT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>{pickLang(lang, preset.label)}</option>
              ))}
            </select>
            <span className="text-xs text-zinc-500">{pickLang(lang, currentPreset.hint)}</span>
          </label>
          <label className="aichat-field">
            {t('Instrucciones del sistema', 'Instruccions del sistema', 'System prompt')}
            <textarea
              value={systemPrompt}
              onChange={(e) => {
                setPresetId('custom');
                setSystemPrompt(e.target.value);
              }}
              className="aichat-input min-h-[110px]"
            />
          </label>
          <label className="aichat-field">
            <span className="flex justify-between">
              <span>{t('Temperatura', 'Temperatura', 'Temperature')}</span>
              <span className="text-zinc-200">{temperature.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={1.4}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full mt-2"
            />
          </label>
        </div>
      </section>

      <button
        type="button"
        data-tv-focusable="true"
        className="aichat-export tv-focus-ring"
        disabled={!active}
        onClick={() => active && downloadMarkdown(
          `${threadTitle(active) || 'aichat'}.md`,
          exportThreadMarkdown({ ...active, title: threadTitle(active) }, {
            exported: t('Exportado desde RiffanTV AICHAT', 'Exportat des de RiffanTV AICHAT', 'Exported from RiffanTV AICHAT'),
            you: t('Tú', 'Tu', 'You'),
          }),
        )}
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        {t('Exportar chat (Markdown)', 'Exportar xat (Markdown)', 'Export chat (Markdown)')}
      </button>
    </div>
  );

  return (
    <div
      className={`aichat-root ${dragOver ? 'aichat-drop-active' : ''}`}
      data-testid="aichat-workspace"
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        const dropped = Array.from(event.dataTransfer.files);
        if (dropped.length) void attachFiles(dropped);
      }}
    >
      <div className="aichat-shell">
        <aside className="aichat-sidebar">{sidebar}</aside>
        <section className="aichat-main">
          <header className="aichat-toolbar">
            <div className="aichat-toolbar-left">
              <button
                type="button"
                data-tv-focusable="true"
                aria-label={t('Historial de chats', 'Historial de xats', 'Chat history')}
                title={t('Historial de chats', 'Historial de xats', 'Chat history')}
                aria-haspopup="dialog"
                aria-expanded={historyOpen}
                className="aichat-icon-btn tv-focus-ring"
                onClick={() => setHistoryOpen(true)}
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="aichat-toolbar-center">
              <div className="aichat-model-pill">
                <span className={`aichat-dot ${activeStatus}`} aria-hidden="true" />
                <span className="aichat-model-name" aria-hidden="true">{headerModelLabel}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                <select
                  data-tv-focusable="true"
                  className="aichat-model-select"
                  aria-label={`${t('Seleccionar modelo', 'Seleccionar model', 'Select model')}: ${headerModelLabel} (${statusLabel(lang, activeStatus)})`}
                  title={`${headerModelLabel} · ${statusLabel(lang, activeStatus)}`}
                  value={provider === 'auto' ? 'auto' : `${provider}:${model}`}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === 'auto') {
                      setProvider('auto');
                      setModel('');
                      return;
                    }
                    const found = models.find((item) => item.id === value);
                    if (!found) return;
                    setProvider(found.providerId);
                    setModel(found.modelId);
                  }}
                >
                  <option value="auto">{t('Auto (Mejor disponible)', 'Auto (Millor disponible)', 'Auto (Best available)')}</option>
                  {Array.from(new Set(models.map((item) => item.providerLabel))).map((label) => (
                    <optgroup key={label} label={catalogLabel(lang, label)}>
                      {(groupedModels.find(([group]) => group === label)?.[1] || []).map((item) => (
                        <option key={item.id} value={item.id} disabled={!item.configured}>
                          {item.label} · {statusLabel(lang, item.configured ? item.live : 'unconfigured')}
                          {item.tags.length ? ` · ${item.tags.slice(0, 2).map((tag) => catalogLabel(lang, tag)).join(' · ')}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>
            <div className="aichat-toolbar-right">
              <button
                type="button"
                data-tv-focusable="true"
                className="aichat-icon-btn tv-focus-ring"
                aria-label={newChatLabel}
                title={newChatLabel}
                onClick={startNewChat}
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-tv-focusable="true"
                aria-label={t('Ajustes de AICHAT', 'Ajustos d’AICHAT', 'AICHAT settings')}
                title={t('Ajustes', 'Ajustos', 'Settings')}
                aria-haspopup="dialog"
                aria-expanded={settingsOpen}
                className="aichat-icon-btn tv-focus-ring"
                onClick={() => setSettingsOpen(true)}
              >
                <Settings className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </header>

          {arena ? (
            <button type="button" data-tv-focusable="true" className="aichat-compare-summary tv-focus-ring" onClick={() => setSettingsOpen(true)}>
              <Columns3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {t('Modo Comparar', 'Mode Comparar', 'Compare mode')} · {arenaPicks.length} {t('modelos', 'models', 'models')}
              </span>
              <span className="underline">{t('Cambiar', 'Canviar', 'Change')}</span>
            </button>
          ) : null}

          {toast && !settingsOpen ? (
            <div role="status" className="mx-3 mt-2 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">
              {toast}
            </div>
          ) : null}

          {errorBanner ? (
            <div role="alert" className="mx-3 mt-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100 flex items-center justify-between gap-2">
              <span>{errorBanner}</span>
              <button type="button" className="text-xs underline" onClick={() => void sendChat({ retryProvider: 'auto' })}>
                {t('Reintentar con Auto', 'Tornar-ho a provar amb Auto', 'Retry with Auto')}
              </button>
            </div>
          ) : null}

          <div ref={scrollerRef} className="aichat-messages">
            {!active?.messages.length && !arenaResults.length ? (
              <div className="m-auto text-center max-w-md px-4 py-10">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-[#9146FF]/18 border border-[#9146FF]/30 flex items-center justify-center mb-3">
                  <Sparkles className="w-6 h-6 text-[#C4B5FD]" />
                </div>
                <h2 className="font-display text-xl font-bold text-white">AICHAT</h2>
                <p className="text-sm text-zinc-400 mt-2">
                  {pickLang(lang, {
                    es: 'Prueba todos tus modelos gratuitos: Auto, Kaggle TPU, NVIDIA Vision, Groq, Cloudflare, AMD, Kilo y OVHcloud.',
                    ca: 'Prova tots els teus models gratuïts: Auto, Kaggle TPU, NVIDIA Vision, Groq, Cloudflare, AMD, Kilo i OVHcloud.',
                    en: 'Test every free model: Auto, Kaggle TPU, NVIDIA Vision, Groq, Cloudflare, AMD, Kilo and OVHcloud.',
                  })}
                </p>
                {active?.messages.length === 0 ? (
                  <div className="aichat-presets" role="group" aria-label={t('Perfiles del asistente', 'Perfils de l’assistent', 'Assistant presets')}>
                    {AICHAT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        data-tv-focusable="true"
                        aria-pressed={presetId === preset.id}
                        title={pickLang(lang, preset.hint)}
                        onClick={() => {
                          applyPreset(preset.id);
                          if (preset.id === 'custom') setSettingsOpen(true);
                        }}
                        className={`aichat-chip tv-focus-ring ${presetId === preset.id ? 'active' : ''}`}
                      >
                        {pickLang(lang, preset.label)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {active?.messages.map((message) => {
              const imageExt = message.imageDataUrl?.startsWith('data:image/png')
                ? 'png'
                : message.imageDataUrl?.startsWith('data:image/webp')
                  ? 'webp'
                  : 'jpg';
              const downloadableArtifacts = message.role === 'assistant' && !message.error
                ? extractDownloadableArtifacts(message.content)
                : [];
              return (
              <article key={message.id} className={`aichat-bubble ${message.role}`}>
                {message.attachmentNames?.length ? (
                  <div className="aichat-attachment-strip">
                    {message.attachmentNames.map((name) => (
                      <span key={name} className="aichat-attachment-chip">
                        <FileText className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" aria-hidden="true" />
                        <span className="truncate">{name}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
                {message.imageDataUrl ? (
                  <img
                    src={message.imageDataUrl}
                    alt={message.role === 'assistant' ? message.content : t('Imagen adjunta', 'Imatge adjunta', 'Attached image')}
                    className={
                      message.role === 'assistant'
                        ? 'block w-auto max-w-full max-h-[420px] object-contain rounded-xl mb-2.5 border border-white/10'
                        : 'max-h-48 rounded-xl mb-2 border border-white/10'
                    }
                  />
                ) : null}
                {message.role === 'assistant' ? <AiChatMarkdown lang={lang} content={message.error ? lm(message.content) : message.content} /> : <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>}
                {message.webSources?.length ? (
                  <div className="aichat-sources-strip">
                    <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                      <Globe className="w-3 h-3 text-sky-400" aria-hidden="true" />
                      {t('Fuentes web:', 'Fonts web:', 'Web sources:')}
                    </span>
                    {message.webSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="aichat-source-link"
                        title={src.title}
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{src.title || src.url}</span>
                      </a>
                    ))}
                  </div>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-zinc-400">
                  {message.providerUsed ? <span>{t('Respondió', 'Ha respost', 'Answered by')}: {catalogLabel(lang, message.providerUsed)}</span> : null}
                  {message.modelUsed ? <span>{message.modelUsed}</span> : null}
                  {message.latencyMs != null ? <span>{message.latencyMs} ms</span> : null}
                  {message.role === 'assistant' ? (
                    <>
                      {message.imageDataUrl ? (
                        <a
                          href={message.imageDataUrl}
                          download={`aichat-${message.id}.${imageExt}`}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" /> {t('Descargar imagen', 'Descarregar imatge', 'Download image')}
                        </a>
                      ) : null}
                      {downloadableArtifacts.length ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 text-[#C4B5FD] hover:text-white"
                          onClick={() => void downloadArtifactsAsZip(downloadableArtifacts, `aichat-${message.id}.zip`)}
                        >
                          <FileArchive className="w-3 h-3" aria-hidden="true" />
                          {t(
                            `Descargar .zip (${downloadableArtifacts.length})`,
                            `Descarregar .zip (${downloadableArtifacts.length})`,
                            `Download .zip (${downloadableArtifacts.length})`,
                          )}
                        </button>
                      ) : null}
                      <button type="button" className="inline-flex items-center gap-1 hover:text-white" onClick={() => void navigator.clipboard.writeText(message.content)}>
                        <Copy className="w-3 h-3" /> {t('Copiar', 'Copiar', 'Copy')}
                      </button>
                      <button type="button" className="inline-flex items-center gap-1 hover:text-white" onClick={() => void sendChat({ regenerate: true })}>
                        <RefreshCw className="w-3 h-3" /> {t('Regenerar', 'Regenerar', 'Regenerate')}
                      </button>
                      {message.error ? (
                        <button type="button" className="hover:text-white" onClick={() => void sendChat({ regenerate: true, retryProvider: 'auto' })}>
                          {t('Reintentar con Auto', 'Tornar-ho a provar amb Auto', 'Retry with Auto')}
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </article>
              );
            })}

            {busy && (streamingText || streamingSources.length) ? (
              <article className="aichat-bubble assistant">
                {streamingText ? <AiChatMarkdown lang={lang} content={streamingText} /> : null}
                {streamingSources.length ? (
                  <div className="aichat-sources-strip">
                    <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                      <Globe className="w-3 h-3 text-sky-400" aria-hidden="true" />
                      {t('Fuentes web:', 'Fonts web:', 'Web sources:')}
                    </span>
                    {streamingSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="aichat-source-link"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{src.title || src.url}</span>
                      </a>
                    ))}
                  </div>
                ) : null}
              </article>
            ) : null}

            {arenaResults.length ? (
              <div className="aichat-arena">
                {arenaResults.map((result) => {
                  const winnerMs = Math.min(...arenaResults.filter((item) => item.ok).map((item) => item.latencyMs || Number.POSITIVE_INFINITY));
                  const isWinner = result.ok && result.latencyMs === winnerMs;
                  return (
                  <div key={`${result.providerUsed}:${result.modelUsed}`} className={`rounded-2xl border p-3 ${isWinner ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/10 bg-[#0e1016]'}`}>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-semibold text-white truncate">{result.providerUsed} · {result.modelUsed}{isWinner ? ' · ' + t('Ganador', 'Guanyador', 'Winner') : ''}</p>
                      <span className="text-[11px] text-zinc-400">{result.latencyMs} ms</span>
                    </div>
                    {result.ok ? <AiChatMarkdown lang={lang} content={result.reply} /> : <p className="text-sm text-rose-300">{lm(result.error || '')}</p>}
                    {result.ok ? (
                      <button type="button" className="mt-2 text-[11px] text-[#C4B5FD]" onClick={() => void navigator.clipboard.writeText(result.reply)}>
                        {t('Copiar', 'Copiar', 'Copy')}
                      </button>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            ) : null}

            {busy && !streamingText ? (
              <p className="text-xs text-zinc-400 px-1">
                {selectedModel?.imageGen
                  ? t('Generando imagen…', 'Generant imatge…', 'Generating image…')
                  : webSearch
                    ? t('Buscando en internet y redactando…', 'Cercant a internet i redactant…', 'Searching the web and drafting…')
                    : t('Pensando…', 'Pensant…', 'Thinking…')}
              </p>
            ) : null}
          </div>

          <div className="aichat-composer">
            {attachments.length ? (
              <div className="aichat-attachment-strip">
                {attachments.map((item) => (
                  <span key={item.name} className="aichat-attachment-chip" title={item.sourceArchive ? `${item.sourceArchive} · ${item.name}` : item.name}>
                    <FileText className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-[180px]">{item.name}</span>
                    {item.sizeBytes ? <span className="text-[10px] text-zinc-400">{formatBytes(item.sizeBytes)}</span> : null}
                    <button
                      type="button"
                      aria-label={t(`Quitar ${item.name}`, `Treure ${item.name}`, `Remove ${item.name}`)}
                      onClick={() => setAttachments((prev) => prev.filter((doc) => doc.name !== item.name))}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            {imageDataUrl ? (
              <div className="flex items-center gap-2 mb-2">
                <img src={imageDataUrl} alt={t('Vista previa', 'Vista prèvia', 'Preview')} className="h-14 w-14 object-cover rounded-lg border border-white/10" />
                <div className="text-xs text-zinc-300">
                  {t('Imagen lista', 'Imatge preparada', 'Image ready')} · {formatBytes(imageBytes)}
                  <div className="text-[11px] text-zinc-500">{t('Se enviará a un modelo gratuito de análisis de imágenes.', 'S’enviarà a un model gratuït d’anàlisi d’imatges.', 'It will be sent to a free image analysis model.')}</div>
                </div>
                <button
                  type="button"
                  className="ml-auto min-h-9 px-3 rounded-lg bg-white/10 text-xs text-zinc-100"
                  onClick={() => {
                    setImageDataUrl(null);
                    setImageBytes(0);
                  }}
                >
                  {t('Quitar imagen', 'Treure imatge', 'Remove image')}
                </button>
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <label
                className="aichat-attach aichat-attach-btn min-h-12 min-w-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center tv-focus-ring"
                aria-label={t('Adjuntar archivos (.md, .zip, .json, .srt o imagen)', 'Adjuntar fitxers (.md, .zip, .json, .srt o imatge)', 'Attach files (.md, .zip, .json, .srt or image)')}
                title={t('Adjuntar .zip, .md, .json, .srt, código o imagen', 'Adjuntar .zip, .md, .json, .srt, codi o imatge', 'Attach .zip, .md, .json, .srt, code or image')}
              >
                <Paperclip className="w-4 h-4 pointer-events-none" />
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept={AICHAT_FILE_ACCEPT}
                  className="aichat-file-input"
                  aria-label={t('Adjuntar archivos', 'Adjuntar fitxers', 'Attach files')}
                  onChange={onFilePicked}
                />
              </label>
              <button
                type="button"
                data-tv-focusable="true"
                aria-pressed={webSearch}
                aria-label={t('Buscar en internet en tiempo real', 'Cercar a internet en temps real', 'Live web search')}
                title={t('Buscar en internet en tiempo real', 'Cercar a internet en temps real', 'Live web search')}
                className={`aichat-web-btn tv-focus-ring ${webSearch ? 'active' : ''}`}
                onClick={() => setWebSearch((prev) => !prev)}
              >
                <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t('Web', 'Web', 'Web')}</span>
              </button>
              <textarea
                data-tv-focusable="true"
                className="aichat-input tv-focus-ring"
                rows={1}
                aria-label={t('Mensaje', 'Missatge', 'Message')}
                value={draft}
                placeholder={pickLang(lang, {
                  es: 'Escribe, adjunta .md/.zip/.json/.srt o pega una imagen…',
                  ca: 'Escriu, adjunta .md/.zip/.json/.srt o enganxa una imatge…',
                  en: 'Write, attach .md/.zip/.json/.srt or paste an image…',
                })}
                onChange={(e) => setDraft(e.target.value)}
                onPaste={(e) => {
                  const pastedFiles = Array.from(e.clipboardData.files);
                  if (pastedFiles.length) {
                    e.preventDefault();
                    void attachFiles(pastedFiles);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendChat();
                  }
                }}
              />
              {busy ? (
                <button type="button" className="min-h-12 min-w-12 rounded-xl bg-white/10 flex items-center justify-center" aria-label={t('Detener respuesta', 'Aturar resposta', 'Stop response')} onClick={() => abortRef.current?.abort()}>
                  <Square className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  data-tv-focusable="true"
                  className="min-h-12 min-w-12 rounded-xl bg-[#9146FF] text-white flex items-center justify-center tv-focus-ring"
                  onClick={() => void sendChat()}
                  aria-label={t('Enviar', 'Enviar', 'Send')}
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      <BottomSheet isOpen={historyOpen} onClose={() => setHistoryOpen(false)} title={t('Historial de chats', 'Historial de xats', 'Chat history')} lang={lang}>
        {sidebar}
      </BottomSheet>
      <BottomSheet isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} title={t('Ajustes', 'Ajustos', 'Settings')} lang={lang}>
        {settings}
      </BottomSheet>
    </div>
  );
};
