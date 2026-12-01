import { Injectable, inject } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { AppNotification, Uuid } from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LocalDbService } from '../../core/storage/local-db.service';
import { NotificationListRow, mapNotification } from '../mappers/reward.mapper';

/** Avisos dentro de la app. Solo se leen y se marcan como leídos; los crea el servidor. */
@Injectable({ providedIn: 'root' })
export class NotificationRepository {
  private readonly supabase = inject(SupabaseService);
  private readonly localDb = inject(LocalDbService);

  private get db() {
    return this.supabase.client;
  }

  async list(userId: Uuid, limit = 50): Promise<AppNotification[]> {
    return this.localDb.fresh(`notifications:${userId}`, () => this.fetchList(userId, limit));
  }

  private async fetchList(userId: Uuid, limit: number): Promise<AppNotification[]> {
    const { data, error } = await this.db
      .from('notifications')
      .select('id, type, payload, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data as NotificationListRow[]).map(mapNotification);
  }

  async unreadCount(userId: Uuid): Promise<number> {
    const { count, error } = await this.db
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null);
    if (error) throw error;
    return count ?? 0;
  }

  async markRead(ids: Uuid[]): Promise<void> {
    if (!ids.length) return;
    const { error } = await this.db.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
    if (error) throw error;
  }

  async markAllRead(userId: Uuid): Promise<void> {
    const { error } = await this.db
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);
    if (error) throw error;
  }

  /** Avisa cuando llega o cambia un aviso mío. Devuelve la función para cancelar. */
  watch(userId: Uuid, onChange: () => void): () => void {
    const channel: RealtimeChannel = this.db
      .channel(`notifications:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => onChange())
      .subscribe();
    return () => void this.db.removeChannel(channel);
  }
}
