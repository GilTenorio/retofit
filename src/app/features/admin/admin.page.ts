import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActionSheetController } from '@ionic/angular/action-sheet-controller';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToggle } from '@ionic/angular/ion-toggle';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import {
  AdminAction, AdminChallenge, AdminStats, AdminUser, AppSettings, ChallengeStatus,
} from '../../domain/entities';
import { AdminRepository } from '../../data/repositories/admin.repository';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { AppSettingsService } from '../../core/settings/app-settings.service';

type Section = 'summary' | 'users' | 'challenges' | 'settings';

/**
 * Panel de superadministrador: resumen con conteos, usuarios, retos y configuración general.
 * No muestra datos de salud: ni pesos, ni medidas, ni fotos, ni hábitos.
 */
@Component({
  selector: 'rf-admin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonSegment, IonSegmentButton,
    IonLabel, IonSearchbar, IonButton, IonIcon, IonBadge, IonSpinner, IonRefresher, IonRefresherContent, IonSelect,
    IonSelectOption, IonTextarea, IonToggle,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/profile" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'admin.title' | translate }}</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-segment [value]="section()" (ionChange)="go($any($event.detail.value))">
          <ion-segment-button value="summary"><ion-label>{{ 'admin.summary' | translate }}</ion-label></ion-segment-button>
          <ion-segment-button value="users" data-testid="admin-users-tab"><ion-label>{{ 'admin.users' | translate }}</ion-label></ion-segment-button>
          <ion-segment-button value="challenges" data-testid="admin-challenges-tab"><ion-label>{{ 'admin.challenges' | translate }}</ion-label></ion-segment-button>
          <ion-segment-button value="settings" data-testid="admin-settings-tab"><ion-label>{{ 'admin.settings' | translate }}</ion-label></ion-segment-button>
        </ion-segment>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="reload($event)"><ion-refresher-content /></ion-refresher>
      <div class="page-container ion-padding">
        <p class="private" role="note"><ion-icon name="shield-checkmark-outline" aria-hidden="true" /> {{ 'admin.privacy' | translate }}</p>
        @if (errorKey()) { <p class="form-error" role="alert">{{ errorKey()! | translate }}</p> }

        @switch (section()) {
          @case ('summary') {
            @if (stats(); as s) {
              <div class="tiles" data-testid="admin-stats">
                <div class="tile"><strong>{{ s.users }}</strong><span>{{ 'admin.stats.users' | translate }}</span></div>
                <div class="tile"><strong>{{ s.activeUsers7d }}</strong><span>{{ 'admin.stats.active7d' | translate }}</span></div>
                <div class="tile"><strong>{{ s.newUsers7d }}</strong><span>{{ 'admin.stats.new7d' | translate }}</span></div>
                <div class="tile"><strong>{{ s.newUsers30d }}</strong><span>{{ 'admin.stats.new30d' | translate }}</span></div>
                <div class="tile"><strong>{{ s.challenges.active }}</strong><span>{{ 'admin.stats.activeChallenges' | translate }}</span></div>
                <div class="tile"><strong>{{ s.challenges.pending }}</strong><span>{{ 'admin.stats.pendingChallenges' | translate }}</span></div>
                <div class="tile"><strong>{{ s.challenges.finished }}</strong><span>{{ 'admin.stats.finishedChallenges' | translate }}</span></div>
                <div class="tile"><strong>{{ s.activeMembers }}</strong><span>{{ 'admin.stats.members' | translate }}</span></div>
                <div class="tile"><strong>{{ s.logs7d }}</strong><span>{{ 'admin.stats.logs7d' | translate }}</span></div>
                <div class="tile"><strong>{{ s.suspendedUsers }}</strong><span>{{ 'admin.stats.suspended' | translate }}</span></div>
              </div>
            } @else if (loading()) {
              <div class="center"><ion-spinner name="crescent" /></div>
            }
            <h2>{{ 'admin.recent' | translate }}</h2>
            @if (actions().length) {
              <ul class="rows">
                @for (a of actions(); track a.id) {
                  <li class="row">
                    <div>
                      <strong>{{ actionText(a) }}</strong>
                      <span class="muted">{{ a.actorName ?? '—' }} · {{ when(a.createdAt) }}</span>
                      @if (a.reason) { <span class="muted">{{ a.reason }}</span> }
                    </div>
                  </li>
                }
              </ul>
            } @else if (!loading()) {
              <p class="muted">{{ 'admin.noActions' | translate }}</p>
            }
          }

          @case ('users') {
            <ion-searchbar [debounce]="350" [value]="userSearch()" (ionInput)="searchUsers($any($event.target).value ?? '')"
              [placeholder]="'admin.searchUsers' | translate" />
            <p class="muted count">{{ 'admin.results' | translate: { count: users().total } }}</p>
            <ul class="rows" data-testid="admin-user-list">
              @for (u of users().items; track u.id) {
                <li class="row">
                  <div>
                    <strong>{{ u.displayName }}
                      @if (u.isSuperadmin) { <ion-badge color="primary">{{ 'admin.superadmin' | translate }}</ion-badge> }
                      @if (u.suspendedAt) { <ion-badge color="danger">{{ 'admin.suspended' | translate }}</ion-badge> }
                    </strong>
                    <span class="muted">{{ u.email }}</span>
                    <span class="muted">{{ 'admin.userMeta' | translate: { count: u.challenges, created: day(u.createdAt), last: u.lastSignInAt ? when(u.lastSignInAt) : ('admin.never' | translate) } }}</span>
                    @if (u.suspendedReason) { <span class="muted">{{ u.suspendedReason }}</span> }
                  </div>
                  @if (u.id !== myId()) {
                    <ion-button fill="clear" (click)="userActions(u)" [attr.aria-label]="'admin.actionsFor' | translate: { name: u.displayName }"
                      data-testid="admin-user-actions">
                      <ion-icon slot="icon-only" name="ellipsis-horizontal" aria-hidden="true" />
                    </ion-button>
                  }
                </li>
              }
            </ul>
            @if (users().items.length < users().total) {
              <ion-button expand="block" fill="outline" (click)="moreUsers()" [disabled]="loading()">{{ 'admin.loadMore' | translate }}</ion-button>
            }
          }

          @case ('challenges') {
            <ion-searchbar [debounce]="350" [value]="challengeSearch()" (ionInput)="searchChallenges($any($event.target).value ?? '')"
              [placeholder]="'admin.searchChallenges' | translate" />
            <ion-select fill="outline" [label]="'admin.status' | translate" labelPlacement="floating" interface="popover"
              [value]="statusFilter() ?? 'all'" (ionChange)="filterStatus($event.detail.value)">
              <ion-select-option value="all">{{ 'admin.allStatuses' | translate }}</ion-select-option>
              @for (st of statuses; track st) {
                <ion-select-option [value]="st">{{ 'admin.statusName.' + st | translate }}</ion-select-option>
              }
            </ion-select>
            <p class="muted count">{{ 'admin.results' | translate: { count: challenges().total } }}</p>
            <ul class="rows" data-testid="admin-challenge-list">
              @for (c of challenges().items; track c.id) {
                <li class="row">
                  <div>
                    <strong>{{ c.name }} <ion-badge [color]="statusColor(c.status)">{{ 'admin.statusName.' + c.status | translate }}</ion-badge></strong>
                    <span class="muted">{{ day(c.startDate) }} – {{ day(c.endDate) }} · {{ 'admin.members' | translate: { count: c.members } }}</span>
                    <span class="muted">{{ 'admin.owner' | translate: { name: c.ownerName ?? '—' } }}</span>
                  </div>
                  @if (c.status === 'pending' || c.status === 'active') {
                    <ion-button fill="clear" color="danger" (click)="cancelChallenge(c)" data-testid="admin-cancel-challenge"
                      [attr.aria-label]="'admin.cancelFor' | translate: { name: c.name }">
                      <ion-icon slot="icon-only" name="close-circle-outline" aria-hidden="true" />
                    </ion-button>
                  }
                </li>
              }
            </ul>
            @if (challenges().items.length < challenges().total) {
              <ion-button expand="block" fill="outline" (click)="moreChallenges()" [disabled]="loading()">{{ 'admin.loadMore' | translate }}</ion-button>
            }
          }

          @case ('settings') {
            @if (draft(); as d) {
              <section class="card form">
                <h2>{{ 'admin.announcement' | translate }}</h2>
                <p class="muted">{{ 'admin.announcementHelp' | translate }}</p>
                <ion-textarea fill="outline" labelPlacement="floating" [autoGrow]="true" [maxlength]="500" [counter]="true"
                  [label]="'admin.announcementEs' | translate" [value]="d.announcementEs" data-testid="admin-announcement-es"
                  (ionInput)="patch({ announcementEs: $any($event.target).value ?? '' })" />
                <ion-textarea fill="outline" labelPlacement="floating" [autoGrow]="true" [maxlength]="500" [counter]="true"
                  [label]="'admin.announcementEn' | translate" [value]="d.announcementEn"
                  (ionInput)="patch({ announcementEn: $any($event.target).value ?? '' })" />
                <ion-select fill="outline" [label]="'admin.level' | translate" labelPlacement="floating" interface="popover"
                  [value]="d.announcementLevel" (ionChange)="patch({ announcementLevel: $event.detail.value })">
                  <ion-select-option value="info">{{ 'admin.levelInfo' | translate }}</ion-select-option>
                  <ion-select-option value="warning">{{ 'admin.levelWarning' | translate }}</ion-select-option>
                </ion-select>
                <ion-toggle [checked]="d.allowChallengeCreation" (ionChange)="patch({ allowChallengeCreation: $event.detail.checked })"
                  justify="space-between" data-testid="admin-allow-creation">
                  {{ 'admin.allowCreation' | translate }}
                </ion-toggle>
                <p class="muted">{{ 'admin.allowCreationHelp' | translate }}</p>
                <ion-button expand="block" (click)="saveSettings()" [disabled]="saving()" data-testid="admin-save-settings">
                  @if (saving()) { <ion-spinner name="crescent" /> } @else { {{ 'common.save' | translate }} }
                </ion-button>
              </section>
            }
          }
        }
      </div>
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 32px; }
    .private { display: flex; gap: 8px; align-items: flex-start; padding: 12px; border-radius: 12px; margin: 0 0 14px;
      background: rgba(var(--ion-color-primary-rgb), 0.1); line-height: 1.4; font-size: 0.9rem; }
    .private ion-icon { flex: none; margin-top: 2px; }
    h2 { font-size: 1.05rem; margin: 20px 0 10px; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
    .tile { padding: 14px; border-radius: 14px; background: var(--rf-card-bg, rgba(var(--ion-color-medium-rgb), 0.1));
      display: flex; flex-direction: column; gap: 2px; }
    .tile strong { font-size: 1.5rem; font-weight: 800; }
    .tile span { font-size: 0.82rem; }
    .rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 14px; border-radius: 14px;
      background: var(--rf-card-bg, rgba(var(--ion-color-medium-rgb), 0.1)); }
    .row > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .row strong { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .row .muted { font-size: 0.82rem; overflow-wrap: anywhere; }
    .count { font-size: 0.82rem; margin: 4px 4px 10px; }
    ion-select { margin: 4px 0 6px; }
    .form h2 { margin-top: 0; }
    .form ion-textarea, .form ion-select { margin-bottom: 12px; }
    .form ion-toggle { margin: 6px 0 2px; width: 100%; }
    .form > .muted { font-size: 0.85rem; }
  `,
})
export class AdminPage implements ViewWillEnter {
  private readonly repo = inject(AdminRepository);
  private readonly auth = inject(AuthService);
  private readonly appSettings = inject(AppSettingsService);
  private readonly alerts = inject(AlertController);
  private readonly sheets = inject(ActionSheetController);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected readonly statuses: ChallengeStatus[] = ['pending', 'active', 'finished', 'cancelled'];
  protected readonly section = signal<Section>('summary');
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly stats = signal<AdminStats | null>(null);
  protected readonly actions = signal<AdminAction[]>([]);
  protected readonly users = signal<{ items: AdminUser[]; total: number }>({ items: [], total: 0 });
  protected readonly challenges = signal<{ items: AdminChallenge[]; total: number }>({ items: [], total: 0 });
  protected readonly userSearch = signal('');
  protected readonly challengeSearch = signal('');
  protected readonly statusFilter = signal<ChallengeStatus | null>(null);
  protected readonly draft = signal<AppSettings | null>(null);
  protected readonly myId = computed(() => this.auth.user()?.id ?? null);
  private userPage = 0;
  private challengePage = 0;

  ionViewWillEnter(): void {
    void this.load();
  }

  protected go(s: Section): void {
    this.section.set(s);
    this.errorKey.set(null);
    void this.load();
  }

  protected async reload(event: Event): Promise<void> {
    await this.load();
    await (event.target as HTMLIonRefresherElement).complete();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      switch (this.section()) {
        case 'summary': {
          const [s, a] = await Promise.all([this.repo.stats(), this.repo.recentActions()]);
          this.stats.set(s);
          this.actions.set(a);
          break;
        }
        case 'users':
          this.userPage = 0;
          this.users.set(await this.repo.listUsers(this.userSearch(), 0));
          break;
        case 'challenges':
          this.challengePage = 0;
          this.challenges.set(await this.repo.listChallenges(this.challengeSearch(), this.statusFilter(), 0));
          break;
        case 'settings':
          this.draft.set(await this.repo.getSettings());
          break;
      }
      this.errorKey.set(null);
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected searchUsers(q: string): void {
    this.userSearch.set(q.trim());
    void this.load();
  }

  protected searchChallenges(q: string): void {
    this.challengeSearch.set(q.trim());
    void this.load();
  }

  protected filterStatus(v: string): void {
    this.statusFilter.set(v === 'all' ? null : (v as ChallengeStatus));
    void this.load();
  }

  protected async moreUsers(): Promise<void> {
    await this.guard(async () => {
      const next = await this.repo.listUsers(this.userSearch(), this.userPage + 1);
      this.userPage++;
      this.users.update((p) => ({ items: [...p.items, ...next.items], total: next.total }));
    });
  }

  protected async moreChallenges(): Promise<void> {
    await this.guard(async () => {
      const next = await this.repo.listChallenges(this.challengeSearch(), this.statusFilter(), this.challengePage + 1);
      this.challengePage++;
      this.challenges.update((p) => ({ items: [...p.items, ...next.items], total: next.total }));
    });
  }

  protected async userActions(u: AdminUser): Promise<void> {
    const t = (k: string) => this.i18n.instant(k);
    const buttons = [
      u.isSuperadmin
        ? { text: t('admin.revokeSuperadmin'), handler: () => void this.setSuperadmin(u, false) }
        : u.suspendedAt ? null : { text: t('admin.grantSuperadmin'), handler: () => void this.setSuperadmin(u, true) },
      u.suspendedAt
        ? { text: t('admin.unsuspend'), handler: () => void this.setSuspended(u, false) }
        : u.isSuperadmin ? null : { text: t('admin.suspend'), role: 'destructive', handler: () => void this.setSuspended(u, true) },
      { text: t('common.cancel'), role: 'cancel' },
    ].filter((b) => b !== null);
    const sheet = await this.sheets.create({ header: u.displayName, buttons });
    await sheet.present();
  }

  private async setSuperadmin(u: AdminUser, value: boolean): Promise<void> {
    const ok = await this.confirm(
      this.i18n.instant(value ? 'admin.grantConfirm' : 'admin.revokeConfirm', { name: u.displayName }),
      this.i18n.instant(value ? 'admin.grantSuperadmin' : 'admin.revokeSuperadmin'),
    );
    if (!ok) return;
    await this.guard(async () => {
      await this.repo.setSuperadmin(u.id, value);
      await this.load();
      await this.toast('admin.done');
    });
  }

  private async setSuspended(u: AdminUser, suspended: boolean): Promise<void> {
    let reason: string | null = null;
    if (suspended) {
      const r = await this.askReason(this.i18n.instant('admin.suspendConfirm', { name: u.displayName }), 'admin.suspend');
      if (r === undefined) return;
      reason = r;
    } else if (!(await this.confirm(this.i18n.instant('admin.unsuspendConfirm', { name: u.displayName }), this.i18n.instant('admin.unsuspend')))) {
      return;
    }
    await this.guard(async () => {
      await this.repo.setSuspended(u.id, suspended, reason);
      await this.load();
      await this.toast('admin.done');
    });
  }

  protected async cancelChallenge(c: AdminChallenge): Promise<void> {
    const reason = await this.askReason(this.i18n.instant('admin.cancelConfirm', { name: c.name }), 'admin.cancelChallenge');
    if (reason === undefined) return;
    await this.guard(async () => {
      await this.repo.cancelChallenge(c.id, reason);
      await this.load();
      await this.toast('admin.done');
    });
  }

  protected patch(p: Partial<AppSettings>): void {
    this.draft.update((d) => (d ? { ...d, ...p } : d));
  }

  protected async saveSettings(): Promise<void> {
    const d = this.draft();
    if (!d) return;
    this.saving.set(true);
    try {
      await this.repo.updateSettings(d);
      this.appSettings.set({ ...d, announcementEs: d.announcementEs.trim(), announcementEn: d.announcementEn.trim() });
      this.errorKey.set(null);
      await this.toast('common.saved');
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected actionText(a: AdminAction): string {
    const key = `admin.log.${a.action}`;
    const text = this.i18n.instant(key, { subject: a.subjectName ?? '—', challenge: a.challengeName ?? '—' });
    return text === key ? a.action : text;
  }

  protected statusColor(s: ChallengeStatus): string {
    return s === 'active' ? 'secondary' : s === 'pending' ? 'warning' : s === 'cancelled' ? 'danger' : 'medium';
  }

  protected day(iso: string): string {
    const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
    return new Intl.DateTimeFormat(this.i18n.locale(), { dateStyle: 'medium' }).format(d);
  }

  protected when(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  }

  private async guard(fn: () => Promise<void>): Promise<void> {
    this.loading.set(true);
    try {
      await fn();
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.loading.set(false);
    }
  }

  private async confirm(message: string, okText: string): Promise<boolean> {
    const alert = await this.alerts.create({
      message,
      buttons: [{ text: this.i18n.instant('common.cancel'), role: 'cancel' }, { text: okText, role: 'confirm' }],
    });
    await alert.present();
    return (await alert.onDidDismiss()).role === 'confirm';
  }

  /** Pide un motivo opcional. Devuelve undefined si se cancela. */
  private async askReason(message: string, okKey: string): Promise<string | null | undefined> {
    const alert = await this.alerts.create({
      message,
      inputs: [{ name: 'reason', type: 'textarea', placeholder: this.i18n.instant('admin.reasonPlaceholder'), attributes: { maxlength: 300 } }],
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: this.i18n.instant(okKey), role: 'confirm', cssClass: 'alert-danger' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{ values: { reason?: string } }>();
    if (role !== 'confirm') return undefined;
    return data?.values?.reason?.trim() || null;
  }

  private async toast(key: string, color: 'success' | 'danger' = 'success'): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2200, position: 'top', color });
    await t.present();
  }
}

