import { ChallengeInput, ChallengeStatus, LocalDay, PointsConfig } from '../entities';
import { daysBetween } from './dates';

export const MIN_CHALLENGE_DAYS = 7;
export const MAX_CHALLENGE_DAYS = 366;
export const INVITE_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

export type ChallengeInputError =
  | 'name_length'
  | 'start_in_past'
  | 'too_short'
  | 'too_long'
  | 'participants_range'
  | 'weekday_required'
  | 'modes_required'
  | 'points_range';

/** Igual que la función SQL normalize_invite_code: mayúsculas, sin espacios ni guiones. */
export function normalizeInviteCode(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

export function isValidInviteCode(raw: string): boolean {
  return INVITE_CODE_PATTERN.test(normalizeInviteCode(raw));
}

/** Extrae el código de un enlace de invitación (…#/join/CODIGO) o de un texto pegado. */
export function extractInviteCode(text: string): string {
  const fromLink = text.match(/join\/([A-Za-z0-9-]{8,9})/);
  return normalizeInviteCode(fromLink ? fromLink[1] : text);
}

/** Valida el formulario de reto. `isNew` exige que el inicio no sea anterior a hoy. */
export function validateChallengeInput(input: ChallengeInput, today: LocalDay, isNew: boolean): ChallengeInputError[] {
  const errors: ChallengeInputError[] = [];
  const name = input.name.trim();
  if (name.length < 3 || name.length > 80) errors.push('name_length');
  if (isNew && input.startDate < today) errors.push('start_in_past');
  const days = daysBetween(input.startDate, input.endDate);
  if (days < MIN_CHALLENGE_DAYS) errors.push('too_short');
  if (days > MAX_CHALLENGE_DAYS) errors.push('too_long');
  if (!Number.isInteger(input.maxParticipants) || input.maxParticipants < 2 || input.maxParticipants > 500) {
    errors.push('participants_range');
  }
  if (input.logFrequency === 'weekly' && !input.weighInWeekday) errors.push('weekday_required');
  if (input.modes.length === 0) errors.push('modes_required');
  if (!isValidPointsConfig(input.pointsConfig)) errors.push('points_range');
  return errors;
}

export function isValidPointsConfig(p: PointsConfig): boolean {
  return Object.values(p).every((v) => Number.isInteger(v) && v >= 0 && v <= 1000);
}

export interface ChallengeTimeline {
  /** Días para que empiece (0 si ya empezó). */
  daysToStart: number;
  /** Días que faltan para terminar, incluyendo hoy (0 si terminó). */
  daysLeft: number;
  totalDays: number;
  /** 0–100 del tiempo transcurrido. */
  elapsedPercent: number;
  /** ¿Aún se puede entrar? (pendiente, o activo hasta la mitad). */
  joinable: boolean;
}

export function challengeTimeline(
  c: { startDate: LocalDay; endDate: LocalDay; status: ChallengeStatus },
  today: LocalDay,
): ChallengeTimeline {
  const totalDays = Math.max(1, daysBetween(c.startDate, c.endDate));
  const sinceStart = daysBetween(c.startDate, today);
  const daysToStart = Math.max(0, -sinceStart);
  const daysLeft = Math.max(0, daysBetween(today, c.endDate));
  const elapsedPercent = Math.min(100, Math.max(0, (sinceStart / totalDays) * 100));
  const halfway = Math.floor(totalDays / 2);
  const joinable = c.status === 'pending' || (c.status === 'active' && sinceStart <= halfway);
  return { daysToStart, daysLeft, totalDays, elapsedPercent, joinable };
}

/** Fecha local + n días (YYYY-MM-DD). */
export function addDays(day: LocalDay, n: number): LocalDay {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
