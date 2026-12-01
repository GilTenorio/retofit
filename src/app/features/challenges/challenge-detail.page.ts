import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ActionSheetController } from '@ionic/angular/action-sheet-controller';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonAvatar } from '@ionic/angular/ion-avatar';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonNote } from '@ionic/angular/ion-note';
import { IonProgressBar } from '@ionic/angular/ion-progress-bar';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengeMemberView, ChallengeSummary, PointsConfig } from '../../domain/entities';
import { challengeTimeline, toLocalDay } from '../../domain/rules';
import { ChallengeDetail, ChallengeRepository, EmailInvitation } from '../../data/repositories/challenge.repository';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { appRootUrl } from '../../core/config/app-config';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { statusColor, timelineLabel } from './challenge-labels';
import { ChallengesStore } from './challenges.store';

const POINT_KEYS: (keyof PointsConfig)[] = ['weightLog', 'weekCompleted', 'milestoneHalfway', 'goalReached'];

@Component({
  selector: 'rf-challenge-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, LocalDayPipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton,
    IonButton, IonIcon, IonContent, IonRefresher, IonRefresherContent, IonList, IonListHeader, IonItem, IonLabel, IonNote,
    IonAvatar, IonBadge, IonProgressBar, IonSkeletonText, IonSpinner,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/challenges" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ challenge()?.name }}</ion-title>
        @if (isAdmin() && canEdit()) {
          <ion-buttons slot="end">
            <ion-button [routerLink]="['/challenges', id(), 'edit']" [attr.aria-label]="'challengeDetail.edit' | translate">
              <ion-icon aria-hidden="true" slot="icon-only" name="create-outline" />
            </ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)"><ion-refresher-content /></ion-refresher>

      @if (loading() && !challenge()) {
        <ion-skeleton-text [animated]="true" style="height: 180px; margin: 0" />
        <div class="ion-padding"><ion-skeleton-text [animated]="true" style="width: 70%; height: 24px" /><ion-skeleton-text [animated]="true" /></div>
      } @else if (!challenge()) {
        <rf-empty-state icon="flag-outline" [title]="(errorKey() ?? 'challengeDetail.notFound') | translate" message="">
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        @let c = challenge()!;
        <div class="hero" [style.background-image]="c.coverUrl ? 'url(' + c.coverUrl + ')' : null">
          <div class="shade">
            <ion-badge [color]="statusColor()">{{ 'challenges.status.' + c.status | translate }}</ion-badge>
            <h1>{{ c.name }}</h1>
            <p>{{ c.startDate | localDay: i18n.locale() : 'long' }} – {{ c.endDate | localDay: i18n.locale() : 'long' }}</p>
          </div>
        </div>

        <div class="page-container ion-padding">
          <section class="card countdown">
            <strong>{{ label().key | translate: label().params }}</strong>
            @if (c.status === 'active') {
              <span class="muted">{{ 'challenges.dayOf' | translate: { day: dayNumber(), total: timeline().totalDays } }}</span>
              <ion-progress-bar [value]="timeline().elapsedPercent / 100" [attr.aria-label]="label().key | translate: label().params" />
            }
          </section>

          @if (myStatus() === 'pending') {
            <p class="notice" role="status"><ion-icon name="time-outline" aria-hidden="true" /> {{ 'challengeDetail.pendingMine' | translate }}</p>
          }

          @if (myStatus() === 'active') {
            <div class="my-links">
              <ion-button expand="block" [routerLink]="['/challenges', id(), 'progress']" data-testid="my-progress">
                <ion-icon aria-hidden="true" slot="start" name="stats-chart-outline" />{{ 'challengeDetail.myProgress' | translate }}
              </ion-button>
              @if (c.status === 'active') {
                <ion-button expand="block" fill="outline" routerLink="/log" [queryParams]="{ challenge: id() }">
                  <ion-icon aria-hidden="true" slot="start" name="scale-outline" />{{ 'progress.logWeight' | translate }}
                </ion-button>
              } @else if (canEdit()) {
                <ion-button expand="block" fill="outline" [routerLink]="['/challenges', id(), 'goal']">
                  <ion-icon aria-hidden="true" slot="start" name="flag-outline" />{{ 'challengeDetail.myGoal' | translate }}
                </ion-button>
              }
              <ion-button expand="block" fill="outline" [routerLink]="['/challenges', id(), 'habits']" data-testid="my-habits">
                <ion-icon aria-hidden="true" slot="start" name="checkmark-circle-outline" />{{ 'habits.title' | translate }}
              </ion-button>
              <ion-button expand="block" fill="clear" routerLink="/tabs/rewards" [queryParams]="{ challenge: id() }"
                data-testid="challenge-rewards">
                <ion-icon aria-hidden="true" slot="start" name="gift-outline" />{{ 'challengeDetail.rewards' | translate }}
              </ion-button>
            </div>
          }

          @if (isAdmin() && inviteCode() && canEdit()) {
            <section class="card invite">
              <h2>{{ 'challengeDetail.invite' | translate }}</h2>
              <p class="muted">{{ (c.requiresApproval ? 'challengeDetail.inviteHelpApproval' : 'challengeDetail.inviteHelpAuto') | translate }}</p>
              <button class="code" type="button" (click)="copy(inviteCode()!)" [attr.aria-label]="'challengeDetail.copyCode' | translate">
                {{ inviteCode()!.slice(0, 4) }}<span>-</span>{{ inviteCode()!.slice(4) }}
                <ion-icon name="copy-outline" aria-hidden="true" />
              </button>
              <div class="invite-actions">
                <ion-button (click)="share()"><ion-icon aria-hidden="true" slot="start" name="share-social-outline" />{{ 'challengeDetail.share' | translate }}</ion-button>
                <ion-button fill="outline" (click)="copy(inviteLink())"><ion-icon aria-hidden="true" slot="start" name="link-outline" />{{ 'challengeDetail.copyLink' | translate }}</ion-button>
              </div>
              <ion-button fill="clear" size="small" (click)="regenerate()"><ion-icon aria-hidden="true" slot="start" name="refresh-outline" />{{ 'challengeDetail.regenerate' | translate }}</ion-button>
              <div class="email-invites">
                <ion-button expand="block" fill="outline" (click)="inviteByEmail()" data-testid="invite-email">
                  <ion-icon aria-hidden="true" slot="start" name="mail-outline" />{{ 'invites.byEmail' | translate }}
                </ion-button>
                <p class="muted small">{{ 'invites.help' | translate }}</p>
                @for (inv of emailInvites(); track inv.id) {
                  <div class="invite-row" data-testid="email-invite">
                    <div class="who">
                      <strong>{{ inv.email }}</strong>
                      <span class="status" [class]="inv.status">{{ 'invites.status.' + inv.status | translate }}</span>
                    </div>
                    @if (inv.status === 'pending') {
                      <ion-button fill="clear" size="small" (click)="copy(joinLink(inv.code))" [attr.aria-label]="'invites.copyFor' | translate: { email: inv.email }">
                        <ion-icon slot="icon-only" name="link-outline" aria-hidden="true" />
                      </ion-button>
                      <ion-button fill="clear" size="small" color="danger" (click)="revokeInvite(inv)" [attr.aria-label]="'invites.revokeFor' | translate: { email: inv.email }">
                        <ion-icon slot="icon-only" name="close" aria-hidden="true" />
                      </ion-button>
                    }
                  </div>
                }
              </div>
            </section>
          }

          @if (pending().length) {
            <ion-list inset="true" class="requests">
              <ion-list-header><ion-label>{{ 'challengeDetail.requests' | translate }} ({{ pending().length }})</ion-label></ion-list-header>
              @for (m of pending(); track m.memberId) {
                <ion-item>
                  <ion-avatar slot="start" class="avatar">
                    @if (m.avatarUrl) { <img [src]="m.avatarUrl" alt="" referrerpolicy="no-referrer" /> } @else { <span>{{ initials(m.displayName) }}</span> }
                  </ion-avatar>
                  <ion-label>{{ m.displayName }}</ion-label>
                  <ion-button slot="end" size="small" (click)="approve(m)" [disabled]="busy()">{{ 'challengeDetail.approve' | translate }}</ion-button>
                  <ion-button slot="end" size="small" fill="clear" color="danger" (click)="reject(m)" [disabled]="busy()"
                    [attr.aria-label]="'challengeDetail.reject' | translate">
                    <ion-icon aria-hidden="true" slot="icon-only" name="close" />
                  </ion-button>
                </ion-item>
              }
            </ion-list>
          }

          @if (c.description) {
            <section class="card"><h2>{{ 'challengeDetail.about' | translate }}</h2><p class="text">{{ c.description }}</p></section>
          }
          @if (c.rules) {
            <section class="card"><h2>{{ 'challengeDetail.rules' | translate }}</h2><p class="text">{{ c.rules }}</p></section>
          }

          <ion-list inset="true">
            <ion-list-header><ion-label>{{ 'challengeDetail.howItWorks' | translate }}</ion-label></ion-list-header>
            <ion-item><ion-icon slot="start" name="trophy-outline" aria-hidden="true" /><ion-label>{{ 'challengeDetail.winBy' | translate }}</ion-label><ion-note slot="end">{{ 'challenges.criterion.' + c.rankingCriterion | translate }}</ion-note></ion-item>
            <ion-item><ion-icon slot="start" name="scale-outline" aria-hidden="true" /><ion-label>{{ 'challengeDetail.logEvery' | translate }}</ion-label>
              <ion-note slot="end">
                @if (c.logFrequency === 'weekly') { {{ 'challengeDetail.weighInOn' | translate: { day: ('challenges.weekdays.d' + c.weighInWeekday | translate) } }} }
                @else { {{ 'challenges.frequency.daily' | translate }} }
              </ion-note>
            </ion-item>
            <ion-item><ion-icon slot="start" name="enter-outline" aria-hidden="true" /><ion-label>{{ 'challengeDetail.entry' | translate }}</ion-label><ion-note slot="end">{{ (c.requiresApproval ? 'challengeDetail.entryApproval' : 'challengeDetail.entryAuto') | translate }}</ion-note></ion-item>
            <ion-item><ion-icon slot="start" name="shield-checkmark-outline" aria-hidden="true" /><ion-label>{{ 'challengeDetail.weightSharing' | translate }}</ion-label><ion-note slot="end">{{ (c.allowWeightSharing ? 'challengeDetail.weightSharingOn' : 'challengeDetail.weightSharingOff') | translate }}</ion-note></ion-item>
            <ion-item><ion-icon slot="start" name="globe-outline" aria-hidden="true" /><ion-label>{{ 'challengeDetail.timezone' | translate }}</ion-label><ion-note slot="end">{{ c.timezone.replaceAll('_', ' ') }}</ion-note></ion-item>
          </ion-list>

          <ion-list inset="true">
            <ion-list-header><ion-label>{{ 'challengeDetail.pointsTitle' | translate }}</ion-label></ion-list-header>
            @for (k of pointKeys; track k) {
              <ion-item><ion-label>{{ 'challengeForm.pointsKeys.' + k | translate }}</ion-label><ion-note slot="end" class="pts">+{{ c.pointsConfig[k] }}</ion-note></ion-item>
            }
          </ion-list>

          @if (myStatus() === 'active') {
            <ion-list inset="true">
              <ion-list-header><ion-label>{{ 'challengeDetail.members' | translate }} ({{ active().length }}/{{ c.maxParticipants }})</ion-label></ion-list-header>
              @for (m of active(); track m.memberId) {
                <ion-item [button]="canManage(m)" [detail]="false" (click)="canManage(m) && memberActions(m)">
                  <ion-avatar slot="start" class="avatar">
                    @if (m.avatarUrl) { <img [src]="m.avatarUrl" alt="" referrerpolicy="no-referrer" /> } @else { <span>{{ initials(m.displayName) }}</span> }
                  </ion-avatar>
                  <ion-label>
                    {{ m.displayName }} @if (m.isMe) { <span class="you">({{ 'challengeDetail.you' | translate }})</span> }
                    @if (m.role === 'admin') { <p>{{ 'challenges.role.admin' | translate }}</p> }
                  </ion-label>
                  <ion-note slot="end">{{ 'challengeDetail.pts' | translate: { points: m.totalPoints } }}</ion-note>
                  @if (canManage(m)) { <ion-icon slot="end" name="ellipsis-vertical" aria-hidden="true" /> }
                </ion-item>
              }
            </ion-list>
          }

          @if (canEdit() && myStatus()) {
            <div class="danger">
              @if (myStatus() === 'pending' || !isOnlyAdmin()) {
                <ion-button expand="block" fill="outline" color="danger" (click)="leave()" [disabled]="busy()">
                  <ion-icon aria-hidden="true" slot="start" name="exit-outline" />{{ 'challengeDetail.leave' | translate }}
                </ion-button>
              }
              @if (isAdmin()) {
                <ion-button expand="block" fill="clear" color="danger" (click)="cancelChallenge()" [disabled]="busy()">
                  {{ 'challengeDetail.cancel' | translate }}
                </ion-button>
              }
            </div>
          }
          @if (busy()) { <div class="center"><ion-spinner name="crescent" /></div> }
        </div>
      }
    </ion-content>
  `,
  styles: `
    .hero { height: 200px; background: linear-gradient(135deg, var(--ion-color-primary), var(--ion-color-primary-shade)); background-size: cover; background-position: center; }
    .shade { height: 100%; display: flex; flex-direction: column; justify-content: flex-end; padding: 16px 20px;
      background: linear-gradient(to top, rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0.05)); color: #fff; }
    .shade ion-badge { align-self: flex-start; margin-bottom: 8px; }
    .shade h1 { margin: 0; font-size: 1.6rem; font-weight: 800; letter-spacing: -0.02em; }
    .shade p { margin: 4px 0 0; opacity: 0.9; font-size: 0.9rem; }
    .card { margin-bottom: 14px; }
    .card h2 { margin: 0 0 8px; font-size: 1.05rem; font-weight: 700; }
    .countdown { display: flex; flex-direction: column; gap: 6px; }
    .countdown strong { font-size: 1.2rem; color: var(--ion-color-primary); }
    .countdown ion-progress-bar { height: 8px; border-radius: 4px; }
    .notice { display: flex; gap: 8px; align-items: center; padding: 12px; border-radius: 12px; background: rgba(var(--ion-color-warning-rgb), 0.15); }
    .invite { text-align: center; }
    .code { all: unset; cursor: pointer; display: inline-flex; gap: 6px; align-items: center; font-size: 2rem; font-weight: 800;
      letter-spacing: 0.12em; padding: 10px 18px; margin: 6px 0 12px; border-radius: 14px; border: 2px dashed var(--ion-color-primary);
      color: var(--ion-color-primary); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .code span { opacity: 0.5; }
    .code ion-icon { font-size: 1.1rem; }
    .invite-actions { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
    .email-invites { margin-top: 12px; border-top: 1px solid var(--ion-color-step-150, #e5e7eb); padding-top: 12px; }
    .email-invites .small { font-size: 0.8rem; margin: 6px 0 8px; }
    .invite-row { display: flex; align-items: center; gap: 4px; padding: 4px 0; }
    .invite-row .who { flex: 1; display: flex; flex-direction: column; min-width: 0; text-align: left; }
    .invite-row .who strong { font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .status { font-size: 0.78rem; color: var(--ion-color-medium-shade); }
    .status.accepted { color: var(--ion-color-primary); font-weight: 600; }
    .text { white-space: pre-line; line-height: 1.5; margin: 0; }
    ion-list[inset] { margin: 0 0 14px; }
    .avatar { width: 36px; height: 36px; background: rgba(var(--ion-color-primary-rgb), 0.15); display: grid; place-items: center; }
    .avatar span { font-weight: 700; color: var(--ion-color-primary); font-size: 0.85rem; }
    .you { color: var(--ion-color-medium); font-size: 0.85rem; }
    .pts { font-weight: 700; color: var(--ion-color-primary); }
    .danger { margin: 24px 0 32px; }
    .my-links { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 14px; }
    .my-links ion-button { margin: 0; }
    .my-links .full { grid-column: 1 / -1; }
    .center { display: grid; place-items: center; padding: 12px; }
  `,
})
export class ChallengeDetailPage implements ViewWillEnter {
  readonly id = input.required<string>();

  private readonly repo = inject(ChallengeRepository);
  private readonly store = inject(ChallengesStore);
  private readonly progress = inject(ProgressRepository);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertController);
  private readonly sheets = inject(ActionSheetController);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected readonly pointKeys = POINT_KEYS;
  protected readonly challenge = signal<ChallengeDetail | null>(null);
  protected readonly members = signal<ChallengeMemberView[]>([]);
  protected readonly summary = signal<ChallengeSummary | null>(null);
  protected readonly inviteCode = signal<string | null>(null);
  protected readonly emailInvites = signal<EmailInvitation[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);

  protected readonly myStatus = computed(() => this.summary()?.myStatus ?? null);
  protected readonly isAdmin = computed(() => this.summary()?.myRole === 'admin' && this.myStatus() === 'active');
  protected readonly canEdit = computed(() => {
    const s = this.challenge()?.status;
    return s === 'pending' || s === 'active';
  });
  protected readonly active = computed(() => this.members().filter((m) => m.status === 'active'));
  protected readonly pending = computed(() => (this.isAdmin() ? this.members().filter((m) => m.status === 'pending') : []));
  protected readonly isOnlyAdmin = computed(
    () => this.isAdmin() && this.active().filter((m) => m.role === 'admin').length <= 1,
  );
  protected readonly label = computed(() => {
    const c = this.challenge();
    return c ? timelineLabel(c) : { key: '' };
  });
  protected readonly statusColor = computed(() => statusColor(this.challenge()?.status ?? 'pending'));
  protected readonly timeline = computed(() => {
    const c = this.challenge()!;
    return challengeTimeline(c, toLocalDay(new Date(), c.timezone));
  });
  protected readonly dayNumber = computed(() =>
    Math.min(this.timeline().totalDays, Math.round((this.timeline().elapsedPercent / 100) * this.timeline().totalDays) + 1),
  );
  protected readonly inviteLink = computed(() => `${appRootUrl()}#/join/${this.inviteCode() ?? ''}`);

  ionViewWillEnter(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorKey.set(null);
    try {
      await this.store.load();
      const id = this.id();
      const [challenge, mine] = await Promise.all([this.repo.get(id), this.findMine(id)]);
      this.challenge.set(challenge);
      this.summary.set(mine);
      if (!challenge || !mine) return;
      if (mine.myStatus === 'active') {
        const isAdmin = mine.myRole === 'admin';
        const [members, code] = await Promise.all([
          this.repo.listMembers(id),
          isAdmin ? this.repo.getInviteCode(id) : Promise.resolve(null),
        ]);
        this.members.set(members);
        this.inviteCode.set(code);
        if (isAdmin) void this.loadEmailInvites();
      } else {
        this.members.set([]);
        this.inviteCode.set(null);
      }
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  private async findMine(id: string): Promise<ChallengeSummary | null> {
    const found = this.store.items()?.find((c) => c.id === id);
    if (found) return found;
    await this.store.refresh();
    return this.store.items()?.find((c) => c.id === id) ?? null;
  }

  async onRefresh(event: CustomEvent): Promise<void> {
    await this.store.refresh();
    await this.load();
    (event.target as HTMLIonRefresherElement).complete();
  }

  protected initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
  }

  protected canManage(m: ChallengeMemberView): boolean {
    return this.isAdmin() && this.canEdit() && !m.isMe && m.userId !== this.challenge()?.ownerId;
  }

  private async toast(key: string, color = 'success'): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2000, position: 'top', color });
    await t.present();
  }

  private async run(action: () => Promise<unknown>, okKey: string | null, reload = true): Promise<void> {
    this.busy.set(true);
    try {
      await action();
      if (okKey) await this.toast(okKey);
      if (reload) {
        await this.store.refresh();
        await this.load();
      }
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  private async confirm(message: string, confirmText: string): Promise<boolean> {
    const alert = await this.alerts.create({
      message,
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: confirmText, role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      await this.toast('challengeDetail.copied');
    } catch {
      await this.toast('errors.generic', 'danger');
    }
  }

  protected async share(): Promise<void> {
    const c = this.challenge();
    const code = this.inviteCode();
    if (!c || !code) return;
    const data = {
      title: this.i18n.instant('challengeDetail.shareTitle'),
      text: this.i18n.instant('challengeDetail.shareText', { name: c.name, code }),
      url: this.inviteLink(),
    };
    if (navigator.share) {
      try {
        await navigator.share(data);
      } catch {
        // El usuario canceló el menú de compartir.
      }
    } else {
      await this.copy(`${data.text}\n${data.url}`);
    }
  }

  protected joinLink(code: string): string {
    return `${appRootUrl()}#/join/${code}`;
  }

  private async loadEmailInvites(): Promise<void> {
    try {
      this.emailInvites.set(await this.repo.listEmailInvitations(this.id()));
    } catch {
      this.emailInvites.set([]);
    }
  }

  /** Crea la invitación y abre la app de correo con el mensaje listo; la persona lo envía desde su cuenta. */
  protected async inviteByEmail(): Promise<void> {
    const c = this.challenge();
    if (!c) return;
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.instant(k, p);
    const alert = await this.alerts.create({
      header: t('invites.byEmail'),
      message: t('invites.alertHelp'),
      inputs: [{ name: 'email', type: 'email', placeholder: t('invites.emailPlaceholder'), attributes: { 'aria-label': t('invites.email'), autocomplete: 'email' } }],
      buttons: [{ text: t('common.cancel'), role: 'cancel' }, { text: t('invites.create'), role: 'confirm' }],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{ values: { email?: string } }>();
    const email = (data?.values.email ?? '').trim();
    if (role !== 'confirm' || !email) return;
    try {
      const code = await this.repo.createEmailInvitation(this.id(), email);
      await this.loadEmailInvites();
      const subject = t('invites.mailSubject', { name: c.name });
      const body = t('invites.mailBody', { name: c.name, link: this.joinLink(code), code });
      const a = document.createElement('a');
      a.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      a.click();
      await this.toast('invites.created');
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    }
  }

  protected async revokeInvite(inv: EmailInvitation): Promise<void> {
    if (!(await this.confirm(this.i18n.instant('invites.revokeConfirm', { email: inv.email }), this.i18n.instant('invites.revoke')))) return;
    try {
      await this.repo.revokeInvitation(inv.id);
      await this.loadEmailInvites();
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    }
  }

  protected async regenerate(): Promise<void> {
    if (!(await this.confirm(this.i18n.instant('challengeDetail.regenerateConfirm'), this.i18n.instant('challengeDetail.regenerate')))) return;
    await this.run(async () => this.inviteCode.set(await this.repo.regenerateInviteCode(this.id())), 'challengeDetail.regenerated', false);
  }

  protected approve(m: ChallengeMemberView): Promise<void> {
    return this.run(() => this.repo.approveMember(m.memberId), 'challengeDetail.approved');
  }

  protected async reject(m: ChallengeMemberView): Promise<void> {
    if (!(await this.confirm(this.i18n.instant('challengeDetail.rejectConfirm', { name: m.displayName }), this.i18n.instant('challengeDetail.reject')))) return;
    await this.run(() => this.repo.removeMember(m.memberId), null);
  }

  protected async memberActions(m: ChallengeMemberView): Promise<void> {
    const sheet = await this.sheets.create({
      header: this.i18n.instant('challengeDetail.memberActions', { name: m.displayName }),
      buttons: [
        m.role === 'admin'
          ? { text: this.i18n.instant('challengeDetail.makeParticipant'), role: 'make-participant' }
          : { text: this.i18n.instant('challengeDetail.makeAdmin'), role: 'make-admin' },
        ...(this.challenge()?.status === 'active' ? [{ text: this.i18n.instant('challengeDetail.unlockGoal'), role: 'unlock' }] : []),
        { text: this.i18n.instant('challengeDetail.remove'), role: 'destructive' },
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
      ],
    });
    await sheet.present();
    // Esperamos a que el menú se cierre antes de abrir otro diálogo (evita que la página quede con aria-hidden).
    const { role } = await sheet.onDidDismiss();
    switch (role) {
      case 'make-participant':
        return this.run(() => this.repo.setMemberRole(m.memberId, 'participant'), 'challengeDetail.roleChanged');
      case 'make-admin':
        return this.run(() => this.repo.setMemberRole(m.memberId, 'admin'), 'challengeDetail.roleChanged');
      case 'unlock':
        return this.unlockGoal(m);
      case 'destructive':
        return this.removeMember(m);
    }
  }

  private async unlockGoal(m: ChallengeMemberView): Promise<void> {
    if (!(await this.confirm(this.i18n.instant('challengeDetail.unlockConfirm', { name: m.displayName }), this.i18n.instant('challengeDetail.unlockGoal')))) return;
    await this.run(() => this.progress.unlockGoal(m.memberId), 'challengeDetail.goalUnlocked', false);
  }

  private async removeMember(m: ChallengeMemberView): Promise<void> {
    if (!(await this.confirm(this.i18n.instant('challengeDetail.removeConfirm', { name: m.displayName }), this.i18n.instant('challengeDetail.remove')))) return;
    await this.run(() => this.repo.removeMember(m.memberId), 'challengeDetail.removed');
  }

  protected async leave(): Promise<void> {
    if (!(await this.confirm(this.i18n.instant('challengeDetail.leaveConfirm'), this.i18n.instant('challengeDetail.leave')))) return;
    this.busy.set(true);
    try {
      await this.repo.leave(this.id());
      await this.store.refresh();
      await this.toast('challengeDetail.left');
      await this.router.navigateByUrl('/tabs/challenges', { replaceUrl: true });
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  protected async cancelChallenge(): Promise<void> {
    if (!(await this.confirm(this.i18n.instant('challengeDetail.cancelConfirm'), this.i18n.instant('challengeDetail.cancel')))) return;
    await this.run(() => this.repo.cancel(this.id()), 'challengeDetail.cancelled');
  }
}
