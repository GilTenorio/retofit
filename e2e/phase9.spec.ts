import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { login, unique, visible } from './helpers';

test('el superadministrador ve el panel y publica un aviso para todos', async ({ page, browserName }) => {
  await login(page, 'dario@demo.local');
  await page.goto('#/tabs/profile');
  await visible(page, '[data-testid=admin-link]').click();
  await expect(page).toHaveURL(/#\/admin/);
  await expect(visible(page, '[data-testid=admin-stats]')).toContainText('Usuarios');
  if (browserName === 'chromium') {
    await page.waitForTimeout(600);
    const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('.ion-page:not(.ion-page-hidden):not([aria-hidden=true])').analyze();
    const serious = a11y.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id);
    expect(serious, serious.join(', ')).toEqual([]);
  }

  await visible(page, '[data-testid=admin-users-tab]').click();
  await visible(page, 'ion-searchbar input').fill('beto@demo');
  await expect(visible(page, '[data-testid=admin-user-list] li')).toHaveCount(1);
  await expect(visible(page, '[data-testid=admin-user-list]')).toContainText('beto@demo.local');

  await visible(page, '[data-testid=admin-challenges-tab]').click();
  await expect(visible(page, '[data-testid=admin-challenge-list] li').first()).toBeVisible();

  const text = unique('Aviso de prueba');
  await visible(page, '[data-testid=admin-settings-tab]').click();
  const es = visible(page, '[data-testid=admin-announcement-es] textarea');
  await es.fill(text);
  await visible(page, '[data-testid=admin-save-settings]').click();
  await expect(page.locator('ion-toast', { hasText: 'Cambios guardados' })).toBeVisible();

  await page.goto('#/tabs/home');
  await expect(visible(page, '[data-testid=announcement]')).toBeVisible();

  // Quita el aviso para no afectar otras pruebas.
  await page.goto('#/admin');
  await expect(page).toHaveURL(/#\/admin/);
  await visible(page, '[data-testid=admin-settings-tab]').last().click();
  await visible(page, '[data-testid=admin-announcement-es] textarea').last().fill('');
  await visible(page, '[data-testid=admin-save-settings]').last().click();
  await expect(page.locator('ion-toast', { hasText: 'Cambios guardados' }).last()).toBeVisible();
});

test('quien no es superadministrador no entra al panel', async ({ page }) => {
  await login(page, 'carla@demo.local');
  await expect(visible(page, '[data-testid=admin-link]')).toHaveCount(0);
  await page.goto('#/admin');
  await expect(page).toHaveURL(/#\/tabs\/home/);
});

test('las insignias bloqueadas muestran cuánto falta', async ({ page }) => {
  await login(page, 'beto@demo.local');
  await page.goto('#/tabs/profile');
  await expect(visible(page, '[data-testid=badge]')).toHaveCount(16);
  const veteran = visible(page, '[data-testid=badge]').filter({ hasText: 'Veterano' });
  await expect(veteran).toContainText('/3');
  await veteran.locator('button').click();
  await expect(page.locator('ion-alert')).toContainText('Terminaste 3 retos');
  await page.locator('ion-alert button', { hasText: 'Cerrar' }).click();
});
