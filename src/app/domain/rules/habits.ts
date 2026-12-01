import { BodyMeasurement, MEASUREMENT_FIELDS, MeasurementField } from '../entities';

/** Un vaso = 250 ml. */
export const GLASS_ML = 250;

export function glassesFromMl(ml: number | null | undefined): number {
  return ml ? Math.round(ml / GLASS_ML) : 0;
}

/** Rangos aceptados por la base de datos (daily_activity y body_measurements). */
export const ACTIVITY_LIMITS = { waterMl: 10000, steps: 100000, activeMinutes: 1440 } as const;
export const MEASUREMENT_LIMITS: Record<MeasurementField, [number, number]> = {
  waistCm: [20, 300], hipCm: [20, 300], chestCm: [20, 300], armCm: [5, 150], thighCm: [10, 200],
};

export function isValidMeasurement(field: MeasurementField, value: number | null): boolean {
  if (value === null) return true;
  const [min, max] = MEASUREMENT_LIMITS[field];
  return Number.isFinite(value) && value >= min && value <= max;
}

/** Suma o resta días a una fecha AAAA-MM-DD sin depender de la zona horaria. */
export function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/**
 * Cambio de cada medida entre la primera y la última vez que la registraste (cm; negativo = bajó).
 * Las medidas vienen de la más reciente a la más antigua.
 */
export function measurementChanges(list: BodyMeasurement[]): Partial<Record<MeasurementField, { latest: number; change: number | null }>> {
  const out: Partial<Record<MeasurementField, { latest: number; change: number | null }>> = {};
  for (const f of MEASUREMENT_FIELDS) {
    const values = list.map((m) => m[f]).filter((v): v is number => v !== null);
    if (!values.length) continue;
    const latest = values[0];
    const first = values[values.length - 1];
    out[f] = { latest, change: values.length > 1 ? Math.round((latest - first) * 10) / 10 : null };
  }
  return out;
}

const ICON_HINTS: [RegExp, string][] = [
  [/camin|walk|paso|step/i, 'walk-outline'],
  [/agua|water|hidrat/i, 'water-outline'],
  [/dorm|sueñ|sleep/i, 'moon-outline'],
  [/le[eé]r|libro|read|book/i, 'book-outline'],
  [/bici|bike|cycl/i, 'bicycle-outline'],
  [/fruta|verdura|vegetal|fruit|veggie|ensalada|salad/i, 'leaf-outline'],
  [/gym|pesas|ejercicio|entren|workout|exercise|train/i, 'barbell-outline'],
  [/medita|respir|breath|yoga/i, 'flower-outline'],
];

/** Ícono para un hábito nuevo según su nombre (si no hay pista, una palomita). */
export function suggestHabitIcon(name: string): string {
  return ICON_HINTS.find(([re]) => re.test(name))?.[1] ?? 'checkmark-circle-outline';
}
