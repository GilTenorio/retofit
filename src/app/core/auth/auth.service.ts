import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { ProfileRepository } from '../../data/repositories/profile.repository';
import { ProfileWithPrefs } from '../../data/mappers/profile.mapper';
import { ProfileUpdate, ThemePreference } from '../../domain/entities';
import { appRootUrl } from '../config/app-config';
import { LocalDbService } from '../storage/local-db.service';
import { SupabaseService } from '../supabase/supabase.service';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'unconfigured';

/**
 * Estado de sesión y perfil del usuario actual (signals) y operaciones de autenticación.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly profiles = inject(ProfileRepository);
  private readonly localDb = inject(LocalDbService);
  private readonly router = inject(Router);

  private readonly _session = signal<Session | null>(null);
  private readonly _profile = signal<ProfileWithPrefs | null>(null);
  private readonly _status = signal<AuthStatus>(this.supabase.configured ? 'loading' : 'unconfigured');

  readonly session = this._session.asReadonly();
  readonly profile = this._profile.asReadonly();
  readonly status = this._status.asReadonly();
  readonly user = computed<User | null>(() => this._session()?.user ?? null);
  readonly isSignedIn = computed(() => this._status() === 'signedIn');

  private readyResolve!: () => void;
  /** Se resuelve cuando se conoce el estado inicial de la sesión. */
  readonly ready = new Promise<void>((resolve) => (this.readyResolve = resolve));

  constructor() {
    if (!this.supabase.configured) {
      this.readyResolve();
      return;
    }
    this.supabase.client.auth.onAuthStateChange((event, session) => {
      // Diferido para no llamar a Supabase dentro del callback (recomendación de supabase-js).
      setTimeout(() => void this.handleAuthChange(event, session), 0);
    });
  }

  private async handleAuthChange(event: AuthChangeEvent, session: Session | null): Promise<void> {
    this._session.set(session);
    if (session) {
      this._status.set('signedIn');
      await this.loadProfile(session.user.id);
    } else {
      this._profile.set(null);
      this._status.set('signedOut');
    }
    if (event === 'INITIAL_SESSION') {
      this.readyResolve();
    }
    if (event === 'PASSWORD_RECOVERY') {
      await this.router.navigateByUrl('/auth/reset-password');
    }
  }

  /** Carga el perfil si todavía no llega (por ejemplo, justo después de iniciar sesión). */
  async ensureProfile(): Promise<void> {
    const id = this.user()?.id;
    if (id && !this._profile()) await this.loadProfile(id);
  }

  private async loadProfile(userId: string): Promise<void> {
    try {
      this._profile.set(await this.profiles.getMine(userId));
    } catch {
      // Sin conexión: se conserva el perfil anterior. Las pantallas muestran el aviso de red.
    }
  }

  async signInWithPassword(email: string, password: string): Promise<void> {
    const { data, error } = await this.supabase.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    this.applySession(data.session);
  }

  /** Aplica la sesión de inmediato para que los guards no esperen al evento diferido. */
  private applySession(session: Session | null): void {
    if (!session) return;
    this._session.set(session);
    this._status.set('signedIn');
    void this.loadProfile(session.user.id);
  }

  /** Devuelve true si la cuenta necesita confirmar el correo antes de entrar. */
  async signUp(email: string, password: string, displayName: string, locale: string): Promise<boolean> {
    const { data, error } = await this.supabase.client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: appRootUrl(),
        data: { display_name: displayName.trim(), locale },
      },
    });
    if (error) throw error;
    this.applySession(data.session);
    return !data.session;
  }

  async signInWithGoogle(): Promise<void> {
    const { error } = await this.supabase.client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: appRootUrl() },
    });
    if (error) throw error;
  }

  async sendPasswordReset(email: string): Promise<void> {
    const { error } = await this.supabase.client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: appRootUrl(),
    });
    if (error) throw error;
  }

  async updatePassword(password: string): Promise<void> {
    const { error } = await this.supabase.client.auth.updateUser({ password });
    if (error) throw error;
  }

  async updateProfile(update: ProfileUpdate & { theme?: ThemePreference }): Promise<void> {
    const user = this.user();
    if (!user) return;
    this._profile.set(await this.profiles.update(user.id, update));
  }

  /** Cierra sesión y elimina los datos locales del dispositivo. */
  async signOut(): Promise<void> {
    try {
      await this.supabase.client.auth.signOut();
    } finally {
      await this.localDb.clearAll();
      this._session.set(null);
      this._profile.set(null);
      this._status.set('signedOut');
      await this.router.navigateByUrl('/auth/login', { replaceUrl: true });
    }
  }
}
