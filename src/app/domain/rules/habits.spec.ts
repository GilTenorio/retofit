import { describe, expect, it } from 'vitest';
import { BodyMeasurement } from '../entities';
import { glassesFromMl, isValidMeasurement, measurementChanges, shiftDay, suggestHabitIcon } from './habits';

const m = (id: string, waist: number | null, hip: number | null): BodyMeasurement => ({
  id, measuredAt: '', localDay: '', waistCm: waist, hipCm: hip, chestCm: null, armCm: null, thighCm: null, note: null,
});

describe('reglas de hábitos y medidas', () => {
  it('vasos de agua', () => {
    expect(glassesFromMl(null)).toBe(0);
    expect(glassesFromMl(1500)).toBe(6);
  });
  it('mueve días sin depender de la zona horaria', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('valida rangos de medidas', () => {
    expect(isValidMeasurement('waistCm', 80)).toBe(true);
    expect(isValidMeasurement('waistCm', 10)).toBe(false);
    expect(isValidMeasurement('armCm', null)).toBe(true);
  });
  it('cambio entre la primera y la última medida', () => {
    const changes = measurementChanges([m('3', 88, null), m('2', null, 101), m('1', 92.5, 103)]);
    expect(changes.waistCm).toEqual({ latest: 88, change: -4.5 });
    expect(changes.hipCm).toEqual({ latest: 101, change: -2 });
    expect(changes.chestCm).toBeUndefined();
    expect(measurementChanges([m('1', 90, null)]).waistCm).toEqual({ latest: 90, change: null });
  });
  it('sugiere un ícono según el nombre', () => {
    expect(suggestHabitIcon('Caminar 30 minutos')).toBe('walk-outline');
    expect(suggestHabitIcon('Tomar agua')).toBe('water-outline');
    expect(suggestHabitIcon('Algo nuevo')).toBe('checkmark-circle-outline');
  });
});
