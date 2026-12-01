import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { NotificationBellComponent } from '../notifications/notification-bell.component';
import { AuthService } from '../../core/auth/auth.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ChallengeCardComponent } from '../challenges/challenge-card.component';
import { ChallengesStore } from '../challenges/challenges.store';
import { ChallengeRewards, MyProgress } from '../../domain/entities';
import { nextReward } from '../../domain/rules';
import { RewardRepository } from '../../data/repositories/reward.repository';
import { NextRewardCardComponent } from '../rewards/next-reward-card.component';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { ProgressSummaryCardComponent } from '../progress/progress-summary-card.component';
import { CelebrationService } from '../scoring/celebration.service';
import { AnnouncementComponent } from '../../shared/components/announcement.component';
import { AppSettingsService } from '../../core/settings/app-settings.service';

@Component({
  selector: 'rf-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NotificationBellComponent, IonButtons,
    IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonIcon, IonSkeletonText, RouterLink, TranslatePipe, EmptyStateComponent,
    ChallengeCardComponent, ProgressSummaryCardComponent, NextRewardCardComponent, AnnouncementComponent,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title class="brand-title">RetoFit</ion-title>
        <ion-buttons slot="end"><rf-notification-bell /></ion-buttons>
      </ion-toolbar>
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
        <rf-announcement />
        @if (store.items() === null) {
          <ion-skeleton-text [animated]="true" style="height: 180px; border-radius: 16px; margin-top: 20px" />
        } @else if (store.current().length) {
          @if (activeMine().length) {
            <div class="section-head"><h2>{{ 'progress.title' | translate }}</h2></div>
            @for (c of activeMine(); track c.id) {
              <rf-progress-summary-card [challenge]="c" [progress]="progressById()[c.id] ?? null" [unit]="unit()" />
            }
            @if (next(); as n) {
              <rf-next-reward-card [challengeId]="n.data.challengeId" [challengeName]="n.data.challengeName" [reward]="n.reward"
                [progress]="n.progress" [me]="n.data.me!" />
            }
          }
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
              <ion-button routerLink="/challenges/new"><ion-icon aria-hidden="true" slot="start" name="add" />{{ 'challenges.create' | translate }}</ion-button>
              <ion-button fill="outline" routerLink="/join"><ion-icon aria-hidden="true" slot="start" name="enter-outline" />{{ 'challenges.join' | translate }}</ion-button>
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
  private readonly progressRepo = inject(ProgressRepository);
  private readonly celebrations = inject(CelebrationService);
  private readonly rewardRepo = inject(RewardRepository);
  private readonly appSettings = inject(AppSettingsService);

  protected readonly progressById = signal<Record<string, MyProgress>>({});
  protected readonly rewardsById = signal<Record<string, ChallengeRewards>>({});
  /** El premio más cercano entre todos mis retos activos. */
  protected readonly next = computed(() => {
    let best: { data: ChallengeRewards; reward: ChallengeRewards['rewards'][number]; progress: NonNullable<ReturnType<typeof nextReward>>['progress'] } | null = null;
    for (const c of this.activeMine()) {
      const data = this.rewardsById()[c.id];
      const n = data?.me ? nextReward(data) : null;
      if (n && (!best || n.progress.ratio > best.progress.ratio)) best = { data, ...n };
    }
    return best;
  });
  protected readonly unit = computed(() => this.auth.profile()?.weightUnit ?? 'kg');
  protected readonly activeMine = computed(() =>
    this.store.current().filter((c) => c.status === 'active' && c.myStatus === 'active'),
  );

  constructor() {
    // Cada vez que cambia la lista de retos activos, cargamos mi avance en cada uno (caché primero).
    effect(() => {
      const ids = this.activeMine().map((c) => c.id);
      untracked(() => {
        void this.loadProgress(ids);
        void this.loadRewards(ids);
      });
    });
  }

  ionViewWillEnter(): void {
    void this.store.refresh();
    void this.celebrations.check();
    void this.appSettings.refresh();
  }

  private async loadProgress(ids: string[]): Promise<void> {
    await Promise.all(
      ids.map(async (id) => {
        const cached = this.progressById()[id] ? null : await this.progressRepo.cachedMine(id);
        if (cached) this.progressById.update((m) => ({ ...m, [id]: cached }));
        try {
          const fresh = await this.progressRepo.getMine(id);
          this.progressById.update((m) => ({ ...m, [id]: fresh }));
        } catch {
          // Sin conexión: nos quedamos con lo guardado.
        }
      }),
    );
  }

  private async loadRewards(ids: string[]): Promise<void> {
    await Promise.all(
      ids.map(async (id) => {
        const cached = this.rewardsById()[id] ? null : await this.rewardRepo.cached(id);
        if (cached) this.rewardsById.update((m) => ({ ...m, [id]: cached }));
        try {
          const fresh = await this.rewardRepo.list(id);
          this.rewardsById.update((m) => ({ ...m, [id]: fresh }));
        } catch {
          // Sin conexión: nos quedamos con lo guardado.
        }
      }),
    );
  }

  protected readonly name = computed(() => this.auth.profile()?.displayName.split(' ')[0] ?? null);
  protected readonly greetingKey = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'home.greetingMorning' : h < 19 ? 'home.greetingAfternoon' : 'home.greetingEvening';
  });
}
