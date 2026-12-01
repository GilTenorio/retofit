import { Injectable, inject } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { BadgeProgress, Celebration, Leaderboard, PointsTransaction, UserAchievement, Uuid } from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LocalDbService } from '../../core/storage/local-db.service';
import {
  LeaderboardJson, NotificationRow, PointsRow, UserAchievementRow, mapCelebration, mapLeaderboard, mapPoints, mapUserAchievement,
} from '../mappers/scoring.mapper';

const leaderboardKey = (id: Uuid) => `leaderboard:${id}`;
const CELEBRATION_TYPES = ['achievement_unlocked', 'challenge_finished', 'reward_earned'];

/**
 * Puntos, insignias y clasificación. Todo lo calcula PostgreSQL (triggers y get_leaderboard);
 * aquí solo se lee y se escucha Realtime para refrescar.
 */
@Injectable({ providedIn: 'root' })
export class ScoringRepository {
  private readonly supabase = inject(SupabaseService);
  private readonly localDb = inject(LocalDbService);

  private get db() {
    return this.supabase.client;
  }

  async getLeaderboard(challengeId: Uuid): Promise<Leaderboard> {
    return this.localDb.fresh(leaderboardKey(challengeId), async () => {
      const { data, error } = await this.db.rpc('get_leaderboard', { p_challenge_id: challengeId });
      if (error) throw error;
      return mapLeaderboard(data as LeaderboardJson);
    });
  }

  cachedLeaderboard(challengeId: Uuid): Promise<Leaderboard | null> {
    return this.localDb.getCached<Leaderboard>(leaderboardKey(challengeId));
  }

  async listMyPoints(memberId: Uuid, limit = 30): Promise<PointsTransaction[]> {
    return this.localDb.fresh(`points:${memberId}`, () => this.fetchPoints(memberId, limit));
  }

  private async fetchPoints(memberId: Uuid, limit: number): Promise<PointsTransaction[]> {
    const { data, error } = await this.db
      .from('points_transactions')
      .select('id, member_id, reason, points, local_day, created_at')
      .eq('member_id', memberId)
      .order('local_day', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data as PointsRow[]).map(mapPoints);
  }

  /** Avance hacia las insignias que dependen de un número (rachas, puntos, retos terminados). */
  async getBadgeProgress(userId: Uuid): Promise<BadgeProgress> {
    return this.localDb.fresh(`badge-progress:${userId}`, async () => {
      const { data, error } = await this.db.rpc('get_my_badge_progress');
      if (error) throw error;
      const d = (data ?? {}) as Partial<BadgeProgress>;
      return {
        weightStreak: Number(d.weightStreak ?? 0), habitStreak: Number(d.habitStreak ?? 0),
        points: Number(d.points ?? 0), finishedChallenges: Number(d.finishedChallenges ?? 0),
      };
    });
  }

  async listMyAchievements(userId: Uuid): Promise<UserAchievement[]> {
    return this.localDb.fresh(`achievements:${userId}`, () => this.fetchAchievements(userId));
  }

  private async fetchAchievements(userId: Uuid): Promise<UserAchievement[]> {
    const { data, error } = await this.db
      .from('user_achievements')
      .select('unlocked_at, challenge_id, achievements(code, icon), challenges(name)')
      .eq('user_id', userId)
      .order('unlocked_at', { ascending: false });
    if (error) throw error;
    return (data as unknown as UserAchievementRow[]).map(mapUserAchievement).filter((a): a is UserAchievement => a !== null);
  }

  async unreadCelebrations(userId: Uuid): Promise<Celebration[]> {
    const { data, error } = await this.db
      .from('notifications')
      .select('id, type, payload')
      .eq('user_id', userId)
      .is('read_at', null)
      .in('type', CELEBRATION_TYPES)
      .order('created_at', { ascending: true })
      .limit(10);
    if (error) throw error;
    return (data as NotificationRow[]).map(mapCelebration).filter((c): c is Celebration => c !== null);
  }

  async markRead(ids: Uuid[]): Promise<void> {
    if (!ids.length) return;
    const { error } = await this.db.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
    if (error) throw error;
  }

  /**
   * Avisa cuando cambian los participantes de un reto (puntos, avance o altas/bajas).
   * RLS aplica: solo llegan cambios de retos donde participo. Devuelve la función para cancelar.
   */
  watchChallenge(challengeId: Uuid, onChange: () => void): () => void {
    const channel: RealtimeChannel = this.db
      .channel(`challenge-members:${challengeId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_members', filter: `challenge_id=eq.${challengeId}` }, () => onChange())
      .subscribe();
    return () => void this.db.removeChannel(channel);
  }
}
