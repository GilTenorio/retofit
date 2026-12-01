import { ProgressSnapshot, WeightRecord } from '../entities';
import { daysRemaining } from './dates';

/**
 * Porcentaje de cumplimiento de una meta de reducción:
 * ((inicial - actual) / (inicial - objetivo)) × 100, limitado a [0, 100].
 * Devuelve 0 si el objetivo no es coherente (objetivo >= inicial) para evitar divisiones entre cero.
 */
export function goalProgressPercent(startKg: number, currentKg: number, targetKg: number): number {
  const totalToLose = startKg - targetKg;
  if (!Number.isFinite(totalToLose) || totalToLose <= 0) {
    return 0;
  }
  const lost = startKg - currentKg;
  const pct = (lost / totalToLose) * 100;
  return Math.min(100, Math.max(0, pct));
}

/** Cambio porcentual respecto al peso inicial (negativo = bajó). */
export function changePercent(startKg: number, currentKg: number): number {
  if (startKg <= 0) {
    return 0;
  }
  return ((currentKg - startKg) / startKg) * 100;
}

/**
 * Tendencia en kg por semana mediante regresión lineal de mínimos cuadrados.
 * Devuelve null con menos de dos registros o si todos son del mismo instante.
 */
export function trendKgPerWeek(records: ReadonlyArray<Pick<WeightRecord, 'weightKg' | 'recordedAt'>>): number | null {
  if (records.length < 2) {
    return null;
  }
  const points = records.map((r) => ({ x: Date.parse(r.recordedAt) / 86_400_000, y: r.weightKg }));
  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) ** 2;
  }
  if (den === 0) {
    return null;
  }
  return (num / den) * 7;
}

/** Último registro por fecha de captura. */
export function latestRecord<T extends Pick<WeightRecord, 'recordedAt'>>(records: ReadonlyArray<T>): T | null {
  let latest: T | null = null;
  for (const r of records) {
    if (!latest || Date.parse(r.recordedAt) > Date.parse(latest.recordedAt)) {
      latest = r;
    }
  }
  return latest;
}

export interface ProgressInput {
  startWeightKg: number;
  targetWeightKg: number;
  targetDate: string;
  today: string;
  records: ReadonlyArray<Pick<WeightRecord, 'weightKg' | 'recordedAt'>>;
}

export function computeProgress(input: ProgressInput): ProgressSnapshot {
  const current = latestRecord(input.records)?.weightKg ?? input.startWeightKg;
  return {
    currentWeightKg: current,
    changeKg: current - input.startWeightKg,
    changePercent: changePercent(input.startWeightKg, current),
    goalProgressPercent: goalProgressPercent(input.startWeightKg, current, input.targetWeightKg),
    remainingKg: Math.max(0, current - input.targetWeightKg),
    daysRemaining: daysRemaining(input.today, input.targetDate),
    trendKgPerWeek: trendKgPerWeek(input.records),
  };
}
