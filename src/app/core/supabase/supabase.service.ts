import { Injectable, inject } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { APP_ENV, isBackendConfigured } from '../config/app-config';

export const AUTH_STORAGE_KEY = 'retofit-auth';

/**
 * Único punto de creación del cliente de Supabase. Solo la capa `data` y `core/auth` lo usan.
 * Usa exclusivamente la clave pública (anon/publishable); la seguridad la imponen RLS y las funciones.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly env = inject(APP_ENV);
  readonly configured = isBackendConfigured(this.env);
  private readonly _client: SupabaseClient | null = this.configured
    ? createClient(this.env.supabaseUrl, this.env.supabaseAnonKey, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: AUTH_STORAGE_KEY,
        },
      })
    : null;

  get client(): SupabaseClient {
    if (!this._client) {
      throw new Error('Supabase no está configurado. Define SUPABASE_URL y SUPABASE_ANON_KEY.');
    }
    return this._client;
  }
}
