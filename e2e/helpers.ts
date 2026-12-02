import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

export async function waitForHydrated(locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toHaveAttribute('data-hydrated', 'true');
}

export async function waitForViz(_page: Page, section: Locator): Promise<void> {
  await section.scrollIntoViewIfNeeded();
  await expect(section).toHaveAttribute('data-hydrated', 'true');
  await expect(section).toHaveAttribute('aria-busy', 'false');
  await expect(section.getByRole('button', { name: 'Step', exact: true })).toBeEnabled();
}

export async function waitForWorldReady(page: Page): Promise<Locator> {
  const root = page.getByTestId('world-root');
  await expect(root).toBeVisible({ timeout: 15_000 });
  await expect(root).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  return root;
}

export async function waitForSaved(locator: Locator): Promise<void> {
  await expect(locator).toHaveAttribute('data-saving', 'false');
}

export async function waitForAnimationsSettled(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      !document.documentElement.classList.contains('theme-switching') &&
      document.getAnimations().length === 0,
  );
}

export async function toggleTheme(page: Page, target: 'dark' | 'light'): Promise<void> {
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', target);
  await waitForAnimationsSettled(page);
}

export async function runAxe(page: Page) {
  await waitForAnimationsSettled(page);
  return new AxeBuilder({ page }).analyze();
}

export function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error' || (type === 'warning' && /hydrat/i.test(text))) {
      errors.push(`[${type}] ${text}`);
    }
  });
  return errors;
}
