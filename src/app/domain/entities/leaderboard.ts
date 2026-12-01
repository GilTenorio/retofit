import { Uuid } from './common';

export interface LeaderboardEntry {
  memberId: Uuid;
  displayName: string;
  avatarUrl: string | null;
  rank: number;
  goalProgressPercent: number;
  totalPoints: number;
  consistencyPercent: number;
  /** null cuando el participante no comparte su peso. */
  weightChangeKg: number | null;
}
