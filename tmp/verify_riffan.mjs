import { createRequire } from 'module';
const require = createRequire('/tmp/pw_runner/package.json');
const { chromium } = require('playwright-core');

const BASE_URL = 'http://127.0.0.1:3000';
const EXEC_PATH = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

async function checkBackendPreplay() {
  const t0 = Date.now();
  const r = await fetch(`${BASE_URL}/api/verify/preplay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tracks: [
        {
          id: 'dead-check',
          label: 'Dead Check',
          lang: 'ES',
          sourceUrl: 'http://127.0.0.1:3000/nonexistent-dead-stream-check.m3u8',
          resolverType: 'tdt_hls',
        },
      ],
      preferLang: 'ES',
    }),
  });
  const ms = Date.now() - t0;
  const json = await r.json();
  console.log('[BACKEND /api/verify/preplay]', r.status, `${ms}ms`, JSON.stringify(json));
  if (ms > 8000) throw new Error(`/api/verify/preplay took too long: ${ms}ms`);
  if (json.success === true || json.verification?.signalVerified === true) {
    throw new Error(`Dead URL unexpectedly marked alive: ${JSON.stringify(json)}`);
  }

  const t1 = Date.now();
  const r2 = await fetch(
    `${BASE_URL}/api/extract/stream?url=${encodeURIComponent('http://127.0.0.1:3000/dead-stream.m3u8')}&title=DeadTest`
  );
  const ms2 = Date.now() - t1;
  const json2 = await r2.json();
  console.log('[BACKEND /api/extract/stream]', r2.status, `${ms2}ms`, JSON.stringify(json2));
  if (ms2 > 12000) throw new Error(`/api/extract/stream hung on dead URL: ${ms2}ms`);
  if (r2.ok || json2.success === true) {
    throw new Error(`Dead URL unexpectedly succeeded on /api/extract/stream: ${JSON.stringify(json2)}`);
  }
}

async function openWorldViaSwitcher(page, buttonLabelRegex) {
  const trigger = page.locator('button[aria-controls]').first();
  await trigger.waitFor({ state: 'visible', timeout: 8000 });
  await trigger.click();
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  const targetBtn = dialog.locator('button').filter({ hasText: buttonLabelRegex }).first();
  await targetBtn.click();
  await page.waitForTimeout(750);
}

async function inspectStage(page, expectedWorld) {
  await page.locator(`[data-testid="world-webgl-stage"][data-world="${expectedWorld}"] canvas`).waitFor({ state: 'attached', timeout: 10000 });
  const info = await page.evaluate((w) => {
    const stage = document.querySelector('[data-testid="world-webgl-stage"]');
    const canvas = stage ? stage.querySelector('canvas') : null;
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    return {
      found: Boolean(stage),
      worldAttr: stage?.getAttribute('data-world') || null,
      pausedAttr: stage?.getAttribute('data-webgl-paused') || null,
      hasCanvas: Boolean(canvas),
      canvasW: canvas ? canvas.width : 0,
      canvasH: canvas ? canvas.height : 0,
      scrollWidth: sw,
      innerWidth: iw,
      overflowX: sw > iw + 1,
      bodyBg,
    };
  }, expectedWorld);
  console.log(`[WORLD ${expectedWorld}]`, JSON.stringify(info));
  if (!info.found || !info.hasCanvas) {
    throw new Error(`Missing 3D WebGL stage canvas for world=${expectedWorld}: ${JSON.stringify(info)}`);
  }
  if (expectedWorld && info.worldAttr !== expectedWorld) {
    throw new Error(`Expected data-world="${expectedWorld}", got "${info.worldAttr}"`);
  }
  if (info.overflowX) {
    throw new Error(`Horizontal overflow on world=${expectedWorld}: scrollWidth=${info.scrollWidth} > innerWidth=${info.innerWidth}`);
  }
  return info;
}

async function runDesktopAndMobile() {
  await checkBackendPreplay();

  const browser = await chromium.launch({
    executablePath: EXEC_PATH,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

  const pageErrors = [];
  const attachErrorWatch = (page, tag) => {
    page.on('pageerror', (err) => {
      console.error(`[PAGEERROR ${tag}]`, err.message);
      pageErrors.push(`${tag}: ${err.message}`);
    });
  };

  // --- DESKTOP 1440x900 ---
  const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const deskPage = await deskCtx.newPage();
  attachErrorWatch(deskPage, 'desktop');

  await deskPage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await deskPage.locator('[data-testid="home-hero-webgl-stage"] canvas').waitFor({ state: 'attached', timeout: 15000 });
  await deskPage.waitForTimeout(900);

  const homeInfo = await deskPage.evaluate(() => {
    const s = document.querySelector('[data-testid="home-hero-webgl-stage"]');
    const c = s?.querySelector('canvas');
    return {
      hasCanvas: Boolean(c),
      w: c?.width || 0,
      h: c?.height || 0,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  console.log('[HOME DESKTOP]', JSON.stringify(homeInfo));
  if (!homeInfo.hasCanvas || homeInfo.overflowX) {
    throw new Error(`Home check failed: ${JSON.stringify(homeInfo)}`);
  }
  await deskPage.screenshot({ path: 'tmp/verify_home_desktop.png' });

  // Go back to LobbyScreen via Profile Menu -> Volver a pantalla de inicio
  await deskPage.locator('button[aria-label*="Menú de perfil"], button[aria-label*="Profile menu"]').first().click();
  await deskPage.locator('button').filter({ hasText: /Volver a pantalla de inicio|Back to start screen|Tornar a la pantalla/i }).first().click();
  await deskPage.locator('[data-testid="lobby-webgl-stage"] canvas').waitFor({ state: 'attached', timeout: 12000 });
  await deskPage.waitForTimeout(800);

  const loginInfo = await deskPage.evaluate(() => {
    const wrap = document.querySelector('[data-testid="lobby-webgl-stage"]');
    const c = wrap?.querySelector('canvas');
    return {
      hasCanvas: Boolean(c),
      w: c?.width || 0,
      h: c?.height || 0,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  console.log('[LOGIN DESKTOP]', JSON.stringify(loginInfo));
  if (!loginInfo.hasCanvas || loginInfo.overflowX) {
    throw new Error(`Login check failed: ${JSON.stringify(loginInfo)}`);
  }
  await deskPage.screenshot({ path: 'tmp/verify_login.png' });

  // Enter Solo Mode back to Home
  await deskPage.locator('button').filter({ hasText: /^Entrar$|^Enter$/ }).first().click();
  await deskPage.locator('[data-testid="home-hero-webgl-stage"] canvas').waitFor({ state: 'attached', timeout: 12000 });
  await deskPage.waitForTimeout(700);

  // Open Cine from Home top nav
  await deskPage.locator('header button').filter({ hasText: /Cine y Series|Movies/i }).first().click();
  await deskPage.waitForTimeout(700);
  await inspectStage(deskPage, 'cine');
  await deskPage.screenshot({ path: 'tmp/verify_cine_desktop.png' });

  // Navigate Remaining Desktop Worlds via WorldSwitcher
  const desktopWorlds = [
    { id: 'tv', label: /TV en Directo|Live TV/i },
    { id: 'futbol', label: /^Fútbol$|^Football$/i },
    { id: 'champions', label: /Champions 4x/i, screenshot: 'tmp/verify_champions_desktop.png' },
    { id: 'atresplayer', label: /Atresmedia/i },
    { id: 'movistardazn', label: /DAZN & M\+/i },
    { id: 'juegos', label: /^Juegos$|^Games$/i },
    { id: 'mas', label: /Explorar todo|Explore all/i },
  ];

  for (const w of desktopWorlds) {
    await openWorldViaSwitcher(deskPage, w.label);
    await inspectStage(deskPage, w.id);
    if (w.screenshot) {
      await deskPage.screenshot({ path: w.screenshot });
    }
  }

  // Test GPU pause toggle on rtv-video-playing
  const pauseStates = await deskPage.evaluate(async () => {
    const before = document.querySelector('[data-testid="world-webgl-stage"]')?.getAttribute('data-webgl-paused');
    document.body.classList.add('rtv-video-playing');
    await new Promise((r) => setTimeout(r, 150));
    const during = document.querySelector('[data-testid="world-webgl-stage"]')?.getAttribute('data-webgl-paused');
    document.body.classList.remove('rtv-video-playing');
    await new Promise((r) => setTimeout(r, 150));
    const after = document.querySelector('[data-testid="world-webgl-stage"]')?.getAttribute('data-webgl-paused');
    return { before, during, after };
  });
  console.log('[GPU PAUSE LIFECYCLE]', JSON.stringify(pauseStates));
  if (pauseStates.during !== 'true' || pauseStates.after !== 'false') {
    throw new Error(`GPU pause lifecycle failed: ${JSON.stringify(pauseStates)}`);
  }

  await deskCtx.close();

  // --- MOBILE 390x844 ---
  const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobPage = await mobCtx.newPage();
  attachErrorWatch(mobPage, 'mobile');

  await mobPage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await mobPage.locator('[data-testid="home-hero-webgl-stage"] canvas').waitFor({ state: 'attached', timeout: 15000 });
  await mobPage.waitForTimeout(700);

  const mobileHomeOverflow = await mobPage.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
  console.log('[HOME MOBILE]', JSON.stringify(mobileHomeOverflow));
  if (mobileHomeOverflow.overflowX) {
    throw new Error(`Mobile Home overflow: ${JSON.stringify(mobileHomeOverflow)}`);
  }

  await mobPage.screenshot({ path: 'tmp/verify_home_mobile.png' });

  // Navigate to Fútbol using MobileBottomNav
  await mobPage.locator('[data-testid="mobile-bottom-nav"] button').filter({ hasText: /Fútbol|Football/i }).first().click();
  await mobPage.waitForTimeout(700);
  await inspectStage(mobPage, 'futbol');
  await mobPage.screenshot({ path: 'tmp/verify_futbol_mobile.png' });

  const mobileWorlds = [
    { id: 'cine', label: /Cine y Series|Movies/i },
    { id: 'tv', label: /TV en Directo|Live TV/i },
    { id: 'movistardazn', label: /DAZN & M\+/i },
    { id: 'mas', label: /Explorar todo|Explore all/i, screenshot: 'tmp/verify_mas_mobile.png' },
  ];

  for (const w of mobileWorlds) {
    await openWorldViaSwitcher(mobPage, w.label);
    await inspectStage(mobPage, w.id);
    if (w.screenshot) {
      await mobPage.screenshot({ path: w.screenshot });
    }
  }

  await mobCtx.close();
  await browser.close();

  if (pageErrors.length > 0) {
    throw new Error(`Uncaught page errors detected: ${pageErrors.join(' | ')}`);
  }
  console.log('ALL PLAYWRIGHT VERIFICATION CHECKS PASSED!');
}

runDesktopAndMobile().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
