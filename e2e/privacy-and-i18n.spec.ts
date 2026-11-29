import { test, expect } from '@playwright/test';

test.describe('TermSight - Privacy Shield & Multilingual i18n', () => {
  test('should toggle Privacy Shield and display PII redaction badge for sensitive text', async ({ page }) => {
    await page.goto('/');

    const privacyBtn = page.getByRole('button', { name: /Privacy Shield/i });
    await expect(privacyBtn).toBeVisible();
    await expect(privacyBtn).toContainText(/OFF/i);

    // Toggle ON
    await privacyBtn.click();
    await expect(privacyBtn).toContainText(/ON/i);

    // Type text containing personal email, phone, and salary
    const textarea = page.locator('textarea');
    await textarea.fill('Contract between Alice Smith (alice@corp.io, tel: 555-839-2910) and Bob Jones for $75,000 per year.');

    // Verify PII badge appears
    await expect(page.getByText(/PII items will be redacted/i)).toBeVisible();
  });

  test('should switch language from English to Spanish and update UI text', async ({ page }) => {
    await page.goto('/');

    // Open language selector
    const langBtn = page.getByRole('button', { name: /Select language/i });
    await expect(langBtn).toBeVisible();
    await langBtn.click();

    // Select Español
    const spanishOption = page.getByRole('button', { name: /Español/i });
    await expect(spanishOption).toBeVisible();
    await spanishOption.click();

    // Verify UI translated: Header buttons and Hero text
    await expect(page.locator('header nav')).toContainText(/Auditar|Comparar/i);
    await expect(page.getByText('Hiciste clic en aceptar.').first()).toBeVisible();

    // Switch back to English
    await langBtn.click();
    const englishOption = page.getByRole('button', { name: /English/i });
    await englishOption.click();
    await expect(page.getByText('You clicked accept.').first()).toBeVisible();
  });
});
