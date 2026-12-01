import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonSkeletonText, IonTitle, IonToolbar } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

@Component({
  selector: 'rf-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonSkeletonText, RouterLink, TranslatePipe, EmptyStateComponent],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar><ion-title class="brand-title">RetoFit</ion-title></ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="page-container">
        <h1 class="greeting">
          @if (name(); as n) {
            {{ greetingKey() | translate: { name: n } }}
          } @else {
            <ion-skeleton-text [animated]="true" style="width: 60%; height: 28px" />
          }
        </h1>
        <rf-empty-state
          icon="trophy-outline"
          [title]="'home.noChallengesTitle' | translate"
          [message]="'home.noChallengesBody' | translate"
        >
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      </div>
    </ion-content>
  `,
  styles: `.greeting { font-size: 1.6rem; font-weight: 800; margin: 8px 0 0; letter-spacing: -0.02em; }`,
})
export class DashboardPage {
  private readonly auth = inject(AuthService);
  protected readonly name = computed(() => this.auth.profile()?.displayName.split(' ')[0] ?? null);
  protected readonly greetingKey = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'home.greetingMorning' : h < 19 ? 'home.greetingAfternoon' : 'home.greetingEvening';
  });
}
