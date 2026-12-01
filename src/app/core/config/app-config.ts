import { InjectionToken } from '@angular/core';
import { Capacitor } from '@capacitor/core';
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
  // En la app nativa la página vive en https://localhost: los enlaces deben apuntar a la PWA pública.
  if (isNativeApp()) return environment.publicAppUrl;
  const url = new URL(doc.baseURI);
  url.hash = '';
  url.search = '';
  return url.toString();
}

/** true dentro de la app de Android/iOS compilada con Capacitor. */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}
