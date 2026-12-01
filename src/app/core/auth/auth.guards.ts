import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Requiere sesión. Guarda la URL destino (por ejemplo, un enlace de invitación) para volver después. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  if (auth.status() === 'unconfigured') return router.parseUrl('/setup');
  if (auth.isSignedIn()) return true;
  return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
};

/** Solo para pantallas de invitado (login, registro): con sesión, manda al inicio. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  if (auth.status() === 'unconfigured') return router.parseUrl('/setup');
  return auth.isSignedIn() ? router.parseUrl('/tabs/home') : true;
};

/** Solo superadministradores. La base de datos vuelve a validar el rol en cada función. */
export const superadminGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  if (auth.status() === 'unconfigured') return router.parseUrl('/setup');
  if (!auth.isSignedIn()) return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
  await auth.ensureProfile();
  return auth.profile()?.isSuperadmin ? true : router.parseUrl('/tabs/home');
};
