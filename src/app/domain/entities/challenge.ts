import { IsoDateTime, LocalDay, Uuid } from './common';

export type ChallengeStatus = 'pending' | 'active' | 'finished' | 'cancelled';
export type ChallengeMode =
  | 'individual_goal'
  | 'consistency'
  | 'habits'
  | 'group_goal'
  | 'points'
  | 'goal_percentage';
export type RankingCriterion = 'progress' | 'points';
export type LogFrequency = 'daily' | 'weekly';

export interface PointsConfig {
  weightLog: number;
  habitCompleted: number;
  weekCompleted: number;
  milestoneHalfway: number;
  goalReached: number;
}

export const DEFAULT_POINTS_CONFIG: Readonly<PointsConfig> = {
  weightLog: 10,
  habitCompleted: 5,
  weekCompleted: 50,
  milestoneHalfway: 100,
  goalReached: 200,
};

export interface Challenge {
  id: Uuid;
  ownerId: Uuid;
  name: string;
  description: string;
  coverUrl: string | null;
  startDate: LocalDay;
  endDate: LocalDay;
  timezone: string;
  maxParticipants: number;
  /** Solo lo recibe el administrador del reto. */
  inviteCode: string | null;
  requiresApproval: boolean;
  logFrequency: LogFrequency;
  /** 1 = lunes … 7 = domingo. Solo aplica con frecuencia semanal. */
  weighInWeekday: number | null;
  rankingCriterion: RankingCriterion;
  modes: ChallengeMode[];
  rules: string;
  pointsConfig: PointsConfig;
  status: ChallengeStatus;
  createdAt: IsoDateTime;
}

export type MemberRole = 'admin' | 'participant';
export type MemberStatus = 'pending' | 'active' | 'left' | 'removed';

export interface ChallengeMember {
  id: Uuid;
  challengeId: Uuid;
  userId: Uuid;
  role: MemberRole;
  status: MemberStatus;
  shareWeight: boolean;
  shareWeightWithAdmin: boolean;
  totalPoints: number;
  finalRank: number | null;
  joinedAt: IsoDateTime;
}
