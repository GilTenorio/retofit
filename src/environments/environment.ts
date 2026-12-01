import { generatedEnv } from './environment.generated';

export interface AppEnvironment {
  supabaseUrl: string;
  supabaseAnonKey: string;
  googleAuthEnabled: boolean;
  appVersion: string;
}

export const environment: AppEnvironment = { ...generatedEnv };
