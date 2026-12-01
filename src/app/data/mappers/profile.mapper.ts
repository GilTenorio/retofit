import { Locale, Profile, ProfileUpdate, ThemePreference, WeightUnit } from '../../domain/entities';

export interface ProfileRow {
  id: string;
  display_name: string;
  avatar_url: string | null;
  locale: string;
  weight_unit: string;
  height_cm: number | string | null;
  theme: string;
  is_superadmin: boolean;
}

export interface ProfileWithPrefs extends Profile {
  theme: ThemePreference;
}

export function mapProfile(row: ProfileRow): ProfileWithPrefs {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    locale: (row.locale === 'en' ? 'en' : 'es-MX') as Locale,
    weightUnit: (row.weight_unit === 'lb' ? 'lb' : 'kg') as WeightUnit,
    heightCm: row.height_cm === null ? null : Number(row.height_cm),
    isSuperadmin: row.is_superadmin,
    theme: (['light', 'dark'].includes(row.theme) ? row.theme : 'system') as ThemePreference,
  };
}

export function toProfileRow(update: ProfileUpdate & { theme?: ThemePreference }): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (update.displayName !== undefined) row['display_name'] = update.displayName.trim();
  if (update.avatarUrl !== undefined) row['avatar_url'] = update.avatarUrl;
  if (update.locale !== undefined) row['locale'] = update.locale;
  if (update.weightUnit !== undefined) row['weight_unit'] = update.weightUnit;
  if (update.heightCm !== undefined) row['height_cm'] = update.heightCm;
  if (update.theme !== undefined) row['theme'] = update.theme;
  return row;
}
