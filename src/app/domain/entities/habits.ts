import { IsoDateTime, LocalDay, Uuid } from './common';

/** Hábito del reto (lo define el admin y da puntos) o personal (solo tuyo, sin puntos). */
export interface Habit {
  id: Uuid;
  name: string;
  description: string;
  icon: string;
  personal: boolean;
  isActive: boolean;
  /** Cumplido el día consultado. */
  done: boolean;
}

export interface HabitStats {
  /** Hábitos del reto cumplidos en total. */
  habitsDone: number;
  /** Días seguidos con al menos un hábito del reto (la más larga). */
  bestStreak: number;
  /** Racha actual: sigue viva si ayer o hoy cumpliste. */
  currentStreak: number;
}

export interface DailyActivity {
  waterMl: number | null;
  steps: number | null;
  activeMinutes: number | null;
}

/** Todo lo de "Mis hábitos" para un día de un reto. */
export interface MyHabitsDay {
  challengeId: Uuid;
  challengeName: string;
  status: string;
  isAdmin: boolean;
  today: LocalDay;
  day: LocalDay;
  /** Rango que se puede marcar (hoy y hasta 2 días antes). */
  minDay: LocalDay;
  maxDay: LocalDay;
  pointsPerHabit: number;
  stats: HabitStats;
  habits: Habit[];
  /** Últimos 14 días: cuántos hábitos del reto cumpliste cada día. */
  recent: { day: LocalDay; done: number }[];
  challengeHabits: number;
  activity: DailyActivity | null;
}

export interface HabitInput {
  name: string;
  description: string;
  icon: string | null;
  personal: boolean;
  isActive: boolean;
}

export interface BodyMeasurement {
  id: Uuid;
  measuredAt: IsoDateTime;
  localDay: LocalDay;
  waistCm: number | null;
  hipCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  note: string | null;
}

export const MEASUREMENT_FIELDS = ['waistCm', 'hipCm', 'chestCm', 'armCm', 'thighCm'] as const;
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number];
export type BodyMeasurementInput = Partial<Record<MeasurementField, number | null>> & { note?: string | null };

/** Foto de progreso privada (solo la ve su dueño). url es temporal (firmada). */
export interface ProgressPhoto {
  id: Uuid;
  storagePath: string;
  takenAt: IsoDateTime;
  localDay: LocalDay;
  note: string | null;
  url: string | null;
}
