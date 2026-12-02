import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Phase 2 visualization engine & Tier-A flagships', () => {
  test('LoadBalancerSim: interactive controls, failure injection, share URL & 0 axe violations', async ({
    page,
  }) => {
    await page.goto('/learn/gateway/load-balancing');
    await expect(
      page.getByRole('heading', { name: 'Load Balancer Live Traffic Simulator' }),
    ).toBeVisible();

    const algoSelect = page.getByLabel('Routing policy', { exact: true });
    await algoSelect.selectOption('least-connections');
    await expect(algoSelect).toHaveValue('least-connections');

    // Failure injection: kill Server 1
    await page.getByRole('button', { name: 'Kill Server 1' }).click();
    await expect(page.getByRole('button', { name: 'Restore Server 1' })).toBeVisible();

    // Pause if running, step manually, open transcript
    const stepBtn = page.getByRole('button', { name: 'Step', exact: true });
    await stepBtn.click();
    await stepBtn.click();

    await page.getByRole('button', { name: 'Transcript' }).click();
    await expect(page.getByRole('heading', { name: 'Simulation event log' })).toBeVisible();
    await page.getByRole('button', { name: 'Hide transcript' }).click();

    // Share URL persistence (#s=...)
    await page.getByRole('button', { name: 'Share link' }).click();
    await expect(page.getByText(/updated/i)).toBeVisible();
    const sharedUrl = page.url();
    expect(sharedUrl).toContain('#s=');

    await page.goto(sharedUrl);
    await expect(page.getByLabel('Routing policy', { exact: true })).toHaveValue(
      'least-connections',
    );
    await expect(page.getByRole('button', { name: 'Restore Server 1' })).toBeVisible();

    // Desktop a11y
    const desktopAxe = await new AxeBuilder({ page }).analyze();
    expect(desktopAxe.violations).toEqual([]);

    // 360px mobile responsiveness check
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    const mobileAxe = await new AxeBuilder({ page }).analyze();
    expect(mobileAxe.violations).toEqual([]);
  });

  test('CacheAside ScenePlayer (Tier B) + CacheSim (Tier A) on caching-strategies', async ({
    page,
  }) => {
    await page.goto('/learn/speed/caching-strategies');

    await expect(
      page.getByRole('heading', { name: 'Cache-Aside (Lazy Population)' }),
    ).toBeVisible();

    // Switch ScenePlayer variant & step forward/back
    await page.getByRole('button', { name: 'Cache Miss & Fill' }).click();
    const sceneSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Cache-Aside (Lazy Population)' }),
    });
    await sceneSection.getByRole('button', { name: 'Step', exact: true }).click();
    await expect(sceneSection.getByText(/Step 2 of 5/)).toBeVisible();
    await sceneSection.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(sceneSection.getByText(/Step 1 of 5/)).toBeVisible();

    // CacheSim Tier A checks
    const simSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Cache Strategy & Hit-Ratio Simulator' }),
    });
    await simSection.scrollIntoViewIfNeeded();
    await simSection.getByLabel('Caching strategy', { exact: true }).selectOption('write-around');
    await simSection.getByRole('button', { name: 'Flush Cache (Cold Start)' }).click();
    await simSection.getByRole('button', { name: 'Step', exact: true }).click();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('RateLimiterSim on /learn/gateway/rate-limiting + boundary burst & dark mode axe', async ({
    page,
  }) => {
    await page.goto('/learn/gateway/rate-limiting');
    await expect(
      page.getByRole('heading', { name: 'Rate Limiter Algorithm Simulator' }),
    ).toBeVisible();

    await page.getByLabel('Limiter algorithm', { exact: true }).selectOption('fixed-window');
    await page.getByRole('button', { name: 'Boundary Burst Test (2x edge)' }).click();

    const stepBtn = page.getByRole('button', { name: 'Step', exact: true });
    for (let i = 0; i < 6; i += 1) {
      await stepBtn.click();
    }

    const lightAxe = await new AxeBuilder({ page }).analyze();
    expect(lightAxe.violations).toEqual([]);

    // Toggle dark mode and verify zero contrast/axe violations
    await page.locator('#theme-toggle').click();
    const darkAxe = await new AxeBuilder({ page }).analyze();
    expect(darkAxe.violations).toEqual([]);
  });

  test('respects prefers-reduced-motion: defaults paused in stepped mode', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/learn/gateway/load-balancing');

    await expect(page.getByText('Reduced motion: stepped mode')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Step', exact: true }).click();
    await expect(page.getByText(/Virtual clock:/)).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });
});
