import { Injectable, inject } from '@angular/core';
import {
  BodyMeasurement, BodyMeasurementInput, DailyActivity, HabitInput, LocalDay, MyHabitsDay, Uuid,
} from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LocalDbService } from '../../core/storage/local-db.service';

interface MeasurementRow {
  id: string; measured_at: string; local_day: string;
  waist_cm: number | null; hip_cm: number | null; chest_cm: number | null; arm_cm: number | null; thigh_cm: number | null;
  note: string | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export function mapMeasurement(r: MeasurementRow): BodyMeasurement {
  return {
    id: r.id, measuredAt: r.measured_at, localDay: r.local_day,
    waistCm: num(r.waist_cm), hipCm: num(r.hip_cm), chestCm: num(r.chest_cm), armCm: num(r.arm_cm), thighCm: num(r.thigh_cm),
    note: r.note,
  };
}

/**
 * Hábitos, agua y actividad (todo por funciones SQL) y medidas corporales (tabla con RLS: solo las tuyas).
 */
@Injectable({ providedIn: 'root' })
export class HabitRepository {
  private readonly supabase = inject(SupabaseService);
  private readonly localDb = inject(LocalDbService);

  private get db() {
    return this.supabase.client;
  }

  /** day null = hoy en la zona del reto. Se guarda una copia para leer sin conexión. */
  async getMyDay(challengeId: Uuid, day: LocalDay | null = null): Promise<MyHabitsDay> {
    return this.localDb.fresh(`habits:${challengeId}:${day ?? 'today'}`, async () => {
      const { data, error } = await this.db.rpc('get_my_habits', { p_challenge_id: challengeId, p_day: day });
      if (error) throw error;
      return data as MyHabitsDay;
    });
  }

  async setDone(habitId: Uuid, day: LocalDay, done: boolean): Promise<void> {
    const { error } = await this.db.rpc('set_habit_done', { p_habit_id: habitId, p_day: day, p_done: done });
    if (error) throw error;
  }

  async saveHabit(challengeId: Uuid, habitId: Uuid | null, input: HabitInput): Promise<Uuid> {
    const { data, error } = await this.db.rpc('save_habit', {
      p_challenge_id: challengeId,
      p_habit_id: habitId,
      p_name: input.name.trim(),
      p_description: input.description.trim(),
      p_icon: input.icon,
      p_personal: input.personal,
      p_is_active: input.isActive,
    });
    if (error) throw error;
    return data as Uuid;
  }

  async logActivity(day: LocalDay, activity: DailyActivity): Promise<void> {
    const { error } = await this.db.rpc('log_daily_activity', {
      p_day: day,
      p_water_ml: activity.waterMl,
      p_steps: activity.steps,
      p_active_minutes: activity.activeMinutes,
    });
    if (error) throw error;
  }

  async listMeasurements(memberId: Uuid): Promise<BodyMeasurement[]> {
    return this.localDb.fresh(`measurements:${memberId}`, async () => {
      const { data, error } = await this.db
        .from('body_measurements')
        .select('id, measured_at, local_day, waist_cm, hip_cm, chest_cm, arm_cm, thigh_cm, note')
        .eq('member_id', memberId)
        .order('measured_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data as MeasurementRow[]).map(mapMeasurement);
    });
  }

  async addMeasurement(memberId: Uuid, input: BodyMeasurementInput): Promise<void> {
    const { error } = await this.db.from('body_measurements').insert({
      member_id: memberId,
      measured_at: new Date().toISOString(),
      waist_cm: input.waistCm ?? null,
      hip_cm: input.hipCm ?? null,
      chest_cm: input.chestCm ?? null,
      arm_cm: input.armCm ?? null,
      thigh_cm: input.thighCm ?? null,
      note: input.note?.trim() || null,
    });
    if (error) throw error;
  }

  async deleteMeasurement(id: Uuid): Promise<void> {
    const { error } = await this.db.from('body_measurements').delete().eq('id', id);
    if (error) throw error;
  }
}
