import { describe, expect, it } from 'vitest';
import { mapCelebration, mapLeaderboard } from './scoring.mapper';

describe('scoring.mapper', () => {
  it('convierte números de PostgreSQL, respeta kilos ocultos y ordena por lugar', () => {
    const lb = mapLeaderboard({
      challengeId: 'c', criterion: 'progress', status: 'active', frozen: false,
      entries: [
        { memberId: 'b', displayName: 'B', avatarUrl: null, isMe: false, rank: 2, goalProgressPercent: '15.50', totalPoints: 70,
          consistencyPercent: '40.00', hasGoal: true, weightChangeKg: null },
        { memberId: 'a', displayName: 'A', avatarUrl: null, isMe: true, rank: 1, goalProgressPercent: '60', totalPoints: 240,
          consistencyPercent: '93.33', hasGoal: true, weightChangeKg: '-6.00' },
      ],
    });
    expect(lb.entries.map((e) => e.memberId)).toEqual(['a', 'b']);
    expect(lb.entries[0].goalProgressPercent).toBe(60);
    expect(lb.entries[0].weightChangeKg).toBe(-6);
    expect(lb.entries[1].weightChangeKg).toBeNull();
  });

  it('solo convierte en celebración los avisos conocidos', () => {
    expect(mapCelebration({ id: '1', type: 'goal_unlocked', payload: {} })).toBeNull();
    expect(mapCelebration({ id: '2', type: 'achievement_unlocked', payload: { code: 'halfway', icon: 'x', challengeId: 'c', challengeName: 'R' } }))
      .toMatchObject({ type: 'achievement_unlocked', code: 'halfway' });
    expect(mapCelebration({ id: '3', type: 'challenge_finished', payload: { challengeId: 'c', challengeName: 'R', rank: 2, participants: 5 } }))
      .toMatchObject({ type: 'challenge_finished', rank: 2, participants: 5 });
    expect(mapCelebration({ id: '4', type: 'reward_earned', payload: { challengeId: 'c', challengeName: 'R', rewardName: 'Spa', rewardIcon: 'gift' } }))
      .toMatchObject({ type: 'reward_earned', rewardName: 'Spa', icon: 'gift' });
  });
});
