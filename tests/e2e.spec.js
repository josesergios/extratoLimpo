// @ts-check
const { test, expect } = require('@playwright/test');
const path = require('node:path');

const FIXTURE_CSV = path.join(__dirname, 'fixtures', 'novobanco_sample.csv');
const FIXTURE_PDF = path.join(__dirname, 'fixtures', 'novobanco_movimentos.pdf');
const FIXTURE_PDF_IMAGE = path.join(__dirname, 'fixtures', 'image_only.pdf');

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

  test('imports real Novo Banco Movimentos-EUR PDF, syncs account balances, and flags image-only PDFs', async ({ page }) => {
    await page.click('#btn-clear-samples');

    // 1. Upload realistic Movimentos - EUR PDF through real PDF.js
    await page.setInputFiles('#file-import-input', FIXTURE_PDF);
    await expect(page.locator('#modal-import')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#import-new-count')).toHaveText('3 novos');
    await expect(page.locator('#import-pending-count')).toHaveText('1 p/ triagem');
    await expect(page.locator('#import-preview-list')).toContainText('-25,50');
    await expect(page.locator('#import-preview-list')).toContainText('-40,00');
    await expect(page.locator('#import-preview-list')).toContainText('+150,00');
    await expect(page.locator('#import-sync-row')).toBeVisible();
    await expect(page.locator('#import-sync-account')).toBeChecked();

    await page.click('#btn-confirm-import');
    await expect(page.locator('#modal-import')).toBeHidden();

    // Verify Account Position synced from PDF Resumo de Conta
    await expect(page.locator('#acc-owed-val')).toHaveText('1365,16\u00A0€');
    await expect(page.locator('#acc-authorized-val')).toHaveText('534,84\u00A0€');
    await expect(page.locator('#month-total')).toHaveText('65,50\u00A0€');
    await expect(page.locator('#month-income')).toHaveText('+150,00\u00A0€');

    // Verify smart MBWay keyword in Triagem ("paulo p conce" instead of generic "trf imediata c")
    await page.click('#nav-triagem');
    await expect(page.locator('.triage-keyword-input').first()).toHaveValue('paulo p conce');

    // 2. Upload image-only PDF (no selectable text) -> specific image warning toast
    await page.setInputFiles('#file-import-input', FIXTURE_PDF_IMAGE);
    await expect(page.locator('#toast-container')).toContainText('Este PDF é uma imagem');
  });

  test('edits transactions in Triagem & Resumo without breaking deduplication, and restores deleted items via Undo', async ({ page }) => {
    await page.click('#btn-clear-samples');
    await page.setInputFiles('#file-import-input', FIXTURE_CSV);
    await expect(page.locator('#modal-import')).toBeVisible();
    await page.click('#btn-confirm-import');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(5);

    // 1. Rename in Triagem (live title update) & uncheck automatic rule
    await page.click('#nav-triagem');
    const firstCard = page.locator('#triage-list .triage-card').first();
    await firstCard.locator('.triage-name-input').fill('Almoço Tasca');
    await expect(firstCard.locator('.triage-desc')).toHaveText('Almoço Tasca');
    await firstCard.locator('.triage-rule-check').uncheck();
    await expect(firstCard.locator('.triage-keyword-input')).toBeDisabled();
    await firstCard.locator('.cat-chip', { hasText: 'Alimentação' }).click();

    // 2. Edit another imported transaction in Resumo modal
    await page.click('#nav-resumo');
    await expect(page.locator('#tx-list')).toContainText('Almoço Tasca');
    const pingoCard = page.locator('.tx-card', { hasText: 'Pingo Doce Chiado' }).first();
    await pingoCard.locator('.tx-action-btn.edit').click();
    await expect(page.locator('#modal-transaction')).toBeVisible();
    await page.fill('#tx-description', 'Supermercado Pingo Doce');
    await page.click('#btn-save-tx');
    await expect(page.locator('#tx-list')).toContainText('Supermercado Pingo Doce');

    // 3. Re-import same CSV -> still 100% deduplicated despite renaming in both Triagem & Resumo
    await page.setInputFiles('#file-import-input', FIXTURE_CSV);
    await expect(page.locator('#modal-import')).toBeVisible();
    await expect(page.locator('#import-new-count')).toHaveText('0 novos');
    await expect(page.locator('#import-dup-count')).toHaveText('5 duplicados');
    await page.click('#modal-import [data-close-modal="modal-import"]');

    // 4. Delete a transaction and restore via Undo ("Desfazer") button in toast
    await page.locator('.tx-card', { hasText: 'Supermercado Pingo Doce' }).locator('.tx-action-btn.delete').click();
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(4);
    const undoBtn = page.locator('#toast-container .toast-action', { hasText: 'Desfazer' });
    await expect(undoBtn).toBeVisible();
    await undoBtn.click();
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(5);
    await expect(page.locator('#tx-list')).toContainText('Supermercado Pingo Doce');
  });

  test('exports/imports sanitized JSON backup and preserves rules & limit on Limpar Dados', async ({ page }) => {
    // Set custom credit limit first
    await page.click('#btn-edit-account');
    await page.fill('#acc-limit-input', '2500');
    await page.fill('#acc-accounting-input', '-400');
    await page.fill('#acc-holds-input', '50');
    await page.click('#form-account button[type="submit"]');

    // Export JSON backup
    await page.click('#nav-ajustes');
    const dlPromise = page.waitForEvent('download');
    await page.click('#btn-backup-json');
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/^extratolimpo-backup-\d{4}-\d{2}-\d{2}\.json$/);

    // Import JSON backup containing mixed valid and malformed records (tests sanitization)
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const payload = {
      app: 'ExtratoLimpo',
      version: 2,
      monthlyGoal: 950,
      account: { creditLimit: 2500, accountingBalance: -400, pendingHolds: 50 },
      rules: [
        { keyword: 'mercadona teste', category: 'Alimentação' },
        { keyword: 'x', category: 'Alimentação' }, // invalid: < 2 chars
        { keyword: 'bad cat', category: 'CategoriaInexistente' } // invalid category
      ],
      transactions: [
        { id: 'ok_1', type: 'debit', date: `${ym}-15`, description: 'Mercadona Teste', amount: 42.1, category: 'Alimentação', hash: 'h_ok_1' },
        { id: 'bad_1', type: 'debit', date: 'not-a-date', description: 'Invalido', amount: 10, category: 'Outros' },
        { id: 'bad_2', type: 'debit', date: `${ym}-16`, description: '', amount: -5, category: 'Outros' }
      ]
    };

    await page.setInputFiles('#file-json-input', {
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(payload), 'utf8')
    });

    await expect(page.locator('#toast-container')).toContainText('Backup restaurado (1 lançamentos, 1 regras).');
    await expect(page.locator('#rules-list')).toContainText('mercadona teste');

    // Trigger Limpar Dados -> clears transactions & balances, PRESERVES rules & creditLimit
    page.once('dialog', (dialog) => dialog.accept());
    await page.click('#btn-clear-all');
    await expect(page.locator('#rules-list')).toContainText('mercadona teste');

    await page.click('#nav-resumo');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(0);
    await expect(page.locator('#acc-owed-val')).toHaveText('0,00\u00A0€');
    await expect(page.locator('#acc-limit-sub')).toContainText('Limite: 2500,00\u00A0€');
  });

  test('filters by category legend, navigates between months, and manages rules in Ajustes', async ({ page }) => {
    // 1. Category filter via chart legend
    await page.locator('#chart-legend .legend-item', { hasText: 'Alimentação' }).click();
    await expect(page.locator('#filter-bar')).toBeVisible();
    await expect(page.locator('#filter-category-name')).toContainText('Alimentação');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(1);

    await page.click('#btn-clear-filter');
    await expect(page.locator('#filter-bar')).toBeHidden();
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(4);

    // 2. Month navigation: add an expense in previous month and navigate back/forth
    const now = new Date();
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const prevISO = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}-15`;

    await page.click('#fab-add');
    await page.fill('#tx-amount', '33.00');
    await page.fill('#tx-description', 'Gasto Mês Anterior');
    await page.fill('#tx-date', prevISO);
    await page.click('#btn-save-tx');

    // Automatically switches to previous month showing only that transaction
    await expect(page.locator('#tx-list')).toContainText('Gasto Mês Anterior');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(1);

    // Return to current month via #btn-current-month
    await page.click('#btn-current-month');
    await expect(page.locator('#tx-list .tx-card')).toHaveCount(4);

    // Navigate back to previous month via #btn-prev-month
    await page.click('#btn-prev-month');
    await expect(page.locator('#tx-list')).toContainText('Gasto Mês Anterior');

    // 3. Rules CRUD in Ajustes (add, search, delete)
    await page.click('#nav-ajustes');
    await page.fill('#rule-keyword-input', 'ginasio fit');
    await page.selectOption('#rule-category-select', 'Saúde');
    await page.click('#form-add-rule button[type="submit"]');
    await page.fill('#rule-search-input', 'ginasio');
    await expect(page.locator('#rules-list .rule-item')).toHaveCount(1);
    await page.locator('[data-delete-rule="ginasio fit"]').click();
    await expect(page.locator('#rules-list')).toContainText('Nenhuma regra encontrada.');
  });

  test('reflects Cloud Sync states in UI and applies remote state including empty rules', async ({ page }) => {
    // Intercept real firebase-sync.js so we can test the app's cloud bridge deterministically offline
    await page.route('**/firebase-sync.js*', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: `
          window.__mockCloudHooks = null;
          window.ExtratoCloud = {
            registerHooks(cb) { window.__mockCloudHooks = cb; },
            isSignedIn() { return Boolean(window.__mockSignedIn); },
            getStatus() { return { mode: 'local' }; },
            signIn: async () => true,
            signOut: async () => {},
            pushState: () => {}
          };
          window.dispatchEvent(new Event('extratolimpo-cloud-ready'));
        `
      });
    });

    await page.goto('/');
    await expect(page.locator('#header-cloud-label')).toHaveText('Local');
    await expect(page.locator('#home-cloud-title')).toHaveText('Não sincronizado (Local)');

    // Transition: connecting -> synced
    await page.evaluate(() => {
      window.__mockSignedIn = true;
      window.__mockCloudHooks.onStatusChange({
        mode: 'synced',
        user: { uid: 'u1', email: 'teste@example.com', displayName: 'Utilizador Teste', photoURL: '' },
        message: 'Sincronizado na nuvem'
      });
    });

    await expect(page.locator('#header-cloud-label')).toHaveText('Sincronizado');
    await expect(page.locator('#home-cloud-title')).toHaveText('Sincronizado na nuvem');
    await expect(page.locator('#home-cloud-sub')).toHaveText('teste@example.com');

    // Apply remote state with empty rules array + 1 remote transaction
    const now = new Date();
    const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-10`;
    await page.evaluate((date) => {
      window.__mockCloudHooks.applyRemoteState({
        userDoc: {
          monthlyGoal: 1100,
          account: { creditLimit: 2000, accountingBalance: -100, pendingHolds: 0 },
          rules: []
        },
        transactions: [
          { id: 'remote_1', type: 'debit', date, description: 'Compra Remota', amount: 19.9, category: 'Lazer', hash: 'h_rem_1' }
        ]
      });
    }, todayISO);

    await expect(page.locator('#month-total')).toHaveText('19,90\u00A0€');
    await expect(page.locator('#tx-list')).toContainText('Compra Remota');

    // Verify Ajustes reflects cloud storage subtitle + 0 rules synced
    await page.click('#nav-ajustes');
    await expect(page.locator('#storage-mode-sub')).toHaveText('Sincronizado na nuvem privada + cópia local');
    await expect(page.locator('#rules-count-label')).toHaveText('0 regras ativas');
    await expect(page.locator('#cloud-user-email')).toHaveText('teste@example.com');

    // Transition: error state
    await page.evaluate(() => {
      window.__mockCloudHooks.onStatusChange({
        mode: 'error',
        user: { uid: 'u1', email: 'teste@example.com', displayName: 'Utilizador Teste', photoURL: '' },
        message: 'Erro de sincronização na nuvem'
      });
    });
    await expect(page.locator('#header-cloud-label')).toHaveText('Erro nuvem');
  });
});
