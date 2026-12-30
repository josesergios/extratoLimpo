// @ts-check
const { test, expect } = require('@playwright/test');
const path = require('node:path');

const FIXTURE_CSV = path.join(__dirname, 'fixtures', 'novobanco_sample.csv');

test.describe('ExtratoLimpo PWA — End-to-End', () => {
  test.beforeEach(async ({ page }) => {
    // Block external Google Fonts in headless CI so offline/restricted envs stay fast and clean
    await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
    await page.goto('/');
  });

  test('loads initial sample state, goal progress, and triage badge', async ({ page }) => {
    await expect(page.locator('#month-total')).toHaveText('175,75\u00A0€');
    await expect(page.locator('#month-tx-count')).toHaveText('4 gastos');
    await expect(page.locator('#sample-banner')).toBeVisible();
    await expect(page.locator('#nav-triage-badge')).toHaveText('1');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(4);
  });

  test('imports Novo Banco CSV, deduplicates on re-import, and cascades triage rules', async ({ page }) => {
    // 1. Import Novo Banco CSV fixture (4 debits + 1 credit in Crédito column)
    await page.setInputFiles('#file-import-input', FIXTURE_CSV);
    await expect(page.locator('#modal-import')).toBeVisible();
    await expect(page.locator('#import-new-count')).toHaveText('5 novos');
    await expect(page.locator('#import-dup-count')).toHaveText('0 duplicados');
    await expect(page.locator('#import-pending-count')).toHaveText('2 p/ triagem');

    // Verify exact European decimal parsing (not 100x inflated)
    await expect(page.locator('#import-preview-list')).toContainText('-32,45');
    await expect(page.locator('#import-preview-list')).toContainText('-14,80');
    await expect(page.locator('#import-preview-list')).toContainText('-24,00');
    await expect(page.locator('#import-preview-list')).toContainText('-18,50');
    await expect(page.locator('#import-preview-list')).toContainText('+2100,00');

    await page.click('#btn-confirm-import');
    await expect(page.locator('#modal-import')).toBeHidden();
    await expect(page.locator('#toast-container')).toContainText('5 novos movimentos importados, 0 duplicados ignorados.');
    await expect(page.locator('#nav-triage-badge')).toHaveText('3');

    // 2. Re-import same CSV -> 100% deduplicated
    await page.setInputFiles('#file-import-input', FIXTURE_CSV);
    await expect(page.locator('#modal-import')).toBeVisible();
    await expect(page.locator('#import-new-count')).toHaveText('0 novos');
    await expect(page.locator('#import-dup-count')).toHaveText('5 duplicados');
    await expect(page.locator('#btn-confirm-import')).toBeDisabled();
    await page.click('#modal-import [data-close-modal="modal-import"]');

    // 3. Triagem: 1-tap categorization + automatic cascade rule
    await page.click('#nav-triagem');
    await expect(page.locator('#triage-list .triage-card')).toHaveCount(3);

    const tascaCard = page.locator('.triage-card', { hasText: 'Tasca Do Ze Lisboa' }).first();
    await expect(tascaCard.locator('.triage-rule-check')).toBeChecked();
    await expect(tascaCard.locator('.triage-keyword-input')).toHaveValue('tasca do ze');

    await tascaCard.locator('.cat-chip', { hasText: 'Alimentação' }).click();

    // Both Tasca Do Ze items must disappear immediately via cascade rule
    await expect(page.locator('#triage-list .triage-card')).toHaveCount(1);
    await expect(page.locator('#nav-triage-badge')).toHaveText('1');

    // 4. Verify rule persisted in Ajustes & totals in Resumo
    await page.click('#nav-ajustes');
    await expect(page.locator('#rules-list')).toContainText('tasca do ze');

    await page.click('#nav-resumo');
    await expect(page.locator('#month-total')).toHaveText('265,50\u00A0€');
    await expect(page.locator('#month-income')).toHaveText('+2100,00\u00A0€');
    await expect(page.locator('#month-tx-count')).toHaveText('8 gastos');

    // 5. Persistence across full page reload
    await page.reload();
    await expect(page.locator('#month-total')).toHaveText('265,50\u00A0€');
    await expect(page.locator('#nav-triage-badge')).toHaveText('1');
  });

  test('supports manual cash entry via FAB, editing goal, clearing samples, and CSV export', async ({ page }) => {
    // Clear samples first
    await page.click('#btn-clear-samples');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(0);
    await expect(page.locator('#sample-banner')).toBeHidden();

    // Add manual expense via FAB
    await page.click('#fab-add');
    await expect(page.locator('#modal-transaction')).toBeVisible();
    await page.fill('#tx-amount', '12.50');
    await page.fill('#tx-description', 'Café em dinheiro');
    await page.selectOption('#tx-category', 'Alimentação');
    await page.click('#btn-save-tx');

    await expect(page.locator('#month-total')).toHaveText('12,50\u00A0€');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(1);

    // Edit monthly goal
    await page.click('#btn-edit-goal');
    await page.fill('#goal-input', '500');
    await page.click('#form-goal button[type="submit"]');
    await expect(page.locator('#goal-value-label')).toHaveText('500,00\u00A0€');

    // Export CSV download in Ajustes
    await page.click('#nav-ajustes');
    const downloadPromise = page.waitForEvent('download');
    await page.click('#btn-export-csv');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^extratolimpo-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  test('configures Account Position (limit, accounting, holds) and logs manual income', async ({ page }) => {
    await page.click('#btn-edit-account');
    await expect(page.locator('#modal-account')).toBeVisible();
    await page.fill('#acc-limit-input', '1900');
    await page.fill('#acc-accounting-input', '-1265.97');
    await page.fill('#acc-holds-input', '99.19');
    await expect(page.locator('#acc-prev-owed')).toHaveText('1365,16\u00A0€');
    await expect(page.locator('#acc-prev-auth')).toHaveText('534,84\u00A0€');
    await page.click('#form-account button[type="submit"]');

    await expect(page.locator('#acc-owed-val')).toHaveText('1365,16\u00A0€');
    await expect(page.locator('#acc-authorized-val')).toHaveText('534,84\u00A0€');

    // Add manual income via FAB (+)
    await page.click('#fab-add');
    await page.click('#btn-type-credit');
    await page.fill('#tx-amount', '500');
    await page.fill('#tx-description', 'Transferência recebida');
    await page.click('#btn-save-tx');

    await expect(page.locator('#month-income')).toHaveText('+500,00\u00A0€');
    await expect(page.locator('#month-total')).toHaveText('175,75\u00A0€');

    // Dismiss toast immediately via close button
    const closeToastBtn = page.locator('#toast-container .toast-close').first();
    await expect(closeToastBtn).toBeVisible();
    await closeToastBtn.click();
    await expect(page.locator('#toast-container .toast')).toHaveCount(0);
  });
});
