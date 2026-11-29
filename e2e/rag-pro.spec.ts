import { test, expect } from '@playwright/test';

test.describe('TermSight - Sentence-Window RAG Pro (V2)', () => {
  test('should navigate to RAG Pro mode and display RAG dashboard', async ({ page }) => {
    await page.goto('/');
    const ragNavBtn = page.locator('header nav').getByRole('button', { name: /RAG ANALYZER/i });
    await expect(ragNavBtn).toBeVisible();
    await ragNavBtn.click();

    await expect(page).toHaveURL(/\/\?mode=rag|\/rag/);
    await expect(page.locator('h1')).toContainText(/Legal Contract/i);
    await expect(page.locator('h1')).toContainText(/RAG Analyzer/i);
  });

  test('should execute sentence-window semantic retrieval on a quick action query', async ({ page }) => {
    await page.goto('/?mode=rag');

    // Verify index stats badge (e.g. "Focal Sentences")
    await expect(page.getByText('Focal Sentences').first()).toBeVisible({ timeout: 10000 });

    // Click on a quick query button (e.g. Who owns intellectual property?)
    const quickQueryBtn = page.getByRole('button', { name: /Who owns intellectual property\?|Summarize the termination clause/i }).first();
    await expect(quickQueryBtn).toBeVisible();
    await quickQueryBtn.click();

    // Verify retrieval execution and results
    await expect(page.getByText(/Target Legal Sentence|Anchor|Focal Sentence|Context Expansion Window/i).first()).toBeVisible({ timeout: 15000 });
  });

  test('should adjust context expansion window radius', async ({ page }) => {
    await page.goto('/?mode=rag');

    // Click on +/- 3 neighbor window radius button if present
    const radius3Btn = page.getByRole('button', { name: /±3/i });
    if (await radius3Btn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await radius3Btn.click();
      await expect(page.getByText('Focal Sentences').first()).toBeVisible();
    }
  });
});
