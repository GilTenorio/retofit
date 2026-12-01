import { describe, expect, it } from 'vitest';
import { ChallengeRewards, MyRewardStanding, Reward } from '../entities';
import { myAssignment, nextReward, rewardProgress, rewardsLeft } from './rewards';

const me: MyRewardStanding = { memberId: 'm1', progressPercent: 40, totalPoints: 120, rank: 3, finalRank: null, hasGoal: true, habitsDone: 4, bestStreak: 3, currentStreak: 1, groupProgress: 35 };

function reward(partial: Partial<Reward>): Reward {
  return {
    id: partial.id ?? 'r', name: 'Premio', description: '', icon: 'gift-outline', type: 'gift_card', monetaryValue: null,
    currency: 'MXN', quantity: 1, deliveryDate: null, conditionType: 'manual', params: {}, winners: [], ...partial,
  };
}

describe('rewardProgress', () => {
  it('meta cumplida: falta llegar al 100 %', () => {
    expect(rewardProgress(reward({ conditionType: 'goal_reached' }), me)).toEqual({ kind: 'goal', current: 40, target: 100, remaining: 60, ratio: 0.4 });
  });
  it('porcentaje de avance', () => {
    const p = rewardProgress(reward({ conditionType: 'progress_percent', params: { percent: 50 } }), me)!;
    expect(p.remaining).toBe(10);
    expect(p.ratio).toBeCloseTo(0.8);
  });
  it('puntos', () => {
    expect(rewardProgress(reward({ conditionType: 'points_total', params: { points: 100 } }), me)!.remaining).toBe(0);
  });
  it('posición: lugares por subir', () => {
    expect(rewardProgress(reward({ conditionType: 'rank_position', params: { position: 1 } }), me)).toMatchObject({ kind: 'rank', remaining: 2 });
  });
  it('manual o sin participar: sin avance', () => {
    expect(rewardProgress(reward({ conditionType: 'manual' }), me)).toBeNull();
    expect(rewardProgress(reward({ conditionType: 'goal_reached' }), null)).toBeNull();
  });
});

describe('rewardProgress con hábitos', () => {
  it('cuenta hábitos cumplidos y mejor racha', () => {
    expect(rewardProgress(reward({ conditionType: 'habits_count', params: { count: 10 } }), me))
      .toEqual({ kind: 'habits', current: 4, target: 10, remaining: 6, ratio: 0.4 });
    expect(rewardProgress(reward({ conditionType: 'streak', params: { days: 3 } }), me))
      .toEqual({ kind: 'streak', current: 3, target: 3, remaining: 0, ratio: 1 });
    expect(rewardProgress(reward({ conditionType: 'group_goal', params: { percent: 70 } }), me))
      .toEqual({ kind: 'group', current: 35, target: 70, remaining: 35, ratio: 0.5 });
  });
});

describe('nextReward', () => {
  const base: ChallengeRewards = { challengeId: 'c', challengeName: 'Reto', status: 'active', isAdmin: false, me, rewards: [], members: null };
  const won = { assignmentId: 'a', memberId: 'm1', displayName: 'Yo', avatarUrl: null, isMe: true, status: 'earned' as const,
    earnedAt: null, deliveredAt: null, manual: false, note: null };
  const other = { ...won, memberId: 'm2', isMe: false };

  it('elige la más cercana que no he ganado y que aún queda', () => {
    const data = {
      ...base,
      rewards: [
        reward({ id: 'goal', conditionType: 'goal_reached' }),
        reward({ id: 'half', conditionType: 'progress_percent', params: { percent: 50 } }),
        reward({ id: 'won', conditionType: 'progress_percent', params: { percent: 45 }, winners: [won] }),
        reward({ id: 'gone', conditionType: 'progress_percent', params: { percent: 42 }, winners: [other] }),
        reward({ id: 'manual' }),
      ],
    };
    expect(nextReward(data)?.reward.id).toBe('half');
  });
  it('nada si el reto terminó', () => {
    expect(nextReward({ ...base, status: 'finished', rewards: [reward({ conditionType: 'goal_reached' })] })).toBeNull();
  });
  it('helpers', () => {
    const r = reward({ quantity: 2, winners: [won] });
    expect(rewardsLeft(r)).toBe(1);
    expect(myAssignment(r)?.assignmentId).toBe('a');
  });
});
