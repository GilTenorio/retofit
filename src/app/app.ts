import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonApp } from '@ionic/angular/ion-app';
import { IonButton } from '@ionic/angular/ion-button';
import { IonRouterOutlet } from '@ionic/angular/ion-router-outlet';
import { TranslatePipe } from '@ngx-translate/core';
import { PwaService } from './core/pwa/pwa.service';
import { NotificationsService } from './features/notifications/notifications.service';
import { OfflineWeightsService } from './features/progress/offline-weights.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonApp, IonRouterOutlet, IonButton, TranslatePipe],
  template: `
    <ion-app>
      @if (!pwa.online()) {
        <div class="banner banner-offline" role="status">{{ 'errors.offline' | translate }}</div>
      }
      @if (pwa.updateReady()) {
        <div class="banner banner-update" role="status">
          <span>{{ 'pwa.updateAvailable' | translate }}</span>
          <ion-button size="small" fill="solid" color="light" (click)="pwa.applyUpdate()">
            {{ 'pwa.update' | translate }}
          </ion-button>
        </div>
      }
      <ion-router-outlet />
    </ion-app>
  `,
  styles: `
    .banner {
      position: fixed;
      z-index: 1000;
      left: 12px;
      right: 12px;
      top: calc(env(safe-area-inset-top) + 8px);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 12px;
      border-radius: 14px;
      font-size: 0.875rem;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.15);
    }
    .banner-offline { background: #334155; color: #fff; justify-content: center; }
    .banner-update { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); }
  `,
})
export class App {
  protected readonly pwa = inject(PwaService);
  /** Arranca el contador de avisos en vivo junto con la sesión. */
  private readonly notifications = inject(NotificationsService);
  /** Envía los registros de peso hechos sin conexión en cuanto vuelve la red. */
  private readonly offlineWeights = inject(OfflineWeightsService);
}
