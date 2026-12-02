import { expect, test } from '@playwright/test';
import { runAxe, waitForHydrated, waitForSaved } from './helpers.ts';

test.describe('Phase 1 content pipeline, topic template, progress & search', () => {
  test('navigates /learn -> topic -> quiz -> mark learned and persists across reload', async ({
    page,
  }) => {
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'System Design Topic Index',
    );

    const learnAxe = await runAxe(page);
    expect(learnAxe.violations).toEqual([]);

    await page.getByRole('link', { name: 'Load Balancing' }).click();
    await expect(page).toHaveURL(/\/learn\/gateway\/load-balancing\/?$/);

    // Visited state auto-recorded on topic visit after hydration & IDB init
    const chip = page.getByTestId('topic-progress-chip');
    await waitForHydrated(chip);
    await expect(chip).toContainText('Visited');

    // Complete MCQ questions after Quiz hydrates
    const quiz = page.getByTestId('topic-quiz');
    await waitForHydrated(quiz);

    await quiz.getByRole('button', { name: 'Least-connections' }).click();
    await quiz
      .getByRole('button', {
        name: 'To route requests based on HTTP URL paths, headers, or cookies',
      })
      .click();
    await expect(quiz.getByText('Score: 2/2 (2 answered)')).toBeVisible();
    await waitForSaved(quiz);

    // Mark as learned after footer actions hydrate & finish saving to IndexedDB
    const footer = page.getByTestId('topic-footer-actions');
    await waitForHydrated(footer);
    await footer.getByRole('button', { name: 'Mark as learned' }).click();
    await expect(footer.getByRole('button', { name: 'Marked as learned' })).toBeVisible();
    await expect(chip).toContainText('Learned');
    await waitForSaved(footer);

    // Verify persistence across reload
    await page.reload();
    const reloadedChip = page.getByTestId('topic-progress-chip');
    await waitForHydrated(reloadedChip);
    await expect(reloadedChip).toContainText('Learned');
    await expect(page.getByText('Quiz best: 100%')).toBeVisible();

    // Verify zero axe violations on topic page
    const topicAxe = await runAxe(page);
    expect(topicAxe.violations).toEqual([]);
  });

  test('opens Ctrl+K command palette, searches topics, and navigates via keyboard', async ({
    page,
  }) => {
    await page.goto('/learn');
    await waitForHydrated(page.getByTestId('command-palette-trigger'));
    await page.keyboard.press('Control+k');

    const dialog = page.getByRole('dialog', { name: 'Search topics' });
    await expect(dialog).toBeVisible();

    const input = page.getByLabel('Search topics, tags, or districts');
    await input.fill('CAP');
    await expect(dialog.getByRole('link', { name: /CAP Theorem/ })).toBeVisible();

    await input.press('Enter');
    await expect(page).toHaveURL(/\/learn\/consensus\/cap-theorem\/?$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('CAP Theorem');
  });
});
