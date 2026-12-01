import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonAvatar } from '@ionic/angular/ion-avatar';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import type { ViewDidLeave, ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { NotificationBellComponent } from '../notifications/notification-bell.component';
import { Leaderboard, LeaderboardEntry } from '../../domain/entities';
import { ScoringRepository } from '../../data/repositories/scoring.repository';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { ChallengesStore } from '../challenges/challenges.store';
import { displayWeight, signed } from '../progress/weight-format';

/** Clasificación del reto elegido, en vivo con Realtime. `?challenge=<id>` lo preselecciona. */
@Component({
  selector: 'rf-leaderboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NotificationBellComponent, IonButtons,
    RouterLink, TranslatePipe, DecimalPipe, LocalDayPipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem,
    IonLabel, IonAvatar, IonBadge, IonIcon, IonButton, IonSelect, IonSelectOption, IonRefresher, IonRefresherContent, IonSkeletonText,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>{{ 'leaderboard.title' | translate }}</ion-title>
        <ion-buttons slot="end"><rf-notification-bell /></ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)"><ion-refresher-content /></ion-refresher>
      <div class="page-container">
        @if (store.items() === null) {
          <ion-skeleton-text [animated]="true" style="height: 220px; border-radius: 16px" />
        } @else if (!options().length) {
          <rf-empty-state icon="podium-outline" tone="primary" [title]="'leaderboard.emptyTitle' | translate" [message]="'leaderboard.emptyBody' | translate">
            <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
          </rf-empty-state>
        } @else {
          @if (options().length > 1) {
            <ion-list inset="true" class="select">
              <ion-item>
                <ion-select [label]="'leaderboard.challenge' | translate" interface="action-sheet" [value]="selectedId()"
                  (ionChange)="select($event.detail.value)">
                  @for (c of options(); track c.id) { <ion-select-option [value]="c.id">{{ c.name }}</ion-select-option> }
                </ion-select>
              </ion-item>
            </ion-list>
          } @else {
            <h2 class="challenge-name">{{ selected()?.name }}</h2>
          }

          @if (selected()?.status === 'pending') {
            <p class="notice" role="status"><ion-icon name="calendar-outline" aria-hidden="true" />
              {{ 'leaderboard.notStarted' | translate: { date: (selected()!.startDate | localDay: i18n.locale() : 'long') } }}</p>
          }

          @if (board(); as b) {
            <div class="criterion">
              <ion-icon [name]="b.criterion === 'points' ? 'star-outline' : 'trending-down-outline'" aria-hidden="true" />
              <span>{{ (b.criterion === 'points' ? 'leaderboard.criterionPoints' : 'leaderboard.criterionProgress') | translate }}</span>
              @if (b.frozen) {
                <ion-badge color="medium">{{ 'leaderboard.final' | translate }}</ion-badge>
              } @else if (b.status === 'active') {
                <ion-badge color="success" class="live"><span class="dot"></span>{{ 'leaderboard.live' | translate }}</ion-badge>
              }
            </div>
            @if (me(); as m) {
              <p class="my-rank" data-testid="my-rank">{{ 'leaderboard.rankOf' | translate: { rank: m.rank, total: b.entries.length } }}</p>
            }

            @if (b.entries.length >= 3) {
              <div class="podium" aria-hidden="true">
                @for (e of podium(); track e.memberId) {
                  <div class="step" [class]="'p' + e.rank" [class.me]="e.isMe">
                    <div class="avatar-lg">
                      @if (e.avatarUrl) { <img [src]="e.avatarUrl" alt="" referrerpolicy="no-referrer" /> } @else { <span>{{ initials(e.displayName) }}</span> }
                    </div>
                    <strong class="name">{{ e.isMe ? ('leaderboard.you' | translate) : e.displayName }}</strong>
                    <span class="metric">{{ main(b, e) }}</span>
                    <div class="block">{{ e.rank }}</div>
                  </div>
                }
              </div>
            }

            <ion-list inset="true" class="ranking">
              @for (e of b.entries; track e.memberId) {
                <ion-item [class.me]="e.isMe" data-testid="leaderboard-entry">
                  <span slot="start" class="rank" [class.top]="e.rank <= 3">{{ e.rank }}</span>
                  <ion-avatar slot="start" class="avatar">
                    @if (e.avatarUrl) { <img [src]="e.avatarUrl" alt="" referrerpolicy="no-referrer" /> } @else { <span>{{ initials(e.displayName) }}</span> }
                  </ion-avatar>
                  <ion-label>
                    <h3>{{ e.displayName }} @if (e.isMe) { <span class="you">({{ 'leaderboard.you' | translate }})</span> }</h3>
                    <p>
                      {{ 'leaderboard.consistency' | translate: { value: (e.consistencyPercent | number: '1.0-0') } }}
                      @if (e.weightChangeKg !== null) { · {{ weight(e.weightChangeKg) }} {{ unit() }} }
                      @if (!e.hasGoal) { · {{ 'leaderboard.noGoal' | translate }} }
                    </p>
                  </ion-label>
                  <div slot="end" class="values">
                    <strong>{{ main(b, e) }}</strong>
                    <small>{{ secondary(b, e) }}</small>
                  </div>
                </ion-item>
              }
            </ion-list>
            <p class="foot muted">{{ 'leaderboard.privacyNote' | translate }} {{ 'leaderboard.tiebreak' | translate }}</p>
          } @else if (errorKey()) {
            <p class="form-error" role="alert">{{ errorKey()! | translate }}</p>
          } @else {
            <ion-skeleton-text [animated]="true" style="height: 220px; border-radius: 16px" />
          }
        }
      </div>
    </ion-content>
  `,
  styles: `
    .select { margin: 0 0 12px; }
    .challenge-name { margin: 0 0 10px; font-size: 1.2rem; font-weight: 800; }
    .notice { display: flex; gap: 8px; align-items: center; padding: 12px; border-radius: 12px; background: rgba(var(--ion-color-primary-rgb), 0.1); }
    .criterion { display: flex; align-items: center; gap: 8px; color: var(--ion-color-medium); font-size: 0.9rem; flex-wrap: wrap; }
    .criterion ion-icon { color: var(--ion-color-primary); font-size: 1.1rem; }
    .criterion ion-badge { margin-left: auto; }
    .live { display: inline-flex; align-items: center; gap: 6px; }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; animation: blink 1.6s infinite; }
    @keyframes blink { 50% { opacity: 0.25; } }
    .my-rank { margin: 8px 0 0; font-weight: 700; font-size: 1.05rem; }
    .podium { display: grid; grid-template-columns: repeat(3, 1fr); align-items: end; gap: 8px; margin: 18px 0 8px; text-align: center; }
    .step { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 0; }
    .step.p1 { order: 2; } .step.p2 { order: 1; } .step.p3 { order: 3; }
    .avatar-lg { width: 52px; height: 52px; border-radius: 50%; overflow: hidden; display: grid; place-items: center; font-weight: 800;
      background: rgba(var(--ion-color-primary-rgb), 0.15); color: var(--ion-color-primary); border: 3px solid transparent; }
    .p1 .avatar-lg { width: 64px; height: 64px; border-color: var(--rf-gold); }
    .avatar-lg img { width: 100%; height: 100%; object-fit: cover; }
    .name { font-size: 0.85rem; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .metric { font-size: 0.8rem; color: var(--ion-color-medium); }
    .block { width: 100%; border-radius: 12px 12px 4px 4px; display: grid; place-items: center; font-weight: 800; font-size: 1.4rem;
      color: #fff; background: var(--ion-color-primary); margin-top: 4px; }
    .p1 .block { height: 84px; background: var(--rf-gold); }
    .p2 .block { height: 62px; }
    .p3 .block { height: 46px; opacity: 0.8; }
    .ranking { margin: 8px 0 12px; }
    ion-item.me { --background: rgba(var(--ion-color-primary-rgb), 0.08); }
    .rank { width: 28px; text-align: center; font-weight: 800; color: var(--ion-color-medium); margin-inline-end: 4px; }
    .rank.top { color: var(--ion-color-primary); }
    .avatar { width: 36px; height: 36px; background: rgba(var(--ion-color-primary-rgb), 0.15); display: grid; place-items: center; }
    .avatar span { font-weight: 700; color: var(--ion-color-primary); font-size: 0.85rem; }
    .you { color: var(--ion-color-medium); font-size: 0.85rem; font-weight: 400; }
    .values { display: flex; flex-direction: column; align-items: flex-end; }
    .values strong { font-size: 1.05rem; }
    .values small { color: var(--ion-color-medium); }
    .foot { font-size: 0.8rem; margin: 0 8px 24px; line-height: 1.4; }
  `,
})
export class LeaderboardPage implements ViewWillEnter, ViewDidLeave {
  /** Reto preseleccionado (query param). */
  readonly challenge = input<string>();

  protected readonly store = inject(ChallengesStore);
  private readonly repo = inject(ScoringRepository);
  private readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18nService);

  protected readonly selectedId = signal<string | null>(null);
  protected readonly board = signal<Leaderboard | null>(null);
  protected readonly errorKey = signal<string | null>(null);

  protected readonly unit = computed(() => this.auth.profile()?.weightUnit ?? 'kg');
  protected readonly options = computed(() =>
    (this.store.items() ?? []).filter((c) => c.myStatus === 'active' && c.status !== 'cancelled'),
  );
  protected readonly selected = computed(() => this.options().find((c) => c.id === this.selectedId()) ?? null);
  protected readonly me = computed(() => this.board()?.entries.find((e) => e.isMe) ?? null);
  protected readonly podium = computed(() => (this.board()?.entries ?? []).slice(0, 3));

  private unwatch: (() => void) | null = null;
  private reloadTimer: ReturnType<typeof setTimeout> | null = null;
  private visible = false;

  constructor() {
    // Elegir reto: el del query param, si no el primero (los activos van primero).
    effect(() => {
      const list = this.options();
      const wanted = this.challenge();
      const current = untracked(this.selectedId);
      if (!list.length) return;
      if (wanted && wanted !== current && list.some((c) => c.id === wanted)) {
        this.selectedId.set(wanted);
      } else if (!current || !list.some((c) => c.id === current)) {
        this.selectedId.set(list[0].id);
      }
    });
    // Al cambiar de reto: cargar y escuchar cambios en vivo.
    effect(() => {
      const id = this.selectedId();
      untracked(() => {
        if (!id) return;
        void this.load(id);
        if (this.visible) this.watch(id);
      });
    });
  }

  ionViewWillEnter(): void {
    this.visible = true;
    void this.store.load();
    const id = this.selectedId();
    if (id) {
      void this.load(id);
      this.watch(id);
    }
  }

  ionViewDidLeave(): void {
    this.visible = false;
    this.stopWatching();
  }

  protected select(id: string): void {
    this.board.set(null);
    this.selectedId.set(id);
  }

  private async load(id: string): Promise<void> {
    this.errorKey.set(null);
    if (!this.board() || this.board()!.challengeId !== id) {
      const cached = await this.repo.cachedLeaderboard(id);
      if (cached && this.selectedId() === id) this.board.set(cached);
    }
    try {
      const lb = await this.repo.getLeaderboard(id);
      if (this.selectedId() === id) this.board.set(lb);
    } catch (e) {
      if (!this.board()) this.errorKey.set(errorToMessageKey(e));
    }
  }

  private watch(id: string): void {
    this.stopWatching();
    this.unwatch = this.repo.watchChallenge(id, () => {
      // Varios cambios seguidos (un registro toca puntos y avance) se juntan en una sola recarga.
      if (this.reloadTimer) clearTimeout(this.reloadTimer);
      this.reloadTimer = setTimeout(() => void this.load(id), 400);
    });
  }

  private stopWatching(): void {
    this.unwatch?.();
    this.unwatch = null;
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = null;
  }

  async onRefresh(event: CustomEvent): Promise<void> {
    await this.store.refresh();
    const id = this.selectedId();
    if (id) await this.load(id);
    (event.target as HTMLIonRefresherElement).complete();
  }

  protected initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
  }

  protected main(b: Leaderboard, e: LeaderboardEntry): string {
    return b.criterion === 'points' ? this.pts(e.totalPoints) : this.pct(e.goalProgressPercent);
  }

  protected secondary(b: Leaderboard, e: LeaderboardEntry): string {
    return b.criterion === 'points' ? this.pct(e.goalProgressPercent) : this.pts(e.totalPoints);
  }

  protected weight(kg: number): string {
    return signed(displayWeight(kg, this.unit()), 1);
  }

  private pct(v: number): string {
    return `${new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 1 }).format(v)} %`;
  }

  private pts(v: number): string {
    return this.i18n.instant('leaderboard.pts', { points: v });
  }
}
