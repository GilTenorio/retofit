import { ChallengeStatus, RankingCriterion } from './challenge';
import { IsoDateTime, Uuid } from './common';

export interface LeaderboardEntry {
  memberId: Uuid;
  displayName: string;
  avatarUrl: string | null;
  isMe: boolean;
  rank: number;
  goalProgressPercent: number;
  totalPoints: number;
  consistencyPercent: number;
  hasGoal: boolean;
  /** null cuando el participante no comparte su peso (nunca llega desde el servidor). */
  weightChangeKg: number | null;
}

export interface Leaderboard {
  challengeId: Uuid;
  criterion: RankingCriterion;
  status: ChallengeStatus;
  /** El reto terminó: la clasificación ya no cambia. */
  frozen: boolean;
  entries: LeaderboardEntry[];
}

export type AchievementCode =
  | 'first_step' | 'week_completed' | 'streak_30' | 'halfway' | 'goal_reached' | 'challenge_champion' | 'team_player';

export interface Achievement {
  code: AchievementCode;
  icon: string;
  sortOrder: number;
}

export interface UserAchievement {
  code: AchievementCode;
  icon: string;
  challengeId: Uuid | null;
  challengeName: string | null;
  unlockedAt: IsoDateTime;
}

/** Aviso que merece una celebración en pantalla. */
export type Celebration =
  | { id: Uuid; type: 'achievement_unlocked'; code: AchievementCode; icon: string; challengeId: Uuid; challengeName: string }
  | { id: Uuid; type: 'challenge_finished'; challengeId: Uuid; challengeName: string; rank: number; participants: number }
  | { id: Uuid; type: 'reward_earned'; challengeId: Uuid; challengeName: string; rewardName: string; icon: string };
