import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import * as acorn from 'acorn';
import {
  CLIENT_APP_CHANNEL,
  CLIENT_APP_NAME,
  CLIENT_APP_VERSION,
  CLIENT_APK_VERSION_CODE,
  compareSemver,
  formatAppVersionLabel,
  formatFooterVersionLabel,
  parseSemver,
} from '../src/utils/versionSync';
import { ENV } from '../server/config/env';

describe('Riffan TV 1.0 (1.0.0) Semantic Versioning & Safe Update Flow', () => {
  it('aligns package.json, backend ENV, PWA manifests, client bundle, and Smart TV receiver to 1.0.0', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    expect(pkg.version).toBe('1.0.0');
    expect(ENV.appVersionName).toBe('1.0.0');
    expect(CLIENT_APP_NAME).toBe('Riffan TV');
    expect(CLIENT_APP_VERSION).toBe('1.0.0');
    expect(CLIENT_APP_CHANNEL).toBe('stable');
    expect(CLIENT_APK_VERSION_CODE).toBe(100);
    expect(formatAppVersionLabel()).toBe('Riffan TV v1.0.0');
    expect(formatFooterVersionLabel()).toBe('Riffan TV · v1.0.0');

    const webManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8')
    );
    expect(webManifest.name).toBe('Riffan TV');
    expect(webManifest.version).toBe('1.0.0');
    expect(webManifest.theme_color).toBe('#000000');

    const musicManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/music-manifest.webmanifest'), 'utf8')
    );
    expect(musicManifest.version).toBe('1.0.0');

    const tvHtml = fs.readFileSync(path.resolve(process.cwd(), 'public/tv-receiver.html'), 'utf8');
    expect(tvHtml).toContain('Riffan TV v1.0.0');

    const tvI18n = fs.readFileSync(path.resolve(process.cwd(), 'public/tv/tv-i18n.js'), 'utf8');
    expect(tvI18n).toContain("var TV_WEB_VERSION = '1.0.0';");
  });

  it('parses and compares semantic versions (MAJOR.MINOR.PATCH) accurately', () => {
    expect(parseSemver('1.0.0')).toEqual({ major: 1, minor: 0, patch: 0 });
    expect(parseSemver('v1.2.15')).toEqual({ major: 1, minor: 2, patch: 15 });
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.1', '1.0.0')).toBe(1);
    expect(compareSemver('1.1.0', '1.0.9')).toBe(1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
  });

  it('exposes /api/version and renders discreet OLED version badges on Home, Settings, and /admin', () => {
    const healthSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/routes/health.ts'), 'utf8');
    expect(healthSrc).toContain("app.get('/api/version'");
    expect(healthSrc).toContain("appName: 'Riffan TV'");

    const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/EntryHomeScreen.tsx'), 'utf8');
    expect(homeSrc).toContain('formatAppVersionLabel');

    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/profile/ProfileAccountSettingsCard.tsx'),
      'utf8'
    );
    expect(settingsSrc).toContain('formatAppVersionLabel');
    expect(settingsSrc).toContain('checkRemoteAppVersion');

    const footerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/AppFooter.tsx'),
      'utf8'
    );
    expect(footerSrc).toContain('formatFooterVersionLabel');
    expect(footerSrc).not.toMatch(/v3\.0/i);

    const adminSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/AdminConsolePage.tsx'),
      'utf8'
    );
    expect(adminSrc).toContain('formatFooterVersionLabel(snapshot?.version || CLIENT_APP_VERSION)');

    const swRouteSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/systemMiscRoutes.ts'),
      'utf8'
    );
    expect(swRouteSrc).toContain('caches.keys()');
    expect(swRouteSrc).toContain('SW_APP_VERSION');
  });

  it('keeps public/tv/tv-state.js and public/tv/tv-i18n.js strictly ES5-compatible', () => {
    for (const file of ['tv-state.js', 'tv-i18n.js']) {
      const code = fs.readFileSync(path.resolve(process.cwd(), 'public/tv', file), 'utf8');
      expect(() => {
        acorn.parse(code, { ecmaVersion: 5, sourceType: 'script' });
      }, `ES5 parse failed for public/tv/${file}`).not.toThrow();
    }
  });
});
