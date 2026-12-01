import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { NotificationRepository } from '../../data/repositories/notification.repository';

/**
 * Contador de avisos sin leer, en vivo con Realtime. Arranca con la sesión y se detiene al salir.
 * `version` cambia con cada aviso nuevo para que las pantallas abiertas se recarguen.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly repo = inject(NotificationRepository);
  private readonly auth = inject(AuthService);

  readonly unread = signal(0);
  readonly version = signal(0);
  private unwatch: (() => void) | null = null;

  constructor() {
    effect(() => {
      const userId = this.auth.user()?.id ?? null;
      untracked(() => this.start(userId));
    });
  }

  private start(userId: string | null): void {
    this.unwatch?.();
    this.unwatch = null;
    this.unread.set(0);
    if (!userId) return;
    void this.refresh();
    this.unwatch = this.repo.watch(userId, () => {
      this.version.update((v) => v + 1);
      void this.refresh();
    });
  }

  async refresh(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;
    try {
      this.unread.set(await this.repo.unreadCount(userId));
    } catch {
      // Sin conexión: se queda el último valor.
    }
  }
}
