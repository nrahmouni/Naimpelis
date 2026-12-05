export var PUBLISHED_RIFFAN_ORIGIN = "https://tvriffan.ai.studio";
export function isEphemeralPreviewHost(hostname) {
  const host = String(hostname || "").trim().toLowerCase();
  if (!host) return true;
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host.startsWith("ais-dev-") || host.startsWith("ais-pre-") || host.endsWith(".run.app");
}
export function normalizeWebOsAppId(raw) {
  const cleaned = String(raw || "").trim().toLowerCase().replace(/_/g, "-").replace(/[^a-z0-9.-]/g, "").replace(/\.{2,}/g, ".").replace(/^[.-]+|[.-]+$/g, "").slice(0, 64);
  if (!cleaned || cleaned.length < 3 || !cleaned.includes(".")) {
    if (!cleaned) return "com.riffantv.webos";
    const compact = cleaned.replace(/\./g, "").slice(0, 24) || "riffantv";
    return `com.${compact}.webos`;
  }
  return cleaned;
}
export function normalizeWebOsVersion(raw) {
  const match = String(raw || "").trim().match(/^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,4}))?/);
  if (!match) return "1.0.0";
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3] || 0)}`;
}
export function buildWebOsAppInfoObject(options = {}) {
  const id = normalizeWebOsAppId(options.appId);
  const version = normalizeWebOsVersion(options.version);
  const title = (options.appName || "RiffanTV").trim().slice(0, 48) || "RiffanTV";
  const vendor = (options.vendor || "RiffanTV").trim().slice(0, 48) || "RiffanTV";
  const main = (options.mainFile || "index.html").trim() || "index.html";
  const icon = (options.iconFile || "icon.png").trim() || "icon.png";
  const largeIcon = (options.largeIconFile || "largeIcon.png").trim() || "largeIcon.png";
  const tier = options.targetTier || "universal";
  const manifest = {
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
export function generateWebOsAppInfoJson(options = {}) {
  return `${JSON.stringify(buildWebOsAppInfoObject(options), null, 2)}
`;
}

