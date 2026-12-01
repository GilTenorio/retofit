import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

/** Fase 1: sin retos no hay dónde registrar. El formulario de registro llega en la fase 3. */
@Component({
  selector: 'rf-log-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonButton, RouterLink, TranslatePipe, EmptyStateComponent],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/home" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'log.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <rf-empty-state icon="scale-outline" [title]="'log.emptyTitle' | translate" [message]="'log.emptyBody' | translate">
        <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
      </rf-empty-state>
    </ion-content>
  `,
})
export class LogProgressPage {}
