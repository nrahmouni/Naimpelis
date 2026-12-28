import { createHash } from 'node:crypto';
import { findDuplicateCatalogGroups } from '../db/masterCatalogRepository.ts';
import { amdChat, amdDecide, hasAmdTokenLab } from './amdTokenLab.ts';
import { cineStudioFreeCascadeChat, hasAnyFreeCascadeProvider } from './cineStudioFallbackAi.ts';
import { loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import { observability } from './observabilityService.ts';

export async function summarizeAmdSourceFailures() {
  const events = (await Promise.all(['stream', 'hls-proxy', 'ffmpeg'].map(component =>
    observability.queryLogs({ component: component as 'stream' | 'hls-proxy' | 'ffmpeg', level: 'error', limit: 50 })
  ))).flat().filter(event => event.ts >= Date.now() - 3_600_000);
  const counts: Record<string, number> = {};
  for (const event of events) {
    const status = String(event.context?.statusCode ?? event.context?.status ?? '');
    const http = /^[45]\d{2}$/.test(status) ? status : event.message.match(/\bHTTP\s+([45]\d{2})\b/i)?.[1];
    const reason = http ? 'HTTP ' + http
      : /timeout|timed out/i.test(event.message) ? 'tiempo agotado'
      : /manifest|playlist/i.test(event.message) ? 'manifiesto'
      : /fragment|segment/i.test(event.message) ? 'segmento'
      : 'sin clasificar';
    const key = event.component + ' · ' + reason;
    counts[key] = (counts[key] || 0) + 1;
  }
  const metrics = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  if (!metrics.length) return { text: 'No hay errores de streaming registrados en la última hora.', sampleSize: 0 };
  const fingerprint = createHash('sha256').update(JSON.stringify(metrics)).digest('hex');
  const key = 'amd:source-summary:v1:' + fingerprint;
  const cached = await loadDistributedKey<{ text: string; sampleSize: number }>(key);
  if (cached) return cached;
  const messages = [
    { role: 'system' as const, content: 'Resume estos recuentos de errores de streaming en español. Distingue las observaciones de las posibles causas. Sugiere una comprobación concreta por el fallo principal. No inventes proveedores, incidencias ni porcentajes.' },
    { role: 'user' as const, content: JSON.stringify({ windowMinutes: 60, sampleLimitPerComponent: 50, metrics }) },
  ];
  let summaryText = '';
  if (hasAmdTokenLab()) {
    try {
      const result = await amdChat({ timeoutMs: 9_000, maxTokens: 480, messages });
      summaryText = result.text;
    } catch {
      // fall through to free cascade
    }
  }
  if (!summaryText && hasAnyFreeCascadeProvider()) {
    const result = await cineStudioFreeCascadeChat({ timeoutMs: 14_000, maxTokens: 480, messages });
    summaryText = result.text;
  }
  if (!summaryText) {
    const result = await amdChat({ timeoutMs: 9_000, maxTokens: 480, messages });
    summaryText = result.text;
  }
  const response = { text: summaryText, sampleSize: events.length };
  await saveDistributedKey(key, response, 900);
  return response;
}

export async function reviewAmdCatalogGroup(entityType: 'movie' | 'series', groupKey: string) {
  const group = (await findDuplicateCatalogGroups(50)).find(candidate =>
    candidate.entityType === entityType && candidate.groupKey === groupKey
  );
  if (!group || group.items.length < 2) return null;
  const items = group.items.slice(0, 8).map(({ id, title, year, tmdbId }) => ({ id, title, year, tmdbId }));
  const state = { entityType, reason: group.reason, items };
  const key = 'amd:catalog-review:v1:' + createHash('sha256').update(JSON.stringify(state)).digest('hex');
  const cached = await loadDistributedKey<{ verdict: string; confidence: number | null }>(key);
  if (cached) return cached;
  const criteria = ['Distintas obras', 'Revisión humana necesaria', 'Misma obra'];
  const answers = await amdDecide(state, {
    match: { type: 'score', criteria, instructions: 'Evalúa si todas las fichas representan la misma obra. Años distintos, remakes y traducciones ambiguas requieren revisión. Si falta evidencia, elige revisión humana.' },
  });
  const answer = answers.match;
  const scores = criteria.map((_, index) => answer?.probabilities?.[String(index)]);
  if (scores.some(value => typeof value !== 'number' || value < 0 || value > 1)) throw new Error('Respuesta AMD incompleta.');
  const index = scores.reduce<number>((best, score, i) => score! > scores[best]! ? i : best, 0);
  const confidence = answer.confidence;
  const result = {
    verdict: group.items.length > items.length ? criteria[1] : criteria[index],
    confidence: group.items.length === items.length && typeof confidence === 'number' && confidence >= 0 && confidence <= 1 ? confidence : null,
  };
  await saveDistributedKey(key, result, 86400);
  return result;
}
