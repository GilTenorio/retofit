import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonIcon, IonSkeletonText, IonTitle, IonToolbar, ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ChallengeCardComponent } from '../challenges/challenge-card.component';
import { ChallengesStore } from '../challenges/challenges.store';

@Component({
  selector: 'rf-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonIcon, IonSkeletonText, RouterLink, TranslatePipe, EmptyStateComponent,
    ChallengeCardComponent,
  ],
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
        @if (store.items() === null) {
          <ion-skeleton-text [animated]="true" style="height: 180px; border-radius: 16px; margin-top: 20px" />
        } @else if (store.current().length) {
          <div class="section-head">
            <h2>{{ 'home.myChallenges' | translate }}</h2>
            <ion-button fill="clear" size="small" routerLink="/tabs/challenges">{{ 'home.seeAll' | translate }}</ion-button>
          </div>
          @for (c of store.current(); track c.id) {
            <rf-challenge-card [challenge]="c" />
          }
        } @else {
          <rf-empty-state
            icon="trophy-outline"
            [title]="'home.noChallengesTitle' | translate"
            [message]="'home.noChallengesBody' | translate"
          >
            <div class="actions">
              <ion-button routerLink="/challenges/new"><ion-icon slot="start" name="add" />{{ 'challenges.create' | translate }}</ion-button>
              <ion-button fill="outline" routerLink="/join"><ion-icon slot="start" name="enter-outline" />{{ 'challenges.join' | translate }}</ion-button>
            </div>
          </rf-empty-state>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .greeting { font-size: 1.6rem; font-weight: 800; margin: 8px 0 0; letter-spacing: -0.02em; }
    .section-head { display: flex; justify-content: space-between; align-items: center; margin: 20px 0 8px; }
    .section-head h2 { margin: 0; font-size: 1.1rem; font-weight: 700; }
    .actions { display: flex; flex-direction: column; gap: 8px; }
  `,
})
export class DashboardPage implements ViewWillEnter {
  private readonly auth = inject(AuthService);
  protected readonly store = inject(ChallengesStore);

  ionViewWillEnter(): void {
    void this.store.refresh();
  }

  protected readonly name = computed(() => this.auth.profile()?.displayName.split(' ')[0] ?? null);
  protected readonly greetingKey = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'home.greetingMorning' : h < 19 ? 'home.greetingAfternoon' : 'home.greetingEvening';
  });
}
