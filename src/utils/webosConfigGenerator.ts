export type WebOsTargetTier = "universal" | "legacy" | "modern";

export interface WebOsAppInfoOptions {
  appId?: string;
  version?: string;
  appName?: string;
  vendor?: string;
  mainFile?: string;
  iconFile?: string;
  largeIconFile?: string;
  targetTier?: WebOsTargetTier;
}

export interface WebOsCompatibilityRow {
  era: string;
  webOsVersions: string;
  chromiumEngine: string;
  notes: string;
}

export const WEBOS_COMPATIBILITY_MATRIX: WebOsCompatibilityRow[] = [
  {
    era: "2016–2018",
    webOsVersions: "webOS 3.0 – 4.0",
    chromiumEngine: "Chromium 38 – 53 (ES5)",
    notes: "Universal ES5 XHR launcher con fallback HLS/MP4 y soporte Magic Remote."
  },
  {
    era: "2019–2021",
    webOsVersions: "webOS 4.5 – 6.0",
    chromiumEngine: "Chromium 68 – 79",
    notes: "Receptor Smart TV 10-foot (/tvlg) con aceleración hardware H.264/AAC."
  },
  {
    era: "2022–2026+",
    webOsVersions: "webOS 22 / 23 / 24+",
    chromiumEngine: "Chromium 87 – 108+",
    notes: "Soporte completo MiniView, Audio Guidance, AirCast 4K y control por voz."
  }
];

export var PUBLISHED_RIFFAN_ORIGIN = "https://tvriffan.ai.studio";
export function isEphemeralPreviewHost(hostname?: string | null): boolean {
  const host = String(hostname || "").trim().toLowerCase();
  if (!host) return true;
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host.startsWith("ais-dev-") || host.startsWith("ais-pre-") || host.endsWith(".run.app");
}
export function resolvePublishedRiffanOrigin(originCandidate?: string | null): string {
  const raw = String(originCandidate || "").trim().replace(/\/+$/, "");
  if (!raw) return PUBLISHED_RIFFAN_ORIGIN;
  try {
    const parsed = new URL(raw);
    if (isEphemeralPreviewHost(parsed.hostname)) {
      return PUBLISHED_RIFFAN_ORIGIN;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return PUBLISHED_RIFFAN_ORIGIN;
  }
}
export function normalizeWebOsAppId(raw?: string | null): string {
  const cleaned = String(raw || "").trim().toLowerCase().replace(/_/g, "-").replace(/[^a-z0-9.-]/g, "").replace(/\.{2,}/g, ".").replace(/^[.-]+|[.-]+$/g, "").slice(0, 64);
  if (!cleaned || cleaned.length < 3 || !cleaned.includes(".")) {
    if (!cleaned) return "com.riffantv.webos";
    const compact = cleaned.replace(/\./g, "").slice(0, 24) || "riffantv";
    return `com.${compact}.webos`;
  }
  return cleaned;
}
export function normalizeWebOsVersion(raw?: string | null): string {
  const match = String(raw || "").trim().match(/^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,4}))?/);
  if (!match) return "1.0.0";
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3] || 0)}`;
}
export function buildWebOsAppInfoObject(options: WebOsAppInfoOptions = {}) {
  const id = normalizeWebOsAppId(options.appId);
  const version = normalizeWebOsVersion(options.version);
  const title = (options.appName || "RiffanTV").trim().slice(0, 48) || "RiffanTV";
  const vendor = (options.vendor || "RiffanTV").trim().slice(0, 48) || "RiffanTV";
  const main = (options.mainFile || "index.html").trim() || "index.html";
  const icon = (options.iconFile || "icon.png").trim() || "icon.png";
  const largeIcon = (options.largeIconFile || "largeIcon.png").trim() || "largeIcon.png";
  const tier = options.targetTier || "universal";
  const manifest: Record<string, unknown> & {
    id: string;
    version: string;
    vendor: string;
    type: string;
    main: string;
    title: string;
    icon: string;
    largeIcon: string;
    bgColor: string;
    iconColor: string;
    splashBackground: string;
    transparent: boolean;
    disableBackHistoryAPI: boolean;
    handlesRelaunch: boolean;
    resolution: string;
    supportMouse: boolean;
    enableKeyboard: boolean;
    uiRevision: number;
    requiredPermissions: string[];
    allowVideoOnMiniView?: boolean;
    supportsAudioGuidance?: boolean;
  } = {
    id,
    version,
    vendor,
    type: "web",
    main,
    title,
    icon,
    largeIcon,
    bgColor: "#000000",
    iconColor: "#7C3AED",
    splashBackground: icon,
    transparent: false,
    disableBackHistoryAPI: true,
    handlesRelaunch: true,
    resolution: "1920x1080",
    supportMouse: true,
    enableKeyboard: true,
    uiRevision: 2,
    requiredPermissions: ["time.query", "activity.operation", "application.operation"]
  };
  if (tier === "modern") {
    manifest.allowVideoOnMiniView = true;
    manifest.supportsAudioGuidance = true;
  }
  return manifest;
}
export function generateWebOsAppInfoJson(options: WebOsAppInfoOptions = {}): string {
  return `${JSON.stringify(buildWebOsAppInfoObject(options), null, 2)}
`;
}
export function generateWebOsIndexHtml(
  appName = "RiffanTV",
  targetOrigin = PUBLISHED_RIFFAN_ORIGIN,
  targetTier: WebOsTargetTier = "universal"
): string {
  const safeOrigin = String(targetOrigin || PUBLISHED_RIFFAN_ORIGIN).replace(/\/+$/, "");
  const escapedName = String(appName || "RiffanTV").replace(/[<>&"]/g, "");
  return [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `  <title>${escapedName} — LG webOS Smart TV (${targetTier})</title>`,
    '  <link rel="stylesheet" href="app.css" />',
    '  <script src="webOSTV.js"></script>',
    '  <script src="main.js"></script>',
    "</head>",
    '<body bgcolor="#000000" text="#FFFFFF" data-origin="' + safeOrigin + '">',
    '  <div class="wrap">',
    '    <div class="mark">R</div>',
    `    <h1>${escapedName}</h1>`,
    '    <p class="sub">LG webOS Smart TV · Compatible webOS 3.0 – 24+</p>',
    '    <p id="status-msg">Iniciando receptor LG TV...</p>',
    '    <div class="actions">',
    '      <button id="btn-tv" class="primary" tabindex="0">Abrir RiffanTV Smart TV</button>',
    '      <button id="btn-app" tabindex="0">App Web Completa</button>',
    "    </div>",
    "  </div>",
    "</body>",
    "</html>"
  ].join("\n");
}


