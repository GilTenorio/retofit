import { IsoDateTime, LocalDay, Uuid } from './common';

export interface ParticipantGoal {
  memberId: Uuid;
  startWeightKg: number;
  startDate: LocalDay;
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

/** Registro de peso tal como lo ve su dueño (incluye si aún se puede editar). */
export interface WeightRecordView extends WeightRecord {
  /** Dentro de la ventana de 48 h desde su captura. */
  editable: boolean;
  /** Se corrigió después de capturarlo. */
  edited: boolean;
}

/** Mi objetivo, mis registros y mi privacidad en un reto. */
export interface MyProgress {
  challengeId: Uuid;
  memberId: Uuid;
  shareWeight: boolean;
  shareWeightWithAdmin: boolean;
  goal: ParticipantGoal | null;
  records: WeightRecordView[];
}
