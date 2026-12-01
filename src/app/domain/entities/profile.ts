import { Locale, Uuid, WeightUnit } from './common';

export interface Profile {
  id: Uuid;
  displayName: string;
  avatarUrl: string | null;
  locale: Locale;
  weightUnit: WeightUnit;
  heightCm: number | null;
  isSuperadmin: boolean;
}

export type ProfileUpdate = Partial<Pick<Profile, 'displayName' | 'avatarUrl' | 'locale' | 'weightUnit' | 'heightCm'>>;
