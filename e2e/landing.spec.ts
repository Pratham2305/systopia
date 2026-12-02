import { expect, test } from '@playwright/test';
import { attachErrorCollector, runAxe, toggleTheme, waitForViz } from './helpers.ts';

test.describe('Phase 0 landing page & theme verification', () => {
  test('renders landing page, runs deterministic mini-demo, and passes axe in light & dark mode', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);

    await page.goto('/');
    await expect(page).toHaveTitle(/Systopia/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('buildings you can enter');

    // Interactive mini-demo: wait for hydration, pause if playing, step deterministically, inject failure
    const demo = page.getByTestId('request-flow-demo');
    await waitForViz(page, demo);

    const pauseBtn = demo.getByRole('button', { name: /Pause|Play/ });
    if ((await pauseBtn.textContent())?.includes('Pause')) {
      await pauseBtn.click();
    }

    const stepBtn = demo.getByRole('button', { name: 'Step' });
    await stepBtn.click();
    await expect(demo.getByText(/Request #1 arrived/)).toBeVisible();

    await demo.getByRole('button', { name: 'Kill App B' }).click();
    await expect(demo.getByRole('button', { name: 'Restore App B' })).toBeVisible();

    // Axe accessibility check in light mode
    const lightAxe = await runAxe(page);
    expect(lightAxe.violations).toEqual([]);

    // Toggle dark mode ("blueprint at night") and verify persistence across reload
    await toggleTheme(page, 'dark');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Axe accessibility check in dark mode
    const darkAxe = await runAxe(page);
    expect(darkAxe.violations).toEqual([]);

    expect(errors).toEqual([]);
  });

  test('supports 360px mobile viewport without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('respects prefers-reduced-motion by pausing auto-playback', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    const demo = page.getByTestId('request-flow-demo');
    await waitForViz(page, demo);

    const playBtn = demo.getByRole('button', { name: 'Play' });
    await expect(playBtn).toBeVisible();
    await expect(playBtn).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('navigates cleanly to all scaffold routes with HTTP 200 and zero axe violations', async ({
    page,
  }) => {
    for (const route of ['/world', '/learn', '/about', '/credits', '/privacy']) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      const axe = await runAxe(page);
      expect(axe.violations).toEqual([]);
    }
  });
});
