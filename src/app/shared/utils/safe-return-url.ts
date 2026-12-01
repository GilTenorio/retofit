/** Acepta solo rutas internas de la app para evitar redirecciones abiertas. */
export function safeReturnUrl(value: string | null | undefined, fallback = '/tabs/home'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('://') || value.includes('\\')) {
    return fallback;
  }
  return value;
}
