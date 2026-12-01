import { expect, test } from '@playwright/test';
import { DEMO_CHALLENGE, login, visible } from './helpers';

// Lectura sin conexión: lo visto con red se puede volver a abrir sin red (caché local + service worker).
test('sin conexión se siguen viendo mis retos, progreso, clasificación y premios', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'El service worker de Angular en WebKit de Playwright no controla la página en headless.');
  await login(page, 'beto@demo.local');
  // Visitar con red para guardar copias.
  const pages: [string, string][] = [
    [`#/challenges/${DEMO_CHALLENGE}/progress`, '[data-testid=current-weight]'],
    ['#/tabs/leaderboard', '[data-testid=leaderboard-entry]'],
    ['#/tabs/rewards', '[data-testid=reward-card]'],
    [`#/challenges/${DEMO_CHALLENGE}`, '[data-testid=my-progress]'],
    ['#/tabs/home', 'rf-challenge-card'],
  ];
  for (const [path, selector] of pages) {
    await page.goto(path);
    await expect(visible(page, selector).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 }).catch(async () => {
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 });
  });

  await context.setOffline(true);
  await page.reload();
  await expect(visible(page, '.banner-offline')).toBeVisible();
  await expect(visible(page, 'rf-challenge-card').first()).toContainText('Reto Primavera');
  await expect(visible(page, 'h1.greeting')).toContainText('Beto');

  await page.goto(`#/challenges/${DEMO_CHALLENGE}/progress`);
  await expect(visible(page, '[data-testid=current-weight]')).toBeVisible();
  await page.goto('#/tabs/leaderboard');
  await expect(visible(page, '[data-testid=leaderboard-entry]').first()).toBeVisible();
  await page.goto('#/tabs/rewards');
  await expect(visible(page, '[data-testid=reward-card]').first()).toBeVisible();
  await page.goto(`#/challenges/${DEMO_CHALLENGE}`);
  await expect(visible(page, '[data-testid=my-progress]')).toBeVisible();
  await context.setOffline(false);
});
