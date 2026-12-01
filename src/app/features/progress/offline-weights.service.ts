import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { ToastController } from '@ionic/angular/toast-controller';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { PwaService } from '../../core/pwa/pwa.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { LocalDbService, PendingOperation, isNetworkError } from '../../core/storage/local-db.service';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { Uuid } from '../../domain/entities';

export interface PendingWeight {
  clientId: Uuid;
  challengeId: Uuid;
  memberId: Uuid;
  weightKg: number;
  recordedAt: string;
  note: string | null;
}

const KIND = 'weight';

/**
 * Registros de peso hechos sin conexión: se guardan en IndexedDB y se envían solos al volver la red
 * (al abrir la app, al reconectar o desde la pantalla de progreso). El servidor valida igual que siempre
 * (fecha, reto activo, 7 días); si rechaza uno, se descarta y se avisa.
 */
@Injectable({ providedIn: 'root' })
export class OfflineWeightsService {
  private readonly localDb = inject(LocalDbService);
  private readonly repo = inject(ProgressRepository);
  private readonly auth = inject(AuthService);
  private readonly pwa = inject(PwaService);
  private readonly toasts = inject(ToastController);
  private readonly i18n = inject(I18nService);

  readonly pending = signal<PendingWeight[]>([]);
  /** Cambia cada vez que se envió algo, para que las pantallas recarguen. */
  readonly synced = signal(0);
  private flushing: Promise<void> | null = null;

  constructor() {
    effect(() => {
      const signedIn = !!this.auth.user();
      const online = this.pwa.online();
      untracked(() => {
        if (!signedIn) {
          this.pending.set([]);
          return;
        }
        void this.load().then(() => (online ? this.flush() : undefined));
      });
    });
  }

  forChallenge(challengeId: Uuid): PendingWeight[] {
    return this.pending().filter((p) => p.challengeId === challengeId);
  }

  async queue(item: PendingWeight): Promise<void> {
    const op: PendingOperation = { id: item.clientId, kind: KIND, payload: item, createdAt: new Date().toISOString() };
    await this.localDb.addPending(op);
    await this.load();
  }

  async flush(): Promise<void> {
    this.flushing ??= this.doFlush().finally(() => (this.flushing = null));
    return this.flushing;
  }

  private async doFlush(): Promise<void> {
    let sent = 0;
    for (const op of await this.localDb.listPending()) {
      if (op.kind !== KIND) continue;
      const w = op.payload as PendingWeight;
      try {
        await this.repo.addWeight(w.memberId, w.weightKg, new Date(w.recordedAt), w.note, w.clientId);
        await this.localDb.removePending(op.id);
        sent++;
      } catch (e) {
        if (isNetworkError(e)) break;
        // El servidor no lo aceptó (por ejemplo, el reto ya terminó): se descarta y se avisa.
        await this.localDb.removePending(op.id);
        await this.toast(this.i18n.instant('log.offlineRejected', { reason: this.i18n.instant(errorToMessageKey(e)) }), 'danger');
      }
    }
    await this.load();
    if (sent) {
      this.synced.update((v) => v + 1);
      await this.toast(this.i18n.instant('log.offlineSent', { n: sent }), 'success');
    }
  }

  private async load(): Promise<void> {
    const ops = await this.localDb.listPending();
    this.pending.set(ops.filter((o) => o.kind === KIND).map((o) => o.payload as PendingWeight));
  }

  private async toast(message: string, color: 'success' | 'danger'): Promise<void> {
    const t = await this.toasts.create({ message, duration: 3000, position: 'top', color });
    await t.present();
  }
}
