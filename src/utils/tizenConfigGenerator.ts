export interface TizenConfigXmlOptions {
  packageId?: string;
  appSuffix?: string;
  appName?: string;
  version?: string;
  contentSrc?: string;
  iconSrc?: string;
  requiredVersion?: string;
  disableScreenSaver?: boolean;
}

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function normalizeTizenPackageId(raw?: string): string {
  const cleaned = String(raw || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 10);
  const fallback = 'RiffanTv01';
  if (cleaned.length === 10) return cleaned;
  return (cleaned + fallback).slice(0, 10);
}

export function normalizeTizenAppSuffix(raw?: string): string {
  const cleaned = String(raw || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
  if (!cleaned || !/^[A-Za-z]/.test(cleaned)) {
    return 'RiffanTV';
  }
  return cleaned;
}

export function normalizeTizenVersion(raw?: string): string {
  const match = String(raw || '').trim().match(/^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,4}))?/);
  if (!match) return '1.0.0';
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3] || 0)}`;
}

export function generateTizenConfigXml(options: TizenConfigXmlOptions = {}): string {
  const packageId = normalizeTizenPackageId(options.packageId);
  const appSuffix = normalizeTizenAppSuffix(options.appSuffix);
  const appName = (options.appName || 'RiffanTV').trim().slice(0, 48) || 'RiffanTV';
  const version = normalizeTizenVersion(options.version);
  const contentSrc = (options.contentSrc || 'index.html').trim() || 'index.html';
  const iconSrc = (options.iconSrc || 'icon.png').trim() || 'icon.png';
  const requiredVersion = (options.requiredVersion || '4.0').trim() || '4.0';
  const disableScreenSaver = options.disableScreenSaver !== false;
  const fullAppId = `${packageId}.${appSuffix}`;

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="https://riffantv.duckdns.org/${escapeXml(appSuffix)}" version="${escapeXml(version)}" viewmodes="fullscreen">`,
    '    <access origin="*" subdomains="true"/>',
    '    <tizen:allow-navigation>*</tizen:allow-navigation>',
    `    <tizen:application id="${escapeXml(fullAppId)}" package="${escapeXml(packageId)}" required_version="${escapeXml(requiredVersion)}"/>`,
    `    <content src="${escapeXml(contentSrc)}"/>`,
    '    <feature name="http://tizen.org/feature/screen.size.normal.1080.1920"/>',
    '    <feature name="http://tizen.org/feature/screen.size.all"/>',
    `    <icon src="${escapeXml(iconSrc)}"/>`,
  ];

  if (disableScreenSaver) {
    lines.push('    <tizen:metadata key="http://tizen.org/metadata/app/screensaver" value="disable"/>');
  }

  lines.push(
    `    <name>${escapeXml(appName)}</name>`,
    '    <tizen:privilege name="http://tizen.org/privilege/internet"/>',
    '    <tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/>',
    '    <tizen:privilege name="http://tizen.org/privilege/application.launch"/>',
    '    <tizen:privilege name="http://tizen.org/privilege/power"/>',
    '    <tizen:profile name="tv-samsung"/>',
    '    <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable"/>',
    '</widget>',
    ''
  );

  return lines.join('\n');
}
