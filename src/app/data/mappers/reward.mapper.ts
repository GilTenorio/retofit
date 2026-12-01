import {
  AppNotification, ChallengeRewards, ChallengeStatus, NOTIFICATION_TYPES, NotificationType, Reward, RewardAssignmentStatus,
  PeriodStanding, RewardConditionType, RewardParams, RewardRecurrence, RewardType,
} from '../../domain/entities';

type Num = number | string | null | undefined;
const num = (v: Num): number => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Num): number | null => (v === null || v === undefined ? null : Number(v));

/** Forma JSON que devuelve la función SQL list_challenge_rewards. */
export interface ChallengeRewardsJson {
  challengeId: string;
  challengeName: string;
  status: ChallengeStatus;
  isAdmin: boolean;
  me: { memberId: string; progressPercent: Num; totalPoints: Num; rank: number | null; finalRank: number | null; hasGoal: boolean;
    habitsDone?: Num; bestStreak?: Num; currentStreak?: Num; week?: PeriodJson | null; month?: PeriodJson | null } | null;
  rewards: {
    id: string;
    name: string;
    description: string;
    icon: string;
    type: RewardType;
    monetaryValue: Num;
    currency: string;
    quantity: number;
    deliveryDate: string | null;
    conditionType: RewardConditionType;
    params: Record<string, Num>;
    recurrence?: RewardRecurrence;
    winners: {
      assignmentId: string;
      memberId: string;
      displayName: string;
      avatarUrl: string | null;
      isMe: boolean;
      status: RewardAssignmentStatus;
      earnedAt: string | null;
      deliveredAt: string | null;
      manual: boolean;
      note: string | null;
      periodStart?: string | null;
    }[];
  }[];
  members: { memberId: string; displayName: string }[] | null;
  groupProgress?: Num;
}

interface PeriodJson { start: string; end: string; points: Num; habits: Num; rank: number | null }

function mapPeriod(p: PeriodJson | null | undefined): PeriodStanding | null {
  return p ? { start: p.start, end: p.end, points: num(p.points), habits: num(p.habits), rank: p.rank ?? null } : null;
}

function mapParams(p: Record<string, Num> | null | undefined): RewardParams {
  const out: RewardParams = {};
  for (const k of ['position', 'percent', 'points', 'count', 'days'] as const) {
    if (p && p[k] !== undefined && p[k] !== null) out[k] = Number(p[k]);
  }
  return out;
}

export function mapChallengeRewards(json: ChallengeRewardsJson): ChallengeRewards {
  const rewards: Reward[] = (json.rewards ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    icon: r.icon || 'gift-outline',
    type: r.type,
    monetaryValue: numOrNull(r.monetaryValue),
    currency: r.currency || 'MXN',
    quantity: r.quantity,
    deliveryDate: r.deliveryDate,
    conditionType: r.conditionType,
    params: mapParams(r.params),
    recurrence: r.recurrence ?? 'none',
    winners: (r.winners ?? []).map((w) => ({ ...w, periodStart: w.periodStart ?? null })),
  }));
  return {
    challengeId: json.challengeId,
    challengeName: json.challengeName,
    status: json.status,
    isAdmin: json.isAdmin,
    me: json.me
      ? {
          memberId: json.me.memberId,
          progressPercent: num(json.me.progressPercent),
          totalPoints: num(json.me.totalPoints),
          rank: json.me.rank ?? null,
          finalRank: json.me.finalRank ?? null,
          hasGoal: json.me.hasGoal,
          habitsDone: num(json.me.habitsDone ?? 0),
          bestStreak: num(json.me.bestStreak ?? 0),
          currentStreak: num(json.me.currentStreak ?? 0),
          groupProgress: num(json.groupProgress ?? 0),
          week: mapPeriod(json.me.week),
          month: mapPeriod(json.me.month),
        }
      : null,
    rewards,
    members: json.members ?? null,
  };
}

export interface NotificationListRow {
  id: string;
  type: string;
  payload: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

export function mapNotification(row: NotificationListRow): AppNotification {
  const payload: AppNotification['payload'] = {};
  for (const [k, v] of Object.entries(row.payload ?? {})) {
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) payload[k] = v as string | number | boolean | null;
  }
  const type = (NOTIFICATION_TYPES as readonly string[]).includes(row.type) ? (row.type as NotificationType) : 'other';
  return { id: row.id, type, payload, readAt: row.read_at, createdAt: row.created_at };
}
