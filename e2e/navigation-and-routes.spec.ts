import { test, expect } from '@playwright/test';

test.describe('TermSight - Navigation, Legal & 404 Routes', () => {
  test('should render standalone Privacy Policy page at /privacy', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page).toHaveTitle(/Privacy Policy — TermSight/i);
    await expect(page.getByText('1. Ephemeral Document Processing').first()).toBeVisible();
    await expect(page.getByText('2. Client-Side Privacy Shield').first()).toBeVisible();
  });

  test('should render standalone Terms of Use page at /terms', async ({ page }) => {
    await page.goto('/terms');
    await expect(page).toHaveTitle(/Terms of Use & Legal Disclaimer — TermSight/i);
    await expect(page.getByText(/Terms of Use & Disclaimer|Legal Notice/i).first()).toBeVisible();
  });

  test('should render 404 Not Found page for invalid routes and allow returning home', async ({ page }) => {
    await page.goto('/unknown-clause-path-404');
    await expect(page).toHaveTitle(/404 — Page Not Found | TermSight/i);
    await expect(page.getByText(/Error 404 · Uncharted Clause/i)).toBeVisible();

    const returnHomeBtn = page.getByRole('button', { name: /Return to Auditor/i });
    await expect(returnHomeBtn).toBeVisible();
    await returnHomeBtn.click();

    // Verify back on home page
    await expect(page.locator('h1')).toContainText('TermSight');
    await expect(page.getByText('You clicked accept.').first()).toBeVisible();
  });
});
