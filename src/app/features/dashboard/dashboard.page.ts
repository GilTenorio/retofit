import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonIcon, IonSkeletonText, IonTitle, IonToolbar, ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ChallengeCardComponent } from '../challenges/challenge-card.component';
import { ChallengesStore } from '../challenges/challenges.store';
import { MyProgress } from '../../domain/entities';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { ProgressSummaryCardComponent } from '../progress/progress-summary-card.component';
import { CelebrationService } from '../scoring/celebration.service';

@Component({
  selector: 'rf-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonIcon, IonSkeletonText, RouterLink, TranslatePipe, EmptyStateComponent,
    ChallengeCardComponent, ProgressSummaryCardComponent,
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
          @if (activeMine().length) {
            <div class="section-head"><h2>{{ 'progress.title' | translate }}</h2></div>
            @for (c of activeMine(); track c.id) {
              <rf-progress-summary-card [challenge]="c" [progress]="progressById()[c.id] ?? null" [unit]="unit()" />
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
  private readonly progressRepo = inject(ProgressRepository);
  private readonly celebrations = inject(CelebrationService);

  protected readonly progressById = signal<Record<string, MyProgress>>({});
  protected readonly unit = computed(() => this.auth.profile()?.weightUnit ?? 'kg');
  protected readonly activeMine = computed(() =>
    this.store.current().filter((c) => c.status === 'active' && c.myStatus === 'active'),
  );

  constructor() {
    // Cada vez que cambia la lista de retos activos, cargamos mi avance en cada uno (caché primero).
    effect(() => {
      const ids = this.activeMine().map((c) => c.id);
      untracked(() => void this.loadProgress(ids));
    });
  }

  ionViewWillEnter(): void {
    void this.store.refresh();
    void this.celebrations.check();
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

  protected readonly name = computed(() => this.auth.profile()?.displayName.split(' ')[0] ?? null);
  protected readonly greetingKey = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'home.greetingMorning' : h < 19 ? 'home.greetingAfternoon' : 'home.greetingEvening';
  });
}
