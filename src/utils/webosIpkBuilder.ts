import {
  PUBLISHED_RIFFAN_ORIGIN,
  generateWebOsAppInfoJson,
  normalizeWebOsAppId,
  normalizeWebOsVersion,
  type WebOsTargetTier,
} from './webosConfigGenerator.ts';
import { encodeUtf8, packWebOsIpkBinary } from './debianIpkPacker.ts';
import { createCanvasTizenIconPng, hasPngSignature } from './tizenWgtBuilder.ts';

export type WebOsPackageMode = 'universal_launcher' | 'modern_bundle';

export interface BuildWebOsPackageOptions {
  appName?: string;
  appId?: string;
  version?: string;
  targetOrigin?: string;
  targetTier?: WebOsTargetTier;
  packageMode?: WebOsPackageMode;
  archiveFormat?: 'ipk' | 'zip';
  onProgress?: (label: string, pct: number) => void;
}

export interface BuildWebOsPackageResult {
  blob: Blob;
  bytes: Uint8Array;
  filename: string;
  appId: string;
  version: string;
  targetTier: WebOsTargetTier;
  fileCount: number;
  byteSize: number;
  usedFallbackCanvasIcon: boolean;
}

export function buildWebOsRuntimeShimScript(
  targetOrigin?: string,
  targetTier: WebOsTargetTier = 'universal'
): string {
  const safeOrigin = String(targetOrigin || PUBLISHED_RIFFAN_ORIGIN).replace(/\/+$/, '');
  return [
    '<script>',
    '(function(){',
    '  window.__RIFFAN_WEBOS_APP__ = true;',
    `  window.__RIFFAN_WEBOS_TIER__ = ${JSON.stringify(targetTier)};`,
    `  window.__RIFFAN_API_ORIGIN__ = ${JSON.stringify(safeOrigin)};`,
    '  if (window.location && window.location.protocol === "file:") {',
    '    if (typeof window.fetch === "function") {',
    '      var origFetch = window.fetch;',
    '      window.fetch = function(input, init) {',
    '        if (typeof input === "string" && input.charAt(0) === "/") {',
    `          input = ${JSON.stringify(safeOrigin)} + input;`,
    '        }',
    '        return origFetch.call(this, input, init);',
    '      };',
    '    }',
    '    if (typeof window.XMLHttpRequest === "function" && window.XMLHttpRequest.prototype) {',
    '      var origXhrOpen = window.XMLHttpRequest.prototype.open;',
    '      window.XMLHttpRequest.prototype.open = function(method, url) {',
    '        var nextUrl = (typeof url === "string" && url.charAt(0) === "/") ? (' +
      JSON.stringify(safeOrigin) +
      ' + url) : url;',
    '        var args = Array.prototype.slice.call(arguments);',
    '        args[1] = nextUrl;',
    '        return origXhrOpen.apply(this, args);',
    '      };',
    '    }',
    '  }',
    '})();',
    '</script>',
  ].join('\n');
}

export function rewriteHtmlForWebOsFileProtocol(
  html: string,
  targetOrigin?: string,
  targetTier: WebOsTargetTier = 'universal'
): string {
  let out = String(html || '');
  out = out
    .replace(/(href|src)=(["'])\/assets\//gi, '$1=$2./assets/')
    .replace(/(href|src)=(["'])\/tv\//gi, '$1=$2./tv/')
    .replace(/(href|src)=(["'])\/vendor\//gi, '$1=$2./vendor/')
    .replace(
      /(href|src)=(["'])\/(favicon[^"']*|apple-touch-icon\.png|icon\.svg|pwa-[^"']*|music-[^"']*|logo-[^"']*|manifest\.webmanifest)(["'])/gi,
      '$1=$2./$3$4'
    )
    .replace(/<script[^>]*src=["']\.?\/registerSW\.js["'][^>]*><\/script>/gi, '');

  const shim = buildWebOsRuntimeShimScript(targetOrigin, targetTier);
  if (out.includes('<head>')) {
    out = out.replace('<head>', `<head>\n${shim}`);
  } else if (out.includes('</head>')) {
    out = out.replace('</head>', `${shim}\n</head>`);
  } else {
    out = `${shim}\n${out}`;
  }
  return out;
}

export function buildUniversalWebOsLauncherAssets(
  appName: string,
  targetOrigin?: string,
  targetTier: WebOsTargetTier = 'universal'
): { indexHtml: string; appCss: string; mainJs: string; webOsStubJs: string } {
  const safeOrigin = String(targetOrigin || PUBLISHED_RIFFAN_ORIGIN).replace(/\/+$/, '');
  const tvReceiverUrl = `${safeOrigin}/tvlg`;
  const fullAppUrl = `${safeOrigin}/?webos=1&tv=1&tier=${encodeURIComponent(targetTier)}`;
  const healthUrl = `${safeOrigin}/api/health`;
  const escapedName = appName.replace(/[<>&"]/g, '');

  const appCss = [
    'html, body {',
    '  margin: 0;',
    '  padding: 0;',
    '  width: 100%;',
    '  height: 100%;',
    '  background-color: #000000;',
    '  color: #ffffff;',
    '  font-family: Arial, Helvetica, sans-serif;',
    '  overflow: hidden;',
    '}',
    '.wrap {',
    '  display: -webkit-box;',
    '  display: -webkit-flex;',
    '  display: flex;',
    '  -webkit-box-orient: vertical;',
    '  -webkit-flex-direction: column;',
    '  flex-direction: column;',
    '  -webkit-box-align: center;',
    '  -webkit-align-items: center;',
    '  align-items: center;',
    '  -webkit-box-pack: center;',
    '  -webkit-justify-content: center;',
    '  justify-content: center;',
    '  width: 100%;',
    '  height: 100%;',
    '  text-align: center;',
    '  padding: 48px;',
    '  box-sizing: border-box;',
    '  background: -webkit-radial-gradient(50% 35%, circle, rgba(124, 58, 237, 0.24) 0%, #000000 68%);',
    '  background: radial-gradient(circle at 50% 35%, rgba(124, 58, 237, 0.24) 0%, #000000 68%);',
    '}',
    '.mark {',
    '  width: 108px;',
    '  height: 108px;',
    '  line-height: 108px;',
    '  border-radius: 26px;',
    '  background-color: #7C3AED;',
    '  color: #ffffff;',
    '  font-size: 54px;',
    '  font-weight: 900;',
    '  margin-bottom: 24px;',
    '  box-shadow: 0 20px 60px rgba(124, 58, 237, 0.5);',
    '}',
    'h1 {',
    '  font-size: 42px;',
    '  margin: 0 0 12px 0;',
    '  color: #ffffff;',
    '}',
    '.sub {',
    '  font-size: 18px;',
    '  color: #a1a1aa;',
    '  margin: 0 0 10px 0;',
    '}',
    '#status-msg {',
    '  font-size: 22px;',
    '  color: #c4b5fd;',
    '  margin: 0 0 28px 0;',
    '  max-width: 780px;',
    '}',
    '.actions {',
    '  text-align: center;',
    '}',
    'button {',
    '  min-width: 260px;',
    '  height: 62px;',
    '  margin: 0 10px;',
    '  padding: 0 28px;',
    '  font-size: 20px;',
    '  font-weight: 700;',
    '  border-radius: 14px;',
    '  border: 2px solid rgba(255, 255, 255, 0.25);',
    '  background-color: #14141c;',
    '  color: #ffffff;',
    '  cursor: pointer;',
    '}',
    'button.primary {',
    '  background-color: #7C3AED;',
    '  border-color: #A78BFA;',
    '}',
    'button:focus, button:hover {',
    '  outline: 3px solid #ffffff;',
    '  background-color: #8B5CF6;',
    '}',
  ].join('\n');

  const webOsStubJs = [
    '(function(){',
    '  if (typeof window.webOS === "undefined") {',
    '    window.webOS = {',
    '      platformBack: function () {',
    '        try {',
    '          if (window.PalmSystem && window.PalmSystem.platformBack) {',
    '            window.PalmSystem.platformBack();',
    '          } else {',
    '            window.close();',
    '          }',
    '        } catch (e) {}',
    '      }',
    '    };',
    '  }',
    '})();',
  ].join('\n');

  const mainJs = [
    'window.onload = function () {',
    `  var baseOrigin = ${JSON.stringify(safeOrigin)};`,
    `  var targetTvUrl = ${JSON.stringify(tvReceiverUrl)};`,
    `  var targetAppUrl = ${JSON.stringify(fullAppUrl)};`,
    '  var manifestUrl = baseOrigin + "/api/tv/bootstrap-manifest";',
    `  var healthUrl = ${JSON.stringify(healthUrl)};`,
    '  var cacheKey = "riffan_tv_bootstrap_webos_v1";',
    '  try {',
    '    var cachedRaw = window.localStorage && window.localStorage.getItem(cacheKey);',
    '    if (cachedRaw) {',
    '      var cachedCfg = JSON.parse(cachedRaw);',
    '      if (cachedCfg && cachedCfg.publishedOrigin && cachedCfg.webosReceiverPath) {',
    '        var cleanOrigin = String(cachedCfg.publishedOrigin).replace(/\\/+$/, "");',
    '        targetTvUrl = cleanOrigin + cachedCfg.webosReceiverPath;',
    '        targetAppUrl = cleanOrigin + (cachedCfg.unifiedAppPath || "/?webos=1&tv=1");',
    '      }',
    '    }',
    '  } catch (e) {}',
    '  var statusEl = document.getElementById("status-msg");',
    '  var btnTv = document.getElementById("btn-tv");',
    '  var btnApp = document.getElementById("btn-app");',
    '  var attempts = 0;',
    '  var maxAttempts = 4;',
    '  var launched = false;',
    '',
    '  function launchDestination(baseUrl) {',
    '    if (launched) return;',
    '    launched = true;',
    '    var sep = baseUrl.indexOf("?") === -1 ? "?_t=" : "&_t=";',
    '    window.location.replace(baseUrl + sep + (new Date()).getTime());',
    '  }',
    '',
    '  function exitLgWebOs() {',
    '    try {',
    '      if (window.webOS && typeof window.webOS.platformBack === "function") {',
    '        window.webOS.platformBack();',
    '        return;',
    '      }',
    '      if (window.PalmSystem && typeof window.PalmSystem.platformBack === "function") {',
    '        window.PalmSystem.platformBack();',
    '      }',
    '    } catch (e) {}',
    '  }',
    '',
    '  if (btnTv) {',
    '    btnTv.onclick = function () { launchDestination(targetTvUrl); };',
    '    if (btnTv.focus) btnTv.focus();',
    '  }',
    '  if (btnApp) {',
    '    btnApp.onclick = function () { launchDestination(targetAppUrl); };',
    '  }',
    '',
    '  document.addEventListener("keydown", function (e) {',
    '    var code = e.keyCode || e.which;',
    '    if (code === 13 || code === 23) {',
    '      if (document.activeElement === btnApp) launchDestination(targetAppUrl);',
    '      else launchDestination(targetTvUrl);',
    '    } else if (code === 37 || code === 39) {',
    '      if (document.activeElement === btnTv && btnApp && btnApp.focus) btnApp.focus();',
    '      else if (btnTv && btnTv.focus) btnTv.focus();',
    '    } else if (code === 461 || code === 27) {',
    '      if (e.preventDefault) e.preventDefault();',
    '      exitLgWebOs();',
    '    }',
    '  });',
    '',
    '  function probeServer() {',
    '    if (launched) return;',
    '    attempts += 1;',
    '    if (statusEl) {',
    '      statusEl.textContent = attempts === 1 ? "Conectando LG webOS con RiffanTV..." : "Reconectando Wi-Fi LG TV (" + attempts + "/" + maxAttempts + ")...";',
    '    }',
    '    var probeUrl = attempts === 1 ? manifestUrl : healthUrl;',
    '    try {',
    '      var xhr = new XMLHttpRequest();',
    '      xhr.open("GET", probeUrl + "?_=" + (new Date()).getTime(), true);',
    '      xhr.timeout = 5500;',
    '      xhr.onreadystatechange = function () {',
    '        if (xhr.readyState !== 4 || launched) return;',
    '        if (xhr.status >= 200 && xhr.status < 400) {',
    '          try {',
    '            if (xhr.responseText && xhr.responseText.indexOf("publishedOrigin") !== -1) {',
    '              var cfg = JSON.parse(xhr.responseText);',
    '              if (cfg && cfg.publishedOrigin && cfg.webosReceiverPath) {',
    '                var cleanOrigin = String(cfg.publishedOrigin).replace(/\\/+$/, "");',
    '                targetTvUrl = cleanOrigin + cfg.webosReceiverPath;',
    '                targetAppUrl = cleanOrigin + (cfg.unifiedAppPath || "/?webos=1&tv=1");',
    '                if (window.localStorage) window.localStorage.setItem(cacheKey, JSON.stringify(cfg));',
    '              }',
    '            }',
    '          } catch (parseErr) {}',
    '          if (statusEl) statusEl.textContent = "Conectado. Abriendo RiffanTV LG webOS...";',
    '          setTimeout(function () { launchDestination(targetTvUrl); }, 180);',
    '        } else if (attempts < maxAttempts) {',
    '          setTimeout(probeServer, 1200);',
    '        } else {',
    '          if (statusEl) statusEl.textContent = "Pulsa OK en el Magic Remote para abrir RiffanTV.";',
    '        }',
    '      };',
    '      xhr.onerror = function () {',
    '        if (attempts < maxAttempts) setTimeout(probeServer, 1200);',
    '        else if (statusEl) statusEl.textContent = "Sin red en tu LG TV. Revisa el Wi-Fi y pulsa OK.";',
    '      };',
    '      xhr.ontimeout = function () {',
    '        if (attempts < maxAttempts) setTimeout(probeServer, 1100);',
    '        else launchDestination(targetTvUrl);',
    '      };',
    '      xhr.send();',
    '    } catch (err) {',
    '      launchDestination(targetTvUrl);',
    '    }',
    '  }',
    '',
    '  probeServer();',
    '};',
  ].join('\n');

  const indexHtml = [
    '<!DOCTYPE html>',
    '<html lang="es">',
    '<head>',
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `  <title>${escapedName} — LG webOS Smart TV</title>`,
    '  <link rel="stylesheet" href="app.css" />',
    '  <script src="webOSTV.js"></script>',
    '  <script src="main.js"></script>',
    '</head>',
    '<body bgcolor="#000000" text="#FFFFFF">',
    '  <div class="wrap">',
    '    <div class="mark">R</div>',
    `    <h1>${escapedName}</h1>`,
    '    <p class="sub">LG webOS Smart TV · Compatible webOS 3.0 – 24+</p>',
    '    <p id="status-msg">Iniciando receptor LG TV...</p>',
    '    <div class="actions">',
    '      <button id="btn-tv" class="primary" tabindex="0">Abrir RiffanTV Smart TV</button>',
    '      <button id="btn-app" tabindex="0">App Web Completa</button>',
    '    </div>',
    '  </div>',
    '</body>',
    '</html>',
  ].join('\n');

  return { indexHtml, appCss, mainJs, webOsStubJs };
}

async function resolveWebOsIconBytes(
  appName: string
): Promise<{ bytes: Uint8Array; usedFallbackCanvas: boolean }> {
  if (typeof fetch === 'function' && typeof window !== 'undefined') {
    for (const candidate of ['/pwa-192x192.png', '/pwa-512x512.png']) {
      try {
        const res = await fetch(candidate, { cache: 'force-cache' });
        if (res.ok) {
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (hasPngSignature(bytes)) {
            return { bytes, usedFallbackCanvas: false };
          }
        }
      } catch {
        // Fallback below
      }
    }
  }
  const canvasBytes = await createCanvasTizenIconPng(appName);
  return { bytes: canvasBytes, usedFallbackCanvas: true };
}

export async function buildWebOsPackageArchive(
  options: BuildWebOsPackageOptions = {}
): Promise<BuildWebOsPackageResult> {
  const appId = normalizeWebOsAppId(options.appId);
  const version = normalizeWebOsVersion(options.version);
  const appName = (options.appName || 'RiffanTV').trim().slice(0, 48) || 'RiffanTV';
  const targetTier: WebOsTargetTier = options.targetTier || 'universal';
  const targetOrigin = (options.targetOrigin || PUBLISHED_RIFFAN_ORIGIN).replace(/\/+$/, '');
  const archiveFormat = options.archiveFormat || 'ipk';
  const onProgress = options.onProgress;

  onProgress?.('Generando appinfo.json de LG webOS...', 12);
  const appInfoJson = generateWebOsAppInfoJson({
    appId,
    version,
    appName,
    targetTier,
  });

  onProgress?.('Preparando iconos PNG (80x80 y 130x130)...', 26);
  const { bytes: iconBytes, usedFallbackCanvas } = await resolveWebOsIconBytes(appName);

  const files: Array<{ relPath: string; bytes: Uint8Array }> = [
    { relPath: 'appinfo.json', bytes: encodeUtf8(appInfoJson) },
    { relPath: 'icon.png', bytes: iconBytes },
    { relPath: 'largeIcon.png', bytes: iconBytes },
  ];

  onProgress?.('Generando lanzador universal LG webOS...', 58);
  const assets = buildUniversalWebOsLauncherAssets(appName, targetOrigin, targetTier);
  files.push(
    { relPath: 'index.html', bytes: encodeUtf8(assets.indexHtml) },
    { relPath: 'app.css', bytes: encodeUtf8(assets.appCss) },
    { relPath: 'main.js', bytes: encodeUtf8(assets.mainJs) },
    { relPath: 'webOSTV.js', bytes: encodeUtf8(assets.webOsStubJs) }
  );

  let bytes: Uint8Array;
  let mime: string;
  let filename: string;

  if (archiveFormat === 'zip') {
    onProgress?.('Empaquetando proyecto Ares CLI (.zip)...', 82);
    const JSZipMod = await import('jszip');
    const JSZipCtor = JSZipMod.default;
    const zip = new JSZipCtor();
    for (const f of files) {
      zip.file(f.relPath, f.bytes);
    }
    const rawZip = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    bytes = new Uint8Array(rawZip);
    mime = 'application/zip';
    filename = `${appId}_${version}_webos.zip`;
  } else {
    onProgress?.('Construyendo paquete binario LG webOS (.ipk)...', 82);
    bytes = await packWebOsIpkBinary({
      appId,
      version,
      appName,
      files,
    });
    mime = 'application/octet-stream';
    filename = `${appId}_${version}_all.ipk`;
  }

  onProgress?.('Paquete LG webOS listo', 100);
  const blobBytes = new Uint8Array(bytes.byteLength);
  blobBytes.set(bytes);
  const blob = new Blob([blobBytes], { type: mime });
  return {
    blob,
    bytes,
    filename,
    appId,
    version,
    targetTier,
    fileCount: files.length,
    byteSize: bytes.byteLength,
    usedFallbackCanvasIcon: usedFallbackCanvas,
  };
}

export function triggerWebOsDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}
