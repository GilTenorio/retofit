import { InjectionToken } from '@angular/core';
import { AppEnvironment, environment } from '../../../environments/environment';

export const APP_ENV = new InjectionToken<AppEnvironment>('APP_ENV', {
  providedIn: 'root',
  factory: () => environment,
});

export function isBackendConfigured(env: AppEnvironment): boolean {
  const url = env.supabaseUrl;
  const secureOrLocal = url.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(url);
  return secureOrLocal && env.supabaseAnonKey.length > 20;
}

/**
 * URL absoluta de la raíz de la app (respeta el base href de GitHub Pages, ej. /retofit/).
 * Se usa para las redirecciones de Supabase Auth.
 */
export function appRootUrl(doc: Document = document): string {
  const url = new URL(doc.baseURI);
  url.hash = '';
  url.search = '';
  return url.toString();
}
