import { LocalDay } from '../entities';

const MS_PER_DAY = 86_400_000;

/** Devuelve el día calendario (YYYY-MM-DD) de un instante en una zona horaria IANA. */
export function toLocalDay(instant: Date, timeZone: string): LocalDay {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Días enteros entre dos días calendario (b - a). */
export function daysBetween(a: LocalDay, b: LocalDay): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_PER_DAY);
}

/** Días que faltan hasta `target` (incluye el día de hoy como transcurrido), nunca negativo. */
export function daysRemaining(today: LocalDay, target: LocalDay): number {
  return Math.max(0, daysBetween(today, target));
}

/** Zona horaria del dispositivo, con respaldo a UTC. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
