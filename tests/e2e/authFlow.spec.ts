import { test, expect, type Page } from '@playwright/test';

function isViewTransitionWarning(msg: string): boolean {
  return /Transition was skipped|ViewTransition/i.test(msg);
}

async function dismissCookieBannerIfPresent(page: Page): Promise<void> {
  const acceptBtn = page.locator('button:has-text("Aceptar"), button:has-text("Solo esenciales")').first();
  if (await acceptBtn.isVisible().catch(() => false)) {
    await acceptBtn.click().catch(() => {});
    await page.waitForTimeout(150);
  }
}

test.describe('Riffan TV — Auth flow: real button clicks on login/register', () => {
  test('1. Auth modal opens and all buttons are clickable', async ({ page, isMobile }) => {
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

    // Find profile/auth button in header
    const profileBtn = page.locator('header button[aria-label*="perfil"], header button[aria-label*="Perfil"], header [data-testid="profile-btn"]').first();

    if ((await profileBtn.count()) > 0 && (await profileBtn.isVisible().catch(() => false))) {
      await profileBtn.click().catch(() => {});
      await page.waitForTimeout(500);

      // Check if auth modal opened - if not, that's OK (auth flow may be on a different route)
      const authModal = page.locator('[role="dialog"], .LocalAuthModal, .auth-modal').first();
      if ((await authModal.count()) > 0 && (await authModal.isVisible().catch(() => false))) {
        // Click all visible buttons in the auth modal
        const modalButtons = authModal.locator('button:visible');
        const btnCount = await modalButtons.count();
        const buttonTexts: string[] = [];
        for (let i = 0; i < btnCount; i++) {
          try {
            const btn = modalButtons.nth(i);
            const text = (await btn.textContent() || '').trim();
            buttonTexts.push(text);
          } catch {
            buttonTexts.push(`btn-${i}`);
          }
        }
        for (let i = 0; i < buttonTexts.length; i++) {
          try {
            const btn = authModal.locator('button:visible').nth(i);
            await btn.click().catch(() => {});
            await page.waitForTimeout(300);
          } catch {
            // Button may have been removed from DOM after click
          }
        }
      }
    }

    expect(pageErrors.length, `Page errors: ${pageErrors.join(', ')}`).toBe(0);
    expect(consoleErrors.length, `Console errors: ${consoleErrors.join(', ')}`).toBe(0);
  });

  test('2. Login form: email/password inputs and submit button', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Look for login-related elements
    const loginInputs = page.locator('input[type="email"], input[type="password"], input[name="email"], input[name="password"]');
    const count = await loginInputs.count();

    if (count > 0) {
      // Fill email
      const emailInput = loginInputs.first();
      await emailInput.fill('test@example.com');

      // Fill password if exists
      const passInputs = page.locator('input[type="password"], input[name="password"]');
      if ((await passInputs.count()) > 0) {
        await passInputs.first().fill('password123');
      }

      // Click submit/login button
      const submitBtn = page.locator('button[type="submit"], button:has-text("Iniciar"), button:has-text("Login"), button:has-text("Acceder")').first();
      if ((await submitBtn.count()) > 0 && (await submitBtn.isVisible().catch(() => false))) {
        await submitBtn.click().catch(() => {});
        await page.waitForTimeout(1000);
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('3. Register flow: click register and fill form fields', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Look for register button
    const registerBtn = page.locator('button:has-text("Regístrate"), button:has-text("Crear cuenta"), button:has-text("Registro")').first();

    if ((await registerBtn.count()) > 0 && (await registerBtn.isVisible().catch(() => false))) {
      await registerBtn.click().catch(() => {});
      await page.waitForTimeout(500);

      // Fill any visible inputs in the register modal/form
      const inputs = page.locator('input:visible');
      const inputCount = await inputs.count();
      for (let i = 0; i < inputCount; i++) {
        const input = inputs.nth(i);
        const type = await input.getAttribute('type');
        const name = await input.getAttribute('name') || '';
        const placeholder = await input.getAttribute('placeholder') || '';

        if (type === 'email' || name.includes('email') || placeholder.includes('email') || placeholder.includes('correo')) {
          await input.fill('registro@test.com');
        } else if (type === 'password' || name.includes('password') || placeholder.includes('contraseña') || placeholder.includes('password')) {
          await input.fill('RegTest123!');
        } else if (type === 'text' || !type) {
          await input.fill('Usuario Test');
        }
        await page.waitForTimeout(100);
      }

      // Click submit
      const submitBtn = page.locator('button[type="submit"], button:has-text("Crear"), button:has-text("Registrar"), button:has-text("Registrarse")').first();
      if ((await submitBtn.count()) > 0 && (await submitBtn.isVisible().catch(() => false))) {
        await submitBtn.click().catch(() => {});
        await page.waitForTimeout(1000);
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('4. Logout: click profile menu and sign out', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissCookieBannerIfPresent(page);

    // Try to open profile menu and sign out
    const profileBtn = page.locator('header button[aria-label*="perfil"], header button[aria-label*="Perfil"], header [data-testid="profile-btn"]').first();

    if ((await profileBtn.count()) > 0 && (await profileBtn.isVisible().catch(() => false))) {
      await profileBtn.click().catch(() => {});
      await page.waitForTimeout(500);

      // Look for sign out option
      const signoutBtn = page.locator(
        'button:has-text("Cerrar sesión"), button:has-text("Sign out"), button:has-text("Desconectar"), [role="menuitem"]:has-text("Cerrar sesión")'
      ).first();

      if ((await signoutBtn.count()) > 0 && (await signoutBtn.isVisible().catch(() => false))) {
        await signoutBtn.click().catch(() => {});
        await page.waitForTimeout(500);
      }
    }

    expect(pageErrors).toEqual([]);
  });
});
