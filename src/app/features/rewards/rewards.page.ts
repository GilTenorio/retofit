import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActionSheetController } from '@ionic/angular/action-sheet-controller';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengeRewards, Reward, RewardWinner } from '../../domain/entities';
import { RewardProgress, isPeriodic, myAssignment, myPeriodWins, rewardProgress, rewardsLeft } from '../../domain/rules';
import { RewardRepository } from '../../data/repositories/reward.repository';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { ChallengesStore } from '../challenges/challenges.store';
import { NotificationBellComponent } from '../notifications/notification-bell.component';
import { NotificationsService } from '../notifications/notifications.service';
import { conditionText, remainingText, valueText } from './reward-format';

/** Premios del reto elegido: cuánto me falta, quién ganó y, para el admin, entregas y asignación manual. */
@Component({
  selector: 'rf-rewards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, LocalDayPipe, EmptyStateComponent, NotificationBellComponent, IonHeader, IonToolbar, IonTitle, IonButtons,
    IonContent, IonList, IonItem, IonSelect, IonSelectOption, IonButton, IonIcon, IonBadge, IonRefresher, IonRefresherContent,
    IonSkeletonText,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>{{ 'rewards.title' | translate }}</ion-title>
        <ion-buttons slot="end"><rf-notification-bell /></ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)"><ion-refresher-content /></ion-refresher>
      <div class="page-container">
        @if (store.items() === null) {
          <ion-skeleton-text [animated]="true" style="height: 220px; border-radius: 16px" />
        } @else if (!options().length) {
          <rf-empty-state icon="gift-outline" tone="gold" [title]="'rewards.emptyTitle' | translate" [message]="'rewards.emptyBody' | translate">
            <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
          </rf-empty-state>
        } @else {
          @if (options().length > 1) {
            <ion-list inset="true" class="select">
              <ion-item>
                <ion-select [label]="'rewards.challenge' | translate" interface="action-sheet" [value]="selectedId()"
                  (ionChange)="select($event.detail.value)">
                  @for (c of options(); track c.id) { <ion-select-option [value]="c.id">{{ c.name }}</ion-select-option> }
                </ion-select>
              </ion-item>
            </ion-list>
          } @else {
            <h2 class="challenge-name">{{ options()[0].name }}</h2>
          }

          @if (data(); as d) {
            @if (d.isAdmin && d.status !== 'cancelled') {
              <ion-button expand="block" fill="outline" class="add" [routerLink]="['/challenges', d.challengeId, 'rewards', 'new']"
                data-testid="reward-add">
                <ion-icon aria-hidden="true" slot="start" name="add" />{{ 'rewards.add' | translate }}
              </ion-button>
            }

            @if (!d.rewards.length) {
              <rf-empty-state icon="gift-outline" tone="gold" [title]="'rewards.noRewardsTitle' | translate"
                [message]="(d.isAdmin ? 'rewards.noRewardsAdmin' : 'rewards.noRewardsBody') | translate" />
            }

            @for (r of d.rewards; track r.id) {
              @let mine = assignment(r);
              @let prog = progress(r);
              @let left = remaining(r);
              <article class="card reward" [class.won]="mine" data-testid="reward-card">
                <div class="head">
                  <span class="icon" aria-hidden="true"><ion-icon aria-hidden="true" [name]="r.icon" /></span>
                  <div class="title">
                    <h3>{{ r.name }}</h3>
                    <p class="muted">{{ 'rewards.types.' + r.type | translate }}@if (value(r); as v) { · {{ 'rewards.value' | translate: { value: v } }} }</p>
                  </div>
                  @if (d.isAdmin) {
                    <ion-button fill="clear" size="small" [routerLink]="['/challenges', d.challengeId, 'rewards', r.id]"
                      [attr.aria-label]="'rewards.edit' | translate" data-testid="reward-edit">
                      <ion-icon aria-hidden="true" slot="icon-only" name="create-outline" />
                    </ion-button>
                  }
                </div>
                @if (r.description) { <p class="desc">{{ r.description }}</p> }
                <p class="cond"><ion-icon name="flag-outline" aria-hidden="true" /> {{ condition(r) }}</p>
                <p class="meta muted">
                  @if (periodic(r)) {
                    <span class="period-chip" data-testid="reward-recurrence"><ion-icon name="refresh-outline" aria-hidden="true" /> {{ 'rewards.every.' + r.recurrence | translate }}</span>
                    {{ 'rewards.perPeriod' | translate: { quantity: r.quantity } }}
                    @if (periodWins(r); as n) { · {{ 'rewards.wonTimes' | translate: { count: n } }} }
                  } @else {
                  {{ left > 0 ? ('rewards.left' | translate: { left: left, quantity: r.quantity }) : ('rewards.allClaimed' | translate) }}
                  }
                  @if (r.deliveryDate) { · {{ 'rewards.delivery' | translate: { date: (r.deliveryDate | localDay: i18n.locale() : 'long') } }} }
                </p>

                @if (mine) {
                  <p class="mine" data-testid="reward-mine"><ion-icon name="trophy" aria-hidden="true" /> {{ 'rewards.mine' | translate }}
                    <ion-badge [color]="statusColor(mine.status)">{{ 'rewards.status.' + mine.status | translate }}</ion-badge></p>
                } @else if (prog && d.me && left > 0 && d.status !== 'finished') {
                  <div class="progress" data-testid="reward-progress">
                    <div class="bar" role="progressbar" [attr.aria-label]="r.name" [attr.aria-valuenow]="pct(prog.ratio)" aria-valuemin="0" aria-valuemax="100">
                      <span [style.width.%]="pct(prog.ratio)"></span>
                    </div>
                    <p>{{ remainingLabel(prog, d) }}</p>
                  </div>
                  @if (periodic(r)) {
                    <p class="hint muted">{{ 'rewards.periodHint.' + r.recurrence | translate }}</p>
                  } @else if (r.conditionType === 'rank_position') { <p class="hint muted">{{ 'rewards.finalOnly' | translate }}</p> }
                }

                @if (r.winners.length) {
                  <div class="winners">
                    <p class="label">{{ 'rewards.winners' | translate }}</p>
                    @for (w of r.winners; track w.assignmentId) {
                      @if (d.isAdmin) {
                        <button type="button" class="winner admin" (click)="winnerActions(r, w)" data-testid="reward-winner">
                          <span class="name">{{ w.displayName }}@if (w.isMe) { ({{ 'leaderboard.you' | translate }}) }@if (w.periodStart) { <small class="muted"> · {{ periodLabel(r, w.periodStart) }}</small> }</span>
                          <ion-badge [color]="statusColor(w.status)">{{ 'rewards.status.' + w.status | translate }}</ion-badge>
                          <ion-icon name="ellipsis-vertical" aria-hidden="true" />
                        </button>
                      } @else {
                        <div class="winner" data-testid="reward-winner">
                          <span class="name">{{ w.displayName }}@if (w.isMe) { ({{ 'leaderboard.you' | translate }}) }@if (w.periodStart) { <small class="muted"> · {{ periodLabel(r, w.periodStart) }}</small> }</span>
                          <ion-badge [color]="statusColor(w.status)">{{ 'rewards.status.' + w.status | translate }}</ion-badge>
                        </div>
                      }
                    }
                  </div>
                } @else {
                  <p class="hint muted">{{ 'rewards.noWinners' | translate }}</p>
                }

                @if (d.isAdmin && left > 0 && d.status !== 'cancelled' && !periodic(r)) {
                  <ion-button size="small" fill="clear" class="assign" (click)="assign(r)" data-testid="reward-assign">
                    <ion-icon aria-hidden="true" slot="start" name="person-add-outline" />{{ 'rewards.assign' | translate }}
                  </ion-button>
                }
              </article>
            }
            @if (d.rewards.length) { <p class="foot muted">{{ 'rewards.disclaimer' | translate }}</p> }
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
    .add { margin: 0 0 14px; }
    .reward { margin-bottom: 14px; display: flex; flex-direction: column; gap: 6px; }
    .reward.won { box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--rf-gold) 70%, transparent); }
    .head { display: flex; align-items: center; gap: 12px; }
    .icon { width: 46px; height: 46px; flex: none; border-radius: 14px; display: grid; place-items: center; font-size: 1.5rem;
      background: color-mix(in srgb, var(--rf-gold) 18%, transparent); color: var(--rf-gold-text); }
    .title { flex: 1; min-width: 0; }
    .title h3 { margin: 0; font-size: 1.05rem; font-weight: 700; }
    .title p { margin: 2px 0 0; font-size: 0.85rem; }
    .desc { margin: 2px 0 0; line-height: 1.45; }
    .cond { margin: 4px 0 0; display: flex; gap: 6px; align-items: center; font-weight: 600; }
    .cond ion-icon { color: var(--ion-color-primary); flex: none; }
    .meta { margin: 0; font-size: 0.85rem; }
    .mine { margin: 6px 0 0; display: flex; align-items: center; gap: 8px; font-weight: 700; color: var(--rf-gold-text); flex-wrap: wrap; }
    .progress { margin-top: 6px; }
    .progress p { margin: 6px 0 0; font-size: 0.9rem; font-weight: 600; }
    .bar { height: 8px; border-radius: 4px; background: rgba(var(--ion-color-medium-rgb), 0.2); overflow: hidden; }
    .bar span { display: block; height: 100%; border-radius: 4px; background: var(--ion-color-primary); transition: width 0.4s ease; }
    .hint { margin: 0; font-size: 0.8rem; }
    .period-chip { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: var(--ion-color-primary); }
    .winners { margin-top: 6px; display: flex; flex-direction: column; gap: 4px; }
    .label { margin: 0; font-size: 0.8rem; font-weight: 700; color: var(--ion-color-medium); text-transform: uppercase; letter-spacing: 0.04em; }
    .winner { display: flex; align-items: center; gap: 8px; padding: 6px 0; font: inherit; color: inherit; background: none; border: 0;
      text-align: left; width: 100%; }
    .winner.admin { cursor: pointer; border-radius: 8px; }
    .winner .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .winner ion-icon { color: var(--ion-color-medium); }
    .assign { align-self: flex-start; margin: 0; }
    .foot { font-size: 0.8rem; margin: 4px 8px 24px; line-height: 1.4; }
  `,
})
export class RewardsPage implements ViewWillEnter {
  /** Reto preseleccionado (query param). */
  readonly challenge = input<string>();

  protected readonly store = inject(ChallengesStore);
  private readonly repo = inject(RewardRepository);
  private readonly notifications = inject(NotificationsService);
  private readonly actionSheets = inject(ActionSheetController);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected readonly selectedId = signal<string | null>(null);
  protected readonly data = signal<ChallengeRewards | null>(null);
  protected readonly errorKey = signal<string | null>(null);

  protected readonly options = computed(() =>
    (this.store.items() ?? []).filter((c) => c.myStatus === 'active' && c.status !== 'cancelled'),
  );

  constructor() {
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
    effect(() => {
      const id = this.selectedId();
      untracked(() => {
        if (id) void this.load(id);
      });
    });
    // Un aviso nuevo (premio ganado, entrega) suele cambiar esta pantalla.
    effect(() => {
      this.notifications.version();
      untracked(() => {
        const id = this.selectedId();
        if (id && this.data()) void this.load(id);
      });
    });
  }

  ionViewWillEnter(): void {
    void this.store.load();
    const id = this.selectedId();
    if (id) void this.load(id);
  }

  protected select(id: string): void {
    this.data.set(null);
    this.selectedId.set(id);
  }

  private async load(id: string): Promise<void> {
    this.errorKey.set(null);
    if (!this.data() || this.data()!.challengeId !== id) {
      const cached = await this.repo.cached(id);
      if (cached && this.selectedId() === id) this.data.set(cached);
    }
    try {
      const fresh = await this.repo.list(id);
      if (this.selectedId() === id) this.data.set(fresh);
    } catch (e) {
      if (!this.data()) this.errorKey.set(errorToMessageKey(e));
    }
  }

  async onRefresh(event: CustomEvent): Promise<void> {
    await this.store.refresh();
    const id = this.selectedId();
    if (id) await this.load(id);
    (event.target as HTMLIonRefresherElement).complete();
  }

  protected assignment(r: Reward): RewardWinner | null {
    return myAssignment(r);
  }

  protected periodic(r: Reward): boolean {
    return isPeriodic(r);
  }

  protected periodWins(r: Reward): number {
    return myPeriodWins(r);
  }

  /** "Semana del 16 nov." o "noviembre 2026". */
  protected periodLabel(r: Reward, start: string): string {
    const d = new Date(`${start}T12:00:00`);
    const loc = this.i18n.locale();
    if (r.recurrence === 'monthly') return new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric' }).format(d);
    return this.i18n.instant('rewards.weekOf', { date: new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short' }).format(d) });
  }

  protected remaining(r: Reward): number {
    return rewardsLeft(r);
  }

  protected progress(r: Reward): RewardProgress | null {
    return rewardProgress(r, this.data()?.me ?? null);
  }

  protected condition(r: Reward): string {
    return conditionText(r, (k, p) => this.i18n.instant(k, p));
  }

  protected value(r: Reward): string | null {
    return valueText(r, this.i18n.locale());
  }

  protected remainingLabel(prog: RewardProgress, d: ChallengeRewards): string {
    return remainingText(prog, d.me!, this.i18n.locale(), (k, p) => this.i18n.instant(k, p));
  }

  protected pct(ratio: number): number {
    return Math.round(ratio * 100);
  }

  protected statusColor(status: RewardWinner['status']): string {
    return status === 'delivered' ? 'success' : status === 'pending_delivery' ? 'warning' : 'primary';
  }

  // ---------------------------------------------------------------------------
  // Acciones del admin
  // ---------------------------------------------------------------------------

  protected async winnerActions(r: Reward, w: RewardWinner): Promise<void> {
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.instant(k, p);
    const statuses = (['pending_delivery', 'delivered', 'earned'] as const).filter((s) => s !== w.status);
    const sheet = await this.actionSheets.create({
      header: t('rewards.winnerActions', { name: w.displayName }),
      subHeader: r.name,
      buttons: [
        ...statuses.map((s) => ({ text: t(`rewards.mark.${s}`), role: s })),
        { text: t('rewards.removeWinner'), role: 'destructive' },
        { text: t('common.cancel'), role: 'cancel' },
      ],
    });
    await sheet.present();
    const { role } = await sheet.onDidDismiss();
    if (role === 'pending_delivery' || role === 'delivered' || role === 'earned') {
      await this.run(() => this.repo.setStatus(w.assignmentId, role), 'rewards.statusSaved');
    } else if (role === 'destructive') {
      const alert = await this.alerts.create({
        header: t('rewards.removeWinner'),
        message: t('rewards.removeWinnerConfirm', { name: w.displayName }),
        buttons: [
          { text: t('common.cancel'), role: 'cancel' },
          { text: t('rewards.removeWinner'), role: 'confirm' },
        ],
      });
      await alert.present();
      const res = await alert.onDidDismiss();
      if (res.role === 'confirm') await this.run(() => this.repo.removeWinner(w.assignmentId), 'rewards.winnerRemoved');
    }
  }

  protected async assign(r: Reward): Promise<void> {
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.instant(k, p);
    const taken = new Set(r.winners.map((w) => w.memberId));
    const members = (this.data()?.members ?? []).filter((m) => !taken.has(m.memberId));
    if (!members.length) {
      await this.toast(t('rewards.noMembersLeft'));
      return;
    }
    const alert = await this.alerts.create({
      header: t('rewards.assignTitle'),
      subHeader: r.name,
      inputs: members.map((m, i) => ({ type: 'radio' as const, label: m.displayName, value: m.memberId, checked: i === 0 })),
      buttons: [
        { text: t('common.cancel'), role: 'cancel' },
        { text: t('rewards.assignConfirm'), role: 'confirm' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss();
    const memberId = (data as { values?: string } | undefined)?.values;
    if (role === 'confirm' && memberId) {
      await this.run(() => this.repo.assign(r.id, memberId, null), 'rewards.assignDone');
    }
  }

  private async run(action: () => Promise<void>, okKey: string): Promise<void> {
    try {
      await action();
      await this.toast(this.i18n.instant(okKey));
    } catch (e) {
      await this.toast(this.i18n.instant(errorToMessageKey(e)), 'danger');
    }
    const id = this.selectedId();
    if (id) await this.load(id);
  }

  private async toast(message: string, color = 'dark'): Promise<void> {
    const toast = await this.toasts.create({ message, duration: 2200, color, position: 'top' });
    await toast.present();
  }
}
