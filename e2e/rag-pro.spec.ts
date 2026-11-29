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

  test('should adjust context expansion window radius and update displayed windows', async ({ page }) => {
    await page.goto('/?mode=rag');

    // Run a quick action query first
    const quickQueryBtn = page.getByRole('button', { name: /Who owns intellectual property\?/i }).first();
    await expect(quickQueryBtn).toBeVisible({ timeout: 10000 });
    await quickQueryBtn.click();

    await expect(page.getByText(/Expanded Sentence Window \(5 sentences context\)/i).first()).toBeVisible({ timeout: 15000 });

    // Switch to ±3 radius and verify the active retrieved window expands
    const radius3Btn = page.getByRole('button', { name: /±3/i });
    await expect(radius3Btn).toBeVisible();
    await radius3Btn.click();
    await expect(page.getByText(/Expanded Sentence Window \(7 sentences context\)/i).first()).toBeVisible({ timeout: 5000 });
  });

  test('should highlight exact matched sentence when jumping to document and support pasting custom text', async ({ page }) => {
    await page.goto('/?mode=rag');

    await page.getByRole('button', { name: /Paste Custom Text/i }).click();
    const textarea = page.locator('#rag-custom-paste');
    await textarea.fill(
      'SECTION 1. DATA OWNERSHIP\nAll uploaded customer models remain strictly owned by Customer Inc. Provider shall never train AI models on customer data.\n\nSECTION 2. LIABILITY\nTotal aggregate liability shall not exceed $50,000.00.'
    );
    await page.getByRole('button', { name: /Index Pasted Contract/i }).click();

    await expect(page.getByText(/Active Custom Document:/i)).toBeVisible();

    const searchBox = page.getByPlaceholder(/Ask any question/i);
    await searchBox.fill('Can they train AI on customer data?');
    await page.getByRole('button', { name: /Run RAG Query/i }).click();

    await expect(page.getByText(/Target Focal Sentence/i).first()).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Jump to Document/i }).first().click();

    const mark = page.locator('mark');
    await expect(mark).toBeVisible();
    await expect(mark).toContainText(/train AI models on customer data/i);
  });
});
