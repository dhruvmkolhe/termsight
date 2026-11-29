import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-sm', width: 320, height: 568 },
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

test.describe('TermSight - Responsive Layout Across Screens', () => {
  for (const vp of VIEWPORTS) {
    test(`should have no horizontal overflow and usable layout on ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Single Audit Home & Results
      await page.goto('/');
      await expect(page.locator('header nav')).toBeVisible();
      await expect(page.locator('h1')).toBeVisible();

      const homeOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(homeOverflow.scrollWidth).toBeLessThanOrEqual(homeOverflow.innerWidth);

      // Load sample and run audit
      await page.getByRole('button', { name: /Sneaky AI SaaS/i }).first().click();
      await page.locator('#input-box').getByRole('button', { name: /Analyze Contract/i }).click();
      await expect(page.locator('#results')).toBeVisible({ timeout: 20000 });

      const resultsOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(resultsOverflow.scrollWidth).toBeLessThanOrEqual(resultsOverflow.innerWidth);

      // 2. Diff Mode
      await page.goto('/?mode=diff');
      await expect(page.locator('h1')).toContainText(/Compare Contract Versions/i);
      const diffOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(diffOverflow.scrollWidth).toBeLessThanOrEqual(diffOverflow.innerWidth);

      // 3. RAG Analyzer Mode
      await page.goto('/?mode=rag');
      await expect(page.getByText('Focal Sentences').first()).toBeVisible({ timeout: 10000 });
      const ragOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(ragOverflow.scrollWidth).toBeLessThanOrEqual(ragOverflow.innerWidth);

      // 4. Legal Page
      await page.goto('/privacy');
      await expect(page.getByText('1. Ephemeral Document Processing').first()).toBeVisible();
      const legalOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(legalOverflow.scrollWidth).toBeLessThanOrEqual(legalOverflow.innerWidth);
    });
  }
});
