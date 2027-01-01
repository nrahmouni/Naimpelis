import type { SpanishTdtChannelDef } from './tdtTypes.ts';

/**
 * #1 (auditoría 100 puntos): IP muerta del headend TDT.
 *
 * El origen TCP `90.163.85.113:8093` producía `Connection timed out` en laSexta,
 * Neox, Nova, Mega, Atreseries, Teledeporte y canales Mediaset. Se erradica de
 * todas las listas de canales en carga de módulo (esta fábrica de filtrado) y
 * `curlAndH2Client.ts` mantiene el bloqueo en runtime como segunda barrera.
 *
 * La IP aparece en las `sourceUrl` tanto en forma cruda
 * (`http://90.163.85.113:8093/...`) como envuelta en el proxy HLS con el IP
 * literal y solo `:`/`/` codificados
 * (`/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2F...`), por lo que
 * basta con buscar el marcador literal de la IP.
 */
export const DEAD_TDT_HEADEND_MARKER = '90.163.85.113';

export function isDeadHeadendUrl(url: unknown): boolean {
  const s = String(url ?? '');
  if (!s) return false;
  return s.includes(DEAD_TDT_HEADEND_MARKER);
}

/**
 * Elimina de cada canal las señales que apuntan al headend muerto.
 * - Si a un canal le queda al menos una señal sana, se conserva con las sanas.
 * - Si se queda sin ninguna (#6), el canal no se lista en lugar de dejar al
 *   reproductor colgado 30 segundos en buffering contra una IP muerta.
 * Devuelve la misma referencia si no había nada que erradicar (sin allocations).
 */
export function stripDeadHeadendSignals(
  channels: SpanishTdtChannelDef[]
): SpanishTdtChannelDef[] {
  let mutated = false;
  const out: SpanishTdtChannelDef[] = [];
  for (const ch of channels) {
    const list = Array.isArray(ch.channels) ? ch.channels : [];
    const kept = list.filter((sig) => !isDeadHeadendUrl(sig?.sourceUrl));
    if (kept.length === list.length) {
      out.push(ch);
      continue;
    }
    mutated = true;
    if (kept.length === 0) continue;
    out.push({ ...ch, channels: kept });
  }
  return mutated ? out : channels;
}