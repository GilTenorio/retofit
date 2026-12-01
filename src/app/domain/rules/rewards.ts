import { ChallengeRewards, MyRewardStanding, PeriodStanding, Reward, RewardWinner } from '../entities';

export interface RewardProgress {
  kind: 'goal' | 'percent' | 'points' | 'rank' | 'habits' | 'streak' | 'group';
  current: number;
  target: number;
  /** Cuánto falta (porcentaje, puntos o lugares). 0 = ya se cumple. */
  remaining: number;
  /** 0 a 1, para la barra de avance. */
  ratio: number;
}

/** Se gana una vez por semana o por mes. */
export function isPeriodic(reward: Pick<Reward, 'recurrence'>): boolean {
  return reward.recurrence === 'weekly' || reward.recurrence === 'monthly';
}

/** Mi asignación de esta recompensa, si ya la gané. */
export function myAssignment(reward: Reward): RewardWinner | null {
  // Un premio por periodo se puede volver a ganar: no cuenta como "ya lo tengo".
  if (isPeriodic(reward)) return null;
  return reward.winners.find((w) => w.isMe) ?? null;
}

/** Veces que gané un premio por periodo. */
export function myPeriodWins(reward: Reward): number {
  return isPeriodic(reward) ? reward.winners.filter((w) => w.isMe).length : 0;
}

/** Cuántas quedan por ganar. */
export function rewardsLeft(reward: Reward): number {
  if (isPeriodic(reward)) return reward.quantity;
  return Math.max(0, reward.quantity - reward.winners.length);
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Mi avance hacia una recompensa automática; null si es manual o no participo. */
export function rewardProgress(reward: Reward, me: MyRewardStanding | null): RewardProgress | null {
  if (!me) return null;
  const p = reward.params;
  if (isPeriodic(reward)) return periodProgress(reward, reward.recurrence === 'weekly' ? me.week : me.month);
  switch (reward.conditionType) {
    case 'goal_reached':
    case 'progress_percent': {
      const target = reward.conditionType === 'goal_reached' ? 100 : (p.percent ?? 100);
      const current = Math.max(0, me.progressPercent);
      return {
        kind: reward.conditionType === 'goal_reached' ? 'goal' : 'percent',
        current, target, remaining: Math.max(0, round1(target - current)), ratio: clamp01(current / target),
      };
    }
    case 'points_total': {
      const target = p.points ?? 0;
      const current = me.totalPoints;
      return { kind: 'points', current, target, remaining: Math.max(0, target - current), ratio: target ? clamp01(current / target) : 1 };
    }
    case 'group_goal': {
      const target = p.percent ?? 100;
      const current = Math.max(0, me.groupProgress);
      return { kind: 'group', current, target, remaining: Math.max(0, round1(target - current)), ratio: clamp01(current / target) };
    }
    case 'habits_count':
    case 'streak': {
      const target = (reward.conditionType === 'streak' ? p.days : p.count) ?? 0;
      const current = reward.conditionType === 'streak' ? me.bestStreak : me.habitsDone;
      return {
        kind: reward.conditionType === 'streak' ? 'streak' : 'habits',
        current, target, remaining: Math.max(0, target - current), ratio: target ? clamp01(current / target) : 1,
      };
    }
    case 'rank_position': {
      const target = p.position ?? 1;
      const current = me.finalRank ?? me.rank;
      if (!current) return { kind: 'rank', current: 0, target, remaining: 0, ratio: 0 };
      return { kind: 'rank', current, target, remaining: Math.max(0, current - target), ratio: current <= target ? 1 : clamp01(target / current) };
    }
    default:
      return null;
  }
}

/**
 * La recompensa automática que tengo más cerca: no la he ganado, todavía quedan
 * y aún no cumplo la condición. Para el Inicio ("te falta poco para…").
 */
export function nextReward(data: ChallengeRewards): { reward: Reward; progress: RewardProgress } | null {
  if (data.status === 'finished' || data.status === 'cancelled') return null;
  let best: { reward: Reward; progress: RewardProgress } | null = null;
  for (const reward of data.rewards) {
    if (myAssignment(reward) || rewardsLeft(reward) === 0) continue;
    const progress = rewardProgress(reward, data.me);
    if (!progress) continue;
    // Por posición: solo cuenta si ya hay clasificación; un lugar exacto se gana al final del reto.
    if (progress.kind === 'rank' && !progress.current) continue;
    if (progress.kind !== 'rank' && progress.remaining <= 0) continue;
    if (!best || progress.ratio > best.progress.ratio) best = { reward, progress };
  }
  return best;
}

function periodProgress(reward: Reward, period: PeriodStanding | null): RewardProgress | null {
  if (!period) return null;
  const p = reward.params;
  switch (reward.conditionType) {
    case 'points_total': {
      const target = p.points ?? 0;
      return { kind: 'points', current: period.points, target, remaining: Math.max(0, target - period.points), ratio: target ? clamp01(period.points / target) : 1 };
    }
    case 'habits_count': {
      const target = p.count ?? 0;
      return { kind: 'habits', current: period.habits, target, remaining: Math.max(0, target - period.habits), ratio: target ? clamp01(period.habits / target) : 1 };
    }
    case 'rank_position': {
      const target = p.position ?? 1;
      const current = period.rank;
      if (!current) return { kind: 'rank', current: 0, target, remaining: 0, ratio: 0 };
      return { kind: 'rank', current, target, remaining: Math.max(0, current - target), ratio: current <= target ? 1 : clamp01(target / current) };
    }
    default:
      return null;
  }
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
