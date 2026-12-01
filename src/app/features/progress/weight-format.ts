import { WeightUnit } from '../../domain/entities';
import { fromKg, roundTo } from '../../domain/rules';

/** Valor en la unidad del usuario, redondeado para mostrar. */
export function displayWeight(kg: number, unit: WeightUnit, decimals = 1): number {
  return roundTo(fromKg(kg, unit), decimals);
}

/** Texto con signo para cambios de peso ("-1.2", "+0.4", "0"). */
export function signed(value: number, decimals = 1): string {
  const v = roundTo(value, decimals);
  if (v === 0) return '0';
  return v > 0 ? `+${v}` : `${v}`;
}

/** Convierte el texto de un input numérico ("72,5" o "72.5") a número. */
export function parseDecimal(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return Number.NaN;
  const s = raw.trim().replace(',', '.');
  return s === '' ? Number.NaN : Number(s);
}

/** Valor para un <input type="datetime-local"> en la hora local del dispositivo. */
export function toDateTimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export type ChartRange = 'd7' | 'd30' | 'd90' | 'all';
const RANGE_DAYS: Record<Exclude<ChartRange, 'all'>, number> = { d7: 7, d30: 30, d90: 90 };

/** Filtra registros por rango (relativo a `now`). */
export function filterByRange<T extends { recordedAt: string }>(records: readonly T[], range: ChartRange, now = new Date()): T[] {
  if (range === 'all') return [...records];
  const from = now.getTime() - RANGE_DAYS[range] * 86_400_000;
  return records.filter((r) => Date.parse(r.recordedAt) >= from);
}
