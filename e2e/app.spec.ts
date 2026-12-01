import { expect, test } from '@playwright/test';
import { DEMO_CHALLENGE, createUser, dismissCelebrations, login, unique, visible } from './helpers';

// Datos: seed.sql local (ana es admin de «Reto Primavera»; beto y carla participan).

test('entrar, ver el inicio y salir', async ({ page }) => {
  await login(page, 'beto@demo.local');
  await expect(visible(page, 'h1.greeting')).toContainText('Beto');
  await expect(visible(page, 'rf-challenge-card').first()).toContainText('Reto Primavera');
  await page.goto('#/tabs/profile');
  await visible(page, 'ion-item').filter({ hasText: 'Cerrar sesión' }).first().click();
  await page.locator('ion-alert button', { hasText: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/#\/auth\/login/);
});

test('crear un reto y ver su código de invitación', async ({ page }) => {
  const name = unique('Reto E2E');
  await login(page, 'dario@demo.local');
  await page.goto('#/challenges/new');
  await visible(page, 'ion-input[formcontrolname=name] input').fill(name);
  await visible(page, 'ion-button.submit').click();
  await expect(page).toHaveURL(/#\/challenges\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  await expect(visible(page, 'h1, h2').filter({ hasText: name }).first()).toBeVisible();
  await expect(visible(page, 'button.code')).toHaveText(/[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}/);
});

test('registrar peso y verlo en mi progreso', async ({ page }) => {
  await login(page, 'beto@demo.local');
  await page.goto(`#/log?challenge=${DEMO_CHALLENGE}`);
  const weight = visible(page, '[data-testid=log-weight] input');
  await expect(weight).not.toHaveValue('');
  await weight.fill('87.9');
  await visible(page, '[data-testid=log-save]').click();
  // Con el seed (94.6 kg) la app pide confirmar un cambio grande; si otro navegador ya registró 87.9, no.
  const confirm = page.locator('ion-alert button', { hasText: 'Sí, guardar' });
  const saved = page.waitForURL((url) => url.hash.endsWith('/progress'));
  const first = await Promise.race([confirm.waitFor().then(() => 'confirm'), saved.then(() => 'saved')]);
  if (first === 'confirm') await confirm.click();
  await saved;
  await dismissCelebrations(page);
  await expect(visible(page, '[data-testid=current-weight]')).toContainText('87.9');
});

test('clasificación con mi lugar', async ({ page }) => {
  await login(page, 'carla@demo.local');
  await page.goto('#/tabs/leaderboard');
  await expect(visible(page, '[data-testid=leaderboard-entry]')).toHaveCount(3);
  await expect(visible(page, '[data-testid=my-rank]')).toContainText(/Lugar \d de 3/);
});

test('el admin crea un premio, lo asigna y la ganadora recibe el aviso', async ({ page, browser }) => {
  const reward = unique('Playera');
  await login(page, 'ana@demo.local');
  await page.goto(`#/challenges/${DEMO_CHALLENGE}/rewards/new`);
  await visible(page, '[data-testid=reward-name] input').fill(reward);
  await visible(page, '[data-testid=reward-condition]').click();
  await page.locator('ion-popover ion-item', { hasText: 'Lo asigno yo' }).click();
  await visible(page, '[data-testid=reward-save]').click();
  await expect(page).toHaveURL(/#\/tabs\/rewards/);
  const card = visible(page, '[data-testid=reward-card]').filter({ hasText: reward });
  await card.locator('[data-testid=reward-assign]').click();
  await page.locator('ion-alert button.alert-radio-button', { hasText: 'Carla' }).click();
  await page.locator('ion-alert button', { hasText: 'Asignar' }).last().click();
  await expect(card.locator('[data-testid=reward-winner]', { hasText: 'Carla' })).toBeVisible();

  const carla = await browser.newPage();
  await login(carla, 'carla@demo.local');
  await carla.goto('#/notifications');
  await expect(visible(carla, '[data-testid=notification-item]').filter({ hasText: reward }).first()).toBeVisible();
  await carla.close();
});

test('cambiar el idioma a inglés y regresar', async ({ page }) => {
  await login(page, 'beto@demo.local');
  await page.goto('#/settings');
  await visible(page, 'ion-select').first().click();
  await page.locator('ion-action-sheet button', { hasText: 'English' }).click();
  await expect(visible(page, 'ion-title').first()).toHaveText('Settings');
  await page.locator('ion-action-sheet').waitFor({ state: 'detached' });
  await visible(page, 'ion-select').first().click();
  await page.locator('ion-action-sheet button', { hasText: 'Español' }).click();
  await expect(visible(page, 'ion-title').first()).toHaveText('Configuración');
});

test('descargar mis datos y eliminar mi cuenta', async ({ page }) => {
  const email = `${unique('borrar')}@demo.local`;
  await createUser(email, 'Persona Temporal');
  await login(page, email);
  await page.goto('#/settings');

  const downloadPromise = page.waitForEvent('download');
  await visible(page, '[data-testid=export-data]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^retofit-mis-datos-\d{4}-\d{2}-\d{2}\.json$/);

  await visible(page, '[data-testid=delete-account]').click();
  await page.locator('ion-alert input').fill('ELIMINAR');
  await page.locator('ion-alert button', { hasText: 'Eliminar para siempre' }).click();
  await expect(page).toHaveURL(/#\/auth\/login/, { timeout: 20_000 });

  // Ya no puede entrar.
  await page.locator('ion-input[formcontrolname=email] input').fill(email);
  await page.locator('ion-input[formcontrolname=password] input').fill('Demo1234');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(visible(page, '[role=alert], .form-error').first()).toBeVisible();
});
