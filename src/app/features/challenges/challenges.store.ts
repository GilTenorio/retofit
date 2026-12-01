import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { ChallengeSummary } from '../../domain/entities';
import { ChallengeRepository } from '../../data/repositories/challenge.repository';
import { errorToMessageKey } from '../../core/errors/error-message';

/** Estado compartido de "Mis retos" (lo usan Inicio y la pestaña Retos). */
@Injectable({ providedIn: 'root' })
export class ChallengesStore {
  private readonly repo = inject(ChallengeRepository);

  private readonly _items = signal<ChallengeSummary[] | null>(null);
  readonly items = this._items.asReadonly();
  readonly loading = signal(false);
  readonly errorKey = signal<string | null>(null);
  /** true cuando se muestran datos guardados porque no hubo conexión. */
  readonly fromCache = signal(false);

  readonly current = computed(() =>
    (this._items() ?? []).filter((c) => c.status === 'active' || c.status === 'pending'),
  );
  readonly past = computed(() =>
    (this._items() ?? []).filter((c) => c.status === 'finished' || c.status === 'cancelled'),
  );

  constructor() {
    // Si cambia la cuenta (o se cierra sesión), se descartan los retos de la anterior.
    let lastUser: string | null | undefined;
    const auth = inject(AuthService);
    effect(() => {
      const id = auth.user()?.id ?? null;
      if (lastUser !== undefined && id !== lastUser) this.clear();
      lastUser = id;
    });
  }

  private inFlight: Promise<void> | null = null;

  /** Carga la lista (o espera la carga en curso, para que nadie lea `items` todavía vacío). */
  async load(force = false): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (!force && this._items() !== null) return;
    this.inFlight = this.fetch().finally(() => (this.inFlight = null));
    return this.inFlight;
  }

  private async fetch(): Promise<void> {
    this.loading.set(true);
    this.errorKey.set(null);
    try {
      this._items.set(await this.repo.listMine());
      this.fromCache.set(false);
    } catch (e) {
      const cached = await this.repo.cachedMine();
      if (cached) {
        this._items.set(cached);
        this.fromCache.set(true);
      } else {
        this.errorKey.set(errorToMessageKey(e));
      }
    } finally {
      this.loading.set(false);
    }
  }

  refresh(): Promise<void> {
    return this.load(true);
  }

  /** Se llama al cerrar sesión para no mostrar retos de otra cuenta. */
  clear(): void {
    this._items.set(null);
    this.fromCache.set(false);
  }
}
