import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { DEMO_CHALLENGE, login, visible } from './helpers';

// Accesibilidad: sin fallas graves (axe-core, reglas WCAG 2.1 A/AA) en las pantallas principales.
const PAGES: [string, string][] = [
  ['#/tabs/home', 'rf-challenge-card'],
  ['#/tabs/challenges', 'rf-challenge-card'],
  [`#/challenges/${DEMO_CHALLENGE}`, '[data-testid=my-progress]'],
  [`#/challenges/${DEMO_CHALLENGE}/progress`, '[data-testid=current-weight]'],
  ['#/tabs/leaderboard', '[data-testid=leaderboard-entry]'],
  ['#/tabs/rewards', '[data-testid=reward-card]'],
  ['#/notifications', 'ion-title'],
  ['#/tabs/profile', 'ion-title'],
  ['#/settings', 'ion-title'],
  [`#/log?challenge=${DEMO_CHALLENGE}`, '[data-testid=log-weight]'],
  [`#/challenges/${DEMO_CHALLENGE}/habits`, '[data-testid=habit-stats]'],
  [`#/challenges/${DEMO_CHALLENGE}/measurements`, '[data-testid=measure-save]'],
  [`#/challenges/${DEMO_CHALLENGE}/photos`, '[data-testid=photo-add]'],
];

test('pantallas principales sin fallas graves de accesibilidad', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Basta con revisarlo en un navegador.');
  await login(page, 'ana@demo.local');
  const report: string[] = [];
  for (const [path, ready] of PAGES) {
    await page.goto(path);
    await expect(visible(page, ready).first()).toBeVisible();
    await page.waitForTimeout(600);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      // Ionic deja en el DOM (ocultas) las páginas anteriores; solo se revisa la visible.
      .include('.ion-page:not(.ion-page-hidden):not([aria-hidden=true])')
      .analyze();
    for (const v of results.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
      report.push(`${path} · ${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    }
  }
  expect(report, report.join('\n')).toEqual([]);
});
