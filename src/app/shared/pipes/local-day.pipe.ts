import { Pipe, PipeTransform } from '@angular/core';
import { LocalDay, Locale } from '../../domain/entities';

/**
 * Formatea un día calendario 'YYYY-MM-DD' sin desfases por zona horaria.
 * Uso: {{ day | localDay: i18n.locale() }} (el idioma como argumento mantiene el pipe puro).
 */
@Pipe({ name: 'localDay' })
export class LocalDayPipe implements PipeTransform {
  transform(day: LocalDay | null | undefined, locale: Locale, style: 'short' | 'long' = 'short'): string {
    return day ? formatLocalDay(day, locale, style) : '';
  }
}

export function formatLocalDay(day: LocalDay, locale: Locale, style: 'short' | 'long' = 'short'): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    day: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    year: 'numeric',
  }).format(date);
}
