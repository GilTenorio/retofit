import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { TranslatePipe } from '@ngx-translate/core';
import { NotificationsService } from './notifications.service';

/** Campana de la barra superior con el número de avisos sin leer. */
@Component({
  selector: 'rf-notification-bell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IonButton, IonIcon, IonBadge],
  template: `
    <ion-button routerLink="/notifications" data-testid="notification-bell"
      [attr.aria-label]="(count() ? 'notifications.bellUnread' : 'notifications.title') | translate: { count: count() }">
      <ion-icon slot="icon-only" [name]="count() ? 'notifications' : 'notifications-outline'" aria-hidden="true" />
      @if (count()) { <ion-badge color="danger" aria-hidden="true">{{ label() }}</ion-badge> }
    </ion-button>
  `,
  styles: `
    ion-button { position: relative; }
    ion-badge { position: absolute; top: 2px; right: 0; font-size: 0.65rem; min-width: 18px; padding: 3px 5px; border-radius: 9px; }
  `,
})
export class NotificationBellComponent {
  private readonly service = inject(NotificationsService);
  protected readonly count = this.service.unread;
  protected readonly label = computed(() => (this.count() > 9 ? '9+' : String(this.count())));
}
