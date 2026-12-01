import { ChallengeStatus } from './challenge';
import { IsoDateTime, LocalDay, Uuid } from './common';

export type RewardType =
  | 'money'
  | 'gift_card'
  | 'product'
  | 'experience'
  | 'recognition'
  | 'virtual_trophy'
  | 'surprise'
  | 'custom';

export type RewardConditionType =
  | 'rank_position'
  | 'goal_reached'
  | 'progress_percent'
  | 'points_total'
  | 'habits_count'
  | 'streak'
  | 'group_goal'
  | 'manual';

/** Condiciones que el motor de recompensas evalúa hoy (las demás quedan para fases futuras). */
export const SUPPORTED_REWARD_CONDITIONS = [
  'rank_position', 'goal_reached', 'progress_percent', 'points_total', 'habits_count', 'streak', 'group_goal', 'manual',
] as const;
export type SupportedRewardCondition = (typeof SUPPORTED_REWARD_CONDITIONS)[number];

/** Una sola vez (none) o una vez por periodo: semana lunes-domingo o mes calendario. */
export type RewardRecurrence = 'none' | 'weekly' | 'monthly';
export const REWARD_RECURRENCES: RewardRecurrence[] = ['none', 'weekly', 'monthly'];
/** Condiciones que se pueden medir dentro de una semana o un mes. */
export const PERIODIC_REWARD_CONDITIONS = ['rank_position', 'points_total', 'habits_count'] as const;

export const REWARD_TYPES: RewardType[] = ['money', 'gift_card', 'product', 'experience', 'recognition', 'virtual_trophy', 'surprise', 'custom'];

export interface RewardParams {
  position?: number;
  percent?: number;
  points?: number;
  /** habits_count: hábitos del reto cumplidos. */
  count?: number;
  /** streak: días seguidos con al menos un hábito del reto. */
  days?: number;
}

export type RewardAssignmentStatus = 'locked' | 'available' | 'earned' | 'pending_delivery' | 'delivered';

export interface RewardWinner {
  assignmentId: Uuid;
  memberId: Uuid;
  displayName: string;
  avatarUrl: string | null;
  isMe: boolean;
  status: RewardAssignmentStatus;
  earnedAt: IsoDateTime | null;
  deliveredAt: IsoDateTime | null;
  /** Asignada a mano por un admin. */
  manual: boolean;
  note: string | null;
  /** En premios por semana o mes: primer día del periodo que ganó. */
  periodStart: LocalDay | null;
}

export interface Reward {
  id: Uuid;
  name: string;
  description: string;
  icon: string;
  type: RewardType;
  /** Solo informativo: la app no procesa pagos. */
  monetaryValue: number | null;
  currency: string;
  quantity: number;
  deliveryDate: LocalDay | null;
  conditionType: RewardConditionType;
  params: RewardParams;
  recurrence: RewardRecurrence;
  winners: RewardWinner[];
}

/** Mis números en la semana o el mes en curso (para premios por periodo). */
export interface PeriodStanding {
  start: LocalDay;
  end: LocalDay;
  points: number;
  habits: number;
  /** Lugar por puntos del periodo (null si aún no sumo). */
  rank: number | null;
}

export interface MyRewardStanding {
  memberId: Uuid;
  progressPercent: number;
  totalPoints: number;
  /** Lugar actual en la clasificación (null si aún no hay datos). */
  rank: number | null;
  finalRank: number | null;
  hasGoal: boolean;
  habitsDone: number;
  bestStreak: number;
  currentStreak: number;
  /** Promedio de avance del grupo (0–100), para la meta grupal. */
  groupProgress: number;
  week: PeriodStanding | null;
  month: PeriodStanding | null;
}

/** Recompensas de un reto, como las devuelve list_challenge_rewards. */
export interface ChallengeRewards {
  challengeId: Uuid;
  challengeName: string;
  status: ChallengeStatus;
  isAdmin: boolean;
  me: MyRewardStanding | null;
  rewards: Reward[];
  /** Solo para admins: a quién se puede asignar a mano. */
  members: { memberId: Uuid; displayName: string }[] | null;
}

export interface RewardInput {
  challengeId: Uuid;
  rewardId: Uuid | null;
  name: string;
  description: string;
  type: RewardType;
  icon: string;
  monetaryValue: number | null;
  currency: string;
  quantity: number;
  deliveryDate: LocalDay | null;
  conditionType: SupportedRewardCondition;
  params: RewardParams;
  recurrence: RewardRecurrence;
}

export type PointsReason = 'weight_log' | 'habit' | 'week_completed' | 'milestone' | 'goal_reached' | 'manual';

export interface PointsTransaction {
  id: Uuid;
  memberId: Uuid;
  reason: PointsReason;
  points: number;
  localDay: LocalDay;
  createdAt: IsoDateTime;
}
