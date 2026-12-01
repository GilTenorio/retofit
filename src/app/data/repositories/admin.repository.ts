import { Injectable, inject } from '@angular/core';
import {
  AdminAction, AdminChallenge, AdminStats, AdminUser, AppSettings, ChallengeStatus, Page, Uuid,
} from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';

interface AdminUserRow {
  id: string; display_name: string; email: string; created_at: string; last_sign_in_at: string | null; challenges: number;
  is_superadmin: boolean; suspended_at: string | null; suspended_reason: string | null; total_count: number;
}
interface AdminChallengeRow {
  id: string; name: string; status: ChallengeStatus; start_date: string; end_date: string; timezone: string; members: number;
  owner_name: string | null; created_at: string; total_count: number;
}
interface AdminActionRow {
  id: string; created_at: string; actor_name: string | null; subject_name: string | null; challenge_name: string | null;
  action: string; reason: string | null;
}
export interface AppSettingsRow {
  announcement_es: string; announcement_en: string; announcement_level: 'info' | 'warning'; allow_challenge_creation: boolean;
}

export const PAGE_SIZE = 25;

export function mapAppSettings(r: AppSettingsRow | null): AppSettings {
  return {
    announcementEs: r?.announcement_es ?? '',
    announcementEn: r?.announcement_en ?? '',
    announcementLevel: r?.announcement_level === 'warning' ? 'warning' : 'info',
    allowChallengeCreation: r?.allow_challenge_creation ?? true,
  };
}

/**
 * Panel de superadministrador. Todo pasa por funciones de PostgreSQL que validan el rol
 * y que nunca devuelven datos de salud (pesos, medidas, fotos, hábitos).
 */
@Injectable({ providedIn: 'root' })
export class AdminRepository {
  private readonly supabase = inject(SupabaseService);

  private get db() {
    return this.supabase.client;
  }

  async stats(): Promise<AdminStats> {
    const { data, error } = await this.db.rpc('admin_stats');
    if (error) throw error;
    return data as AdminStats;
  }

  async listUsers(search: string, page: number): Promise<Page<AdminUser>> {
    const { data, error } = await this.db.rpc('admin_list_users', {
      p_search: search || null, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE,
    });
    if (error) throw error;
    const rows = (data ?? []) as AdminUserRow[];
    return {
      total: Number(rows[0]?.total_count ?? 0),
      items: rows.map((r) => ({
        id: r.id, displayName: r.display_name, email: r.email, createdAt: r.created_at, lastSignInAt: r.last_sign_in_at,
        challenges: r.challenges, isSuperadmin: r.is_superadmin, suspendedAt: r.suspended_at, suspendedReason: r.suspended_reason,
      })),
    };
  }

  async listChallenges(search: string, status: ChallengeStatus | null, page: number): Promise<Page<AdminChallenge>> {
    const { data, error } = await this.db.rpc('admin_list_challenges', {
      p_search: search || null, p_status: status, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE,
    });
    if (error) throw error;
    const rows = (data ?? []) as AdminChallengeRow[];
    return {
      total: Number(rows[0]?.total_count ?? 0),
      items: rows.map((r) => ({
        id: r.id, name: r.name, status: r.status, startDate: r.start_date, endDate: r.end_date, timezone: r.timezone,
        members: r.members, ownerName: r.owner_name, createdAt: r.created_at,
      })),
    };
  }

  async recentActions(limit = 20): Promise<AdminAction[]> {
    const { data, error } = await this.db.rpc('admin_recent_actions', { p_limit: limit });
    if (error) throw error;
    return ((data ?? []) as AdminActionRow[]).map((r) => ({
      id: r.id, createdAt: r.created_at, actorName: r.actor_name, subjectName: r.subject_name,
      challengeName: r.challenge_name, action: r.action, reason: r.reason,
    }));
  }

  async setSuperadmin(userId: Uuid, value: boolean): Promise<void> {
    const { error } = await this.db.rpc('admin_set_superadmin', { p_user: userId, p_value: value });
    if (error) throw error;
  }

  async setSuspended(userId: Uuid, suspended: boolean, reason: string | null): Promise<void> {
    const { error } = await this.db.rpc('admin_set_suspended', { p_user: userId, p_suspended: suspended, p_reason: reason });
    if (error) throw error;
  }

  async cancelChallenge(challengeId: Uuid, reason: string | null): Promise<void> {
    const { error } = await this.db.rpc('admin_cancel_challenge', { p_challenge_id: challengeId, p_reason: reason });
    if (error) throw error;
  }

  async getSettings(): Promise<AppSettings> {
    const { data, error } = await this.db
      .from('app_settings')
      .select('announcement_es, announcement_en, announcement_level, allow_challenge_creation')
      .maybeSingle();
    if (error) throw error;
    return mapAppSettings(data as AppSettingsRow | null);
  }

  async updateSettings(s: AppSettings): Promise<void> {
    const { error } = await this.db.rpc('admin_update_settings', {
      p_announcement_es: s.announcementEs, p_announcement_en: s.announcementEn,
      p_announcement_level: s.announcementLevel, p_allow_challenge_creation: s.allowChallengeCreation,
    });
    if (error) throw error;
  }
}
