import { Injectable, inject } from '@angular/core';
import { ProfileUpdate, ThemePreference } from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LocalDbService } from '../../core/storage/local-db.service';
import { ProfileRow, ProfileWithPrefs, mapProfile, toProfileRow } from '../mappers/profile.mapper';

const PROFILE_COLUMNS = 'id, display_name, avatar_url, locale, weight_unit, height_cm, theme, is_superadmin';

@Injectable({ providedIn: 'root' })
export class ProfileRepository {
  private readonly supabase = inject(SupabaseService);
  private readonly localDb = inject(LocalDbService);

  async getMine(userId: string): Promise<ProfileWithPrefs | null> {
    return this.localDb.fresh(`profile:${userId}`, async () => {
      const { data, error } = await this.supabase.client
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', userId)
        .maybeSingle<ProfileRow>();
      if (error) throw error;
      return data ? mapProfile(data) : null;
    });
  }

  async update(userId: string, update: ProfileUpdate & { theme?: ThemePreference }): Promise<ProfileWithPrefs> {
    const { data, error } = await this.supabase.client
      .from('profiles')
      .update(toProfileRow(update))
      .eq('id', userId)
      .select(PROFILE_COLUMNS)
      .single<ProfileRow>();
    if (error) throw error;
    return mapProfile(data);
  }
}
