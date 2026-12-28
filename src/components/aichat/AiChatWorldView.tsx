import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Columns3,
  Copy,
  Download,
  ImagePlus,
  Menu,
  Plus,
  Power,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { AiChatLiveStatus, AiChatProviderHealth, AiChatPublicModel } from '../../../shared/aichat';
import { createSseParser, extractDeltaContent } from '../../../shared/aichatSse';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { BottomSheet } from '../ui/DesignSystem';
import { AiChatMarkdown } from './AiChatMarkdown';
import { AICHAT_PRESETS } from './aichatPresets';
import { compressImageFile, formatBytes } from './aichatImage';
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

const FILE_ACCEPT = 'image/*,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif';

function historyForApi(messages: AiChatStoredMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .filter((message) => !message.error)
    .map((message) => ({ role: message.role, content: message.content }));
}

function kaggleStatusLabel(live: AiChatLiveStatus | undefined): string {
  if (live === 'online') return 'TPU lista';
  if (live === 'idle' || live === 'stopped') return 'En espera · Encender';
  if (live === 'queued' || live === 'starting') return 'En cola / iniciando (6–22 min)';
  if (live === 'offline' || live === 'error') return 'TPU no disponible';
  return 'TPU';
}

export const AiChatWorldView: React.FC<AiChatWorldViewProps> = ({ lang }) => {
  const [threads, setThreads] = useState<AiChatThread[]>(() => loadThreads());
  const [activeId, setActiveId] = useState<string>(() => loadThreads()[0]?.id);
  const [models, setModels] = useState<AiChatPublicModel[]>([]);
  const [providers, setProviders] = useState<AiChatProviderHealth[]>([]);
  const [provider, setProvider] = useState('auto');
  const [model, setModel] = useState('');
  const [presetId, setPresetId] = useState('general');
  const [systemPrompt, setSystemPrompt] = useState(AICHAT_PRESETS[0].systemPrompt);
  const [temperature, setTemperature] = useState(0.6);
  const [includeCatalog, setIncludeCatalog] = useState(false);
  const [deepReasoning, setDeepReasoning] = useState(false);
  const [autoFallback, setAutoFallback] = useState(false);
  const [draft, setDraft] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageBytes, setImageBytes] = useState(0);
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
  const abortRef = useRef<AbortController | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const active = threads.find((thread) => thread.id === activeId) || threads[0];

  const persist = useCallback((next: AiChatThread[]) => {
    setThreads(next);
    saveThreads(next);
  }, []);

  const refreshModels = useCallback(async () => {
    const res = await fetch('/api/aichat/models', { credentials: 'include', cache: 'no-store' });
    const data = (await res.json().catch(() => null)) as ModelsPayload | null;
    if (!res.ok || !data?.ok) {
      setErrorBanner(data && 'error' in data ? String((data as { error?: string }).error || 'No se pudieron cargar los modelos') : 'No se pudieron cargar los modelos');
      return;
    }
    setModels(data.models || []);
    setProviders(data.providers || []);
  }, []);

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

  const applyPreset = (id: string) => {
    const preset = AICHAT_PRESETS.find((item) => item.id === id) || AICHAT_PRESETS[0];
    setPresetId(preset.id);
    if (preset.id !== 'custom') setSystemPrompt(preset.systemPrompt);
    setIncludeCatalog(preset.includeCatalogContext);
    if (preset.preferVision) {
      setProvider('auto');
      setModel('');
    }
  };

  const attachImage = async (file: File | null) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setImageDataUrl(compressed.dataUrl);
      setImageBytes(compressed.bytes);
      setProvider('auto');
      setModel('');
      setErrorBanner(null);
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : 'No se pudo adjuntar la imagen.');
    }
  };

  const onFilePicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0] || null;
    event.currentTarget.value = '';
    void attachImage(file);
  };

  const controlTpu = async (action: 'start' | 'stop', confirmRestart = false) => {
    try {
      const selectedKaggle = provider === 'kaggle' ? model : models.find((item) => item.providerId === 'kaggle')?.modelId;
      const res = await fetch(`/api/aichat/kaggle/${action}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: selectedKaggle, confirmRestart }),
      });
      const data = await res.json().catch(() => null) as { ok?: boolean; error?: string; needsConfirmation?: boolean; detail?: string } | null;
      if (res.status === 409 && data?.needsConfirmation) {
        const ok = window.confirm(data.detail || data.error || 'La TPU está usando otro modelo. ¿Reiniciar?');
        if (ok) await controlTpu(action, true);
        return;
      }
      if (!res.ok || data?.ok === false) {
        setToast(data?.error || data?.detail || `No se pudo ${action === 'start' ? 'encender' : 'apagar'} la TPU.`);
        return;
      }
      setToast(action === 'start' ? 'Encendiendo TPU… puede tardar 6–22 min.' : 'TPU detenida.');
      await refreshModels();
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Error al controlar la TPU.');
    }
  };

  const sendChat = async (opts?: { regenerate?: boolean; retryProvider?: string; retryModel?: string }) => {
    if (!active || busy) return;
    const text = opts?.regenerate
      ? [...active.messages].reverse().find((message) => message.role === 'user')?.content || ''
      : draft.trim();
    if (!text && !imageDataUrl) return;
    triggerHaptic('medium');
    setBusy(true);
    setErrorBanner(null);
    setStreamingText('');
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const userMessage: AiChatStoredMessage = {
      id: `m_${Date.now()}`,
      role: 'user',
      content: text || 'Analiza esta imagen.',
      createdAt: Date.now(),
      imageDataUrl: imageDataUrl || undefined,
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
            includeCatalogContext: includeCatalog,
            deepReasoning,
            targets,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) throw new Error(data?.error || 'Arena falló');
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
            includeCatalogContext: includeCatalog,
            stream: true,
            deepReasoning,
            autoFallback,
          }),
        });

        const contentType = String(res.headers.get('content-type') || '');
        if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
          const data = await res.json().catch(() => null) as { error?: string; retryWithAuto?: boolean } | null;
          const message = data?.error || 'El modelo no pudo responder.';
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
          setErrorBanner(`${message} Puedes reintentar con Auto.`);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = createSseParser();
        let reply = '';
        let providerUsed = requestProvider;
        let modelUsed = requestModel || '';
        let streamError: string | null = null;

        const consume = (chunk: string) => {
          for (const event of parser.push(chunk)) {
            if (event.event === 'meta') {
              try {
                const meta = JSON.parse(event.data) as { providerUsed?: string; modelUsed?: string };
                providerUsed = meta.providerUsed || providerUsed;
                modelUsed = meta.modelUsed || modelUsed;
              } catch {
                // ignore malformed meta
              }
              continue;
            }
            if (event.event === 'error') {
              try {
                const payload = JSON.parse(event.data) as { error?: string };
                streamError = payload.error || event.data;
              } catch {
                streamError = event.data || 'El stream se interrumpió.';
              }
              continue;
            }
            if (event.event === 'done') continue;
            const delta = extractDeltaContent(event.data);
            if (delta) {
              reply += delta;
              setStreamingText(reply);
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          consume(decoder.decode(value, { stream: true }));
        }
        consume(decoder.decode());
        for (const event of parser.flush()) {
          if (event.event === 'error') streamError = event.data;
          else reply += extractDeltaContent(event.data);
        }

        if (streamError && !reply.trim()) {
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
          setErrorBanner(`${streamError} Puedes reintentar con Auto.`);
          return;
        }

        const assistant: AiChatStoredMessage = {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          content: reply.trim() || streamError || 'Sin respuesta.',
          createdAt: Date.now(),
          providerUsed,
          modelUsed,
          latencyMs: Date.now() - started,
          error: reply.trim() ? undefined : (streamError || 'empty'),
        };
        setLastLatency(assistant.latencyMs ?? null);
        persist(
          loadThreads().map((thread) =>
            thread.id === active.id
              ? { ...thread, updatedAt: Date.now(), messages: [...history, assistant] }
              : thread,
          ),
        );
        if (!reply.trim()) setErrorBanner('El modelo no devolvió texto visible. Puedes reintentar con Auto.');
      }
    } catch (error) {
      if ((error as { name?: string }).name !== 'AbortError') {
        setErrorBanner(error instanceof Error ? error.message : 'Error de red');
      }
    } finally {
      setBusy(false);
      setStreamingText('');
      setImageDataUrl(null);
      setImageBytes(0);
    }
  };

  const sidebar = (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3 flex items-center gap-2">
        <button
          type="button"
          data-tv-focusable="true"
          className="flex-1 min-h-11 rounded-xl bg-[var(--brand-primary,#9146FF)] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 tv-focus-ring"
          onClick={() => {
            const thread = createThread(pickLang(lang, { es: 'Nuevo chat', ca: 'Nou xat', en: 'New chat' }));
            persist([thread, ...threads]);
            setActiveId(thread.id);
            setHistoryOpen(false);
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
              <p className="text-sm font-semibold text-white truncate">{thread.title}</p>
              <p className="text-[11px] text-zinc-500">{new Date(thread.updatedAt).toLocaleString()}</p>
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
                  persist(next.length ? next : [createThread()]);
                  if (activeId === thread.id) setActiveId((next[0] || createThread()).id);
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

  const settings = (
    <div className="space-y-4 p-1">
      <label className="block text-xs text-zinc-400">
        {pickLang(lang, { es: 'System prompt', ca: 'System prompt', en: 'System prompt' })}
        <textarea
          value={systemPrompt}
          onChange={(e) => {
            setPresetId('custom');
            setSystemPrompt(e.target.value);
          }}
          className="aichat-input mt-1 min-h-[110px]"
        />
      </label>
      <label className="block text-xs text-zinc-400">
        Temperature {temperature.toFixed(2)}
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
      <label className="flex items-center gap-2 text-sm text-zinc-200">
        <input type="checkbox" checked={includeCatalog} onChange={(e) => setIncludeCatalog(e.target.checked)} />
        {pickLang(lang, { es: 'Usar catálogo RiffanTV', ca: 'Usar catàleg RiffanTV', en: 'Use RiffanTV catalog' })}
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-200">
        <input type="checkbox" checked={deepReasoning} onChange={(e) => setDeepReasoning(e.target.checked)} />
        {pickLang(lang, { es: 'Razonamiento profundo', ca: 'Raonament profund', en: 'Deep reasoning' })}
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-200">
        <input type="checkbox" checked={autoFallback} onChange={(e) => setAutoFallback(e.target.checked)} />
        {pickLang(lang, { es: 'Si falla el modelo, pasar a Auto', ca: 'Si falla el model, passar a Auto', en: 'Fallback to Auto on failure' })}
      </label>
      {optionalUnconfigured.length ? (
        <details className="aichat-optional">
          <summary className="cursor-pointer text-sm text-zinc-200">Proveedores opcionales (sin configurar)</summary>
          <ul className="mt-2 space-y-1 text-xs text-zinc-400">
            {optionalUnconfigured.map((item) => (
              <li key={item.providerId}>
                {item.label}: configura <code>{item.envHint || item.providerId}</code>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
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
        const file = Array.from(event.dataTransfer.files).find((item) => item) || null;
        void attachImage(file);
      }}
    >
      <div className="aichat-health" aria-label="Estado de IAs gratuitas">
        <span className="aichat-health-pill">
          <Sparkles className="w-3.5 h-3.5 text-[#C4B5FD]" />
          AICHAT · 100% free
        </span>
        {visibleProviders.map((item) => (
          <span key={item.providerId} className="aichat-health-pill" title={item.detail}>
            <span className={`aichat-dot ${item.live}`} />
            {item.label}
            {item.providerId === 'kaggle' ? ` · ${kaggleStatusLabel(item.live)}` : ''}
            {item.configured ? (item.latencyMs != null ? ` · ${item.latencyMs}ms` : '') : ' · off'}
          </span>
        ))}
        {lastLatency != null ? <span className="aichat-health-pill">Última · {lastLatency} ms</span> : null}
      </div>

      <div className="aichat-shell">
        <aside className="aichat-sidebar">{sidebar}</aside>
        <section className="aichat-main">
          <div className="aichat-toolbar">
            <button
              type="button"
              data-tv-focusable="true"
              aria-label={pickLang(lang, { es: 'Historial de chats', ca: 'Historial de xats', en: 'Chat history' })}
              className="aichat-mobile-only min-h-10 min-w-10 px-3 rounded-xl bg-white/5 border border-white/10 items-center justify-center tv-focus-ring"
              onClick={() => setHistoryOpen(true)}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#9146FF]/20 border border-[#9146FF]/35 flex items-center justify-center">
                <Bot className="w-4 h-4 text-[#C4B5FD]" />
              </span>
              <div className="min-w-0">
                <p className="font-display font-bold text-sm text-white">AICHAT</p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {provider === 'auto' ? 'Auto (Mejor disponible)' : selectedModel?.label || model || provider}
                </p>
              </div>
            </div>
            <select
              data-tv-focusable="true"
              className="min-h-10 rounded-xl bg-[#0e1016] border border-white/10 text-sm px-2 max-w-[220px] tv-focus-ring"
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
              <option value="auto">Auto (Mejor disponible)</option>
              {groupedModels.map(([label, items]) => (
                <optgroup key={label} label={label}>
                  {items.map((item) => (
                    <option key={item.id} value={item.id} disabled={!item.configured}>
                      {item.label} · {item.configured ? item.live : 'sin configurar'} {item.tags.slice(0, 2).join(' · ')}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {kaggle?.configured ? (
              <>
                <button
                  type="button"
                  className="aichat-tpu-btn bg-slate-500/15 text-slate-100"
                  onClick={() => void controlTpu('start')}
                >
                  <Power className="w-3.5 h-3.5 inline mr-1" />
                  Encender TPU
                </button>
                <button
                  type="button"
                  className="aichat-tpu-btn bg-white/5 text-zinc-200"
                  onClick={() => void controlTpu('stop')}
                >
                  Apagar TPU
                </button>
              </>
            ) : null}
            <label className="flex items-center gap-1 text-[11px] text-zinc-300 whitespace-nowrap">
              <input type="checkbox" checked={deepReasoning} onChange={(e) => setDeepReasoning(e.target.checked)} />
              Razonamiento profundo
            </label>
            <button
              type="button"
              data-tv-focusable="true"
              className={`min-h-10 px-3 rounded-xl border text-sm tv-focus-ring ${arena ? 'bg-[#9146FF]/20 border-[#9146FF]/50' : 'bg-white/5 border-white/10'}`}
              onClick={() => setArena((value) => !value)}
            >
              <Columns3 className="w-4 h-4 inline mr-1" />
              {pickLang(lang, { es: 'Comparar', ca: 'Comparar', en: 'Compare' })}
            </button>
            <button
              type="button"
              data-tv-focusable="true"
              aria-label={pickLang(lang, { es: 'Ajustes de AICHAT', ca: 'Ajustos d\'AICHAT', en: 'AICHAT settings' })}
              className="min-h-10 px-3 rounded-xl bg-white/5 border border-white/10 tv-focus-ring"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-tv-focusable="true"
              aria-label={pickLang(lang, { es: 'Exportar chat', ca: 'Exportar xat', en: 'Export chat' })}
              className="min-h-10 px-3 rounded-xl bg-white/5 border border-white/10 tv-focus-ring"
              onClick={() => active && downloadMarkdown(`${active.title || 'aichat'}.md`, exportThreadMarkdown(active))}
            >
              <Download className="w-4 h-4" />
            </button>
          </div>

          <div className="aichat-presets">
            {AICHAT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-tv-focusable="true"
                onClick={() => applyPreset(preset.id)}
                className={`min-h-9 px-3 rounded-full text-xs whitespace-nowrap border tv-focus-ring ${
                  presetId === preset.id ? 'bg-white text-zinc-950 border-white' : 'bg-white/5 border-white/10 text-zinc-300'
                }`}
              >
                {pickLang(lang, preset.label)}
              </button>
            ))}
          </div>

          {arena ? (
            <div className="px-3 pt-2 flex flex-wrap gap-2">
              {models.filter((item) => item.configured).slice(0, 12).map((item) => {
                const checked = arenaPicks.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setArenaPicks((prev) =>
                        checked ? prev.filter((id) => id !== item.id) : prev.length >= 3 ? prev : [...prev, item.id],
                      )
                    }
                    className={`min-h-8 px-2.5 rounded-full text-[11px] border ${checked ? 'border-[#9146FF] bg-[#9146FF]/20' : 'border-white/10 bg-white/5'}`}
                  >
                    {item.providerLabel} · {item.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          {toast ? (
            <div className="mx-3 mt-2 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">
              {toast}
            </div>
          ) : null}

          {errorBanner ? (
            <div className="mx-3 mt-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100 flex items-center justify-between gap-2">
              <span>{errorBanner}</span>
              <button type="button" className="text-xs underline" onClick={() => void sendChat({ retryProvider: 'auto' })}>
                Reintentar con Auto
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
              </div>
            ) : null}

            {active?.messages.map((message) => (
              <article key={message.id} className={`aichat-bubble ${message.role}`}>
                {message.imageDataUrl ? (
                  <img src={message.imageDataUrl} alt="" className="max-h-48 rounded-xl mb-2 border border-white/10" />
                ) : null}
                {message.role === 'assistant' ? <AiChatMarkdown content={message.content} /> : <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>}
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-zinc-400">
                  {message.providerUsed ? <span>Respondió: {message.providerUsed}</span> : null}
                  {message.modelUsed ? <span>{message.modelUsed}</span> : null}
                  {message.latencyMs != null ? <span>{message.latencyMs} ms</span> : null}
                  {message.role === 'assistant' ? (
                    <>
                      <button type="button" className="inline-flex items-center gap-1 hover:text-white" onClick={() => void navigator.clipboard.writeText(message.content)}>
                        <Copy className="w-3 h-3" /> Copiar
                      </button>
                      <button type="button" className="inline-flex items-center gap-1 hover:text-white" onClick={() => void sendChat({ regenerate: true })}>
                        <RefreshCw className="w-3 h-3" /> Regenerar
                      </button>
                      {message.error ? (
                        <button type="button" className="hover:text-white" onClick={() => void sendChat({ regenerate: true, retryProvider: 'auto' })}>
                          Reintentar con Auto
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </article>
            ))}

            {busy && streamingText ? (
              <article className="aichat-bubble assistant">
                <AiChatMarkdown content={streamingText} />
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
                      <p className="text-xs font-semibold text-white truncate">{result.providerUsed} · {result.modelUsed}{isWinner ? ' · Winner' : ''}</p>
                      <span className="text-[11px] text-zinc-400">{result.latencyMs} ms</span>
                    </div>
                    {result.ok ? <AiChatMarkdown content={result.reply} /> : <p className="text-sm text-rose-300">{result.error}</p>}
                    {result.ok ? (
                      <button type="button" className="mt-2 text-[11px] text-[#C4B5FD]" onClick={() => void navigator.clipboard.writeText(result.reply)}>
                        Copiar
                      </button>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            ) : null}

            {busy && !streamingText ? <p className="text-xs text-zinc-400 px-1">Pensando…</p> : null}
          </div>

          <div className="aichat-composer">
            {imageDataUrl ? (
              <div className="flex items-center gap-2 mb-2">
                <img src={imageDataUrl} alt="Vista previa" className="h-14 w-14 object-cover rounded-lg border border-white/10" />
                <div className="text-xs text-zinc-300">
                  Imagen lista · {formatBytes(imageBytes)}
                  <div className="text-[11px] text-zinc-500">Se enviará por Auto Vision (NVIDIA VL u OVHcloud Qwen3 VL).</div>
                </div>
                <button
                  type="button"
                  className="ml-auto min-h-9 px-3 rounded-lg bg-white/10 text-xs text-zinc-100"
                  onClick={() => {
                    setImageDataUrl(null);
                    setImageBytes(0);
                  }}
                >
                  Quitar imagen
                </button>
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <label className="aichat-attach min-h-12 min-w-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center tv-focus-ring" aria-label="Adjuntar imagen">
                <ImagePlus className="w-4 h-4 pointer-events-none" />
                <input
                  ref={fileRef}
                  type="file"
                  accept={FILE_ACCEPT}
                  className="aichat-file-input"
                  onChange={onFilePicked}
                />
              </label>
              <textarea
                data-tv-focusable="true"
                className="aichat-input tv-focus-ring"
                rows={1}
                value={draft}
                placeholder={pickLang(lang, { es: 'Escribe o pega una imagen…', ca: 'Escriu o enganxa una imatge…', en: 'Write or paste an image…' })}
                onChange={(e) => setDraft(e.target.value)}
                onPaste={(e) => {
                  const file = Array.from(e.clipboardData.files).find((item) => item) || null;
                  if (file) {
                    e.preventDefault();
                    void attachImage(file);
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
                <button type="button" className="min-h-12 min-w-12 rounded-xl bg-white/10 flex items-center justify-center" onClick={() => abortRef.current?.abort()}>
                  <Square className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  data-tv-focusable="true"
                  className="min-h-12 min-w-12 rounded-xl bg-[#9146FF] text-white flex items-center justify-center tv-focus-ring"
                  onClick={() => void sendChat()}
                  aria-label="Enviar"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      <BottomSheet isOpen={historyOpen} onClose={() => setHistoryOpen(false)} title="Chats" lang={lang}>
        {sidebar}
      </BottomSheet>
      <BottomSheet isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} title={pickLang(lang, { es: 'Ajustes AICHAT', ca: 'Ajustos AICHAT', en: 'AICHAT settings' })} lang={lang}>
        {settings}
      </BottomSheet>
    </div>
  );
};
