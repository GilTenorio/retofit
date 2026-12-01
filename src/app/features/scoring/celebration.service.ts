import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ModalController } from '@ionic/angular/modal-controller';
import { AuthService } from '../../core/auth/auth.service';
import { ScoringRepository } from '../../data/repositories/scoring.repository';
import { CelebrationComponent } from './celebration.component';

/**
 * Muestra, una por una, las celebraciones pendientes (insignias, recompensas ganadas, fin de un reto) y las marca como vistas.
 * Se llama después de registrar peso y al entrar a Inicio.
 */
@Injectable({ providedIn: 'root' })
export class CelebrationService {
  private readonly repo = inject(ScoringRepository);
  private readonly auth = inject(AuthService);
  private readonly modals = inject(ModalController);
  private readonly router = inject(Router);
  private running = false;

  async check(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId || this.running) return;
    this.running = true;
    try {
      const pending = await this.repo.unreadCelebrations(userId);
      // Se marcan antes de mostrarlas para no repetirlas si el usuario cierra la app a la mitad.
      await this.repo.markRead(pending.map((c) => c.id));
      for (const celebration of pending) {
        const modal = await this.modals.create({
          component: CelebrationComponent,
          componentProps: { celebration },
          cssClass: 'rf-celebration',
        });
        await modal.present();
        const { role } = await modal.onDidDismiss();
        if (role === 'leaderboard') {
          await this.router.navigate(['/tabs/leaderboard'], { queryParams: { challenge: celebration.challengeId } });
          break;
        }
        if (role === 'rewards') {
          await this.router.navigate(['/tabs/rewards'], { queryParams: { challenge: celebration.challengeId } });
          break;
        }
      }
    } catch {
      // Una celebración que falla no debe interrumpir nada.
    } finally {
      this.running = false;
    }
  }
}
