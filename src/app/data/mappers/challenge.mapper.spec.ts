import { describe, expect, it } from 'vitest';
import { DEFAULT_POINTS_CONFIG } from '../../domain/entities';
import { ChallengeRow, mapChallenge, mapChallengeSummary, mapPointsConfig, toCreateChallengeParams, challengeToInput } from './challenge.mapper';

const row: ChallengeRow = {
  id: 'c1', owner_id: 'u1', name: 'Reto', description: '', cover_url: null, start_date: '2026-12-01', end_date: '2027-01-01',
  timezone: 'America/Mexico_City', max_participants: 20, requires_approval: false, log_frequency: 'weekly', weigh_in_weekday: 1,
  ranking_criterion: 'points', modes: ['points', 'bogus'], rules: '', points_config: { weightLog: 15 },
  allow_weight_sharing: true, status: 'active', created_at: '2026-11-30T00:00:00Z',
};

describe('challenge mapper', () => {
  it('maps a row and fills missing points with defaults', () => {
    const c = mapChallenge(row);
    expect(c.pointsConfig).toEqual({ ...DEFAULT_POINTS_CONFIG, weightLog: 15 });
    expect(c.modes).toEqual(['points']);
    expect(c.logFrequency).toBe('weekly');
    expect(c.rankingCriterion).toBe('points');
  });

  it('defaults points config when null', () => {
    expect(mapPointsConfig(null)).toEqual(DEFAULT_POINTS_CONFIG);
  });

  it('drops weekday for daily challenges on create', () => {
    const input = { ...challengeToInput(mapChallenge(row)), logFrequency: 'daily' as const, name: '  Reto  ' };
    const params = toCreateChallengeParams(input);
    expect(params['p_weigh_in_weekday']).toBeNull();
    expect(params['p_name']).toBe('Reto');
  });

  it('maps summary counts to numbers', () => {
    const s = mapChallengeSummary({
      id: 'c1', name: 'R', description: '', cover_url: null, start_date: '2026-12-01', end_date: '2027-01-01', timezone: 'UTC',
      status: 'pending', ranking_criterion: 'progress', max_participants: 10, member_count: 3, my_member_id: 'm1',
      my_role: 'admin', my_status: 'active', pending_requests: 2,
    });
    expect(s.memberCount).toBe(3);
    expect(s.myRole).toBe('admin');
    expect(s.pendingRequests).toBe(2);
  });
});
