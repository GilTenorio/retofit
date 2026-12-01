import { Injectable, inject } from '@angular/core';
import { MyProgress, Uuid } from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LocalDbService } from '../../core/storage/local-db.service';
import { MyProgressJson, mapMyProgress } from '../mappers/progress.mapper';

const cacheKey = (challengeId: Uuid) => `progress:${challengeId}`;

/**
 * Objetivo y registros de peso del usuario. El objetivo se guarda con la función set_my_goal;
 * los registros se insertan directo (RLS + trigger validan reto activo, fechas y ventana de 48 h).
 */
@Injectable({ providedIn: 'root' })
export class ProgressRepository {
  private readonly supabase = inject(SupabaseService);
  private readonly localDb = inject(LocalDbService);

  private get db() {
    return this.supabase.client;
  }

  async getMine(challengeId: Uuid): Promise<MyProgress> {
    return this.localDb.fresh(cacheKey(challengeId), async () => {
      const { data, error } = await this.db.rpc('get_my_progress', { p_challenge_id: challengeId });
      if (error) throw error;
      return mapMyProgress(challengeId, data as MyProgressJson);
    });
  }

  cachedMine(challengeId: Uuid): Promise<MyProgress | null> {
    return this.localDb.getCached<MyProgress>(cacheKey(challengeId));
  }

  async setGoal(challengeId: Uuid, startWeightKg: number, targetWeightKg: number): Promise<void> {
    const { error } = await this.db.rpc('set_my_goal', {
      p_challenge_id: challengeId,
      p_start_weight_kg: round2(startWeightKg),
      p_target_weight_kg: round2(targetWeightKg),
    });
    if (error) throw error;
  }

  /**
   * clientId lo genera el teléfono: si un registro hecho sin conexión se reenvía, el servidor lo reconoce
   * (weight_records_client_id_key) y no se duplica.
   */
  async addWeight(memberId: Uuid, weightKg: number, recordedAt: Date, note: string | null, clientId: Uuid = crypto.randomUUID()): Promise<void> {
    const { error } = await this.db.from('weight_records').insert({
      member_id: memberId,
      weight_kg: round2(weightKg),
      recorded_at: recordedAt.toISOString(),
      note: note?.trim() || null,
      client_id: clientId,
    });
    if (error && !(error.code === '23505' && error.message.includes('client_id'))) throw error;
  }

  async updateWeight(id: Uuid, weightKg: number, note: string | null): Promise<void> {
    const { data, error } = await this.db
      .from('weight_records')
      .update({ weight_kg: round2(weightKg), note: note?.trim() || null })
      .eq('id', id)
      .select('id');
    if (error) throw error;
    // RLS filtra en silencio los registros de más de 48 h: sin filas = ya no se puede editar.
    if (!data?.length) throw { code: '42501', message: 'El registro ya no se puede editar (más de 48 horas)' };
  }

  async deleteWeight(id: Uuid): Promise<void> {
    const { data, error } = await this.db
      .from('weight_records')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');
    if (error) throw error;
    if (!data?.length) throw { code: '42501', message: 'El registro ya no se puede editar (más de 48 horas)' };
  }

  async setSharing(memberId: Uuid, sharing: { shareWeight?: boolean; shareWeightWithAdmin?: boolean }): Promise<void> {
    const row: Record<string, boolean> = {};
    if (sharing.shareWeight !== undefined) row['share_weight'] = sharing.shareWeight;
    if (sharing.shareWeightWithAdmin !== undefined) row['share_weight_with_admin'] = sharing.shareWeightWithAdmin;
    const { error } = await this.db.from('challenge_members').update(row).eq('id', memberId);
    if (error) throw error;
  }

  async unlockGoal(memberId: Uuid): Promise<void> {
    const { error } = await this.db.rpc('unlock_goal', { p_member_id: memberId });
    if (error) throw error;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
