import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, BADGE_TARGETS, badgeItems } from './badge-grid.component';
import { UserAchievement } from '../../domain/entities';

const earned = (code: UserAchievement['code']): UserAchievement =>
  ({ code, icon: 'x', challengeId: null, challengeName: null, unlockedAt: '2026-12-01T00:00:00Z' });

describe('badgeItems', () => {
  it('incluye todo el catálogo en orden', () => {
    const items = badgeItems([], null);
    expect(items.map((i) => i.code)).toEqual(ACHIEVEMENTS.map((a) => a.code));
    expect(items.every((i) => i.count === 0 && i.current === null)).toBe(true);
  });

  it('cuenta cuántas veces se ganó cada insignia', () => {
    const items = badgeItems([earned('podium'), earned('podium'), earned('first_step')], null);
    expect(items.find((i) => i.code === 'podium')!.count).toBe(2);
    expect(items.find((i) => i.code === 'first_step')!.count).toBe(1);
  });

  it('muestra el avance solo en las bloqueadas que dependen de un número, sin pasarse de la meta', () => {
    const items = badgeItems([earned('streak_7')], { weightStreak: 12, habitStreak: 3, points: 1500, finishedChallenges: 1 });
    const by = (c: string) => items.find((i) => i.code === c)!;
    expect(by('streak_7').current).toBeNull();
    expect(by('streak_30')).toMatchObject({ current: 12, target: 30 });
    expect(by('habit_streak_7')).toMatchObject({ current: 3, target: 7 });
    expect(by('points_1000')).toMatchObject({ current: 1000, target: 1000 });
    expect(by('veteran')).toMatchObject({ current: 1, target: 3 });
    expect(by('halfway').current).toBeNull();
  });

  it('cada meta apunta a una insignia del catálogo', () => {
    const codes = new Set(ACHIEVEMENTS.map((a) => a.code));
    expect(Object.keys(BADGE_TARGETS).every((c) => codes.has(c as never))).toBe(true);
  });
});
