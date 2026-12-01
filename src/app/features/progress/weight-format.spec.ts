import { describe, expect, it } from 'vitest';
import { displayWeight, filterByRange, parseDecimal, signed, toDateTimeLocal } from './weight-format';

describe('weight-format', () => {
  it('convierte y redondea a la unidad del usuario', () => {
    expect(displayWeight(80, 'kg')).toBe(80);
    expect(displayWeight(80, 'lb')).toBe(176.4);
  });

  it('muestra el signo del cambio', () => {
    expect(signed(-1.24)).toBe('-1.2');
    expect(signed(0.36)).toBe('+0.4');
    expect(signed(0.01)).toBe('0');
  });

  it('acepta coma o punto decimal', () => {
    expect(parseDecimal('72,5')).toBe(72.5);
    expect(parseDecimal(' 80 ')).toBe(80);
    expect(parseDecimal('')).toBeNaN();
    expect(parseDecimal(null)).toBeNaN();
  });

  it('formatea fecha para datetime-local', () => {
    expect(toDateTimeLocal(new Date(2026, 0, 5, 7, 3))).toBe('2026-01-05T07:03');
  });

  it('filtra por rango de días', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const recs = [
      { recordedAt: '2026-08-01T12:00:00Z' },
      { recordedAt: '2026-11-20T12:00:00Z' },
      { recordedAt: '2026-11-30T12:00:00Z' },
    ];
    expect(filterByRange(recs, 'd7', now)).toHaveLength(1);
    expect(filterByRange(recs, 'd30', now)).toHaveLength(2);
    expect(filterByRange(recs, 'all', now)).toHaveLength(3);
  });
});
