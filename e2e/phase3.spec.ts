import { expect, test } from '@playwright/test';
import {
  attachErrorCollector,
  runAxe,
  toggleTheme,
  waitForHydrated,
  waitForWorldReady,
} from './helpers.ts';

test.describe('Phase 3 walkable Phaser 3 world map', () => {
  test('loads world, completes 3-step tour, walks via keyboard, fast-travels, enters building, and returns to same door', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/world');

    const root = await waitForWorldReady(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Foundations Village');

    // First-visit 3-step guided tour appears and persists completion
    const tour = page.getByTestId('world-guided-tour');
    await expect(tour).toBeVisible();
    await expect(tour).toContainText('Step 1 of 3');
    await page.getByTestId('tour-next').click();
    await expect(tour).toContainText('Step 2 of 3');
    await page.getByTestId('tour-next').click();
    await expect(tour).toContainText('Step 3 of 3');
    await page.getByTestId('tour-next').click();
    await expect(tour).toBeHidden();

    // Keyboard movement inside role="application" region updates tile coordinates
    const canvasRegion = page.getByTestId('world-canvas-region');
    await canvasRegion.focus();
    const initialTile = await root.getAttribute('data-player-tile');
    await page.keyboard.down('ArrowUp');
    await expect(root).not.toHaveAttribute('data-player-tile', initialTile ?? '', {
      timeout: 5000,
    });
    await page.keyboard.up('ArrowUp');

    // Esc releases focus from map region to List view link
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('world-list-view-link')).toBeFocused();

    // Fast-travel via Ctrl+K palette directly to Load Balancing doorway
    await waitForHydrated(page.getByTestId('command-palette-trigger'));
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Search topics' });
    await expect(dialog).toBeVisible();
    const searchInput = page.getByLabel('Search topics, tags, or districts');
    await searchInput.fill('Load Balancing');
    await expect(dialog.getByRole('button', { name: /Load Balancing/ })).toBeVisible();
    await searchInput.press('Enter');

    await expect(dialog).toBeHidden();
    await expect(root).toHaveAttribute('data-nearby-topic', 'load-balancing');
    await expect(page.getByTestId('world-proximity')).toContainText('At door: Load Balancing');

    // Enter building with Enter key -> navigates to topic page
    await canvasRegion.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/learn\/gateway\/load-balancing\/?$/);

    // Round-trip back via "Back to World Map" restores avatar at Load Balancing's door
    await page.getByTestId('back-to-world-link').click();
    await expect(page).toHaveURL(/\/world\?focus=load-balancing/);
    const focusedRoot = await waitForWorldReady(page);
    await expect(focusedRoot).toHaveAttribute('data-nearby-topic', 'load-balancing');
    await expect(page.getByTestId('world-proximity')).toContainText('At door: Load Balancing');
    await expect(page.getByTestId('world-guided-tour')).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('verifies list-view parity, placeholders, lite mode, and 0 axe violations in light, dark, and mobile viewports', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/world');
    const root = await waitForWorldReady(page);

    // Visually hidden DOM mirror must expose all live topics + Coming soon placeholders
    const srList = page.getByTestId('world-sr-list');
    await expect(srList.getByRole('link', { name: /Load Balancing/ })).toHaveAttribute(
      'href',
      '/learn/gateway/load-balancing',
    );
    await expect(srList.getByRole('link', { name: /Caching Strategies/ })).toHaveAttribute(
      'href',
      '/learn/speed/caching-strategies',
    );
    await expect(srList.getByText(/Coming soon/).first()).toBeAttached();

    // Jump via district minimap button updates active district heading
    await page.getByRole('button', { name: /^Speed / }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Speed Meadow');

    // Lite mode toggle updates root state
    await page.getByTestId('world-lite-toggle').click();
    await expect(root).toHaveAttribute('data-lite-mode', 'true');

    // Dismiss tour before scanning full UI contrast in light + dark themes
    await page.getByTestId('tour-skip').click();

    const lightAxe = await runAxe(page);
    expect(lightAxe.violations).toEqual([]);

    await toggleTheme(page, 'dark');
    const darkAxe = await runAxe(page);
    expect(darkAxe.violations).toEqual([]);

    // Mobile 360px overflow & a11y check
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    const mobileAxe = await runAxe(page);
    expect(mobileAxe.violations).toEqual([]);

    expect(errors).toEqual([]);
  });

  test('runs cleanly under 4x CPU throttling and reduced-motion', async ({ page, context }) => {
    const errors = attachErrorCollector(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    await page.goto('/world?focus=caching-strategies');
    const root = await waitForWorldReady(page);
    await expect(root).toHaveAttribute('data-nearby-topic', 'caching-strategies');
    await expect(page.getByTestId('world-enter-link')).toHaveAttribute(
      'href',
      '/learn/speed/caching-strategies',
    );

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    expect(errors).toEqual([]);
  });
});
