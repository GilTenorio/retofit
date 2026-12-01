import { describe, expect, it } from 'vitest';
import { bmi, validateGoal } from './goals';

const base = { startDate: '2026-01-01', targetDate: '2026-04-01', heightCm: null };

describe('validateGoal', () => {
  it('acepta un objetivo moderado', () => {
    expect(validateGoal({ ...base, startWeightKg: 90, targetWeightKg: 84 })).toEqual({ errors: [], warnings: [] });
  });

  it('rechaza objetivo igual o mayor al inicial', () => {
    expect(validateGoal({ ...base, startWeightKg: 90, targetWeightKg: 90 }).errors).toContain('target_not_below_start');
  });

  it('rechaza pesos fuera de rango', () => {
    expect(validateGoal({ ...base, startWeightKg: 0, targetWeightKg: -1 }).errors).toContain('invalid_weight');
  });

  it('rechaza fecha objetivo anterior al inicio', () => {
    expect(
      validateGoal({ ...base, startWeightKg: 90, targetWeightKg: 85, targetDate: '2025-12-01' }).errors,
    ).toContain('target_date_in_past');
  });

  it('advierte si implica más de 1 kg por semana', () => {
    expect(
      validateGoal({ ...base, startWeightKg: 100, targetWeightKg: 80, targetDate: '2026-02-01' }).warnings,
    ).toContain('too_fast');
  });

  it('advierte si el IMC final queda por debajo de 18.5', () => {
    const r = validateGoal({ ...base, startWeightKg: 60, targetWeightKg: 52, heightCm: 175, targetDate: '2026-12-01' });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toContain('low_bmi');
  });
});

describe('bmi', () => {
  it('calcula el índice de masa corporal', () => {
    expect(bmi(70, 175)).toBeCloseTo(22.86, 2);
  });
});
