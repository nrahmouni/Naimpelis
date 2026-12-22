import type { Express } from 'express';
import { parseRbtvInventory } from '../services/rbtv/rbtvParser.ts';
import { getCuratedRbtvChannels } from '../services/rbtv/rbtvLiveCurator.ts';
import {
  fetchRbtvLiveCatalog,
  fetchRbtvMatchStreams,
  normalizeRbtvLang,
  normalizeRbtvSportType,
  resolveSingleRbtvStream,
} from '../services/rbtv/rbtvLiveFeedService.ts';
import {
  decodeRbtvInput,
  getRbtvLiveOverview,
  normalizeDohProviderId,
  probeRbtvUrl,
  resolveDomainViaDoh,
} from '../services/rbtvService.ts';

function parseBoundedPositiveInt(raw: unknown, max = 999_999_999): number | null {
  const str = String(raw ?? '').trim();
  if (!/^\d{1,10}$/.test(str)) return null;
  const num = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(num) || num <= 0 || num > max) return null;
  return num;
}

export function registerRbtvRoutes(app: Express): void {
  // Real live multi-sport matches & sport counts from RBTV+ / FCTV33 Protobuf API
  app.get('/api/rbtv/live-matches', async (req, res) => {
    try {
      const sportType = normalizeRbtvSportType(req.query.sportType ?? '0');
      const { langKey } = normalizeRbtvLang(req.query.lang ?? 'es');
      const forceRefresh = String(req.query.refresh || '') === '1';
      const catalog = await fetchRbtvLiveCatalog(sportType, langKey, forceRefresh);
      res.setHeader('Cache-Control', 'public, max-age=15');
      res.json({ success: true, ...catalog });
    } catch {
      res.status(502).json({
        success: false,
        error: 'No se pudo obtener la cartelera en directo de RBTV+.',
      });
    }
  });

  // Resolve available channels & signed HLS URLs for a specific RBTV+ match
  app.get('/api/rbtv/match-streams', async (req, res) => {
    const matchId = parseBoundedPositiveInt(req.query.matchId);
    if (!matchId) {
      return res.status(400).json({ success: false, error: 'matchId inválido.' });
    }
    const sportType = normalizeRbtvSportType(req.query.sportType ?? '1');
    const { langKey } = normalizeRbtvLang(req.query.lang ?? 'es');
    const rawRel = String(req.query.path || '').trim();
    const safeRelativePath = /^\/[a-z0-9/_-]+\.html$/i.test(rawRel) ? rawRel : '';
    const requiredStreamId = parseBoundedPositiveInt(req.query.streamId) ?? undefined;

    try {
      const result = await fetchRbtvMatchStreams({
        matchId,
        sportType,
        lang: langKey,
        relativePath: safeRelativePath,
        requiredStreamId,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, ...result });
    } catch {
      res.status(502).json({
        success: false,
        error: 'No se pudieron resolver las señales de este partido.',
      });
    }
  });

  // Refresh a single signed stream URL on demand
  app.get('/api/rbtv/resolve-stream', async (req, res) => {
    const matchId = parseBoundedPositiveInt(req.query.matchId);
    const streamId = parseBoundedPositiveInt(req.query.streamId);
    const siteType = parseBoundedPositiveInt(req.query.siteType, 99_999) ?? 2001;
    const sportType = normalizeRbtvSportType(req.query.sportType ?? '1');

    if (!matchId || !streamId) {
      return res.status(400).json({ success: false, error: 'matchId y streamId son obligatorios.' });
    }

    try {
      const decoded = await resolveSingleRbtvStream({
        matchId,
        sportType,
        streamId,
        siteType,
      });
      if (!decoded?.signedPrimaryUrl) {
        return res.status(404).json({
          success: false,
          error: 'Señal no disponible en este momento.',
        });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, stream: decoded });
    } catch {
      res.status(502).json({
        success: false,
        error: 'Error al resolver la señal de vídeo.',
      });
    }
  });

  // Curated stable RBTV+ direct native sports channels
  app.get('/api/rbtv/channels', (_req, res) => {
    const channels = getCuratedRbtvChannels();
    res.json({ success: true, total: channels.length, channels });
  });

  // Full parsed inventory from public/assets/aistudio/rutas_RBTV_c34416da.txt
  app.get('/api/rbtv/inventory', (req, res) => {
    const category = String(req.query.category || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();
    const inv = parseRbtvInventory();

    let filteredHosts = inv.hosts;
    if (category && category !== 'all') {
      filteredHosts = filteredHosts.filter((h) => h.category === category);
    }
    if (q) {
      filteredHosts = filteredHosts.filter(
        (h) =>
          h.host.toLowerCase().includes(q) ||
          h.role.toLowerCase().includes(q) ||
          h.urls.some((u) => u.toLowerCase().includes(q)) ||
          h.urlItems.some((u) => u.references.some((r) => r.toLowerCase().includes(q)))
      );
    }

    res.json({
      success: true,
      sourceFile: inv.sourceFile,
      archiveName: inv.archiveName,
      declaredSummary: inv.declaredSummary,
      actualCounts: inv.actualCounts,
      categoryCounts: inv.categoryCounts,
      hosts: filteredHosts,
      pathsByHost: inv.pathsByHost,
      mediaFormats: inv.mediaFormats,
      primaryDomains: inv.primaryDomains,
      architectureNodes: inv.architectureNodes,
    });
  });

  // Live RBTV+ core cluster status + RiffanTV curated direct sports & 24/7 channels
  app.get('/api/rbtv/live-overview', async (_req, res) => {
    try {
      const overview = await getRbtvLiveOverview();
      res.json({ success: true, ...overview });
    } catch {
      res.status(424).json({
        success: false,
        error: 'No se pudo consultar el estado en vivo de RBTV+.',
      });
    }
  });

  // Single SSRF-safe live HTTP probe for RBTV+ hosts
  app.get('/api/rbtv/probe', async (req, res) => {
    const host = String(req.query.host || '').trim();
    const url = String(req.query.url || '').trim();
    const probe = await probeRbtvUrl({ host, url });
    res.json({ success: true, probe });
  });

  // Batched SSRF-safe live probe (max 24 hosts per call)
  app.post('/api/rbtv/probe-batch', async (req, res) => {
    const raw = Array.isArray(req.body?.hosts) ? req.body.hosts : [];
    const hosts = raw
      .map((h: unknown) => String(h || '').trim())
      .filter(Boolean)
      .slice(0, 24);
    if (hosts.length === 0) {
      return res.status(400).json({ success: false, error: 'Lista de hosts vacía' });
    }
    const probes = await Promise.all(hosts.map((host: string) => probeRbtvUrl({ host })));
    res.json({ success: true, probes });
  });

  // Live DoH lookup (auto multi-resolver failover or specific provider) for allowed RBTV+ domains
  app.get('/api/rbtv/doh-resolve', async (req, res) => {
    const domain = String(req.query.domain || '').trim();
    const rawProvider = String(req.query.provider || 'auto').trim();
    if (!domain) {
      return res.status(400).json({ success: false, error: 'Dominio requerido' });
    }
    const resolution = await resolveDomainViaDoh(domain, normalizeDohProviderId(rawProvider));
    res.json({ success: true, resolution });
  });

  // Decode URL / Smali component / DoH / endpoint
  app.post('/api/rbtv/decode', async (req, res) => {
    const input = String(req.body?.input || '').trim();
    const fetchLiveSample = Boolean(req.body?.fetchLiveSample);
    const runDoh = Boolean(req.body?.runDoh);
    if (!input || input.length > 4096) {
      return res.status(400).json({
        success: false,
        error: 'Introduce una URL, dominio o referencia válida (máx. 4096 caracteres).',
      });
    }
    const decoded = await decodeRbtvInput(input, { fetchLiveSample, runDoh });
    res.json({ success: true, decoded });
  });
}
