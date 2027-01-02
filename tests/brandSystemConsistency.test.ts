import { RIFFAN_MARK_BODY, RIFFAN_MARK_LEG, RIFFAN_TYPE, RIFFAN_TV } from '../src/design-system/brandGeometry';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { CLIENT_APP_VERSION, CLIENT_APK_VERSION_CODE } from '../src/utils/versionSync';
import { ENV } from '../server/config/env';
import {
  RIFFAN_BRAND_PILLARS,
  RIFFAN_OFFICIAL_COLORS,
  RIFFAN_RADII_SCALE,
  RIFFAN_SYSTEM_CHANGES,
  RIFFAN_TYPOGRAPHY_SPEC,
} from '../src/design-system/catalog';

const ROOT = process.cwd();

test('BRANDING.md exists and codifies RiffanTV + Riffan Music + #9146FF system', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'BRANDING.md'), 'utf8');
  assert.match(doc, /RiffanTV/);
  assert.match(doc, /Riffan Music/);
  assert.match(doc, /#9146FF/);
  assert.match(doc, /#38BDF8/);
});

test('Version 1.0.0 & codes are synchronized across web, server, Tizen, webOS, and Smart TV', () => {
  assert.equal(CLIENT_APP_VERSION, '1.0.0');
  assert.equal(ENV.appVersionName, '1.0.0');
  assert.equal(CLIENT_APK_VERSION_CODE, 100); // cliente web/desktop
  assert.equal(ENV.appVersionCodeMobile, 101); // APK móvil nativo (mínimo 101)

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'riffantv');
  assert.equal(pkg.version, '1.0.0');

  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'metadata.json'), 'utf8'));
  assert.equal(meta.name, 'RiffanTV');
  assert.ok(!meta.description.includes('NAIMCINE'));

  const tizenXml = fs.readFileSync(path.join(ROOT, 'config.xml'), 'utf8');
  assert.match(tizenXml, /version="1\.0\.0"/);

  const webosJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'appinfo.json'), 'utf8'));
  assert.equal(webosJson.version, '1.0.0');
  assert.equal(webosJson.iconColor, '#9146FF');

  const tvI18n = fs.readFileSync(path.join(ROOT, 'public/tv/tv-i18n.js'), 'utf8');
  assert.match(tvI18n, /var TV_WEB_VERSION = '1\.0\.0';/);
  assert.doesNotThrow(() => new vm.Script(tvI18n));
});

test('Design tokens and showcase catalog unify around Electric Violet #9146FF and 4-tier radii', () => {
  const brandColor = RIFFAN_OFFICIAL_COLORS.find((c) => c.token === '--brand-primary');
  assert.equal(brandColor?.hex, '#9146FF');
  assert.deepEqual(
    RIFFAN_RADII_SCALE.map((r) => r.px),
    ['6px', '12px', '20px', '28px']
  );

  const tokensCss = fs.readFileSync(path.join(ROOT, 'src/design-system/tokens.css'), 'utf8');
  assert.match(tokensCss, /--brand-primary:\s*#9146ff;/);
  assert.match(tokensCss, /--text-primary:\s*#f4f5f8;/);
  assert.match(tokensCss, /--world-tv:\s*#38bdf8;/);

  const indexCss = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(indexCss, /@import\s+["']\.\/design-system\/tokens\.css["'];/);
  const combinedCss = `${tokensCss}\n${indexCss}`;
  assert.match(combinedCss, /--radius-card:\s*12px;/);
  assert.match(combinedCss, /--radius-sheet:\s*28px;/);
  assert.match(combinedCss, /--font-mono:\s*["']JetBrains Mono["']/);
});

test('DesignLogosTab exports genuine Play R vector paths (no raw <text>R</text> fallback)', () => {
  const logosTab = fs.readFileSync(
    path.join(ROOT, 'src/components/design/DesignLogosTab.tsx'),
    'utf8'
  );
  assert.ok(!logosTab.includes('>R</text>'));
  assert.ok(!logosTab.includes('#00F0FF'));
  assert.ok(!logosTab.includes('#00F593'));
  for (const asset of ['icon.svg', 'riffantv-wordmark.svg']) {
    assert.ok(logosTab.includes(asset));
    const svg = fs.readFileSync(path.join(ROOT, 'public', asset), 'utf8');
    assert.ok(svg.includes(RIFFAN_MARK_BODY) && svg.includes(RIFFAN_MARK_LEG));
    assert.ok(!svg.includes('<text'));
    if (asset.includes('wordmark')) assert.ok(svg.includes(RIFFAN_TYPE) && svg.includes(RIFFAN_TV));
  }
});

test('Consumer home does not expose design documentation', () => {
  assert.equal(RIFFAN_BRAND_PILLARS.length, 3);
  assert.equal(RIFFAN_TYPOGRAPHY_SPEC.length, 3);
  assert.ok(RIFFAN_SYSTEM_CHANGES.length >= 6);

  const entrySrc = fs.readFileSync(path.join(ROOT, 'src/components/EntryHomeScreen.tsx'), 'utf8');
  assert.doesNotMatch(entrySrc, /data-testid="app-version-footer"/);
  assert.doesNotMatch(entrySrc, /data-testid="footer-design-system-btn"/);
  assert.doesNotMatch(entrySrc, />Design System</);

  const showcaseSrc = fs.readFileSync(path.join(ROOT, 'src/components/DesignSystemShowcase.tsx'), 'utf8');
  assert.match(showcaseSrc, /DesignOverviewTab/);
  assert.match(showcaseSrc, /useState<[^>]+>\('overview'\)/);
  assert.match(showcaseSrc, /data-testid="design-system-scroll-container"/);
  assert.match(showcaseSrc, /overflow-y-auto/);
  assert.ok(!showcaseSrc.includes('lockScroll: true'));
});
