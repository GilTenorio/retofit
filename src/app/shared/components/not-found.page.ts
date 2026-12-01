import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { TranslatePipe } from '@ngx-translate/core';
import { EmptyStateComponent } from './empty-state.component';

@Component({
  selector: 'rf-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonButton, RouterLink, TranslatePipe, EmptyStateComponent],
  template: `
    <ion-content class="ion-padding">
      <rf-empty-state icon="flag-outline" [title]="'notFound.title' | translate" [message]="'notFound.body' | translate">
        <ion-button routerLink="/tabs/home">{{ 'notFound.home' | translate }}</ion-button>
      </rf-empty-state>
    </ion-content>
  `,
})
export class NotFoundPage {}
