import { describe, expect, it } from 'vitest';
import { mapMyProgress } from './progress.mapper';

describe('progress.mapper', () => {
  it('convierte números de PostgreSQL y ordena los registros por fecha', () => {
    const p = mapMyProgress('c1', {
      memberId: 'm1', shareWeight: false, shareWeightWithAdmin: true,
      goal: { startWeightKg: '92.50', targetWeightKg: '82.00', startDate: '2026-12-01', targetDate: '2027-01-30', weeklyTargetKg: null, lockedAt: null },
      records: [
        { id: 'b', weightKg: '91.2', recordedAt: '2026-12-03T14:00:00Z', localDay: '2026-12-03', note: null, editable: true, edited: false },
        { id: 'a', weightKg: '92.0', recordedAt: '2026-12-02T14:00:00Z', localDay: '2026-12-02', note: 'ayunas', editable: false, edited: true },
      ],
    });
    expect(p.goal?.startWeightKg).toBe(92.5);
    expect(p.records.map((r) => r.id)).toEqual(['a', 'b']);
    expect(p.records[1].weightKg).toBe(91.2);
    expect(p.shareWeightWithAdmin).toBe(true);
  });

  it('acepta un reto sin objetivo ni registros', () => {
    const p = mapMyProgress('c1', { memberId: 'm1', shareWeight: false, shareWeightWithAdmin: false, goal: null, records: [] });
    expect(p.goal).toBeNull();
    expect(p.records).toEqual([]);
  });
});
