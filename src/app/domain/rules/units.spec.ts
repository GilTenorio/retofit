import { describe, expect, it } from 'vitest';
import { fromKg, isPlausibleWeightKg, roundTo, toKg } from './units';
import { daysBetween, toLocalDay } from './dates';

describe('unidades', () => {
  it('convierte libras a kg y de regreso', () => {
    expect(roundTo(toKg(200, 'lb'), 2)).toBe(90.72);
    expect(roundTo(fromKg(90.718474, 'lb'), 1)).toBe(200);
    expect(toKg(80, 'kg')).toBe(80);
  });

  it('valida rangos plausibles', () => {
    expect(isPlausibleWeightKg(75)).toBe(true);
    expect(isPlausibleWeightKg(5)).toBe(false);
    expect(isPlausibleWeightKg(Number.NaN)).toBe(false);
  });
});

describe('fechas', () => {
  it('calcula el día local en la zona del reto', () => {
    // 05:30 UTC del 1 de diciembre es todavía 30 de noviembre en Ciudad de México.
    const instant = new Date('2026-12-01T05:30:00Z');
    expect(toLocalDay(instant, 'America/Mexico_City')).toBe('2026-11-30');
    expect(toLocalDay(instant, 'UTC')).toBe('2026-12-01');
  });

  it('cuenta días entre fechas', () => {
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30);
  });
});
