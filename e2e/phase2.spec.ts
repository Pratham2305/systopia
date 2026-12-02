import { expect, test } from '@playwright/test';
import { attachErrorCollector, runAxe, toggleTheme, waitForViz } from './helpers.ts';

test.describe('Phase 2 visualization engine & Tier-A flagships', () => {
  test('LoadBalancerSim: interactive controls, failure injection, share URL & 0 axe violations', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/learn/gateway/load-balancing');

    const simSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Load Balancer Live Traffic Simulator' }),
    });
    await waitForViz(page, simSection);

    const algoSelect = simSection.getByLabel('Routing policy', { exact: true });
    await algoSelect.selectOption('least-connections');
    await expect(algoSelect).toHaveValue('least-connections');

    // Failure injection: kill Server 1
    await simSection.getByRole('button', { name: 'Kill Server 1' }).click();
    await expect(simSection.getByRole('button', { name: 'Restore Server 1' })).toBeVisible();

    // Step manually and open transcript
    const stepBtn = simSection.getByRole('button', { name: 'Step', exact: true });
    await stepBtn.click();
    await stepBtn.click();

    await simSection.getByRole('button', { name: 'Transcript' }).click();
    await expect(simSection.getByRole('heading', { name: 'Simulation event log' })).toBeVisible();
    await simSection.getByRole('button', { name: 'Hide transcript' }).click();

    // Share URL persistence (#s=...)
    await simSection.getByRole('button', { name: 'Share link' }).click();
    await expect(simSection.getByText(/updated/i)).toBeVisible();
    const sharedUrl = page.url();
    expect(sharedUrl).toContain('#s=');

    await page.goto(sharedUrl);
    await waitForViz(page, simSection);
    await expect(simSection.getByLabel('Routing policy', { exact: true })).toHaveValue(
      'least-connections',
    );
    await expect(simSection.getByRole('button', { name: 'Restore Server 1' })).toBeVisible();

    // Desktop a11y
    const desktopAxe = await runAxe(page);
    expect(desktopAxe.violations).toEqual([]);

    // 360px mobile responsiveness check
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    const mobileAxe = await runAxe(page);
    expect(mobileAxe.violations).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('CacheAside ScenePlayer (Tier B) + CacheSim (Tier A) on caching-strategies', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/learn/speed/caching-strategies');

    const sceneSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Cache-Aside (Lazy Population)' }),
    });
    await waitForViz(page, sceneSection);

    // Switch ScenePlayer variant & step forward/back
    await sceneSection.getByRole('button', { name: 'Cache Miss & Fill' }).click();
    await sceneSection.getByRole('button', { name: 'Step', exact: true }).click();
    await expect(sceneSection.getByText(/Step 2 of 5/)).toBeVisible();
    await sceneSection.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(sceneSection.getByText(/Step 1 of 5/)).toBeVisible();

    // CacheSim Tier A (uses client:visible; waitForViz scrolls into view and waits for data-hydrated)
    const simSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Cache Strategy & Hit-Ratio Simulator' }),
    });
    await waitForViz(page, simSection);

    await simSection.getByLabel('Caching strategy', { exact: true }).selectOption('write-around');
    await simSection.getByRole('button', { name: 'Flush Cache (Cold Start)' }).click();
    await simSection.getByRole('button', { name: 'Step', exact: true }).click();

    const axe = await runAxe(page);
    expect(axe.violations).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('RateLimiterSim on /learn/gateway/rate-limiting + boundary burst & dark mode axe', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/learn/gateway/rate-limiting');

    const simSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Rate Limiter Algorithm Simulator' }),
    });
    await waitForViz(page, simSection);

    await simSection.getByLabel('Limiter algorithm', { exact: true }).selectOption('fixed-window');
    await simSection.getByRole('button', { name: 'Boundary Burst Test (2x edge)' }).click();

    const stepBtn = simSection.getByRole('button', { name: 'Step', exact: true });
    for (let i = 0; i < 6; i += 1) {
      await stepBtn.click();
    }

    const lightAxe = await runAxe(page);
    expect(lightAxe.violations).toEqual([]);

    // Toggle dark mode cleanly (zero transition-in-flight colors) and verify zero contrast/axe violations
    await toggleTheme(page, 'dark');
    const darkAxe = await runAxe(page);
    expect(darkAxe.violations).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('respects prefers-reduced-motion: defaults paused in stepped mode', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/learn/gateway/load-balancing');

    const simSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Load Balancer Live Traffic Simulator' }),
    });
    await waitForViz(page, simSection);

    await expect(simSection.getByText('Reduced motion: stepped mode')).toBeVisible();
    await expect(simSection.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

    await simSection.getByRole('button', { name: 'Step', exact: true }).click();
    await expect(simSection.getByText(/Virtual clock:/)).toBeVisible();

    const axe = await runAxe(page);
    expect(axe.violations).toEqual([]);
    expect(errors).toEqual([]);
  });
});
