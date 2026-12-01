/**
 * Traduce errores de Supabase/red a claves de traducción comprensibles para el usuario.
 */
export function errorToMessageKey(error: unknown): string {
  const message = (error as { message?: string } | null)?.message?.toLowerCase() ?? '';
  const code = (error as { code?: string } | null)?.code ?? '';

  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'errors.offline';
  if (message.includes('invalid login credentials')) return 'errors.invalidCredentials';
  if (message.includes('email not confirmed')) return 'errors.emailNotConfirmed';
  if (message.includes('user already registered') || code === 'user_already_exists') return 'errors.emailTaken';
  if (message.includes('password') && (message.includes('at least') || message.includes('weak'))) return 'errors.weakPassword';
  if (message.includes('rate limit') || code === 'over_email_send_rate_limit') return 'errors.rateLimited';
  if (message.includes('failed to fetch') || message.includes('network')) return 'errors.network';
  if (code === '42501' || message.includes('permission denied') || message.includes('row-level security')) return 'errors.forbidden';
  return 'errors.generic';
}
