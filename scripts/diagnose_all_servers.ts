import { DEFAULT_PROVIDERS, buildXtreamPlayerApiUrl } from '../src/config/defaultProviders.ts';
import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';

interface ServerAuditResult {
  providerId: string;
  name: string;
  baseUrl: string;
  accounts: Array<{
    user: string;
    authOk: boolean;
    status: string;
    expDate: string;
    activeCons: number;
    maxCons: number;
    httpCode: number;
    latencyMs: number;
    error?: string;
  }>;
  liveCatalogOk: boolean;
  sampleStreams: Array<{
    name: string;
    streamId: string;
    tsStatus: number;
    tsContentType: string;
    tsBytes: number;
    tsLatencyMs: number;
    redirectUrl?: string;
    error?: string;
  }>;
}

function fetchWithTimeout(urlStr: string, timeoutMs = 7000): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    try {
      const parsed = new URL(urlStr);
      const isHttps = parsed.protocol === 'https:';
      const client = isHttps ? https : http;
      const start = Date.now();

      const req = client.get(
        urlStr,
        {
          headers: {
            'User-Agent': 'IPTVSmartersPlayer',
            Accept: '*/*',
          },
          timeout: timeoutMs,
        },
        (res) => {
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          res.on('data', (chunk) => {
            if (totalBytes < 500_000) {
              chunks.push(chunk);
              totalBytes += chunk.length;
            } else {
              req.destroy();
            }
          });
          res.on('end', () => {
            resolve({
              statusCode: res.statusCode || 0,
              headers: res.headers,
              body: Buffer.concat(chunks),
            });
          });
          res.on('error', (err) => reject(err));
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Timeout after ${timeoutMs}ms`));
      });
      req.on('error', (err) => reject(err));
    } catch (e) {
      reject(e);
    }
  });
}

async function runAudit() {
  console.log('--- STARTING DEEP SERVER & STREAM DIAGNOSTIC ---');
  const results: ServerAuditResult[] = [];

  for (const provider of DEFAULT_PROVIDERS) {
    const audit: ServerAuditResult = {
      providerId: provider.id,
      name: provider.name,
      baseUrl: provider.baseUrl,
      accounts: [],
      liveCatalogOk: false,
      sampleStreams: [],
    };

    let workingAccount: any = null;

    for (const acc of provider.accounts) {
      const apiUrl = buildXtreamPlayerApiUrl(provider.baseUrl, acc);
      const start = Date.now();
      try {
        const resp = await fetchWithTimeout(apiUrl, 8000);
        const latency = Date.now() - start;
        let data: any = null;
        try {
          data = JSON.parse(resp.body.toString('utf8'));
        } catch {}

        const uInfo = data?.user_info;
        const authOk = Number(uInfo?.auth) === 1;
        const status = String(uInfo?.status || 'unknown');
        const expDate = uInfo?.exp_date ? new Date(Number(uInfo.exp_date) * 1000).toISOString().split('T')[0] : 'N/A';
        const activeCons = Number(uInfo?.active_cons || 0);
        const maxCons = Number(uInfo?.max_connections || 0);

        audit.accounts.push({
          user: acc.username,
          authOk,
          status,
          expDate,
          activeCons,
          maxCons,
          httpCode: resp.statusCode,
          latencyMs: latency,
        });

        if (authOk && !workingAccount) {
          workingAccount = acc;
        }
      } catch (err: any) {
        audit.accounts.push({
          user: acc.username,
          authOk: false,
          status: 'error',
          expDate: 'N/A',
          activeCons: 0,
          maxCons: 0,
          httpCode: 0,
          latencyMs: Date.now() - start,
          error: err.message,
        });
      }
    }

    if (workingAccount) {
      // Test fetching live streams
      const liveApiUrl = buildXtreamPlayerApiUrl(provider.baseUrl, workingAccount, 'get_live_streams');
      try {
        const liveResp = await fetchWithTimeout(liveApiUrl, 12000);
        let streams: any[] = [];
        try {
          streams = JSON.parse(liveResp.body.toString('utf8'));
        } catch {}

        if (Array.isArray(streams) && streams.length > 0) {
          audit.liveCatalogOk = true;
          // Pick up to 4 sample streams, prefer Spanish / sports
          const esStreams = streams.filter((s: any) => /es|esp|spain|laliga|movistar|dazn|antena|telecinco/i.test(s.name || ''));
          const picks = (esStreams.length > 0 ? esStreams : streams).slice(0, 4);

          for (const s of picks) {
            const streamId = String(s.stream_id);
            // Test TS stream endpoint
            const streamUrl = `${provider.baseUrl.replace(/\/+$/, '')}/live/${encodeURIComponent(workingAccount.username)}/${encodeURIComponent(workingAccount.password)}/${streamId}.ts`;
            const sStart = Date.now();
            try {
              const strResp = await fetchWithTimeout(streamUrl, 7000);
              audit.sampleStreams.push({
                name: s.name,
                streamId,
                tsStatus: strResp.statusCode,
                tsContentType: String(strResp.headers['content-type'] || ''),
                tsBytes: strResp.body.length,
                tsLatencyMs: Date.now() - sStart,
                redirectUrl: strResp.headers.location,
              });
            } catch (sErr: any) {
              audit.sampleStreams.push({
                name: s.name,
                streamId,
                tsStatus: 0,
                tsContentType: '',
                tsBytes: 0,
                tsLatencyMs: Date.now() - sStart,
                error: sErr.message,
              });
            }
          }
        }
      } catch (lErr: any) {
        audit.liveCatalogOk = false;
      }
    }

    results.push(audit);
  }

  console.log(JSON.stringify(results, null, 2));
}

runAudit().catch(console.error);
