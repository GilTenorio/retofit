import { describe, expect, it } from 'vitest';
import { MyRewardStanding, Reward } from '../../domain/entities';
import { conditionText, remainingText, valueText } from './reward-format';

const t = (key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ''}`;
const me: MyRewardStanding = { memberId: 'm', progressPercent: 30, totalPoints: 10, rank: 2, finalRank: null, hasGoal: true, habitsDone: 4, bestStreak: 3, currentStreak: 1, groupProgress: 35, week: null, month: null };
const reward = { conditionType: 'points_total', params: { points: 50 } } as Reward;

describe('reward-format', () => {
  it('texto de la condición', () => {
    expect(conditionText(reward, t)).toBe('rewards.conditions.points_total{"points":50}');
    expect(conditionText({ ...reward, conditionType: 'custom' as never }, t)).toBe('rewards.conditions.unsupported');
  });
  it('valor con moneda', () => {
    expect(valueText({ monetaryValue: 1000, currency: 'MXN' }, 'es-MX')).toContain('1,000');
    expect(valueText({ monetaryValue: null, currency: 'MXN' }, 'es-MX')).toBeNull();
  });
  it('lo que falta', () => {
    expect(remainingText({ kind: 'points', current: 10, target: 50, remaining: 40, ratio: 0.2 }, me, 'es-MX', t))
      .toBe('rewards.remaining.points{"value":"40"}');
    expect(remainingText({ kind: 'goal', current: 30, target: 100, remaining: 70, ratio: 0.3 }, { ...me, hasGoal: false }, 'es-MX', t))
      .toBe('rewards.remaining.noGoal');
    expect(remainingText({ kind: 'rank', current: 2, target: 2, remaining: 0, ratio: 1 }, me, 'es-MX', t))
      .toBe('rewards.remaining.rankAt{"target":2}');
  });
});
