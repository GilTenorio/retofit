/**
 * Traduce errores de Supabase/red a claves de traducción comprensibles para el usuario.
 */
/**
 * Mensajes de las funciones SQL (siempre en español) → clave de traducción.
 * Se comparan fragmentos estables del texto de `raise exception` en supabase/migrations.
 */
const DB_MESSAGES: [fragment: string, key: string][] = [
  ['necesitas iniciar sesión', 'errors.sessionExpired'],
  ['zona horaria inválida', 'errors.challenge.timezone'],
  ['fecha de inicio no puede ser anterior', 'errors.challenge.startInPast'],
  ['al menos 7 días', 'errors.challenge.tooShort'],
  ['más de un año', 'errors.challenge.tooLong'],
  ['máximo de 20 retos', 'errors.challenge.tooManyOpen'],
  ['código no es válido', 'errors.challenge.invalidCode'],
  ['ya no acepta participantes', 'errors.challenge.closed'],
  ['ya pasó de la mitad', 'errors.challenge.pastHalfway'],
  ['te retiró de este reto', 'errors.challenge.removed'],
  ['ya está lleno', 'errors.challenge.full'],
  ['no se puede retirar al creador', 'errors.challenge.cannotRemoveOwner'],
  ['eres el único administrador', 'errors.challenge.lastAdmin'],
  ['creador del reto siempre es administrador', 'errors.challenge.ownerIsAdmin'],
  ['no se pueden cambiar después de iniciar', 'errors.challenge.rulesLocked'],
  ['solo puedes registrar avances en retos activos', 'errors.progress.notActive'],
  ['no puede estar en el futuro', 'errors.progress.future'],
  ['últimos 7 días', 'errors.progress.tooOld'],
  ['ya no se puede editar', 'errors.progress.editWindow'],
  ['objetivo está bloqueado', 'errors.progress.goalLocked'],
  ['peso fuera de rango', 'errors.progress.weightRange'],
  ['peso objetivo debe ser menor', 'errors.progress.targetNotBelow'],
  ['ya no acepta cambios', 'errors.progress.challengeClosed'],
  ['weight_records_weight_kg_check', 'errors.progress.weightRange'],
  ['la cantidad no puede ser menor', 'errors.reward.quantityBelow'],
  ['ya no quedan recompensas', 'errors.reward.soldOut'],
  ['ya tiene esta recompensa', 'errors.reward.alreadyHas'],
  ['no está en este reto', 'errors.reward.notMember'],
  ['posición inválida', 'errors.reward.params'],
  ['porcentaje inválido', 'errors.reward.params'],
  ['puntos inválidos', 'errors.reward.params'],
  ['parámetros de la condición', 'errors.reward.params'],
  ['condición no soportada', 'errors.reward.params'],
  ['recompensa no encontrada', 'errors.reward.notFound'],
  ['cantidad inválida', 'errors.reward.quantity'],
  ['cantidad de hábitos inválida', 'errors.reward.params'],
  ['racha inválida', 'errors.reward.params'],
  ['solo un admin puede editar los hábitos', 'errors.forbidden'],
  ['máximo 12 hábitos', 'errors.habits.tooMany'],
  ['el nombre debe tener entre 2 y 80', 'errors.habits.name'],
  ['este hábito está pausado', 'errors.habits.paused'],
  ['solo puedes registrar hábitos mientras el reto está activo', 'errors.habits.notActive'],
  ['solo puedes registrar hoy o los 2 días anteriores', 'errors.habits.dayWindow'],
  ['valor fuera de rango', 'errors.habits.range'],
  ['body_measurements_', 'errors.habits.range'],
  ['la foto no es tuya', 'errors.forbidden'],
  ['máximo de 200 fotos', 'errors.photos.tooMany'],
  ['el correo no es válido', 'errors.invites.email'],
  ['máximo 100 invitaciones', 'errors.invites.tooMany'],
  ['frecuencia del premio inválida', 'errors.reward.params'],
  ['un premio periódico solo puede ser', 'errors.reward.periodicCondition'],
  ['la frecuencia no se puede cambiar', 'errors.reward.recurrenceLocked'],
  ['se entregan solos al cerrar cada periodo', 'errors.reward.periodicManual'],
  ['creación de retos está pausada', 'errors.challenge.creationPaused'],
  ['debe quedar al menos un superadministrador', 'errors.admin.lastSuperadmin'],
  ['no puedes suspender tu propia cuenta', 'errors.admin.selfSuspend'],
  ['primero quita el rol de superadministrador', 'errors.admin.demoteFirst'],
  ['no se puede dar el rol a una cuenta suspendida', 'errors.admin.suspendedNoRole'],
  ['solo se puede cancelar un reto pendiente o activo', 'errors.admin.onlyPendingActive'],
  ['el aviso puede tener máximo 500', 'errors.admin.announcementLength'],
  ['solo un superadministrador puede', 'errors.forbidden'],
];

export function errorToMessageKey(error: unknown): string {
  const message = (error as { message?: string } | null)?.message?.toLowerCase() ?? '';
  const code = (error as { code?: string } | null)?.code ?? '';

  for (const [fragment, key] of DB_MESSAGES) {
    if (message.includes(fragment)) return key;
  }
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
