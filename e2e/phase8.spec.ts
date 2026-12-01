import { expect, test } from '@playwright/test';
import { DEMO_CHALLENGE, dismissCelebrations, login, unique, visible } from './helpers';

// PNG de 8x8 px para probar la subida sin depender de archivos externos.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPQWFCBFTEMLQkALplQAZnatGAAAAAASUVORK5CYII=', 'base64');

test('subir y borrar una foto de progreso privada', async ({ page }) => {
  await login(page, 'carla@demo.local');
  await page.goto(`#/challenges/${DEMO_CHALLENGE}/photos`);
  await expect(visible(page, '[data-testid=photo-add]')).toBeVisible();
  const before = await page.locator('[data-testid=photo-grid] .thumb').locator('visible=true').count();
  await page.locator('[data-testid=photo-input]').locator('visible=false').last()
    .setInputFiles({ name: 'progreso.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('ion-toast', { hasText: 'Foto guardada' })).toBeVisible();
  await expect(visible(page, '[data-testid=photo-grid] .thumb')).toHaveCount(before + 1);
  await expect(visible(page, '[data-testid=photo-grid] .thumb img').first()).toHaveJSProperty('complete', true);

  await visible(page, '[data-testid=photo-grid] .thumb').first().click();
  await page.locator('ion-modal [data-testid=photo-delete]').click();
  await page.locator('ion-alert button', { hasText: 'Borrar foto' }).click();
  await expect(visible(page, '[data-testid=photo-grid] .thumb')).toHaveCount(before);
});

test('registrar peso sin conexión y que se envíe al volver la red', async ({ page, context }) => {
  await login(page, 'beto@demo.local');
  await page.goto(`#/challenges/${DEMO_CHALLENGE}/progress`);
  await expect(visible(page, '[data-testid=current-weight]')).toBeVisible();
  const records = await visible(page, '[data-testid=record]').count();
  await page.goto(`#/log?challenge=${DEMO_CHALLENGE}`);
  const weight = visible(page, '[data-testid=log-weight] input');
  await expect(weight).not.toHaveValue('');

  await context.setOffline(true);
  await visible(page, '[data-testid=log-save]').click();
  await expect(page.locator('ion-toast', { hasText: 'Sin conexión' })).toBeVisible();
  await expect(page).toHaveURL(/\/progress/);
  await expect(visible(page, '[data-testid=pending-weights]')).toBeVisible();

  await context.setOffline(false);
  await expect(visible(page, '[data-testid=pending-weights]')).toHaveCount(0, { timeout: 20_000 });
  await dismissCelebrations(page);
  await page.reload();
  await expect(visible(page, '[data-testid=current-weight]')).toBeVisible();
  await dismissCelebrations(page);
  // En CI, Chromium y WebKit comparten la base: el otro navegador también puede agregar un registro.
  await expect.poll(() => visible(page, '[data-testid=record]').count()).toBeGreaterThanOrEqual(records + 1);
});

test('el admin invita por correo y revoca la invitación', async ({ page }) => {
  await login(page, 'ana@demo.local');
  await page.goto(`#/challenges/${DEMO_CHALLENGE}`);
  const email = `${unique('invitado')}@demo.local`;
  await visible(page, '[data-testid=invite-email]').click();
  await page.locator('ion-alert input').fill(email);
  await page.locator('ion-alert button', { hasText: 'Crear invitación' }).click();
  const row = visible(page, '[data-testid=email-invite]').filter({ hasText: email });
  await expect(row).toContainText('Pendiente');
  await row.getByRole('button', { name: `Revocar la invitación de ${email}` }).click();
  await page.locator('ion-alert button', { hasText: 'Revocar' }).click();
  await expect(row).toContainText('Revocada');
});
