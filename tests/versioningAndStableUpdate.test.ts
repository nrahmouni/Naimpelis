import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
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

  it('keeps public/tv/*.js modules strictly ES5-compatible', () => {
    for (const file of ['tv-state.js', 'tv-i18n.js', 'tv-games.js']) {
      const code = fs.readFileSync(path.resolve(process.cwd(), 'public/tv', file), 'utf8');
      expect(() => {
        acorn.parse(code, { ecmaVersion: 5, sourceType: 'script' });
      }, `ES5 parse failed for public/tv/${file}`).not.toThrow();
    }
  });

  it('routes /tv-receiver.html through sendSmartTvReceiverHtml and tracks games/proxies in tvBuildSignature', () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    expect(serverSrc).toContain("'/tv-receiver.html'");
    expect(serverSrc).toContain("'/tv-receiver'");

    const spaMountSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/spaFrontendMount.ts'),
      'utf8'
    );
    expect(spaMountSrc).toContain("req.path === '/tv-receiver.html'");
    expect(spaMountSrc).toContain('!isProd && fs.existsSync(publicDir)');

    const sigSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/utils/tvBuildSignature.ts'),
      'utf8'
    );
    expect(sigSrc).toContain("'games', 'snakeclassic', 'style.css'");
    expect(sigSrc).toContain("'games', 'shared', 'arcade2d.css'");
    expect(sigSrc).toContain("'dvbLiveHandler.ts'");
  });

  it('auto-heals un-stamped HTTP HTML on Smart TV and flushes pending OTA updates after exiting games', () => {
    const tvStateSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'public/tv/tv-state.js'),
      'utf8'
    );
    expect(tvStateSrc).toContain('hasInjectedTvBuildSig');
    expect(tvStateSrc).toContain('missingInjectedBuildOnHttp');
    expect(tvStateSrc).toContain('isTvGameActive');
    expect(tvStateSrc).toContain('nudgeTvServiceWorkers');

    // TV_WEB_BUILD_KEY must NOT be overwritten inside the mismatch branch before applyPendingTvAutoUpdate commits
    const mismatchStart = tvStateSrc.indexOf('if (buildChanged || semverChanged || missingInjectedBuildOnHttp)');
    const elseStart = tvStateSrc.indexOf('} else {', mismatchStart);
    expect(mismatchStart).toBeGreaterThan(-1);
    expect(elseStart).toBeGreaterThan(mismatchStart);
    const mismatchBlock = tvStateSrc.slice(mismatchStart, elseStart);
    expect(mismatchBlock).not.toContain('localStorage.setItem(TV_WEB_BUILD_KEY');

    const tvGamesSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'public/tv/tv-games.js'),
      'utf8'
    );
    expect(tvGamesSrc).not.toContain('v=library24');
    expect(tvGamesSrc).toContain('pendingTvAutoUpdateBuild');
    expect(tvGamesSrc).toContain('applyPendingTvAutoUpdate()');
  });

  it('uses the verified update flow for the floating banner and clears stale deferred notices', () => {
    const read = (file: string) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    const banner = read('src/components/app/AppDiscoveryModalsGroup.tsx');
    const hook = read('src/hooks/useViewportAndShortcuts.ts');
    const signature = read('server/utils/tvBuildSignature.ts');
    expect(banner).toContain('checkRemoteAppVersion({ manualCheck: true })');
    expect(banner).toContain('setDeferredAppUpdateVersion(null)');
    expect(hook).toContain("result.status === 'up-to-date' || result.status === 'reloading'");
    expect(signature).toContain('hash.update(fs.readFileSync(fp))');
    expect(signature).not.toContain('st.mtimeMs');
  });

  it('does not overwrite localStorage build key when reload cooldown guard blocks an automatic web reload', async () => {
    const storageMap = new Map<string, string>([
      ['naim_cine_web_build_v1', 'old-build-001'],
      ['naim_cine_client_version_v1', CLIENT_APP_VERSION],
    ]);
    const sessionMap = new Map<string, string>([
      ['naim_cine_auto_reload_ts_v1', String(Date.now())],
    ]);

    const localStorageMock = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, String(v));
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
    };
    const sessionStorageMock = {
      getItem: (k: string) => sessionMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        sessionMap.set(k, String(v));
      },
      removeItem: (k: string) => {
        sessionMap.delete(k);
      },
    };

    try {
      vi.stubGlobal('localStorage', localStorageMock);
      vi.stubGlobal('sessionStorage', sessionStorageMock);
      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });
      vi.stubGlobal('window', {
        location: {
          search: '',
          pathname: '/',
          href: 'http://localhost:3000/',
          replace: () => {},
          reload: () => {},
        },
        setTimeout,
      });
      vi.stubGlobal(
        'fetch',
        (async () =>
          new Response(
            JSON.stringify({
              success: true,
              versionName: CLIENT_APP_VERSION,
              web: { version: CLIENT_APP_VERSION, build: 'new-build-999' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )) as typeof fetch
      );

      const { checkRemoteAppVersion } = await import('../src/utils/versionSync');
      let deferredLabel = '';
      const result = await checkRemoteAppVersion({
        onDeferredUpdate: (v) => {
          deferredLabel = v;
        },
      });

      expect(result.status).toBe('deferred');
      expect(deferredLabel).toContain(CLIENT_APP_VERSION);
      // Critical assertion: old build stays stored until reload actually executes
      expect(storageMap.get('naim_cine_web_build_v1')).toBe('old-build-001');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
