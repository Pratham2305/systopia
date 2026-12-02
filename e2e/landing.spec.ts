import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Phase 0 landing page & theme verification', () => {
  test('renders landing page, runs deterministic mini-demo, and passes axe in light & dark mode', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/Systopia/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('buildings you can enter');

    // Interactive mini-demo: pause if playing, step deterministically, inject failure
    const pauseBtn = page.getByRole('button', { name: /Pause|Play/ });
    await expect(pauseBtn).toBeVisible();
    if ((await pauseBtn.textContent())?.includes('Pause')) {
      await pauseBtn.click();
    }

    const stepBtn = page.getByRole('button', { name: 'Step' });
    await stepBtn.click();
    await expect(page.getByText(/Request #1 arrived/)).toBeVisible();

    await page.getByRole('button', { name: 'Kill App B' }).click();
    await expect(page.getByRole('button', { name: 'Restore App B' })).toBeVisible();

    // Axe accessibility check in light mode
    const lightAxe = await new AxeBuilder({ page }).analyze();
    expect(lightAxe.violations).toEqual([]);

    // Toggle dark mode ("blueprint at night") and verify persistence across reload
    const themeToggle = page.locator('#theme-toggle');
    await themeToggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Axe accessibility check in dark mode
    const darkAxe = await new AxeBuilder({ page }).analyze();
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
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    const playBtn = page.getByRole('button', { name: 'Play' });
    await expect(playBtn).toBeVisible();
    await expect(playBtn).toHaveAttribute('aria-pressed', 'false');
  });

  test('navigates cleanly to all scaffold routes with HTTP 200 and zero axe violations', async ({
    page,
  }) => {
    for (const route of ['/world', '/learn', '/about', '/credits', '/privacy']) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations).toEqual([]);
    }
  });
});
