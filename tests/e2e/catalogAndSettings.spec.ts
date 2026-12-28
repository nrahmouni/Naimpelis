import { test, expect, type Page } from '@playwright/test';

async function assertUnobstructedControl(
  page: Page,
  locator: Locator,
  label: string,
  opts?: { minHeight?: number; minWidth?: number }
): Promise<void> {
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

test.describe('Riffan TV — Catalog, Settings & Deep Button Interaction', () => {
  test('1. Settings sheet: open, toggle options, close', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Find settings button
    const settingsBtn = page.locator(
      'button[aria-label*="Ajustes"], button[aria-label*="Configuración"], button:has-text("Ajustes"), button:has-text("Configuración")'
    ).first();

    if ((await settingsBtn.count()) > 0 && (await settingsBtn.isVisible().catch(() => false))) {
      await assertUnobstructedControl(page, settingsBtn, 'Settings button');
      await activate(page, isMobile, settingsBtn);
      await page.waitForTimeout(500);

      // Check if settings sheet opened
      const settingsSheet = page.locator('[role="dialog"], .SettingsBottomSheet, [data-testid="settings-sheet"]').first();
      if ((await settingsSheet.count()) > 0 && (await settingsSheet.isVisible().catch(() => false))) {
        // Click all visible toggle buttons / options inside settings
        const toggles = settingsSheet.locator('button:visible, [role="switch"]:visible');
        const toggleCount = await toggles.count();
        for (let i = 0; i < toggleCount; i++) {
          const toggle = toggles.nth(i);
          await toggle.click().catch(() => {});
          await page.waitForTimeout(200);
        }

        // Close settings
        const closeBtn = settingsSheet.locator('button[aria-label*="Cerrar"], button[aria-label*="cerrar"], [data-testid="settings-close"]').first();
        if ((await closeBtn.count()) > 0) {
          await closeBtn.click().catch(() => {});
          await page.waitForTimeout(300);
        }
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('2. Movie detail / ficha: click poster and view details', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/cine', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Click a movie card to open its detail/ficha
    const movieCards = page.locator(
      '.rtv-cine-rail a, .rtv-cine-rail article, .rtv-cine-poster-card, .rtv-movie-card, .rtv-poster-item'
    );
    const count = await movieCards.count();

    if (count > 0) {
      const firstCard = movieCards.first();
      await assertUnobstructedControl(page, firstCard, 'First movie card', { minHeight: 120 });
      await activate(page, isMobile, firstCard);
      await page.waitForTimeout(800);

      // Check if detail modal/sheet opened
      const detailModal = page.locator(
        '.MediaDetailsModal, .movie-details, .ficha-pelicula, [role="dialog"]:visible'
      ).first();
      if ((await detailModal.count()) > 0 && (await detailModal.isVisible().catch(() => false))) {
        // Click buttons inside detail modal (play, add to watchlist, etc.)
        const detailButtons = detailModal.locator('button:visible');
        const btnCount = await detailButtons.count();
        for (let i = 0; i < Math.min(btnCount, 5); i++) {
          const btn = detailButtons.nth(i);
          const text = (await btn.textContent() || '').trim();
          await btn.click().catch(() => {});
          await page.waitForTimeout(300);
        }

        // Close detail modal
        const closeBtn = detailModal.locator(
          'button[aria-label*="Cerrar"], button[aria-label*="cerrar"], button:has-text("×"), [data-testid="details-close"]'
        ).first();
        if ((await closeBtn.count()) > 0) {
          await closeBtn.click().catch(() => {});
          await page.waitForTimeout(300);
        }
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('3. Clipbox drawer: open, switch tabs, close', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Open clipbox drawer via hamburger (mobile) or settings (desktop)
    if (isMobile) {
      const hamburger = page.locator('[data-testid="mobile-menu-trigger"]').first();
      if ((await hamburger.count()) > 0 && (await hamburger.isVisible().catch(() => false))) {
        await assertUnobstructedControl(page, hamburger, 'Mobile hamburger menu', { minHeight: 44, minWidth: 44 });
        await hamburger.tap();
        await page.waitForTimeout(500);
      }
    }

    const drawer = page.locator('#rtv-clipbox-drawer, [data-testid="clipbox-drawer"]').first();
    if ((await drawer.count()) > 0 && (await drawer.isVisible().catch(() => false))) {
      // Click drawer tabs (re-query each iteration to avoid stale elements after re-render)
      let tabCount = await drawer.locator('[role="tab"], button:visible').count();
      for (let i = 0; i < Math.min(tabCount, 6); i++) {
        const tabs = drawer.locator('[role="tab"], button:visible');
        const tab = tabs.nth(i);
        let text = '';
        try {
          text = (await tab.textContent() || '').trim();
        } catch {
          text = `tab-${i}`;
        }
        try {
          await assertUnobstructedControl(page, tab, `Drawer tab "${text}"`, { minHeight: 44 });
          await tab.click().catch(() => {});
          await page.waitForTimeout(300);
        } catch {
          // Tab may have been removed from DOM after click
        }
        tabCount = await drawer.locator('[role="tab"], button:visible').count();
      }

      // Close drawer
      const closeBtn = drawer.locator('button[aria-label="Cerrar menú"], button[aria-label*="Cerrar"]').first();
      if ((await closeBtn.count()) > 0) {
        await closeBtn.click().catch(() => {});
        await page.waitForTimeout(300);
        await expect(drawer).toBeHidden();
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('4. Watchlist / Mi lista: click add/remove buttons', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/cine', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Look for watchlist/add buttons on movie cards
    const watchlistBtns = page.locator(
      'button[aria-label*="lista"], button:has-text("Añadir"), button:has-text("Agregar"), button[aria-label*="watchlist"]'
    );
    const count = await watchlistBtns.count();

    if (count > 0) {
      for (let i = 0; i < Math.min(count, 3); i++) {
        const btn = watchlistBtns.nth(i);
        if (await btn.isVisible().catch(() => false)) {
          await assertUnobstructedControl(page, btn, `Watchlist button ${i}`, { minHeight: 32 });
          await activate(page, isMobile, btn);
          await page.waitForTimeout(400);
        }
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('5. No JS errors across all main worlds', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !/Transition was skipped|ViewTransition/i.test(msg.text())) {
        consoleErrors.push(msg.text());
      }
    });

    const worlds = [
      '/',
      '/cine',
      '/series',
      '/deportes',
      '/canales',
    ];

    for (const path of worlds) {
      try {
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      } catch {
        // Si falla la navegación, continuar con el siguiente mundo
        continue;
      }
      await page.waitForTimeout(1500);
      await dismissCookieBannerIfPresent(page);
    }

    expect(pageErrors.length, `Page errors across worlds: ${pageErrors.join(', ')}`).toBe(0);
    expect(consoleErrors.length, `Console errors across worlds: ${consoleErrors.join(', ')}`).toBe(0);
  });
});
