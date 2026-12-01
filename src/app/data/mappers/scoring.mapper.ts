import {
  AchievementCode, Celebration, Leaderboard, LeaderboardEntry, PointsReason, PointsTransaction, UserAchievement,
} from '../../domain/entities';

const num = (v: number | string | null | undefined): number => (v === null || v === undefined ? 0 : Number(v));

/** Forma JSON que devuelve la función SQL get_leaderboard. */
export interface LeaderboardJson {
  challengeId: string;
  criterion: Leaderboard['criterion'];
  status: Leaderboard['status'];
  frozen: boolean;
  entries: {
    memberId: string;
    displayName: string;
    avatarUrl: string | null;
    isMe: boolean;
    rank: number;
    goalProgressPercent: number | string;
    totalPoints: number;
    consistencyPercent: number | string;
    hasGoal: boolean;
    weightChangeKg: number | string | null;
  }[];
}

export function mapLeaderboard(json: LeaderboardJson): Leaderboard {
  const entries: LeaderboardEntry[] = (json.entries ?? []).map((e) => ({
    memberId: e.memberId,
    displayName: e.displayName,
    avatarUrl: e.avatarUrl,
    isMe: e.isMe,
    rank: e.rank,
    goalProgressPercent: num(e.goalProgressPercent),
    totalPoints: num(e.totalPoints),
    consistencyPercent: num(e.consistencyPercent),
    hasGoal: e.hasGoal,
    weightChangeKg: e.weightChangeKg === null || e.weightChangeKg === undefined ? null : Number(e.weightChangeKg),
  }));
  entries.sort((a, b) => a.rank - b.rank);
  return { challengeId: json.challengeId, criterion: json.criterion, status: json.status, frozen: json.frozen, entries };
}

export interface PointsRow {
  id: string;
  member_id: string;
  reason: PointsReason;
  points: number;
  local_day: string;
  created_at: string;
}

export function mapPoints(row: PointsRow): PointsTransaction {
  return { id: row.id, memberId: row.member_id, reason: row.reason, points: row.points, localDay: row.local_day, createdAt: row.created_at };
}

export interface UserAchievementRow {
  unlocked_at: string;
  challenge_id: string | null;
  achievements: { code: AchievementCode; icon: string } | null;
  challenges: { name: string } | null;
}

export function mapUserAchievement(row: UserAchievementRow): UserAchievement | null {
  if (!row.achievements) return null;
  return {
    code: row.achievements.code,
    icon: row.achievements.icon,
    challengeId: row.challenge_id,
    challengeName: row.challenges?.name ?? null,
    unlockedAt: row.unlocked_at,
  };
}

export interface NotificationRow {
  id: string;
  type: string;
  payload: Record<string, unknown>;
}

/** Solo los avisos que la app sabe celebrar; el resto se ignora. */
export function mapCelebration(row: NotificationRow): Celebration | null {
  const p = row.payload ?? {};
  const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '');
  if (row.type === 'achievement_unlocked' && str('code')) {
    return {
      id: row.id, type: 'achievement_unlocked', code: str('code') as AchievementCode, icon: str('icon') || 'ribbon-outline',
      challengeId: str('challengeId'), challengeName: str('challengeName'),
    };
  }
  if (row.type === 'challenge_finished') {
    return {
      id: row.id, type: 'challenge_finished', challengeId: str('challengeId'), challengeName: str('challengeName'),
      rank: Number(p['rank'] ?? 0), participants: Number(p['participants'] ?? 0),
    };
  }
  if (row.type === 'reward_earned' && str('rewardName')) {
    return {
      id: row.id, type: 'reward_earned', challengeId: str('challengeId'), challengeName: str('challengeName'),
      rewardName: str('rewardName'), icon: str('rewardIcon') || 'gift-outline',
    };
  }
  return null;
}
