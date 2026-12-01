import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { AppSettingsService } from '../../core/settings/app-settings.service';

/** Aviso general del superadmin (por ejemplo, mantenimiento). */
@Component({
  selector: 'rf-announcement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  template: `
    @if (settings.announcement(); as a) {
      <p class="announcement" [class.warning]="a.level === 'warning'" role="status" data-testid="announcement">
        <ion-icon [name]="a.level === 'warning' ? 'warning-outline' : 'megaphone-outline'" aria-hidden="true" />
        <span>{{ a.text }}</span>
      </p>
    }
  `,
  styles: `
    .announcement { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 12px; margin: 0 0 16px;
      background: rgba(var(--ion-color-primary-rgb), 0.12); line-height: 1.4; white-space: pre-line; margin-top: 16px; }
    .announcement.warning { background: rgba(var(--ion-color-warning-rgb), 0.2); }
    ion-icon { flex: none; font-size: 1.25rem; margin-top: 1px; }
  `,
})
export class AnnouncementComponent {
  protected readonly settings = inject(AppSettingsService);
}
