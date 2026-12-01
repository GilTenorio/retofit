import { Injectable, inject } from '@angular/core';
import { ChallengeRewards, RewardAssignmentStatus, RewardInput, Uuid } from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LocalDbService } from '../../core/storage/local-db.service';
import { ChallengeRewardsJson, mapChallengeRewards } from '../mappers/reward.mapper';

const cacheKey = (challengeId: Uuid) => `rewards:${challengeId}`;

/**
 * Recompensas de un reto. Crear, editar, asignar y entregar pasa por funciones SQL
 * (save_reward, assign_reward_manually, set_reward_assignment_status); el servidor decide quién gana.
 */
@Injectable({ providedIn: 'root' })
export class RewardRepository {
  private readonly supabase = inject(SupabaseService);
  private readonly localDb = inject(LocalDbService);

  private get db() {
    return this.supabase.client;
  }

  async list(challengeId: Uuid): Promise<ChallengeRewards> {
    return this.localDb.fresh(cacheKey(challengeId), async () => {
      const { data, error } = await this.db.rpc('list_challenge_rewards', { p_challenge_id: challengeId });
      if (error) throw error;
      return mapChallengeRewards(data as ChallengeRewardsJson);
    });
  }

  cached(challengeId: Uuid): Promise<ChallengeRewards | null> {
    return this.localDb.getCached<ChallengeRewards>(cacheKey(challengeId));
  }

  async save(input: RewardInput): Promise<Uuid> {
    const { data, error } = await this.db.rpc('save_reward', {
      p_challenge_id: input.challengeId,
      p_reward_id: input.rewardId,
      p_name: input.name.trim(),
      p_description: input.description.trim(),
      p_type: input.type,
      p_icon: input.icon,
      p_monetary_value: input.monetaryValue,
      p_currency: input.currency,
      p_quantity: input.quantity,
      p_delivery_date: input.deliveryDate,
      p_condition_type: input.conditionType,
      p_params: input.params,
      p_recurrence: input.recurrence,
    });
    if (error) throw error;
    return data as Uuid;
  }

  async remove(rewardId: Uuid): Promise<void> {
    const { error } = await this.db.from('rewards').delete().eq('id', rewardId);
    if (error) throw error;
  }

  async assign(rewardId: Uuid, memberId: Uuid, note: string | null): Promise<void> {
    const { error } = await this.db.rpc('assign_reward_manually', { p_reward_id: rewardId, p_member_id: memberId, p_note: note });
    if (error) throw error;
  }

  async setStatus(assignmentId: Uuid, status: Exclude<RewardAssignmentStatus, 'locked' | 'available'>): Promise<void> {
    const { error } = await this.db.rpc('set_reward_assignment_status', { p_assignment_id: assignmentId, p_status: status });
    if (error) throw error;
  }

  async removeWinner(assignmentId: Uuid): Promise<void> {
    const { error } = await this.db.from('reward_assignments').delete().eq('id', assignmentId);
    if (error) throw error;
  }
}
