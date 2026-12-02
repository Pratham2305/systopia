import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Phase 1 content pipeline, topic template, progress & search', () => {
  test('navigates /learn -> topic -> quiz -> mark learned and persists across reload', async ({
    page,
  }) => {
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'System Design Topic Index',
    );

    const learnAxe = await new AxeBuilder({ page }).analyze();
    expect(learnAxe.violations).toEqual([]);

    await page.getByRole('link', { name: 'Load Balancing' }).click();
    await expect(page).toHaveURL(/\/learn\/gateway\/load-balancing\/?$/);

    // Visited state auto-recorded on topic visit
    const chip = page.getByTestId('topic-progress-chip');
    await expect(chip).toContainText('Visited');

    // Complete MCQ questions (scroll down to trigger client:visible hydration)
    const quizHeading = page.getByRole('heading', { name: 'Verify your understanding' });
    await quizHeading.scrollIntoViewIfNeeded();

    await page.getByRole('button', { name: 'Least-connections' }).click();
    await page
      .getByRole('button', {
        name: 'To route requests based on HTTP URL paths, headers, or cookies',
      })
      .click();
    await expect(page.getByText('Score: 2/2 (2 answered)')).toBeVisible();

    // Mark as learned
    const learnBtn = page.getByRole('button', { name: 'Mark as learned' });
    await learnBtn.scrollIntoViewIfNeeded();
    await learnBtn.click();
    await expect(page.getByRole('button', { name: 'Marked as learned' })).toBeVisible();
    await expect(chip).toContainText('Learned');

    // Verify persistence across reload
    await page.reload();
    await expect(page.getByTestId('topic-progress-chip')).toContainText('Learned');
    await expect(page.getByText('Quiz best: 100%')).toBeVisible();

    // Verify zero axe violations on topic page
    const topicAxe = await new AxeBuilder({ page }).analyze();
    expect(topicAxe.violations).toEqual([]);
  });

  test('opens Ctrl+K command palette, searches topics, and navigates via keyboard', async ({
    page,
  }) => {
    await page.goto('/learn');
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
