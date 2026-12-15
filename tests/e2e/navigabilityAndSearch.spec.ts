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

test.describe('Riffan TV — Real User-Journey Navigability, Dead-Click Guardrail & Instant Search', () => {
  test('1. Real Hit-Test, Header Drawer, Zero Overlap & OLED Banner Integrity in Deportes', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/deportes', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.rtv-broadcast-world', { timeout: 30_000 });
    await dismissCookieBannerIfPresent(page);

    // 1A. On mobile, top header hamburger MUST be >= 44x44, unobstructed, and open the drawer cleanly
    if (isMobile) {
      const hamburger = page.locator('[data-testid="mobile-menu-trigger"]').first();
      await assertUnobstructedControl(page, hamburger, 'Header hamburger menu', {
        minHeight: 44,
        minWidth: 44,
      });
      await hamburger.tap();
      const drawer = page.locator('#rtv-clipbox-drawer');
      await expect(drawer, 'Clipbox navigation drawer must open on hamburger tap').toBeVisible();

      const closeBtn = drawer.locator('button[aria-label="Cerrar menú"]');
      await assertUnobstructedControl(page, closeBtn, 'Drawer close button', {
        minHeight: 44,
        minWidth: 44,
      });
      await closeBtn.tap();
      await expect(drawer).toBeHidden();
    }

    // 1B. Header logo, Search, and Profile buttons must be unobstructed
    await assertUnobstructedControl(page, page.locator('header a[aria-label*="Inicio"]').first(), 'Header logo');
    await assertUnobstructedControl(page, page.locator('header button[aria-label="Buscar"]').first(), 'Header search');
    await assertUnobstructedControl(page, page.locator('header button[aria-label*="perfil"]').first(), 'Header profile');

    // 1C. Sports sub-navigation tabs MUST all be unobstructed (>=44px height) and NOT overlapped by More Options icon
    const tabLabels = ['Partidos', 'Clasificaciones', 'Noticias', 'Canales'];
    const moreOpts = page.locator('button[aria-label="Más opciones"]').first();
    const moreBox = (await moreOpts.isVisible().catch(() => false)) ? await moreOpts.boundingBox() : null;

    for (const label of tabLabels) {
      const tab = page.locator(`.rtv-broadcast-world [role="tab"]:has-text("${label}")`).first();
      const tabBox = await assertUnobstructedControl(page, tab, `Sports tab "${label}"`, {
        minHeight: 44,
      });
      if (moreBox) {
        const horizOverlap = tabBox.x < moreBox.x + moreBox.width && tabBox.x + tabBox.width > moreBox.x;
        const vertOverlap = tabBox.y < moreBox.y + moreBox.height && tabBox.y + tabBox.height > moreBox.y;
        expect(
          horizOverlap && vertOverlap,
          `Sports tab "${label}" overlaps with "Más opciones" icon`
        ).toBe(false);
      }
    }

    // 1D. Movistar LaLiga TV · DIAL 54 live banner must NOT truncate the channel name prematurely on mobile
    const banner = page.locator('.rtv-broadcast-feature').first();
    await assertUnobstructedControl(page, banner, 'Movistar LaLiga DIAL 54 banner', { minHeight: 60 });
    const titleMetrics = await banner.locator('.rtv-broadcast-channel-name').evaluate((el) => ({
      text: el.textContent?.trim() || '',
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(titleMetrics.text).toContain('Movistar LaLiga');
    expect(
      titleMetrics.scrollWidth,
      `Banner title "${titleMetrics.text}" truncated (${titleMetrics.scrollWidth} > ${titleMetrics.clientWidth})`
    ).toBeLessThanOrEqual(titleMetrics.clientWidth + 2);

    expect(pageErrors).toEqual([]);
  });

  test('2. Complete Sports User Journey: Tabs, URL Sync, Competition Filters & Finished Match CTA', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/deportes', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.rtv-broadcast-world', { timeout: 30_000 });
    await dismissCookieBannerIfPresent(page);

    const activate = async (loc: Locator) => {
      await loc.scrollIntoViewIfNeeded();
      if (isMobile) await loc.tap();
      else await loc.click();
    };

    // Switch Partidos -> Clasificaciones -> Noticias -> Canales -> Partidos
    const clasTab = page.locator('.rtv-broadcast-world [role="tab"]:has-text("Clasificaciones")').first();
    await activate(clasTab);
    await expect(clasTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/\/deportes\/clasificaciones/);

    const newsTab = page.locator('.rtv-broadcast-world [role="tab"]:has-text("Noticias")').first();
    await activate(newsTab);
    await expect(newsTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/\/deportes\/noticias/);

    const channelsTab = page.locator('.rtv-broadcast-world [role="tab"]:has-text("Canales")').first();
    await activate(channelsTab);
    await expect(channelsTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/\/deportes\/canales/);

    const matchesTab = page.locator('.rtv-broadcast-world [role="tab"]:has-text("Partidos")').first();
    await activate(matchesTab);
    await expect(matchesTab).toHaveAttribute('aria-selected', 'true');

    // Verify competition filter pills respond cleanly without dead clicks
    for (const filterText of ['LaLiga', 'Champions', 'Barça y Madrid', 'Todo']) {
      const pill = page.locator(`.rtv-broadcast-world button:has-text("${filterText}")`).first();
      if (await pill.isVisible().catch(() => false)) {
        await assertUnobstructedControl(page, pill, `Filter pill "${filterText}"`);
        await activate(pill);
        await page.waitForTimeout(200);
      }
    }

    // Verify NO finished match card displays "Previa" CTA
    const badFinishedPreviews = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.rtv-match-card'));
      return cards.filter((card) => {
        const text = card.textContent || '';
        const isFinished = /Finalizado|Full time/i.test(text);
        const hasPreviaBtn = Array.from(card.querySelectorAll('button')).some((b) =>
          /^\s*Previa\s*$/i.test(b.textContent || '')
        );
        return isFinished && hasPreviaBtn;
      }).length;
    });
    expect(badFinishedPreviews, 'Finished match cards must show Detalles, never Previa').toBe(0);
  });

  test('3. Global Navigation, Bottom/Top Nav & Browser Back/Forward Integrity', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header.rtv-premium-header', { timeout: 15_000 });
    await dismissCookieBannerIfPresent(page);

    const activate = async (loc: Locator) => {
      if (isMobile) await loc.tap();
      else await loc.click();
    };

    const getDesktopNavBtn = (navLabel: string) =>
      page
        .locator(`.rtv-desktop-rail :is(a,button):has-text("${navLabel}"), header.rtv-premium-header nav :is(a,button):has-text("${navLabel}")`)
        .locator('visible=true')
        .first();

    if (isMobile) {
      // Test every bottom-nav tab is unobstructed and responsive
      for (const navLabel of ['Cine', 'TV', 'Deportes', 'Inicio']) {
        const btn = page.locator(`.rtv-premium-bottom-nav :is(a,button):has-text("${navLabel}")`).first();
        await assertUnobstructedControl(page, btn, `Bottom nav "${navLabel}"`, { minHeight: 44 });
        await activate(btn);
        await page.waitForTimeout(300);
      }
    } else {
      for (const navLabel of ['Cine', 'TV', 'Deportes', 'Inicio']) {
        const btn = getDesktopNavBtn(navLabel);
        await assertUnobstructedControl(page, btn, `Desktop nav "${navLabel}"`);
        await activate(btn);
        await page.waitForTimeout(300);
      }
    }

    // Navigate deep: Inicio -> Deportes -> Clasificaciones -> Back
    const depTrigger = isMobile
      ? page.locator('.rtv-premium-bottom-nav :is(a,button):has-text("Deportes")').first()
      : getDesktopNavBtn('Deportes');
    await activate(depTrigger);
    await page.waitForSelector('.rtv-broadcast-world', { timeout: 10_000 });

    await page.goBack();
    await page.waitForTimeout(400);
    await expect(page.locator('header.rtv-premium-header')).toBeVisible();

    await page.goForward();
    await page.waitForTimeout(400);
    await expect(page.locator('header.rtv-premium-header')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('4. Instant Search E2E: Searching "Nocturno" in Series returns real results (>0) without stuck skeletons', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/series', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="app-main-header"]', { timeout: 15_000 });
    await dismissCookieBannerIfPresent(page);

    // Verify En tendencia rail renders real posters and zero connection error banner
    await expect(page.locator('text=No se pudo completar la conexión con el servidor.')).toBeHidden();
    const trendingCard = page.locator('.rtv-cine-rail a, .rtv-cine-rail button, .rtv-cine-rail article').first();
    await expect(trendingCard, 'Cine -> Series "En tendencia" must render real series posters').toBeVisible({
      timeout: 12_000,
    });

    // Open search via header search button
    const searchBtn = page.locator('[data-testid="header-search-trigger"]').first();
    await assertUnobstructedControl(page, searchBtn, 'Header search button');
    if (isMobile) await searchBtn.tap();
    else await searchBtn.click();

    const searchInput = page.locator('input[type="search"]:visible').first();
    await expect(searchInput).toBeVisible({ timeout: 5_000 });
    await searchInput.fill('Nocturno');

    // Wait for loading banner to resolve and real result cards (> 0) to render
    await expect(page.locator('text=Buscando «Nocturno»')).toBeHidden({ timeout: 14_000 });
    const resultCards = page.locator('.rtv-cine-results-grid a, .rtv-cine-results-grid button, .rtv-cine-results-grid article');
    await expect(resultCards.first(), '"Nocturno" in Series must render at least 1 real result card').toBeVisible({
      timeout: 12_000,
    });
    expect(await resultCards.count(), '"Nocturno" must return > 0 series cards').toBeGreaterThan(0);
    await expect(page.locator('text=Sin series directas para')).toBeHidden();
  });

  test('5. Single Source of Truth Version: Footer & Drawer show Riffan TV · v1.0.0 and NEVER v3.0', async ({
    page,
    isMobile,
  }) => {
    for (const route of ['/', '/series']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="app-main-header"]', { timeout: 15_000 });
      await dismissCookieBannerIfPresent(page);

      const footerVersion = page.locator('[data-testid="app-footer-version"]').first();
      await footerVersion.scrollIntoViewIfNeeded();
      await expect(footerVersion).toBeVisible({ timeout: 10_000 });
      await expect(footerVersion).toHaveText('Riffan TV · v1.0.0');

      const bodyText = await page.evaluate(() => document.body.innerText || '');
      expect(bodyText, `Route ${route} must never render legacy v3.0`).not.toMatch(/v3\.0\b/i);
    }

    if (isMobile) {
      const hamburger = page.locator('[data-testid="mobile-menu-trigger"]').first();
      await hamburger.tap();
      const drawerVersion = page.locator('[data-testid="drawer-app-version"]');
      await expect(drawerVersion).toBeVisible();
      await expect(drawerVersion).toHaveText('Riffan TV · v1.0.0');
      await page.locator('#rtv-clipbox-drawer button[aria-label="Cerrar menú"]').tap();
    }
  });

  test('6. Mobile Header-Takeover Search & Zero Empty Strip across Cine, TV, Deportes and Home', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'Mobile Header-Takeover layout applies to mobile viewports (360px-430px)');

    const routesToVerify: Array<{ path: string; urlPattern: RegExp; query: string }> = [
      { path: '/series', urlPattern: /\/(series|cine)/, query: 'Nocturno' },
      { path: '/canales', urlPattern: /\/(canales|directo|tv)/, query: 'Movistar' },
      { path: '/deportes', urlPattern: /\/deportes/, query: 'Barcelona' },
      { path: '/', urlPattern: /\/$/, query: 'LaLiga' },
    ];

    for (const target of routesToVerify) {
      await page.goto(target.path, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="app-main-header"]', { timeout: 15_000 });
      await dismissCookieBannerIfPresent(page);

      // 1. Zero empty black strip above section tabs/content on mobile
      if (target.path !== '/') {
        const headingVisible = await page.locator('.rtv-world-heading-row').first().isVisible().catch(() => false);
        expect(headingVisible, `${target.path} must not render an empty heading row on mobile`).toBe(false);
      }

      // 2. Tap header Search button -> main header & bottom nav hide, sticky takeover mounts at top
      const mainHeader = page.locator('[data-testid="app-main-header"]');
      const bottomNav = page.locator('.rtv-premium-bottom-nav');
      const searchBtn = page.locator('[data-testid="header-search-trigger"]').first();
      await assertUnobstructedControl(page, searchBtn, `Header search on ${target.path}`, {
        minHeight: 44,
        minWidth: 44,
      });
      await searchBtn.tap();

      const takeover = page.locator('[data-testid="mobile-search-takeover"]');
      await expect(takeover, `Takeover bar must appear on ${target.path}`).toBeVisible({ timeout: 5_000 });
      await expect(mainHeader, `Main header must hide during search on ${target.path}`).toBeHidden();
      await expect(bottomNav, `Bottom nav must hide during search on ${target.path}`).toBeHidden();

      const takeoverBox = await takeover.boundingBox();
      expect(takeoverBox, `Takeover bar bounding box missing on ${target.path}`).not.toBeNull();
      expect(
        takeoverBox!.y,
        `Takeover bar on ${target.path} must sit flush at top without wasted strip (y=${takeoverBox!.y})`
      ).toBeLessThanOrEqual(8);

      const input = takeover.locator('input[type="search"]');
      await expect(input).toBeVisible();
      await expect(input).toBeFocused();

      // 3. Type query -> clear button (X) clears text ONLY while keeping focus & takeover open
      await input.fill(target.query);
      const clearBtn = takeover.locator('[data-testid="mobile-search-clear"]');
      await expect(clearBtn).toBeVisible();
      await clearBtn.tap();
      await expect(input).toHaveValue('');
      await expect(input).toBeFocused();
      await expect(takeover).toBeVisible();

      // 4. Back arrow (<-) exits search mode cleanly, restores header & bottom nav, stays on section
      const backBtn = takeover.locator('[data-testid="mobile-search-back"]');
      await assertUnobstructedControl(page, backBtn, `Takeover back button on ${target.path}`, {
        minHeight: 44,
        minWidth: 44,
      });
      await backBtn.tap();

      await expect(takeover).toBeHidden();
      await expect(mainHeader).toBeVisible();
      await expect(bottomNav).toBeVisible();
      await expect(page).toHaveURL(target.urlPattern);
    }
  });
});
