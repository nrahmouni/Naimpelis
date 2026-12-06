import { expect, test } from '@playwright/test';
import axe from 'axe-core';

test.describe('React & TS Architecture Lab E2E + A11y', () => {
  test('loads /react Dashboard & Bootcamp without console errors or horizontal overflow', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/react', { waitUntil: 'networkidle' });
    await expect(page.getByText('RiffanTV React Lab')).toBeVisible();
    await expect(page.getByTestId('dashboard-view')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);

    // Navigate to Bootcamp 6D and enroll
    await page.getByRole('button', { name: /Bootcamp 6D/i }).click();
    await expect(page.getByTestId('bootcamp-view')).toBeVisible();

    // Run axe-core accessibility audit inside root Lab container
    await page.addScriptTag({ content: axe.source });
    const a11yResults = await page.evaluate(async () => {
      const w = window as unknown as { axe: typeof axe };
      return w.axe.run('.rtv-react-lab-root', {
        rules: { 'color-contrast': { enabled: false } },
      });
    });
    expect(a11yResults.violations.filter((v) => v.impact === 'critical')).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('executes reference solution & passes AST + hidden tests in real browser sandbox', async ({ page }) => {
    await page.goto('/react?tab=lab', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Cargar Solución Ref.' }).click();
    await page.getByTestId('run-audit-btn').click();
    await expect(page.getByTestId('lab-passed-banner')).toBeVisible({ timeout: 20_000 });
  });

  test('runs /react/selfcheck suite SC-01..SC-10 to completion', async ({ page }) => {
    await page.goto('/react/selfcheck', { waitUntil: 'networkidle' });
    await page.getByTestId('run-selfcheck-btn').click();
    await expect(page.getByTestId('selfcheck-card-SC-10')).toContainText('PASSED', {
      timeout: 60_000,
    });
  });
});
