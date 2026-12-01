import { WeightUnit } from '../entities';

export const KG_PER_LB = 0.45359237;

/** Convierte un valor capturado en la unidad del usuario a kg (unidad canónica). */
export function toKg(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

/** Convierte kg a la unidad de presentación del usuario. */
export function fromKg(kg: number, unit: WeightUnit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Rango razonable de pesos humanos para validar capturas (en kg). */
export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 400;

export function isPlausibleWeightKg(kg: number): boolean {
  return Number.isFinite(kg) && kg >= MIN_WEIGHT_KG && kg <= MAX_WEIGHT_KG;
}
