import { generatedEnv } from './environment.generated';

export interface AppEnvironment {
  supabaseUrl: string;
  supabaseAnonKey: string;
  googleAuthEnabled: boolean;
  appVersion: string;
  /** URL pública de la PWA; la app nativa la usa para enlaces de invitación y correos de Supabase. */
  publicAppUrl: string;
}

export const environment: AppEnvironment = { ...generatedEnv };
