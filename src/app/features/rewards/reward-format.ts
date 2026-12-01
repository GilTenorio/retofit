import { MyRewardStanding, Reward } from '../../domain/entities';
import { RewardProgress } from '../../domain/rules';

type Translate = (key: string, params?: Record<string, unknown>) => string;

/** "Quedar en el lugar 1", "Juntar 500 puntos", … */
export function conditionText(reward: Reward, t: Translate): string {
  const known = ['rank_position', 'goal_reached', 'progress_percent', 'points_total', 'habits_count', 'streak', 'group_goal', 'manual'];
  if (!known.includes(reward.conditionType)) return t('rewards.conditions.unsupported');
  if (reward.recurrence && reward.recurrence !== 'none') {
    return t(`rewards.periodic.${reward.recurrence}.${reward.conditionType}`, { ...reward.params });
  }
  return t(`rewards.conditions.${reward.conditionType}`, { ...reward.params });
}

/** Valor informativo con su moneda, o null si no tiene. */
export function valueText(reward: Pick<Reward, 'monetaryValue' | 'currency'>, locale: string): string | null {
  if (reward.monetaryValue === null || reward.monetaryValue === undefined) return null;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: reward.currency, maximumFractionDigits: 2 }).format(reward.monetaryValue);
  } catch {
    return `${reward.monetaryValue} ${reward.currency}`;
  }
}

/** "Te faltan 120 puntos", "Ya cumples la condición", … */
export function remainingText(progress: RewardProgress, me: MyRewardStanding, locale: string, t: Translate): string {
  const fmt = (v: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v);
  if ((progress.kind === 'goal' || progress.kind === 'percent' || progress.kind === 'group') && !me.hasGoal) return t('rewards.remaining.noGoal');
  if (progress.kind === 'rank') {
    if (!progress.current) return t('rewards.remaining.rankNone');
    if (progress.current === progress.target) return t('rewards.remaining.rankAt', { target: progress.target });
    return t('rewards.remaining.rank', { current: progress.current, target: progress.target });
  }
  if (progress.remaining <= 0) return t('rewards.remaining.met');
  return t(`rewards.remaining.${progress.kind}`, { value: fmt(progress.remaining) });
}
