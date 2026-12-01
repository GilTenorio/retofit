import { describe, expect, it } from 'vitest';
import { ChallengeInput, DEFAULT_POINTS_CONFIG } from '../entities';
import { addDays, challengeTimeline, extractInviteCode, isValidInviteCode, normalizeInviteCode, validateChallengeInput } from './challenges';

const base: ChallengeInput = {
  name: 'Reto de verano',
  description: '',
  startDate: '2026-12-01',
  endDate: '2027-01-30',
  timezone: 'America/Mexico_City',
  maxParticipants: 20,
  requiresApproval: false,
  logFrequency: 'daily',
  weighInWeekday: null,
  rankingCriterion: 'progress',
  modes: ['individual_goal', 'points'],
  rules: '',
  pointsConfig: { ...DEFAULT_POINTS_CONFIG },
  allowWeightSharing: true,
};

describe('códigos de invitación', () => {
  it('normaliza espacios, guiones y minúsculas', () => {
    expect(normalizeInviteCode(' abcd-2345 ')).toBe('ABCD2345');
  });
  it('rechaza caracteres ambiguos', () => {
    expect(isValidInviteCode('ABCD2345')).toBe(true);
    expect(isValidInviteCode('ABCD0OI1')).toBe(false);
    expect(isValidInviteCode('ABC')).toBe(false);
  });
  it('extrae el código de un enlace', () => {
    expect(extractInviteCode('Únete: https://gil.github.io/retofit/#/join/GRUP2345')).toBe('GRUP2345');
    expect(extractInviteCode('grup-2345')).toBe('GRUP2345');
  });
});

describe('validateChallengeInput', () => {
  it('acepta un reto válido', () => {
    expect(validateChallengeInput(base, '2026-12-01', true)).toEqual([]);
  });
  it('detecta errores de nombre, fechas y cupo', () => {
    const errors = validateChallengeInput(
      { ...base, name: 'ab', startDate: '2026-11-20', endDate: '2026-11-22', maxParticipants: 1 },
      '2026-12-01',
      true,
    );
    expect(errors).toEqual(expect.arrayContaining(['name_length', 'start_in_past', 'too_short', 'participants_range']));
  });
  it('al editar no exige inicio futuro', () => {
    expect(validateChallengeInput({ ...base, startDate: '2026-11-01', endDate: '2026-12-31' }, '2026-12-01', false)).toEqual([]);
  });
  it('exige día de pesaje con frecuencia semanal', () => {
    expect(validateChallengeInput({ ...base, logFrequency: 'weekly' }, '2026-12-01', true)).toContain('weekday_required');
  });
  it('valida puntos y modalidades', () => {
    const errors = validateChallengeInput({ ...base, modes: [], pointsConfig: { ...DEFAULT_POINTS_CONFIG, weightLog: -5 } }, '2026-12-01', true);
    expect(errors).toEqual(expect.arrayContaining(['modes_required', 'points_range']));
  });
});

describe('challengeTimeline', () => {
  it('reto por empezar', () => {
    const t = challengeTimeline({ startDate: '2026-12-10', endDate: '2027-01-09', status: 'pending' }, '2026-12-01');
    expect(t.daysToStart).toBe(9);
    expect(t.elapsedPercent).toBe(0);
    expect(t.joinable).toBe(true);
  });
  it('reto activo a la mitad', () => {
    const t = challengeTimeline({ startDate: '2026-11-01', endDate: '2026-12-31', status: 'active' }, '2026-12-01');
    expect(t.daysLeft).toBe(30);
    expect(t.elapsedPercent).toBe(50);
    expect(t.joinable).toBe(true);
  });
  it('después de la mitad ya no se puede entrar', () => {
    const t = challengeTimeline({ startDate: '2026-11-01', endDate: '2026-12-31', status: 'active' }, '2026-12-05');
    expect(t.joinable).toBe(false);
  });
  it('suma días', () => {
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04');
  });
});
