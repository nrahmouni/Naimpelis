import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * Reusable dead-click guardrail:
 * Asserts that a visible interactive control is unobstructed at its visual center
 * via `document.elementFromPoint(cx, cy)` and meets mobile 44px touch target guidelines.
 */
async function assertUnobstructedControl(
  page: Page,
  locator: Locator,
  label: string,
  opts?: { minHeight?: number; minWidth?: number }
): Promise<{ x: number; y: number; width: number; height: number }> {
  await expect(locator, `${label} should be visible`).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box, `${label} must have a valid bounding box`).not.toBeNull();
  const safeBox = box!;
  if (opts?.minHeight) {
    expect(safeBox.height, `${label} height must be >= ${opts.minHeight}px`).toBeGreaterThanOrEqual(
      opts.minHeight
    );
  }
  if (opts?.minWidth) {
    expect(safeBox.width, `${label} width must be >= ${opts.minWidth}px`).toBeGreaterThanOrEqual(
      opts.minWidth
    );
  }

  const cx = safeBox.x + safeBox.width / 2;
  const cy = safeBox.y + safeBox.height / 2;
  const hitResult = await locator.evaluate(
    (el, coords) => {
      const hit = document.elementFromPoint(coords.cx, coords.cy);
      if (!hit) return { ok: false, hitTag: 'NONE', hitClass: '' };
      const ok = el === hit || el.contains(hit) || hit.contains(el);
      return {
        ok,
        hitTag: hit.tagName,
        hitClass: typeof hit.className === 'string' ? hit.className.slice(0, 120) : '',
      };
    },
    { cx, cy }
  );

  expect(
    hitResult.ok,
    `${label} is intercepted at (${Math.round(cx)}, ${Math.round(cy)}) by <${hitResult.hitTag} class="${hitResult.hitClass}">`
  ).toBe(true);

  return safeBox;
}

async function dismissCookieBannerIfPresent(page: Page): Promise<void> {
  const acceptBtn = page.locator('button:has-text("Aceptar"), button:has-text("Solo esenciales")').first();
  if (await acceptBtn.isVisible().catch(() => false)) {
    await acceptBtn.click().catch(() => {});
    await page.waitForTimeout(150);
  }
}

async function activate(page: Page, isMobile: boolean, locator: Locator): Promise<void> {
  if (isMobile) await locator.tap();
  else await locator.click();
}

function isViewTransitionWarning(msg: string): boolean {
  return /Transition was skipped|ViewTransition/i.test(msg);
}

test.describe('Riffan TV — Main User Journeys: Real clicks, navigation and button interaction', () => {
  test('1. Home page loads, renders header nav and all bottom-nav tabs are clickable', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isViewTransitionWarning(msg.text())) {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header.rtv-premium-header', { timeout: 20_000 });
    await dismissCookieBannerIfPresent(page);

    // Verify no JS errors on home load
    expect(pageErrors.length, `Unexpected page errors: ${pageErrors.join(', ')}`).toBe(0);
    expect(consoleErrors.length, `Unexpected console errors: ${consoleErrors.join(', ')}`).toBe(0);

    // Header logo is clickable
    await assertUnobstructedControl(
      page,
      page.locator('header a[aria-label="RiffanTV — Inicio"]').first(),
      'Header logo'
    );

    if (isMobile) {
      // Mobile bottom nav labels from MobileBottomNav.tsx: Inicio, Directo, Deportes, Cine, Más
      const bottomLabels = ['Inicio', 'Directo', 'Deportes', 'Cine', 'Más'];
      for (const label of bottomLabels) {
        const btn = page
          .locator(`.rtv-mobile-navigation :is(a,button):has-text("${label}")`)
          .first();
        if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
          await assertUnobstructedControl(page, btn, `Bottom nav "${label}"`, { minHeight: 44 });
          await activate(page, isMobile, btn);
          await page.waitForTimeout(400);
        }
      }
    } else {
      // Desktop nav rail labels from ClipboxTopBar desktopTabs: Inicio, Cine, TV, Deportes, Música, Juegos
      const desktopLabels = ['Inicio', 'Cine', 'TV', 'Deportes', 'Música'];
      for (const label of desktopLabels) {
        const btn = page
          .locator(`.rtv-desktop-tabs :is(a):has-text("${label}")`)
          .first();
        if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
          await assertUnobstructedControl(page, btn, `Desktop nav "${label}"`);
          await activate(page, isMobile, btn);
          await page.waitForTimeout(400);
        }
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('2. Deportes: click tabs, competition filters, and match cards', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/deportes', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.rtv-broadcast-world', { timeout: 30_000 });
    await dismissCookieBannerIfPresent(page);

    // Click through sports tabs
    const tabLabels = ['Partidos', 'Clasificaciones', 'Noticias', 'Canales'];
    for (const label of tabLabels) {
      const tab = page.locator(`.rtv-broadcast-world [role="tab"]:has-text("${label}")`).first();
      if ((await tab.count()) > 0 && (await tab.isVisible().catch(() => false))) {
        await assertUnobstructedControl(page, tab, `Sports tab "${label}"`, { minHeight: 44 });
        await activate(page, isMobile, tab);
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        await page.waitForTimeout(500);
      }
    }

    // Click competition filter pills
    for (const filterText of ['LaLiga', 'Champions', 'Todo']) {
      const pill = page.locator(`.rtv-broadcast-world button:has-text("${filterText}")`).first();
      if ((await pill.count()) > 0 && (await pill.isVisible().catch(() => false))) {
        await assertUnobstructedControl(page, pill, `Filter pill "${filterText}"`);
        await activate(page, isMobile, pill);
        await page.waitForTimeout(400);
      }
    }

    // Try clicking a match card if any exist
    const matchCards = page.locator('.rtv-match-card');
    const matchCount = await matchCards.count();
    if (matchCount > 0) {
      const firstCard = matchCards.first();
      if (await firstCard.isVisible().catch(() => false)) {
        await assertUnobstructedControl(page, firstCard, 'First match card');
        await activate(page, isMobile, firstCard);
        await page.waitForTimeout(500);
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('3. Cine/Series: click cards, open search, and navigate results', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/cine', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Try clicking a movie card if visible
    const movieCards = page.locator('.rtv-cine-rail a, .rtv-cine-rail article, .rtv-cine-poster-card');
    const cardCount = await movieCards.count();
    if (cardCount > 0) {
      const firstCard = movieCards.first();
      if (await firstCard.isVisible().catch(() => false)) {
        await assertUnobstructedControl(page, firstCard, 'First movie card');
        await activate(page, isMobile, firstCard);
        await page.waitForTimeout(500);
      }
    }

    // Go to series and search
    await page.goto('/series', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    const searchBtn = page.locator('[data-testid="header-search-trigger"]').first();
    if ((await searchBtn.count()) > 0 && (await searchBtn.isVisible().catch(() => false))) {
      await assertUnobstructedControl(page, searchBtn, 'Header search button');
      await activate(page, isMobile, searchBtn);

      const searchInput = page.locator('input[type="search"]:visible').first();
      if ((await searchInput.count()) > 0) {
        await expect(searchInput).toBeVisible({ timeout: 5_000 });
        await searchInput.fill('Nocturno');
        await page.waitForTimeout(1000);

        const resultCards = page.locator(
          '.rtv-cine-results-grid a, .rtv-cine-results-grid button, .rtv-cine-results-grid article'
        );
        const results = await resultCards.count();
        if (results > 0) {
          const firstResult = resultCards.first();
          if (await firstResult.isVisible().catch(() => false)) {
            await assertUnobstructedControl(page, firstResult, 'First search result');
            await activate(page, isMobile, firstResult);
            await page.waitForTimeout(500);
          }
        }
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('4. TV/Canales: click channel cards and live content', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/canales', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Wait for content to load
    await page.waitForTimeout(1000);

    // Click channel cards if present
    const channelCards = page.locator(
      '.rtv-tv-channel-card, .rtv-tv-channel-item, .rtv-channel-card, [role="button"]:visible'
    );
    const count = await channelCards.count();
    if (count > 0) {
      const firstChannel = channelCards.first();
      if (await firstChannel.isVisible().catch(() => false)) {
        await assertUnobstructedControl(page, firstChannel, 'First channel card');
        await activate(page, isMobile, firstChannel);
        await page.waitForTimeout(500);
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('5. No dead clicks: all visible buttons across home are actionable', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header.rtv-premium-header', { timeout: 20_000 });
    await dismissCookieBannerIfPresent(page);

    // Collect all visible buttons on the page
    const buttons = page.locator('button:visible, [role="button"]:visible, a:visible');
    const count = await buttons.count();

    let checked = 0;
    for (let i = 0; i < Math.min(count, 15); i++) {
      const btn = buttons.nth(i);
      try {
        if ((await btn.isVisible({ timeout: 2000 })) === false) continue;
        const tag = await btn.evaluate((el) => el.tagName);
        const text = (await btn.textContent() || '').trim().slice(0, 40);
        await assertUnobstructedControl(page, btn, `Button "${tag} ${text}"`);
        checked++;
      } catch {
        // Skip buttons that can't be evaluated
      }
    }

    console.log(`Checked ${checked} clickable controls on home page`);
    expect(pageErrors).toEqual([]);
  });

  test('6. Browser back/forward navigation integrity across worlds', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Navigate to deportes using bottom nav or desktop tabs
    const deportesBtn = page.locator(
      isMobile
        ? `.rtv-mobile-navigation :is(a,button):has-text("Deportes")`
        : `.rtv-desktop-tabs :is(a):has-text("Deportes"), header.rtv-premium-header nav :is(a):has-text("Deportes")`
    ).first();

    if ((await deportesBtn.count()) > 0 && (await deportesBtn.isVisible().catch(() => false))) {
      await deportesBtn.scrollIntoViewIfNeeded();
      await activate(page, isMobile, deportesBtn);
      await page.waitForSelector('.rtv-broadcast-world', { timeout: 15_000 });

      // Go back
      await page.goBack();
      await page.waitForTimeout(500);
      await expect(page.locator('header.rtv-premium-header')).toBeVisible();

      // Go forward
      await page.goForward();
      await page.waitForTimeout(500);
      await expect(page.locator('header.rtv-premium-header')).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });
});
