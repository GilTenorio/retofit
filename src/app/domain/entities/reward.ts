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

export interface RewardRule<P = Record<string, unknown>> {
  id: Uuid;
  rewardId: Uuid;
  conditionType: RewardConditionType;
  params: P;
}

export type RewardAssignmentStatus = 'locked' | 'available' | 'earned' | 'pending_delivery' | 'delivered';

export interface Reward {
  id: Uuid;
  challengeId: Uuid;
  name: string;
  description: string;
  iconOrImageUrl: string | null;
  type: RewardType;
  /** Solo informativo: la app no procesa pagos. */
  monetaryValue: number | null;
  quantity: number;
  deliveryDate: LocalDay | null;
  eligibleMemberIds: Uuid[] | null;
  rules: RewardRule[];
}

export interface RewardAssignment {
  id: Uuid;
  rewardId: Uuid;
  memberId: Uuid;
  status: RewardAssignmentStatus;
  earnedAt: IsoDateTime | null;
  deliveredAt: IsoDateTime | null;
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
