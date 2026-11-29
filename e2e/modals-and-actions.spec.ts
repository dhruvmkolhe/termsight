import { test, expect } from '@playwright/test';

test.describe('TermSight - Modals & Actionable Workflows', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Load sample preset and analyze
    await page.getByRole('button', { name: /Sneaky AI SaaS/i }).first().click();
    await page.locator('#input-box').getByRole('button', { name: /Analyze Contract/i }).click();
    await expect(page.locator('#results')).toBeVisible({ timeout: 20000 });
  });

  test('should open and interact with the Negotiate / Redline Modal', async ({ page }) => {
    // Find a counter-clause or redline button
    const negotiateBtn = page.getByRole('button', { name: /Counter-Clause|Redline/i }).first();
    await expect(negotiateBtn).toBeVisible();
    await negotiateBtn.click();

    // Verify modal appears
    await expect(page.getByText(/Counter-Proposal & Redline Generator/i)).toBeVisible();
    await expect(page.getByText(/Fair Replacement Redline Clause/i)).toBeVisible();
    await expect(page.getByText(/Ready-to-Send Email/i)).toBeVisible();

    // Close the modal
    const closeBtn = page.locator('div.fixed.inset-0').locator('button').filter({ has: page.locator('svg.lucide-x') }).first();
    await closeBtn.click();
    await expect(page.getByText(/Counter-Proposal & Redline Generator/i)).not.toBeVisible();
  });

  test('should open Legal Notices Modal and toggle notice types', async ({ page }) => {
    // Click Legal Notices button
    const noticesBtn = page.getByRole('button', { name: /Legal Notices/i }).first();
    await expect(noticesBtn).toBeVisible();
    await noticesBtn.click();

    // Verify Legal Notices modal
    const modal = page.locator('div.fixed.inset-0');
    await expect(modal.getByText(/1-Click Formal Legal Notices Generator/i)).toBeVisible();
    await expect(modal.getByRole('button', { name: /30-Day Arbitration Opt-Out/i })).toBeVisible();

    // Switch to GDPR / CCPA Data Purge tab
    const gdprTab = modal.getByRole('button', { name: /GDPR \/ CCPA Data Purge/i }).first();
    if (await gdprTab.isVisible()) {
      await gdprTab.click();
      await expect(modal.getByText(/GDPR \/ CCPA Data Erasure/i).first()).toBeVisible();
    }

    // Switch to Formal Cancellation tab
    const cancelTab = modal.getByRole('button', { name: /Formal Cancellation/i }).first();
    if (await cancelTab.isVisible()) {
      await cancelTab.click();
      await expect(modal.getByText(/Immediate Cancellation|Formal Cancellation/i).first()).toBeVisible();
    }

    // Close modal
    const closeBtn = modal.locator('button').filter({ has: page.locator('svg.lucide-x') }).first();
    await closeBtn.click();
    await expect(modal.getByText(/1-Click Formal Legal Notices Generator/i)).not.toBeVisible();
  });

  test('should open Share Audit Modal and display shareable summary', async ({ page }) => {
    const shareBtn = page.getByRole('button', { name: /Share/i }).first();
    await expect(shareBtn).toBeVisible();
    await shareBtn.click();

    await expect(page.getByText(/Share Audit Summary/i)).toBeVisible();

    // Close modal
    const closeBtn = page.locator('div.fixed.inset-0').locator('button').filter({ has: page.locator('svg.lucide-x') }).first();
    await closeBtn.click();
    await expect(page.getByText(/Share Audit Summary/i)).not.toBeVisible();
  });

  test('should trigger Copy Summary', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const copyBtn = page.getByRole('button', { name: /Copy summary/i }).first();
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();
    await expect(page.getByText(/Copied/i).first()).toBeVisible();
  });
});
