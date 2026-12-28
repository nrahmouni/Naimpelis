import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ENV } from '../config/env.ts';

interface SignatureCacheEntry {
  sig: string;
  computedAt: number;
}

const DEV_CACHE_TTL_MS = 2_000;
const prodSignatureByRoot = new Map<string, string>();
const devSignatureByRoot = new Map<string, SignatureCacheEntry>();

function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production';
}

function computeTvBuildSignature(resolvedRoot: string, isProd: boolean): string {
  const hash = crypto.createHash('sha1');
  hash.update(String(ENV.appVersionName || '1.0.0'));

  const candidatePaths: string[] = [];
  const publicDir = path.resolve(resolvedRoot, 'public');
  const distDir = path.resolve(resolvedRoot, 'dist');
  const baseDir = fs.existsSync(path.join(publicDir, 'tv-receiver.html')) ? publicDir : distDir;

  const htmlFile = path.join(baseDir, 'tv-receiver.html');
  if (fs.existsSync(htmlFile)) {
    candidatePaths.push(htmlFile);
  }

  const tvDir = path.join(baseDir, 'tv');
  if (fs.existsSync(tvDir)) {
    try {
      const files = fs.readdirSync(tvDir).sort();
      for (const f of files) {
        candidatePaths.push(path.join(tvDir, f));
      }
    } catch {
      // ignore directory read error
    }
  }

  const vendorRacingBundle = path.join(baseDir, 'vendor', 'riffan-racing-3d.iife.js');
  if (fs.existsSync(vendorRacingBundle)) {
    candidatePaths.push(vendorRacingBundle);
  }

  const alwaysFingerprints = [
    path.join(baseDir, 'games', 'shared', 'arcade2d.css'),
    path.join(baseDir, 'games', 'snakeclassic', 'style.css'),
    path.join(baseDir, 'games', 'snakeclassic', 'index.html'),
    path.join(baseDir, 'games', 'riffan-racing', 'css', 'riffan.css'),
    path.resolve(resolvedRoot, 'dist', 'index.html'),
    path.resolve(resolvedRoot, 'dist', 'sw.js'),
    path.resolve(resolvedRoot, 'dist', 'manifest.webmanifest'),
    path.resolve(resolvedRoot, 'server', 'routes', 'proxies', 'dvbLiveHandler.ts'),
    path.resolve(resolvedRoot, 'server', 'routes', 'proxies', 'dvbCodecProbe.ts'),
    path.resolve(resolvedRoot, 'server', 'routes', 'proxies', 'dvbTranscoder.ts'),
    path.resolve(resolvedRoot, 'server', 'services', 'dvbLiveSessionStore.ts'),
    path.resolve(resolvedRoot, 'server', 'routes', 'proxies', 'hlsProxyHandler.ts'),
    path.resolve(resolvedRoot, 'server', 'routes', 'proxies', 'tsProxyHandler.ts'),
    path.resolve(resolvedRoot, 'server', 'services', 'prePlaybackVerifier.ts'),
  ];

  const devOnlyFingerprints = isProd
    ? []
    : [
        path.resolve(resolvedRoot, 'server', 'services', 'belix', 'belixProxyHelpers.ts'),
        path.resolve(resolvedRoot, 'server', 'data', 'tdtNationalAndPayChannels.ts'),
        path.resolve(resolvedRoot, 'server', 'routes', 'streamExtractHelpers', 'directCasesHandler.ts'),
        path.resolve(resolvedRoot, 'server', 'services', 'spainVpnGatewayService.ts'),
        path.resolve(resolvedRoot, 'server', 'services', 'urbanVpnService.ts'),
        path.resolve(resolvedRoot, 'src', 'App.tsx'),
        path.resolve(resolvedRoot, 'src', 'main.tsx'),
      ];

  for (const extraFile of [...alwaysFingerprints, ...devOnlyFingerprints]) {
    if (fs.existsSync(extraFile)) {
      candidatePaths.push(extraFile);
    }
  }

  for (const fp of candidatePaths) {
    try {
      const st = fs.statSync(fp);
      if (!st.isFile()) continue;
      // Identical contents must yield the same signature across containers
      // and restarts, regardless of COPY/extraction timestamps.
      hash.update(`|${path.relative(resolvedRoot, fp).split(path.sep).join('/')}:\0`);
      hash.update(fs.readFileSync(fp));
    } catch {
      // ignore stat failure
    }
  }

  return hash.digest('hex').slice(0, 12);
}

/**
 * Computes a short, deterministic fingerprint from the TV receiver HTML/assets
 * and app release version so Samsung Tizen & Smart TV browsers automatically
 * bust caches whenever any TV asset or server release changes.
 *
 * In production (`NODE_ENV === 'production'`), assets are immutable per container
 * deploy so the signature is computed once and memoized in memory without
 * repeating `fs.statSync` / `fs.readdirSync` on incoming requests.
 */
export function getTvBuildSignature(rootDir: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const isProd = isProductionRuntime();

  if (isProd) {
    const memoized = prodSignatureByRoot.get(resolvedRoot);
    if (memoized) {
      return memoized;
    }
    const sig = computeTvBuildSignature(resolvedRoot, true);
    prodSignatureByRoot.set(resolvedRoot, sig);
    return sig;
  }

  const now = Date.now();
  const cached = devSignatureByRoot.get(resolvedRoot);
  if (cached && now - cached.computedAt < DEV_CACHE_TTL_MS) {
    return cached.sig;
  }

  const sig = computeTvBuildSignature(resolvedRoot, false);
  devSignatureByRoot.set(resolvedRoot, { sig, computedAt: now });
  return sig;
}

export function resetTvBuildSignatureCache(): void {
  prodSignatureByRoot.clear();
  devSignatureByRoot.clear();
}
