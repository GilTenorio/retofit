import { IsoDateTime, LocalDay, Uuid } from './common';

export interface ParticipantGoal {
  memberId: Uuid;
  startWeightKg: number;
  targetWeightKg: number;
  targetDate: LocalDay;
  weeklyTargetKg: number | null;
  lockedAt: IsoDateTime | null;
}

export interface WeightRecord {
  id: Uuid;
  memberId: Uuid;
  weightKg: number;
  recordedAt: IsoDateTime;
  localDay: LocalDay;
  note: string | null;
}

export interface ProgressSnapshot {
  currentWeightKg: number;
  /** Negativo = bajó de peso. */
  changeKg: number;
  changePercent: number;
  /** 0–100, con tope para no incentivar pérdidas adicionales. */
  goalProgressPercent: number;
  remainingKg: number;
  daysRemaining: number;
  /** kg por semana según regresión lineal; null con menos de 2 registros. */
  trendKgPerWeek: number | null;
}

export type GoalWarning = 'too_fast' | 'low_bmi';
export type GoalError = 'invalid_weight' | 'target_not_below_start' | 'target_date_in_past';

export interface GoalValidation {
  errors: GoalError[];
  warnings: GoalWarning[];
}
