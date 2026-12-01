import { describe, expect, it } from 'vitest';
import { computeProgress, goalProgressPercent, trendKgPerWeek } from './progress';

describe('goalProgressPercent', () => {
  it('calcula el porcentaje con la fórmula acordada', () => {
    expect(goalProgressPercent(100, 95, 90)).toBe(50);
  });

  it('limita el progreso a 100 % aunque baje de más', () => {
    expect(goalProgressPercent(100, 85, 90)).toBe(100);
  });

  it('no devuelve negativos si sube de peso', () => {
    expect(goalProgressPercent(100, 102, 90)).toBe(0);
  });

  it('evita dividir entre cero cuando objetivo = inicial', () => {
    expect(goalProgressPercent(90, 88, 90)).toBe(0);
  });

  it('devuelve 0 si el objetivo es mayor al inicial', () => {
    expect(goalProgressPercent(80, 78, 90)).toBe(0);
  });
});

describe('trendKgPerWeek', () => {
  it('es null con menos de dos registros', () => {
    expect(trendKgPerWeek([{ weightKg: 90, recordedAt: '2026-01-01T12:00:00Z' }])).toBeNull();
  });

  it('calcula la pendiente semanal', () => {
    const trend = trendKgPerWeek([
      { weightKg: 90, recordedAt: '2026-01-01T12:00:00Z' },
      { weightKg: 89, recordedAt: '2026-01-08T12:00:00Z' },
      { weightKg: 88, recordedAt: '2026-01-15T12:00:00Z' },
    ]);
    expect(trend).toBeCloseTo(-1, 5);
  });
});

describe('computeProgress', () => {
  it('usa el registro más reciente como peso actual', () => {
    const p = computeProgress({
      startWeightKg: 100,
      targetWeightKg: 90,
      targetDate: '2026-03-01',
      today: '2026-02-01',
      records: [
        { weightKg: 96, recordedAt: '2026-01-20T12:00:00Z' },
        { weightKg: 98, recordedAt: '2026-01-10T12:00:00Z' },
      ],
    });
    expect(p.currentWeightKg).toBe(96);
    expect(p.changeKg).toBe(-4);
    expect(p.goalProgressPercent).toBe(40);
    expect(p.remainingKg).toBe(6);
    expect(p.daysRemaining).toBe(28);
    expect(p.changePercent).toBeCloseTo(-4);
  });

  it('sin registros usa el peso inicial', () => {
    const p = computeProgress({
      startWeightKg: 80,
      targetWeightKg: 75,
      targetDate: '2026-01-01',
      today: '2026-02-01',
      records: [],
    });
    expect(p.currentWeightKg).toBe(80);
    expect(p.goalProgressPercent).toBe(0);
    expect(p.daysRemaining).toBe(0);
  });
});
