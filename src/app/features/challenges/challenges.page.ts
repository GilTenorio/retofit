import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

/** Fase 1: estructura y estado vacío. La funcionalidad completa llega en el plan por fases (ROADMAP.md). */
@Component({
  selector: 'rf-challenges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, TranslatePipe, EmptyStateComponent],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar><ion-title>{{ 'challenges.title' | translate }}</ion-title></ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <rf-empty-state
        icon="flag-outline"
        tone="primary"
        [title]="'challenges.emptyTitle' | translate"
        [message]="'challenges.emptyBody' | translate"
      />
    </ion-content>
  `,
})
export class ChallengesPage {}
