import { test, expect } from '@playwright/test';

test.describe('TermSight - Contract Diff (Compare) Mode', () => {
  test('should navigate to Diff mode via header button', async ({ page }) => {
    await page.goto('/');
    const diffNavBtn = page.locator('header nav').getByRole('button', { name: /Diff/i });
    await expect(diffNavBtn).toBeVisible();
    await diffNavBtn.click();

    await expect(page).toHaveURL(/\/\?mode=diff|\/diff/);
    await expect(page.locator('h1')).toContainText(/Compare Contract Versions/i);
    await expect(page.getByText('Original Terms (Version 1)')).toBeVisible();
    await expect(page.getByText('Updated / Renewal Terms (Version 2)')).toBeVisible();
  });

  test('should load diff preset and execute version comparison', async ({ page }) => {
    await page.goto('/?mode=diff');

    // Load sample diff preset
    const loadSampleBtn = page.getByRole('button', { name: /Load Sample Diff/i });
    await expect(loadSampleBtn).toBeVisible();
    await loadSampleBtn.click();

    // Verify textareas populated
    const textareas = page.locator('textarea');
    await expect(textareas).toHaveCount(2);
    expect(await textareas.nth(0).inputValue()).not.toBe('');
    expect(await textareas.nth(1).inputValue()).not.toBe('');

    // Click Compare Versions button
    const compareBtn = page.getByRole('button', { name: /Compare Both Versions|Compare Versions/i }).first();
    await expect(compareBtn).toBeVisible();
    await compareBtn.click();

    // Verify ContractDiffView renders
    await expect(page.getByText('Contract Version Comparison (Diff)')).toBeVisible({ timeout: 25000 });
    await expect(page.getByText('Version 1 (Original)')).toBeVisible();
    await expect(page.getByText('Version 2 (Renewal / Updated)')).toBeVisible();
    await expect(page.getByText('Fairness Shift')).toBeVisible();

    // Verify clause diff breakdown
    await expect(page.getByText(/New & Modified Risk Clauses in Updated Terms/i)).toBeVisible();
  });
});
