import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Columns3,
  Copy,
  Download,
  ImagePlus,
  Menu,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { AiChatProviderHealth, AiChatPublicModel } from '../../../shared/aichat';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { BottomSheet } from '../ui/DesignSystem';
import { AiChatMarkdown } from './AiChatMarkdown';
import { AICHAT_PRESETS } from './aichatPresets';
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

const VISION_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });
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
  const [draft, setDraft] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [arena, setArena] = useState(false);
  const [arenaPicks, setArenaPicks] = useState<string[]>([]);
  const [arenaResults, setArenaResults] = useState<Array<{ providerUsed: string; modelUsed: string; reply: string; latencyMs: number; ok: boolean; error?: string }>>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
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
  }, [active?.messages.length, busy, arenaResults.length]);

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

  const applyPreset = (id: string) => {
    const preset = AICHAT_PRESETS.find((item) => item.id === id) || AICHAT_PRESETS[0];
    setPresetId(preset.id);
    if (preset.id !== 'custom') setSystemPrompt(preset.systemPrompt);
    setIncludeCatalog(preset.includeCatalogContext);
    if (preset.preferVision) {
      const vision = models.find((item) => item.vision && item.providerId === 'nvidia') || models.find((item) => item.vision);
      if (vision) {
        setProvider(vision.providerId);
        setModel(vision.modelId);
      }
    }
  };

  const updateActive = (updater: (thread: AiChatThread) => AiChatThread) => {
    persist(threads.map((thread) => (thread.id === active.id ? updater(thread) : thread)));
  };

  const attachImage = async (file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    const dataUrl = await fileToDataUrl(file);
    setImageDataUrl(dataUrl);
    const vision = models.find((item) => item.modelId === VISION_MODEL) || models.find((item) => item.vision);
    if (vision) {
      setProvider(vision.providerId);
      setModel(vision.modelId);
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

    let history = active.messages;
    if (opts?.regenerate) {
      history = [...active.messages];
      while (history.length && history[history.length - 1].role === 'assistant') history.pop();
    } else {
      history = [...active.messages, userMessage];
    }

    updateActive((thread) => ({
      ...thread,
      title: thread.messages.length === 0 ? text.slice(0, 42) || thread.title : thread.title,
      updatedAt: Date.now(),
      messages: history,
    }));
    if (!opts?.regenerate) setDraft('');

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
            messages: history.map((message) => ({ role: message.role, content: message.content })),
            systemPrompt,
            temperature,
            imageDataUrl,
            includeCatalogContext: includeCatalog,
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
        const res = await fetch('/api/aichat/chat', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            provider: opts?.retryProvider || provider,
            model: opts?.retryModel || model || undefined,
            messages: history.map((message) => ({ role: message.role, content: message.content })),
            systemPrompt,
            temperature,
            imageDataUrl,
            includeCatalogContext: includeCatalog,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          const assistant: AiChatStoredMessage = {
            id: `m_${Date.now()}_err`,
            role: 'assistant',
            content: data?.error || 'El modelo no pudo responder.',
            createdAt: Date.now(),
            error: data?.error || 'error',
            providerUsed: opts?.retryProvider || provider,
            modelUsed: opts?.retryModel || model,
          };
          persist(
            loadThreads().map((thread) =>
              thread.id === active.id ? { ...thread, messages: [...history, assistant] } : thread,
            ),
          );
          setErrorBanner(data?.error || 'El modelo forzado falló. Puedes reintentar con Auto.');
          return;
        }
        const assistant: AiChatStoredMessage = {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          content: data.reply,
          createdAt: Date.now(),
          providerUsed: data.providerUsed,
          modelUsed: data.modelUsed,
          latencyMs: data.latencyMs,
          fallbackChain: data.fallbackChain,
        };
        setLastLatency(data.latencyMs ?? null);
        persist(
          loadThreads().map((thread) =>
            thread.id === active.id
              ? { ...thread, updatedAt: Date.now(), messages: [...history, assistant] }
              : thread,
          ),
        );
      }
    } catch (error) {
      if ((error as { name?: string }).name !== 'AbortError') {
        setErrorBanner(error instanceof Error ? error.message : 'Error de red');
      }
    } finally {
      setBusy(false);
      setImageDataUrl(null);
    }
  };

  const kaggle = providers.find((item) => item.providerId === 'kaggle');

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
      {kaggle?.configured ? (
        <div className="flex gap-2">
          <button type="button" className="min-h-10 px-3 rounded-xl bg-emerald-500/15 text-emerald-200 text-sm" onClick={() => void fetch('/api/aichat/kaggle/start', { method: 'POST', credentials: 'include' }).then(() => refreshModels())}>
            Start TPU
          </button>
          <button type="button" className="min-h-10 px-3 rounded-xl bg-rose-500/15 text-rose-200 text-sm" onClick={() => void fetch('/api/aichat/kaggle/stop', { method: 'POST', credentials: 'include' }).then(() => refreshModels())}>
            Stop TPU
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="aichat-root" data-testid="aichat-workspace">
      <div className="aichat-health" aria-label="Estado de IAs gratuitas">
        <span className="aichat-health-pill">
          <Sparkles className="w-3.5 h-3.5 text-[#C4B5FD]" />
          AICHAT · 100% free
        </span>
        {providers.map((item) => (
          <span key={item.providerId} className="aichat-health-pill" title={item.detail}>
            <span className={`aichat-dot ${item.live}`} />
            {item.label}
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
                    es: 'Prueba todos tus modelos gratuitos: Auto, Kaggle TPU, NVIDIA Vision, Groq, Cloudflare y AMD Token Lab.',
                    ca: 'Prova tots els teus models gratuïts: Auto, Kaggle TPU, NVIDIA Vision, Groq, Cloudflare i AMD Token Lab.',
                    en: 'Test every free model: Auto, Kaggle TPU, NVIDIA Vision, Groq, Cloudflare and AMD Token Lab.',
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
                  {message.providerUsed ? <span>{message.providerUsed}</span> : null}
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

            {busy ? <p className="text-xs text-zinc-400 px-1">Pensando…</p> : null}
          </div>

          <div className="aichat-composer">
            {imageDataUrl ? (
              <div className="flex items-center gap-2 mb-2">
                <img src={imageDataUrl} alt="" className="h-14 w-14 object-cover rounded-lg border border-white/10" />
                <button type="button" className="text-xs text-zinc-300" onClick={() => setImageDataUrl(null)}>Quitar imagen</button>
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void attachImage(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                data-tv-focusable="true"
                className="min-h-12 min-w-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center tv-focus-ring"
                onClick={() => fileRef.current?.click()}
                aria-label="Adjuntar imagen"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <textarea
                data-tv-focusable="true"
                className="aichat-input tv-focus-ring"
                rows={1}
                value={draft}
                placeholder={pickLang(lang, { es: 'Escribe o pega una imagen…', ca: 'Escriu o enganxa una imatge…', en: 'Write or paste an image…' })}
                onChange={(e) => setDraft(e.target.value)}
                onPaste={(e) => {
                  const file = Array.from(e.clipboardData.files).find((item) => item.type.startsWith('image/'));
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
