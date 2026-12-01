import { ChallengeStatus, LocalDay } from '../../domain/entities';
import { challengeTimeline, toLocalDay } from '../../domain/rules';

export interface LabelKey {
  key: string;
  params?: Record<string, unknown>;
}

/** Texto de cuenta regresiva / días restantes para un reto, calculado en su zona horaria. */
export function timelineLabel(
  c: { startDate: LocalDay; endDate: LocalDay; status: ChallengeStatus; timezone: string },
  now: Date = new Date(),
): LabelKey {
  const today = toLocalDay(now, c.timezone);
  const t = challengeTimeline(c, today);
  if (c.status === 'finished' || c.status === 'cancelled') return { key: `challenges.status.${c.status}` };
  if (c.status === 'pending' || t.daysToStart > 0) {
    if (t.daysToStart <= 0) return { key: 'challenges.startsToday' };
    if (t.daysToStart === 1) return { key: 'challenges.startsTomorrow' };
    return { key: 'challenges.startsIn', params: { days: t.daysToStart } };
  }
  if (t.daysLeft <= 0) return { key: 'challenges.lastDay' };
  return { key: 'challenges.daysLeft', params: { days: t.daysLeft } };
}

export function statusColor(status: ChallengeStatus): string {
  switch (status) {
    case 'active':
      return 'secondary';
    case 'pending':
      return 'warning';
    case 'cancelled':
      return 'danger';
    default:
      return 'medium';
  }
}
