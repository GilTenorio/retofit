import { GoalError, GoalValidation, GoalWarning } from '../entities';
import { daysBetween } from './dates';
import { isPlausibleWeightKg } from './units';

/** Ritmo máximo sugerido antes de mostrar advertencia (kg por semana). */
export const MAX_SAFE_KG_PER_WEEK = 1;
/** IMC mínimo considerado saludable por la OMS. */
export const MIN_HEALTHY_BMI = 18.5;

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export interface GoalInput {
  startWeightKg: number;
  targetWeightKg: number;
  startDate: string;
  targetDate: string;
  heightCm: number | null;
}

/**
 * Valida que el objetivo sea coherente y detecta riesgos.
 * Los errores impiden guardar; las advertencias solo informan y recomiendan orientación profesional.
 */
export function validateGoal(input: GoalInput): GoalValidation {
  const errors: GoalError[] = [];
  const warnings: GoalWarning[] = [];

  if (!isPlausibleWeightKg(input.startWeightKg) || !isPlausibleWeightKg(input.targetWeightKg)) {
    errors.push('invalid_weight');
  } else if (input.targetWeightKg >= input.startWeightKg) {
    errors.push('target_not_below_start');
  }

  const days = daysBetween(input.startDate, input.targetDate);
  if (days <= 0) {
    errors.push('target_date_in_past');
  }

  if (errors.length === 0) {
    const kgPerWeek = (input.startWeightKg - input.targetWeightKg) / (days / 7);
    if (kgPerWeek > MAX_SAFE_KG_PER_WEEK) {
      warnings.push('too_fast');
    }
    if (input.heightCm && input.heightCm > 0 && bmi(input.targetWeightKg, input.heightCm) < MIN_HEALTHY_BMI) {
      warnings.push('low_bmi');
    }
  }

  return { errors, warnings };
}
