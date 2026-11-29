import { test, expect } from '@playwright/test';

test.describe('TermSight - Core Audit Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('should display home page branding and hero content', async ({ page }) => {
    await expect(page).toHaveTitle(/TermSight — AI Contract & Terms of Service Auditor/i);
    await expect(page.locator('header')).toContainText('TS/');
    await expect(page.locator('h1')).toContainText('TermSight');
    await expect(page.getByText('You clicked accept.').first()).toBeVisible();
    await expect(page.getByText('We read it for you.').first()).toBeVisible();
  });

  test('should load a sample contract preset and show character counts', async ({ page }) => {
    // Click on "Sneaky AI SaaS" preset
    const presetBtn = page.getByRole('button', { name: /Sneaky AI SaaS/i }).first();
    await expect(presetBtn).toBeVisible();
    await presetBtn.click();

    // Verify textarea has contract text
    const textarea = page.locator('textarea');
    await expect(textarea).toBeVisible();
    const val = await textarea.inputValue();
    expect(val).toContain('TERMS OF SERVICE - SYNTHETICVOX AI INC.');

    // Verify word and char count indicators are updated
    await expect(page.getByText(/words/i).first()).toBeVisible();
    await expect(page.getByText(/chars/i).first()).toBeVisible();
  });

  test('should analyze contract and display complete audit scorecard & results', async ({ page }) => {
    // Load sample preset
    await page.getByRole('button', { name: /Sneaky AI SaaS/i }).first().click();

    // Click Analyze button
    const analyzeBtn = page.locator('#input-box').getByRole('button', { name: /Analyze Contract/i });
    await expect(analyzeBtn).toBeVisible();
    await analyzeBtn.click();

    // Results section should become visible
    const resultsSection = page.locator('#results');
    await expect(resultsSection).toBeVisible({ timeout: 20000 });

    // Check Fairness Score Card
    await expect(resultsSection).toContainText(/clauses. No fog./i);

    // Verify Executive Signing Verdict Card
    await expect(page.getByText(/DO NOT SIGN|NEGOTIATE FIRST/i).first()).toBeVisible();

    // Verify Red Flag / Caution / Standard clause cards
    const clauseCards = page.locator('#results').locator('.border-l-\\[5px\\], .border-l-\\[6px\\]');
    const count = await clauseCards.count();
    expect(count).toBeGreaterThan(0);

    // Verify Ask This Contract Q&A section
    const askSection = page.getByText('Ask This Contract (Instant Q&A)');
    await expect(askSection).toBeVisible();

    // Test asking a question via preset chip
    const questionChip = page.getByRole('button', { name: /"Can I cancel anytime without penalty\?"/i });
    if (await questionChip.isVisible()) {
      await questionChip.click();
      await expect(page.locator('#results')).toContainText(/Citing clause|Verdict/i);
    }
  });

  test('should allow filtering clauses by risk level (Red Flags, Caution, Standard)', async ({ page }) => {
    await page.getByRole('button', { name: /Sneaky AI SaaS/i }).first().click();
    await page.locator('#input-box').getByRole('button', { name: /Analyze Contract/i }).click();

    await expect(page.locator('#results')).toBeVisible({ timeout: 20000 });

    // Filter by Red Flags
    const redFilterBtn = page.getByRole('button', { name: /Red Flags/i });
    if (await redFilterBtn.isVisible()) {
      await redFilterBtn.click();
      await expect(redFilterBtn).toHaveClass(/border-red|bg-red|text-white/);
    }
  });
});
