import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonContent } from '@ionic/angular/ion-content';
import { TranslatePipe } from '@ngx-translate/core';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

/** Se muestra cuando la compilación no recibió SUPABASE_URL / SUPABASE_ANON_KEY. */
@Component({
  selector: 'rf-setup-required',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, TranslatePipe, EmptyStateComponent],
  template: `
    <ion-content class="ion-padding">
      <rf-empty-state icon="settings-outline" [title]="'setup.title' | translate" [message]="'setup.body' | translate" />
    </ion-content>
  `,
})
export class SetupRequiredPage {}
