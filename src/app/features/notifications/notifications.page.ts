import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AppNotification } from '../../domain/entities';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { NotificationRepository } from '../../data/repositories/notification.repository';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { NotificationsService } from './notifications.service';

const ICONS: Record<AppNotification['type'], string> = {
  member_requested: 'person-add-outline',
  member_joined: 'people-outline',
  membership_approved: 'checkmark-circle-outline',
  goal_unlocked: 'lock-open-outline',
  achievement_unlocked: 'ribbon-outline',
  challenge_started: 'flag-outline',
  challenge_finished: 'trophy-outline',
  reward_earned: 'gift-outline',
  reward_member_earned: 'gift-outline',
  reward_status: 'cube-outline',
  admin_handover: 'shield-checkmark-outline',
  challenge_cancelled: 'close-circle-outline',
  other: 'notifications-outline',
};

/** Avisos dentro de la app: los más nuevos primero. Al tocar uno se abre lo que corresponde. */
@Component({
  selector: 'rf-notifications',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent, IonList,
    IonItem, IonLabel, IonIcon, IonRefresher, IonRefresherContent, IonSkeletonText,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/home" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'notifications.title' | translate }}</ion-title>
        @if (hasUnread()) {
          <ion-buttons slot="end">
            <ion-button (click)="markAll()" data-testid="notifications-read-all">{{ 'notifications.readAll' | translate }}</ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)"><ion-refresher-content /></ion-refresher>
      <div class="page-container">
        @if (items() === null) {
          @if (errorKey()) {
            <p class="form-error" role="alert">{{ errorKey()! | translate }}</p>
          } @else {
            <ion-skeleton-text [animated]="true" style="height: 240px; border-radius: 16px" />
          }
        } @else if (!items()!.length) {
          <rf-empty-state icon="notifications-outline" tone="primary" [title]="'notifications.emptyTitle' | translate"
            [message]="'notifications.emptyBody' | translate" />
        } @else {
          <ion-list inset="true" class="list">
            @for (n of items(); track n.id) {
              <ion-item button detail="false" [class.unread]="!n.readAt" (click)="open(n)" data-testid="notification-item">
                <span slot="start" class="icon" [class.gold]="n.type.startsWith('reward') || n.type === 'achievement_unlocked'">
                  <ion-icon [name]="icon(n)" aria-hidden="true" />
                </span>
                <ion-label class="ion-text-wrap">
                  <p class="text">{{ 'notifications.types.' + n.type | translate: params(n) }}</p>
                  <p class="when">{{ when(n.createdAt) }}</p>
                </ion-label>
                @if (!n.readAt) { <span slot="end" class="dot" [attr.aria-label]="'notifications.unread' | translate"></span> }
              </ion-item>
            }
          </ion-list>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .list { margin: 0 0 24px; }
    ion-item.unread { --background: rgba(var(--ion-color-primary-rgb), 0.07); }
    .icon { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-size: 1.2rem; flex: none;
      background: rgba(var(--ion-color-primary-rgb), 0.12); color: var(--ion-color-primary); }
    .icon.gold { background: color-mix(in srgb, var(--rf-gold) 18%, transparent); color: var(--rf-gold); }
    .text { color: var(--ion-text-color) !important; font-size: 0.95rem !important; line-height: 1.4; margin: 0 0 2px; }
    .when { font-size: 0.78rem !important; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--ion-color-primary); }
  `,
})
export class NotificationsPage implements ViewWillEnter {
  private readonly repo = inject(NotificationRepository);
  private readonly auth = inject(AuthService);
  private readonly service = inject(NotificationsService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  protected readonly items = signal<AppNotification[] | null>(null);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly hasUnread = computed(() => (this.items() ?? []).some((n) => !n.readAt));

  constructor() {
    // Llega un aviso nuevo mientras la pantalla está abierta.
    effect(() => {
      this.service.version();
      untracked(() => {
        if (this.items() !== null) void this.load();
      });
    });
  }

  ionViewWillEnter(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;
    this.errorKey.set(null);
    try {
      this.items.set(await this.repo.list(userId));
    } catch (e) {
      if (this.items() === null) this.errorKey.set(errorToMessageKey(e));
    }
  }

  async onRefresh(event: CustomEvent): Promise<void> {
    await this.load();
    (event.target as HTMLIonRefresherElement).complete();
  }

  protected async markAll(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) return;
    const now = new Date().toISOString();
    this.items.update((list) => (list ?? []).map((n) => (n.readAt ? n : { ...n, readAt: now })));
    this.service.unread.set(0);
    try {
      await this.repo.markAllRead(userId);
    } finally {
      void this.service.refresh();
    }
  }

  protected async open(n: AppNotification): Promise<void> {
    if (!n.readAt) {
      const now = new Date().toISOString();
      this.items.update((list) => (list ?? []).map((x) => (x.id === n.id ? { ...x, readAt: now } : x)));
      this.service.unread.update((c) => Math.max(0, c - 1));
      void this.repo.markRead([n.id]).catch(() => undefined);
    }
    const challengeId = typeof n.payload['challengeId'] === 'string' ? n.payload['challengeId'] : null;
    if (n.type === 'achievement_unlocked') {
      await this.router.navigate(['/tabs/profile']);
    } else if (!challengeId) {
      return;
    } else if (n.type === 'challenge_finished') {
      await this.router.navigate(['/tabs/leaderboard'], { queryParams: { challenge: challengeId } });
    } else if (n.type.startsWith('reward')) {
      await this.router.navigate(['/tabs/rewards'], { queryParams: { challenge: challengeId } });
    } else if (n.type === 'goal_unlocked') {
      await this.router.navigate(['/challenges', challengeId, 'goal']);
    } else {
      await this.router.navigate(['/challenges', challengeId]);
    }
  }

  protected icon(n: AppNotification): string {
    if (n.type === 'achievement_unlocked' && typeof n.payload['icon'] === 'string') return n.payload['icon'];
    return ICONS[n.type];
  }

  /** Parámetros para el texto del aviso. */
  protected params(n: AppNotification): Record<string, string | number> {
    const p = n.payload;
    const s = (k: string) => (p[k] === null || p[k] === undefined ? '' : String(p[k]));
    return {
      challenge: s('challengeName'),
      member: s('memberName'),
      reward: s('rewardName'),
      rank: s('rank'),
      participants: s('participants'),
      reason: s('reason'),
      badge: p['code'] ? this.i18n.instant(`badges.items.${s('code')}.name`) : '',
      status: p['status'] ? this.i18n.instant(`rewards.status.${s('status')}`) : '',
    };
  }

  protected when(iso: string): string {
    const diffMin = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    const rtf = new Intl.RelativeTimeFormat(this.i18n.locale(), { numeric: 'auto' });
    if (diffMin < 60) return rtf.format(-Math.max(0, diffMin), 'minute');
    if (diffMin < 60 * 24) return rtf.format(-Math.round(diffMin / 60), 'hour');
    if (diffMin < 60 * 24 * 7) return rtf.format(-Math.round(diffMin / 1440), 'day');
    return new Intl.DateTimeFormat(this.i18n.locale(), { dateStyle: 'medium' }).format(new Date(iso));
  }
}
