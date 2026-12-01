import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActionSheetController } from '@ionic/angular/action-sheet-controller';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFab } from '@ionic/angular/ion-fab';
import { IonFabButton } from '@ionic/angular/ion-fab-button';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonNote } from '@ionic/angular/ion-note';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToggle } from '@ionic/angular/ion-toggle';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengeSummary, MyProgress, PointsTransaction, UserAchievement, WeightRecordView } from '../../domain/entities';
import { ScoringRepository } from '../../data/repositories/scoring.repository';
import { BadgeGridComponent } from '../scoring/badge-grid.component';
import { computeProgress, isPlausibleWeightKg, toKg, toLocalDay } from '../../domain/rules';
import { ChallengeRepository } from '../../data/repositories/challenge.repository';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring.component';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { ChallengesStore } from '../challenges/challenges.store';
import { WeightChartComponent, WeightPoint } from './weight-chart.component';
import { OfflineWeightsService } from './offline-weights.service';
import { ChartRange, displayWeight, filterByRange, parseDecimal, signed } from './weight-format';

const RANGES: ChartRange[] = ['d7', 'd30', 'd90', 'all'];

/** Mi progreso en un reto: avance, gráfica, historial (editable 48 h) y privacidad. */
@Component({
  selector: 'rf-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, LocalDayPipe, EmptyStateComponent, ProgressRingComponent, WeightChartComponent, BadgeGridComponent,
    IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonButton, IonIcon, IonList, IonListHeader, IonItem,
    IonLabel, IonNote, IonToggle, IonSegment, IonSegmentButton, IonRefresher, IonRefresherContent, IonSkeletonText, IonFab, IonFabButton,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/challenges/' + id()" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'progress.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)"><ion-refresher-content /></ion-refresher>

      @if ((!progress() || !summary()) && (loading() || store.loading())) {
        <div class="page-container">
          <ion-skeleton-text [animated]="true" style="height: 180px; border-radius: 16px" />
          <ion-skeleton-text [animated]="true" style="height: 240px; border-radius: 16px; margin-top: 14px" />
        </div>
      } @else if (!progress() || !summary()) {
        <rf-empty-state icon="flag-outline" [title]="(errorKey() ?? 'challengeDetail.notFound') | translate" message="">
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        @let p = progress()!;
        @let c = summary()!;
        <div class="page-container">
          <p class="challenge-name"><a [routerLink]="['/challenges', id()]">{{ c.name }}</a></p>
          @if (fromCache()) {
            <p class="notice" role="status"><ion-icon name="cloud-offline-outline" aria-hidden="true" /> {{ 'challenges.offlineCached' | translate }}</p>
          }
          @if (c.status === 'pending') {
            <p class="notice info" role="status"><ion-icon name="calendar-outline" aria-hidden="true" />
              {{ 'progress.notStarted' | translate: { date: (c.startDate | localDay: i18n.locale() : 'long') } }}</p>
          }

          @if (!p.goal) {
            <section class="card goal-missing">
              <p>{{ 'goal.missing' | translate }}</p>
              @if (canChange()) {
                <ion-button [routerLink]="['/challenges', id(), 'goal']" data-testid="set-goal">
                  <ion-icon aria-hidden="true" slot="start" name="flag-outline" />{{ 'goal.set' | translate }}
                </ion-button>
              }
            </section>
          } @else {
            @let s = snapshot()!;
            <section class="card overview">
              <rf-progress-ring [value]="s.goalProgressPercent" [size]="132" [caption]="'progress.ofGoal' | translate"
                [label]="'progress.title' | translate" [tone]="s.goalProgressPercent >= 100 ? 'gold' : 'primary'" />
              <div class="stats">
                <div><span class="muted">{{ 'progress.current' | translate }}</span><strong data-testid="current-weight">{{ w(s.currentWeightKg) }} {{ unit() }}</strong></div>
                <div><span class="muted">{{ 'progress.change' | translate }}</span><strong>{{ sign(w(s.currentWeightKg) - w(p.goal.startWeightKg)) }} {{ unit() }}</strong></div>
                <div><span class="muted">{{ 'progress.remaining' | translate }}</span><strong>{{ w(s.remainingKg) }} {{ unit() }}</strong></div>
                <div><span class="muted">{{ 'progress.trend' | translate }}</span>
                  <strong>
                    @if (s.trendKgPerWeek !== null) { {{ 'progress.perWeek' | translate: { value: sign(w(s.trendKgPerWeek, 2)), unit: unit() } }} }
                    @else { <small class="muted">{{ 'progress.noTrend' | translate }}</small> }
                  </strong>
                </div>
              </div>
            </section>
            @if (s.goalProgressPercent >= 100) {
              <p class="reached" role="status"><ion-icon name="trophy" aria-hidden="true" /> {{ 'progress.goalReached' | translate }}</p>
            }
            <div class="goal-row">
              <span>{{ 'progress.start' | translate }} <strong>{{ w(p.goal.startWeightKg) }}</strong> → {{ 'progress.target' | translate }} <strong>{{ w(p.goal.targetWeightKg) }} {{ unit() }}</strong></span>
              <ion-button fill="clear" size="small" [routerLink]="['/challenges', id(), 'goal']">
                @if (p.goal.lockedAt) { <ion-icon aria-hidden="true" slot="start" name="lock-closed-outline" /> }
                {{ (p.goal.lockedAt ? 'challengeDetail.myGoal' : 'goal.edit') | translate }}
              </ion-button>
            </div>
          }

          <section class="card chart-card">
            <ion-segment [value]="range()" (ionChange)="range.set($any($event.detail.value))">
              @for (r of ranges; track r) {
                <ion-segment-button [value]="r"><ion-label>{{ 'progress.range.' + r | translate }}</ion-label></ion-segment-button>
              }
            </ion-segment>
            @if (chartPoints().length) {
              <rf-weight-chart [points]="chartPoints()" [goal]="goalInUnit()" [unit]="unit()" [locale]="i18n.locale()"
                [weightLabel]="'progress.weightLabel' | translate" [goalLabel]="'progress.goalLine' | translate"
                [ariaLabel]="'progress.title' | translate" />
            } @else {
              <p class="muted chart-empty">{{ 'progress.chartEmpty' | translate }}</p>
            }
          </section>

          <div class="quick-links">
            <ion-button fill="outline" size="small" [routerLink]="['/challenges', id(), 'habits']" data-testid="progress-habits">
              <ion-icon slot="start" name="checkmark-circle-outline" aria-hidden="true" />{{ 'habits.title' | translate }}
            </ion-button>
            <ion-button fill="outline" size="small" [routerLink]="['/challenges', id(), 'measurements']">
              <ion-icon slot="start" name="body-outline" aria-hidden="true" />{{ 'measurements.short' | translate }}
            </ion-button>
            <ion-button fill="outline" size="small" [routerLink]="['/challenges', id(), 'photos']" data-testid="progress-photos">
              <ion-icon slot="start" name="images-outline" aria-hidden="true" />{{ 'photos.title' | translate }}
            </ion-button>
          </div>

          @if (pendingHere().length) {
            <ion-list inset="true" data-testid="pending-weights">
              <ion-list-header><ion-label>{{ 'progress.pendingTitle' | translate }}</ion-label></ion-list-header>
              @for (pw of pendingHere(); track pw.clientId) {
                <ion-item>
                  <ion-icon slot="start" name="cloud-offline-outline" aria-hidden="true" />
                  <ion-label><h3>{{ w(pw.weightKg) }} {{ unit() }}</h3><p>{{ when(pw.recordedAt) }}</p></ion-label>
                </ion-item>
              }
              <ion-item lines="none"><ion-label class="muted wrap">{{ 'progress.pendingHelp' | translate }}</ion-label></ion-item>
            </ion-list>
          }

          <ion-list inset="true">
            <ion-list-header><ion-label>{{ 'progress.history' | translate }}</ion-label></ion-list-header>
            @for (r of history(); track r.id) {
              <ion-item [button]="canEditRecord(r)" [detail]="false" (click)="canEditRecord(r) && recordActions(r)" data-testid="record">
                <ion-label>
                  <h3>{{ w(r.weightKg) }} {{ unit() }}
                    @if (r.edited) { <span class="edited">· {{ 'progress.edited' | translate }}</span> }
                  </h3>
                  <p>{{ when(r.recordedAt) }}</p>
                  @if (r.note) { <p class="note">{{ r.note }}</p> }
                </ion-label>
                @if (canEditRecord(r)) { <ion-icon slot="end" name="ellipsis-vertical" aria-hidden="true" /> }
              </ion-item>
            } @empty {
              <ion-item><ion-label class="muted">{{ 'progress.noRecords' | translate }}</ion-label></ion-item>
            }
          </ion-list>
          @if (history().length) { <ion-note class="hint">{{ 'progress.editHint' | translate }}</ion-note> }

          <section class="card points" data-testid="points-card">
            <div class="points-head">
              <h2>{{ 'points.title' | translate }}</h2>
              <strong data-testid="points-total">{{ 'points.total' | translate: { points: pointsTotal() } }}</strong>
            </div>
            @for (t of points().slice(0, 8); track t.id) {
              <div class="tx">
                <span>{{ 'points.reasons.' + t.reason | translate }} <small class="muted">· {{ t.localDay | localDay: i18n.locale() : 'short' }}</small></span>
                <strong>{{ t.points > 0 ? '+' : '' }}{{ t.points }}</strong>
              </div>
            } @empty {
              <p class="muted">{{ 'points.empty' | translate }}</p>
            }
            <h3>{{ 'badges.title' | translate }}</h3>
            <rf-badge-grid [earned]="badges()" />
            <ion-button fill="clear" size="small" routerLink="/tabs/leaderboard" [queryParams]="{ challenge: id() }">
              <ion-icon aria-hidden="true" slot="start" name="podium-outline" />{{ 'leaderboard.title' | translate }}
            </ion-button>
          </section>

          <ion-list inset="true">
            <ion-list-header><ion-label>{{ 'progress.privacy' | translate }}</ion-label></ion-list-header>
            <ion-item>
              <ion-toggle [checked]="p.shareWeight" [disabled]="!allowSharing() || !canChange() || busy()" (ionChange)="setShare($event.detail.checked)">
                {{ 'progress.shareWeight' | translate }}
                <p class="sub">{{ (allowSharing() ? 'progress.shareWeightHelp' : 'progress.shareWeightDisabled') | translate }}</p>
              </ion-toggle>
            </ion-item>
            <ion-item>
              <ion-toggle [checked]="p.shareWeightWithAdmin" [disabled]="!canChange() || busy()" (ionChange)="setShareAdmin($event.detail.checked)">
                {{ 'progress.shareAdmin' | translate }}
                <p class="sub">{{ 'progress.shareAdminHelp' | translate }}</p>
              </ion-toggle>
            </ion-item>
          </ion-list>
          <div class="fab-space"></div>
        </div>

        @if (c.status === 'active') {
          <ion-fab slot="fixed" vertical="bottom" horizontal="end">
            <ion-fab-button [routerLink]="['/log']" [queryParams]="{ challenge: id() }" [attr.aria-label]="'progress.logWeight' | translate" data-testid="log-fab">
              <ion-icon aria-hidden="true" name="add" />
            </ion-fab-button>
          </ion-fab>
        }
      }
    </ion-content>
  `,
  styles: `
    .challenge-name { margin: 0 0 10px; font-weight: 700; }
    .challenge-name a { color: inherit; text-decoration: none; }
    .quick-links { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 0; }
    .quick-links ion-button { margin: 0; }
    .wrap { white-space: normal; }
    .notice { display: flex; gap: 8px; align-items: center; padding: 12px; border-radius: 12px; margin: 0 0 14px;
      background: rgba(var(--ion-color-warning-rgb), 0.15); }
    .notice.info { background: rgba(var(--ion-color-primary-rgb), 0.1); }
    .card { margin-bottom: 14px; }
    .goal-missing { text-align: center; }
    .goal-missing p { margin: 0 0 10px; }
    .overview { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; justify-content: center; }
    .stats { flex: 1; min-width: 180px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .stats div { display: flex; flex-direction: column; gap: 2px; }
    .stats span { font-size: 0.8rem; }
    .stats strong { font-size: 1.1rem; }
    .reached { display: flex; gap: 8px; align-items: center; justify-content: center; font-weight: 700; color: var(--rf-gold-text); margin: 0 0 12px; }
    .goal-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: -4px 4px 12px; font-size: 0.9rem; flex-wrap: wrap; }
    .chart-card ion-segment { margin-bottom: 12px; }
    .chart-empty { text-align: center; padding: 32px 8px; margin: 0; }
    ion-list[inset] { margin: 0 0 8px; }
    .edited { font-size: 0.8rem; font-weight: 400; color: var(--ion-color-medium); }
    .note { font-style: italic; }
    .hint { display: block; font-size: 0.8rem; margin: 0 20px 16px; }
    .sub { margin: 2px 0 0; font-size: 0.8rem; color: var(--ion-color-medium); white-space: normal; }
    .fab-space { height: 72px; }
    .points-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
    .points h2 { margin: 0; font-size: 1.05rem; font-weight: 700; }
    .points-head strong { color: var(--ion-color-primary); font-size: 1.1rem; }
    .points h3 { margin: 16px 0 10px; font-size: 0.95rem; font-weight: 700; }
    .tx { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid rgba(var(--ion-color-medium-rgb), 0.15); font-size: 0.9rem; }
    .tx strong { color: var(--ion-color-primary); }
  `,
})
export class ProgressPage implements ViewWillEnter {
  readonly id = input.required<string>();

  private readonly challenges = inject(ChallengeRepository);
  private readonly repo = inject(ProgressRepository);
  protected readonly store = inject(ChallengesStore);
  private readonly auth = inject(AuthService);
  private readonly alerts = inject(AlertController);
  private readonly sheets = inject(ActionSheetController);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);
  private readonly offline = inject(OfflineWeightsService);
  protected readonly pendingHere = computed(() => this.offline.pending().filter((p) => p.challengeId === this.id()));

  protected readonly ranges = RANGES;
  protected readonly range = signal<ChartRange>('d30');
  protected readonly progress = signal<MyProgress | null>(null);
  protected readonly allowSharing = signal(false);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly fromCache = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly points = signal<PointsTransaction[]>([]);
  protected readonly badges = signal<UserAchievement[]>([]);
  private readonly scoring = inject(ScoringRepository);

  protected readonly unit = computed(() => this.auth.profile()?.weightUnit ?? 'kg');
  protected readonly summary = computed<ChallengeSummary | null>(() => this.store.items()?.find((c) => c.id === this.id()) ?? null);
  protected readonly canChange = computed(() => {
    const s = this.summary()?.status;
    return !this.fromCache() && (s === 'pending' || s === 'active');
  });

  protected readonly snapshot = computed(() => {
    const p = this.progress();
    const c = this.summary();
    if (!p?.goal || !c) return null;
    return computeProgress({
      startWeightKg: p.goal.startWeightKg,
      targetWeightKg: p.goal.targetWeightKg,
      targetDate: p.goal.targetDate,
      today: toLocalDay(new Date(), c.timezone),
      records: p.records,
    });
  });

  protected readonly pointsTotal = computed(() => Math.max(0, this.points().reduce((sum, t) => sum + t.points, 0)));
  protected readonly history = computed(() => [...(this.progress()?.records ?? [])].reverse());
  protected readonly goalInUnit = computed(() => {
    const g = this.progress()?.goal;
    return g ? displayWeight(g.targetWeightKg, this.unit()) : null;
  });
  protected readonly chartPoints = computed<WeightPoint[]>(() =>
    filterByRange(this.progress()?.records ?? [], this.range()).map((r) => ({
      x: Date.parse(r.recordedAt),
      y: displayWeight(r.weightKg, this.unit()),
    })),
  );

  ionViewWillEnter(): void {
    void this.load();
  }

  constructor() {
    // Al enviarse registros hechos sin conexión, recargar para verlos con sus puntos.
    effect(() => {
      if (this.offline.synced() > 0) untracked(() => void this.load());
    });
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.errorKey.set(null);
    const id = this.id();
    if (!this.progress()) {
      const cached = await this.repo.cachedMine(id);
      if (cached) this.progress.set(cached);
    }
    try {
      await this.store.load();
      const [progress, challenge] = await Promise.all([this.repo.getMine(id), this.challenges.get(id)]);
      this.progress.set(progress);
      this.allowSharing.set(challenge?.allowWeightSharing ?? false);
      this.fromCache.set(false);
      void this.loadScoring(progress.memberId);
    } catch (e) {
      // Sin conexión mostramos lo último guardado en el dispositivo (solo lectura).
      if (this.progress()) this.fromCache.set(true);
      else this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadScoring(memberId: string): Promise<void> {
    const userId = this.auth.user()?.id;
    try {
      const [points, badges] = await Promise.all([
        this.scoring.listMyPoints(memberId, 200),
        userId ? this.scoring.listMyAchievements(userId) : Promise.resolve([]),
      ]);
      this.points.set(points);
      this.badges.set(badges.filter((b) => b.challengeId === this.id()));
    } catch {
      // Los puntos son complementarios: si fallan, la pantalla sigue útil.
    }
  }

  async onRefresh(event: CustomEvent): Promise<void> {
    await this.store.refresh();
    await this.load();
    (event.target as HTMLIonRefresherElement).complete();
  }

  protected w(kg: number, decimals = 1): number {
    return displayWeight(kg, this.unit(), decimals);
  }

  protected when(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  }

  protected sign(v: number): string {
    return signed(v, 2);
  }

  protected canEditRecord(r: WeightRecordView): boolean {
    return r.editable && this.canChange();
  }

  protected async recordActions(r: WeightRecordView): Promise<void> {
    const sheet = await this.sheets.create({
      header: `${this.w(r.weightKg)} ${this.unit()}`,
      buttons: [
        { text: this.i18n.instant('progress.editTitle'), role: 'edit' },
        { text: this.i18n.instant('progress.delete'), role: 'destructive' },
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
      ],
    });
    await sheet.present();
    // Abrimos el siguiente diálogo hasta que el menú termine de cerrarse (evita que la página quede con aria-hidden).
    const { role } = await sheet.onDidDismiss();
    if (role === 'edit') await this.editRecord(r);
    else if (role === 'destructive') await this.deleteRecord(r);
  }

  private async editRecord(r: WeightRecordView): Promise<void> {
    const alert = await this.alerts.create({
      header: this.i18n.instant('progress.editTitle'),
      inputs: [
        { name: 'weight', type: 'number', value: this.w(r.weightKg), attributes: { inputmode: 'decimal', step: '0.1' },
          label: this.i18n.instant('log.weight', { unit: this.unit() }), placeholder: this.i18n.instant('log.weight', { unit: this.unit() }) },
        { name: 'note', type: 'text', value: r.note ?? '', placeholder: this.i18n.instant('log.note'), attributes: { maxlength: 280 } },
      ],
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: this.i18n.instant('common.save'), role: 'confirm' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{ values: { weight: string; note: string } }>();
    if (role !== 'confirm' || !data) return;
    const kg = toKg(parseDecimal(data.values.weight), this.unit());
    if (!isPlausibleWeightKg(kg)) {
      await this.toast('log.invalidWeight', 'danger');
      return;
    }
    await this.run(() => this.repo.updateWeight(r.id, kg, data.values.note), 'progress.updated');
  }

  private async deleteRecord(r: WeightRecordView): Promise<void> {
    const alert = await this.alerts.create({
      message: this.i18n.instant('progress.deleteConfirm'),
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: this.i18n.instant('progress.delete'), role: 'confirm', cssClass: 'danger' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'confirm') return;
    await this.run(() => this.repo.deleteWeight(r.id), 'progress.deleted');
  }

  protected setShare(value: boolean): void {
    const p = this.progress();
    if (!p || p.shareWeight === value) return;
    void this.run(() => this.repo.setSharing(p.memberId, { shareWeight: value }), null);
  }

  protected setShareAdmin(value: boolean): void {
    const p = this.progress();
    if (!p || p.shareWeightWithAdmin === value) return;
    void this.run(() => this.repo.setSharing(p.memberId, { shareWeightWithAdmin: value }), null);
  }

  private async run(action: () => Promise<unknown>, okKey: string | null): Promise<void> {
    this.busy.set(true);
    try {
      await action();
      if (okKey) await this.toast(okKey, 'success');
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.busy.set(false);
      await this.load();
    }
  }

  private async toast(key: string, color: string): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2000, position: 'top', color });
    await t.present();
  }
}
