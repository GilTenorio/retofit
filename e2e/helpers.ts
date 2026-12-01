import { Page, expect } from '@playwright/test';

export const SUPABASE_URL = process.env['E2E_SUPABASE_URL'] ?? 'http://127.0.0.1:54321';
/** Llave de servicio del Supabase LOCAL (la imprime `npx supabase status`). Nunca la de producción. */
export const LOCAL_SERVICE_KEY = process.env['E2E_SERVICE_ROLE_KEY'] ?? '';
export const DEMO_PASSWORD = 'Demo1234';
export const DEMO_CHALLENGE = 'aaaaaaaa-0000-4000-8000-000000000001';

/** Texto o botón visible (Ionic deja copias ocultas de las páginas anteriores en el DOM). */
export const visible = (page: Page, selector: string) => page.locator(selector).locator('visible=true');

export async function login(page: Page, email: string, password = DEMO_PASSWORD): Promise<void> {
  await page.goto('#/auth/login');
  await page.locator('ion-input[formcontrolname=email] input').fill(email);
  await page.locator('ion-input[formcontrolname=password] input').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/#\/tabs\/home/, { timeout: 20_000 });
  await dismissCelebrations(page);
}

/** Cierra las celebraciones pendientes (insignias, premios) que aparecen al entrar. */
export async function dismissCelebrations(page: Page): Promise<number> {
  let closed = 0;
  for (let i = 0; i < 15; i++) {
    const modal = page.locator('ion-modal.rf-celebration');
    try {
      await modal.waitFor({ state: 'visible', timeout: i === 0 ? 4000 : 2000 });
    } catch {
      break;
    }
    await page.waitForTimeout(500);
    await modal.locator('[data-testid=celebration-continue]').click();
    await modal.waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
    closed++;
  }
  return closed;
}

/** Crea un usuario confirmado en el Supabase local (API de administración de Auth). */
export async function createUser(email: string, displayName: string): Promise<void> {
  if (!LOCAL_SERVICE_KEY) throw new Error('Falta E2E_SERVICE_ROLE_KEY (sale de `npx supabase status`).');
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: LOCAL_SERVICE_KEY, Authorization: `Bearer ${LOCAL_SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD, email_confirm: true, user_metadata: { display_name: displayName } }),
  });
  if (!res.ok) throw new Error(`No se pudo crear ${email}: ${res.status} ${await res.text()}`);
}

export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
