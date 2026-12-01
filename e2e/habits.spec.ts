import { expect, test } from '@playwright/test';
import { DEMO_CHALLENGE, login, unique, visible } from './helpers';

test('marcar un hábito del reto, crear uno personal y registrar agua', async ({ page }) => {
  await login(page, 'carla@demo.local');
  await page.goto(`#/challenges/${DEMO_CHALLENGE}/habits`);

  const walk = visible(page, '[data-testid="habit-Caminar 30 minutos"]');
  await expect(walk).toBeVisible();
  if (!(await walk.getAttribute('class'))?.includes('checkbox-checked')) await walk.click();
  await expect(walk).toHaveClass(/checkbox-checked/);
  await expect(visible(page, '[data-testid=current-streak]')).not.toHaveText('0');
  await expect(visible(page, '[data-testid=habits-done]')).not.toHaveText('0');

  // Hábito personal.
  const name = unique('Leer');
  await visible(page, '[data-testid=add-personal-habit]').click();
  await page.locator('ion-alert input').first().fill(name);
  await page.locator('ion-alert button', { hasText: 'Guardar' }).click();
  await page.locator('ion-alert').waitFor({ state: 'detached' });
  const mine = visible(page, `[data-testid="habit-${name}"]`);
  await mine.click();
  await expect(mine).toHaveClass(/checkbox-checked/);

  // Agua y actividad.
  const water = visible(page, '[data-testid=water-glasses]');
  const before = Number((await water.textContent())!.trim().split(' ')[0]);
  await visible(page, '[data-testid=water-plus]').click();
  await visible(page, '[data-testid=water-plus]').click();
  const glasses = `${before + 2} vasos de agua`;
  await expect(water).toHaveText(glasses);
  await visible(page, '[data-testid=activity-steps] input').fill('7500');
  await visible(page, '[data-testid=activity-save]').click();
  await expect(page.locator('ion-toast', { hasText: 'Actividad guardada' })).toBeVisible();
  await page.reload();
  await expect(visible(page, '[data-testid=water-glasses]')).toHaveText(glasses);
  await expect(visible(page, '[data-testid=activity-steps] input')).toHaveValue('7500');
});

test('registrar medidas corporales', async ({ page }) => {
  await login(page, 'beto@demo.local');
  await page.goto(`#/challenges/${DEMO_CHALLENGE}/measurements`);
  await visible(page, '[data-testid=measure-waistCm] input').fill('95,5');
  await visible(page, '[data-testid=measure-save]').click();
  await expect(visible(page, '[data-testid=measurement-summary]')).toContainText('95.5');
});

test('el admin agrega un hábito al reto', async ({ page }) => {
  await login(page, 'ana@demo.local');
  await page.goto(`#/challenges/${DEMO_CHALLENGE}/habits`);
  const name = unique('Estirar');
  await visible(page, '[data-testid=add-challenge-habit]').click();
  await page.locator('ion-alert input').first().fill(name);
  await page.locator('ion-alert button', { hasText: 'Guardar' }).click();
  await expect(visible(page, `[data-testid="habit-${name}"]`)).toBeVisible();
});
