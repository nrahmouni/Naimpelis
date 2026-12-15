#!/usr/bin/env node
/**
 * Mobile 390x844 E2E Quality & WCAG AA Gate for RiffanTV.
 * Usage: BASE_URL=https://riffantv.duckdns.org node scripts/e2e-quality-gate.mjs
 */
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'es-ES',
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
});
const page = await context.newPage();

await page.addInitScript(() => {
  try {
    localStorage.setItem('rtv_cookie_consent_v1', 'all');
    localStorage.setItem('naimcine_guest_popup_dismissed_v1', '1');
  } catch {}
});

const pageErrors = [];
const failedRequests = [];
page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 200)));
page.on('response', (res) => {
  if (res.status() >= 400 && !res.url().includes('/api/auth/')) {
    failedRequests.push(`${res.status()} ${res.url().slice(0, 120)}`);
  }
});

async function checkScreen(name) {
  await page.waitForTimeout(900);
  const res = await page.evaluate(() => {
    const parseRgb = (s) => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(s || '');
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contrast = (c1, c2) => {
      const l1 = lum(c1);
      const l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const getBg = (el) => {
      let cur = el;
      while (cur && cur !== document.documentElement) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.4) return bg;
        cur = cur.parentElement;
      }
      return { r: 0, g: 0, b: 0, a: 1 };
    };

    const overflowX = Math.max(
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      document.body.scrollWidth - document.body.clientWidth
    );

    const idCounts = new Map();
    for (const el of document.querySelectorAll('[id]')) {
      idCounts.set(el.id, (idCounts.get(el.id) || 0) + 1);
    }
    const duplicateIds = Array.from(idCounts.entries())
      .filter(([, n]) => n > 1)
      .map(([id]) => id);

    let blurNodes = 0;
    for (const el of document.querySelectorAll('*')) {
      const st = getComputedStyle(el);
      const bf = st.backdropFilter || st.webkitBackdropFilter || '';
      if (bf && bf !== 'none') blurNodes++;
    }

    const missingNames = [];
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.opacity === '0' || st.pointerEvents === 'none') continue;
      const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
      if (!label) missingNames.push(el.tagName);
    }

    const lowContrast = [];
    for (const el of document.querySelectorAll('p, span, a, button, h1, h2, h3, h4, dt, dd, label')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.children.length > 0) continue;
      const txt = (el.textContent || '').trim();
      if (txt.length < 2) continue;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || parseFloat(st.opacity) < 0.2) continue;
      const fg = parseRgb(st.color);
      const bg = getBg(el);
      if (!fg || !bg) continue;
      const fontSize = parseFloat(st.fontSize) || 14;
      const isBold = parseInt(st.fontWeight, 10) >= 700;
      const minRatio = fontSize >= 18 || (fontSize >= 14 && isBold) ? 3.0 : 4.5;
      const ratio = contrast(fg, bg);
      if (ratio < minRatio) {
        lowContrast.push(`${txt.slice(0, 25)} (${ratio.toFixed(2)}<${minRatio})`);
      }
    }

    const h1Count = document.querySelectorAll('h1').length;

    return { overflowX, blurNodes, h1Count, duplicateIds, missingNamesCount: missingNames.length, lowContrast };
  });

  const failures = [];
  if (res.overflowX > 0) failures.push(`overflowX=${res.overflowX}`);
  if (res.blurNodes > 0) failures.push(`blurNodes=${res.blurNodes}`);
  if (res.h1Count < 1) failures.push('missing <h1>');
  if (res.duplicateIds.length > 0) failures.push(`duplicateIds=${res.duplicateIds.join(',')}`);
  if (res.missingNamesCount > 0) failures.push(`unlabeledButtons=${res.missingNamesCount}`);
  if (res.lowContrast.length > 0) failures.push(`lowContrast=${res.lowContrast.slice(0, 3).join('; ')}`);

  console.log(`[E2E-GATE] ${name}:`, failures.length ? `FAIL (${failures.join(' | ')})` : 'PASS', res);
  return failures;
}

const allFailures = [];
await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('.rtv-premium-bottom-nav', { timeout: 20000 });
await page.waitForTimeout(1500);
allFailures.push(...(await checkScreen('inicio')).map((f) => `inicio: ${f}`));

for (const [key, label] of [
  ['cine', 'Cine'],
  ['tv', 'TV'],
  ['deportes', 'Deportes'],
]) {
  const btn = page.locator('.rtv-premium-bottom-nav :is(a,button)', { hasText: new RegExp(`^${label}$`, 'i') }).first();
  await btn.click();
  await page.waitForTimeout(1200);
  allFailures.push(...(await checkScreen(key)).map((f) => `${key}: ${f}`));
}

if (pageErrors.length) allFailures.push(`pageErrors=${pageErrors.join(' ; ')}`);
if (failedRequests.length) allFailures.push(`failedRequests=${failedRequests.join(' ; ')}`);

await browser.close();

if (allFailures.length > 0) {
  console.error('\nE2E QUALITY GATE FAILED:\n - ' + allFailures.join('\n - '));
  process.exit(1);
}
console.log('\nE2E QUALITY GATE PASSED 100%!');
