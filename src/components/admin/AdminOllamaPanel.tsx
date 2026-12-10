import React, { useState } from 'react';
import { Bot, RefreshCw, Send } from 'lucide-react';
import type { OllamaStatusData } from './adminConsoleTypes';
import { StatusLabel, formatTimeShort } from './AdminChartsAndMetrics';

interface AdminOllamaPanelProps {
  adminToken: string;
  ollama?: OllamaStatusData;
  onActionFeedback: (message: string) => void;
  onRefreshOverview: () => void;
}

type OllamaTestMode = 'normalize' | 'chat' | 'summary' | 'capabilities';

interface OllamaTestResult {
  mode: OllamaTestMode;
  model: string;
  reply: string;
  durationMs: number;
  fallbackUsed: boolean;
}

const DEFAULT_PROMPT_BY_MODE: Record<OllamaTestMode, string> = {
  normalize: 'dame canales de deportes en directo o la serie nocturno',
  chat: '¿Qué puedes hacer en RiffanTV para películas, series y fútbol en directo?',
  summary: 'Resume qué opciones de cine de ciencia ficción y partidos en directo conviene destacar hoy',
  capabilities: 'Resume tus capacidades activas en RiffanTV, qué usa fallback determinista y qué rutas calientes excluyes.',
};

export const AdminOllamaPanel: React.FC<AdminOllamaPanelProps> = ({
  adminToken,
  ollama,
  onActionFeedback,
  onRefreshOverview,
}) => {
  const [statusOverride, setStatusOverride] = useState<OllamaStatusData | null>(null);
  const [checkingHealth, setCheckingHealth] = useState<boolean>(false);
  const [testPrompt, setTestPrompt] = useState<string>(DEFAULT_PROMPT_BY_MODE.normalize);
  const [testMode, setTestMode] = useState<OllamaTestMode>('normalize');
  const [runningTest, setRunningTest] = useState<boolean>(false);
  const [lastResult, setLastResult] = useState<OllamaTestResult | null>(null);

  const current = statusOverride || ollama;

  const handleSelectMode = (nextMode: OllamaTestMode) => {
    setTestMode(nextMode);
    if (!testPrompt.trim() || Object.values(DEFAULT_PROMPT_BY_MODE).includes(testPrompt.trim())) {
      setTestPrompt(DEFAULT_PROMPT_BY_MODE[nextMode]);
    }
  };

  const handleCheckHealth = async () => {
    if (!adminToken || checkingHealth) return;
    setCheckingHealth(true);
    try {
      const res = await fetch('/api/admin/ollama/status?force=1', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { ok?: boolean; status?: OllamaStatusData; error?: string };
      if (res.ok && data.ok && data.status) {
        setStatusOverride(data.status);
        onActionFeedback(
          data.status.healthy
            ? `Ollama conectado (${data.status.lastHealthLatencyMs ?? 0} ms)`
            : `Ollama sin respuesta: ${data.status.lastError || 'comprueba el contenedor'}`
        );
        onRefreshOverview();
      } else {
        onActionFeedback(data.error || 'No se pudo comprobar Ollama.');
      }
    } catch {
      onActionFeedback('Error de red al comprobar Ollama.');
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = testPrompt.trim();
    if (!adminToken || runningTest || (testMode !== 'capabilities' && !trimmed)) return;
    setRunningTest(true);
    try {
      const res = await fetch('/api/admin/ollama/test', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prompt: trimmed, mode: testMode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        mode?: OllamaTestMode;
        model?: string;
        reply?: string;
        durationMs?: number;
        fallbackUsed?: boolean;
        status?: OllamaStatusData;
      };
      if (!res.ok || !data.ok) {
        onActionFeedback(data.error || 'Error ejecutando prueba de Ollama.');
        return;
      }
      if (data.status) {
        setStatusOverride(data.status);
      }
      setLastResult({
        mode: data.mode || testMode,
        model: data.model || current?.model || 'qwen2.5:1.5b',
        reply: data.reply || '',
        durationMs: typeof data.durationMs === 'number' ? data.durationMs : 0,
        fallbackUsed: Boolean(data.fallbackUsed),
      });
      onRefreshOverview();
    } catch {
      onActionFeedback('Error de red al probar qwen2.5:1.5b.');
    } finally {
      setRunningTest(false);
    }
  };

  const healthState: 'up' | 'warn' | 'error' = !current?.configured
    ? 'warn'
    : current.healthy && current.modelAvailable
      ? 'up'
      : current.healthy
        ? 'warn'
        : 'error';

  const healthText = !current?.configured
    ? 'No configurado'
    : current.healthy && current.modelAvailable
      ? `Operativo (${current.lastHealthLatencyMs ?? 0} ms)`
      : current.healthy
        ? 'Modelo ausente'
        : 'Sin conexión';

  const capabilities = current?.capabilities || [];
  const fallbackResponsibilities = current?.fallbackResponsibilities || [];

  return (
    <div className="space-y-4">
      <div className="border border-white/10 rounded-lg bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-violet-400" />
              <span>Motor IA Local Ollama ({current?.model || 'qwen2.5:1.5b'})</span>
              <StatusLabel state={healthState} text={healthText} />
            </div>
            <div className="text-xs text-zinc-400 mt-0.5 font-mono">
              Endpoint: {current?.baseUrl || 'No configurado'} · Timeout {current?.timeoutMs ?? 13000} ms · Keep-Alive {String(current?.keepAlive ?? -1)} · Contexto {current?.numCtx ?? 2048} tokens
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCheckHealth()}
            disabled={checkingHealth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-xs font-medium text-zinc-200 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            {checkingHealth ? 'Comprobando...' : 'Refrescar estado'}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs tabular-nums">
          <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
            <div className="text-zinc-400 text-[11px]">Llamadas / OK</div>
            <div className="font-mono font-semibold text-white mt-0.5">
              {current?.totalCalls ?? 0} / {current?.successCalls ?? 0}
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
            <div className="text-zinc-400 text-[11px]">Fallbacks</div>
            <div className="font-mono font-semibold text-amber-300 mt-0.5">
              {current?.fallbackCalls ?? 0}
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
            <div className="text-zinc-400 text-[11px]">Timeouts / Err</div>
            <div className="font-mono font-semibold text-rose-300 mt-0.5">
              {current?.timeoutCalls ?? 0} / {current?.errorCalls ?? 0}
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
            <div className="text-zinc-400 text-[11px]">Latencia Última / Media</div>
            <div className="font-mono font-semibold text-white mt-0.5">
              {current?.lastLatencyMs ?? 0} / {current?.avgLatencyMs ?? 0} ms
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
            <div className="text-zinc-400 text-[11px]">Concurrencia / Cola</div>
            <div className="font-mono font-semibold text-zinc-200 mt-0.5">
              {current?.activeRequests ?? 0}/{current?.maxConcurrent ?? 1} · Q:{current?.queuedRequests ?? 0}/{current?.maxQueue ?? 3}
            </div>
          </div>
          <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
            <div className="text-zinc-400 text-[11px]">Último Check</div>
            <div className="font-mono font-semibold text-zinc-200 mt-0.5">
              {current?.lastHealthCheckAt ? formatTimeShort(current.lastHealthCheckAt) : '—'}
            </div>
          </div>
        </div>

        {current?.lastError && (
          <div className="px-3 py-2 rounded-md border border-amber-500/25 bg-amber-500/10 text-xs text-amber-200 font-mono">
            Último aviso Ollama: {current.lastError}
          </div>
        )}

        {/* Capabilities Matrix: qwen2.5:1.5b vs Deterministic Fallbacks vs Excluded Hot Paths */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          <div className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2">
            <div className="font-semibold text-zinc-200">
              Capacidades activas ({current?.model || 'qwen2.5:1.5b'})
            </div>
            <ul className="space-y-2 text-zinc-400">
              {(capabilities.length > 0
                ? capabilities
                : (current?.activeIntegrations || []).map((item) => ({
                    id: item.feature,
                    feature: item.feature,
                    scope: 'catalog' as const,
                    endpoint: item.endpoint,
                    engine: 'qwen2.5:1.5b',
                    purpose: item.purpose,
                  }))
              ).map((cap) => (
                <li key={cap.id} className="border-b border-white/[0.05] pb-1.5 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-200 font-medium">{cap.feature}</span>
                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/25 shrink-0">
                      {cap.scope}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-violet-300 mt-0.5">{cap.endpoint}</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">{cap.purpose}</div>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2">
            <div className="font-semibold text-zinc-200">Fallback determinista (0 ms / respaldo)</div>
            <ul className="space-y-2 text-zinc-400">
              {fallbackResponsibilities.map((fb) => (
                <li key={fb.feature} className="border-b border-white/[0.05] pb-1.5 last:border-b-0 last:pb-0">
                  <div className="text-amber-200 font-medium">{fb.feature}</div>
                  <div className="font-mono text-[11px] text-amber-300/90 mt-0.5">{fb.fallbackEngine}</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">{fb.trigger}</div>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2">
            <div className="font-semibold text-zinc-200">Rutas calientes excluidas (aislamiento RAM/CPU)</div>
            <ul className="space-y-1.5 text-zinc-400">
              {(current?.excludedHotPaths || []).map((pathItem) => (
                <li key={pathItem} className="font-mono text-[11px] text-emerald-300/90 border-b border-white/[0.05] pb-1.5 last:border-b-0 last:pb-0">
                  {pathItem}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Live Test Console */}
        <form onSubmit={handleRunTest} className="pt-2 border-t border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white">Prueba en vivo hacia OLLAMA_BASE_URL</div>
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#090A0F] border border-white/10">
              <button
                type="button"
                onClick={() => handleSelectMode('normalize')}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                  testMode === 'normalize' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Normalizar JSON
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('summary')}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                  testMode === 'summary' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Resumen / Sugerencia
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('capabilities')}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                  testMode === 'capabilities' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Capacidades
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('chat')}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                  testMode === 'chat' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Chat Técnico
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={testPrompt}
              onChange={(e) => setTestPrompt(e.target.value)}
              maxLength={400}
              placeholder="Escribe una consulta o pregunta para qwen2.5:1.5b..."
              className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#090A0F] border border-white/15 text-white focus:outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              disabled={runningTest || (testMode !== 'capabilities' && !testPrompt.trim())}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium whitespace-nowrap disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {runningTest ? 'Consultando...' : 'Probar qwen2.5:1.5b'}
            </button>
          </div>

          {lastResult && (
            <div className="p-3 rounded-lg bg-[#090A0F] border border-white/10 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 tabular-nums">
                <span>
                  Modelo: <strong className="font-mono text-zinc-200">{lastResult.model}</strong> · Modo:{' '}
                  <strong className="font-mono text-zinc-200">{lastResult.mode}</strong>
                </span>
                <div className="flex items-center gap-3">
                  <span className={lastResult.fallbackUsed ? 'text-amber-300 font-medium' : 'text-emerald-300 font-medium'}>
                    {lastResult.fallbackUsed ? 'Fallback determinista usado' : 'Respuesta directa Ollama'}
                  </span>
                  <span className="font-mono text-white font-semibold">{lastResult.durationMs} ms</span>
                </div>
              </div>
              <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap break-words bg-black/40 p-2.5 rounded border border-white/[0.06] max-h-56 overflow-y-auto">
                {lastResult.reply}
              </pre>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
