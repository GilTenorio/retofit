import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActionSheetController } from '@ionic/angular/action-sheet-controller';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonNote } from '@ionic/angular/ion-note';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Habit, LocalDay, MyHabitsDay } from '../../domain/entities';
import { ACTIVITY_LIMITS, GLASS_ML, glassesFromMl, shiftDay, suggestHabitIcon } from '../../domain/rules';
import { HabitRepository } from '../../data/repositories/habit.repository';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';

/** Mis hábitos del día, agua y actividad. El admin también administra los hábitos del reto aquí. */
@Component({
  selector: 'rf-habits',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, DecimalPipe, LocalDayPipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons,
    IonBackButton, IonContent, IonButton, IonIcon, IonSpinner, IonList, IonListHeader, IonItem, IonLabel, IonCheckbox, IonNote,
    IonSegment, IonSegmentButton, IonInput, IonRefresher, IonRefresherContent,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/challenges/' + id()" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'habits.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="reload($event)"><ion-refresher-content /></ion-refresher>
      @if (!data() && loading()) {
        <div class="center"><ion-spinner name="crescent" /></div>
      } @else if (!data()) {
        <rf-empty-state icon="checkmark-circle-outline" [title]="(errorKey() ?? 'challengeDetail.notFound') | translate" message="">
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        @let d = data()!;
        <div class="page-container ion-padding">
          <p class="challenge-name"><a [routerLink]="['/challenges', id()]">{{ d.challengeName }}</a></p>

          <section class="card stats" data-testid="habit-stats">
            <div class="stat streak">
              <ion-icon name="flame" aria-hidden="true" />
              <strong data-testid="current-streak">{{ d.stats.currentStreak }}</strong>
              <span>{{ (d.stats.currentStreak === 1 ? 'habits.currentStreakOne' : 'habits.currentStreak') | translate: { n: d.stats.currentStreak } }}</span>
            </div>
            <div class="stat"><strong>{{ d.stats.bestStreak }}</strong><span>{{ 'habits.bestStreak' | translate }}</span></div>
            <div class="stat"><strong data-testid="habits-done">{{ d.stats.habitsDone }}</strong><span>{{ 'habits.totalDone' | translate }}</span></div>
            @if (d.recent.length) {
              <div class="recent" role="img" [attr.aria-label]="'habits.recentLabel' | translate: { days: d.recent.length }">
                @for (r of d.recent; track r.day) {
                  <span class="dot" [class.on]="r.done > 0" [class.full]="d.challengeHabits > 0 && r.done >= d.challengeHabits"
                    [title]="r.day"></span>
                }
              </div>
            }
          </section>

          @if (d.status !== 'active') {
            <p class="notice" role="note"><ion-icon name="time-outline" aria-hidden="true" />
              {{ (d.status === 'pending' ? 'habits.notStarted' : 'habits.closed') | translate }}</p>
          } @else if (days().length > 1) {
            <ion-segment [value]="d.day" (ionChange)="pickDay($any($event.detail.value))" data-testid="habit-day">
              @for (day of days(); track day) {
                <ion-segment-button [value]="day"><ion-label>{{ dayLabel(day) | translate: { date: (day | localDay: i18n.locale()) } }}</ion-label></ion-segment-button>
              }
            </ion-segment>
          }

          <ion-list inset="true" class="habits">
            <ion-list-header>
              <ion-label>{{ 'habits.challengeHabits' | translate }}</ion-label>
              @if (d.pointsPerHabit > 0) { <ion-note class="pts">{{ 'habits.pointsEach' | translate: { points: d.pointsPerHabit } }}</ion-note> }
            </ion-list-header>
            @for (h of challengeHabits(); track h.id) {
              <ion-item [class.paused]="!h.isActive">
                <ion-icon slot="start" [name]="h.icon" aria-hidden="true" />
                @if (h.isActive) {
                  <ion-checkbox justify="space-between" [checked]="h.done" [disabled]="!canMark() || busyId() === h.id"
                    (ionChange)="toggle(h, $event.detail.checked)" [attr.data-testid]="'habit-' + h.name">
                    <span class="name">{{ h.name }}</span>
                    @if (h.description) { <span class="desc">{{ h.description }}</span> }
                  </ion-checkbox>
                } @else {
                  <ion-label><span class="name">{{ h.name }}</span><span class="desc">{{ 'habits.paused' | translate }}</span></ion-label>
                }
                @if (d.isAdmin) {
                  <ion-button slot="end" fill="clear" size="small" (click)="manage(h)" [attr.aria-label]="'habits.manage' | translate: { name: h.name }">
                    <ion-icon slot="icon-only" name="ellipsis-vertical" aria-hidden="true" />
                  </ion-button>
                }
              </ion-item>
            } @empty {
              <ion-item lines="none"><ion-label class="muted wrap">{{ (d.isAdmin ? 'habits.noneAdmin' : 'habits.none') | translate }}</ion-label></ion-item>
            }
            @if (d.isAdmin && d.status !== 'finished' && d.status !== 'cancelled') {
              <ion-item button detail="false" (click)="add(false)" data-testid="add-challenge-habit">
                <ion-icon slot="start" name="add-circle" color="primary" aria-hidden="true" />
                <ion-label color="primary">{{ 'habits.addChallenge' | translate }}</ion-label>
              </ion-item>
            }
          </ion-list>

          <ion-list inset="true" class="habits">
            <ion-list-header>
              <ion-label>{{ 'habits.personalHabits' | translate }}</ion-label>
              <ion-note class="pts">{{ 'habits.personalNote' | translate }}</ion-note>
            </ion-list-header>
            @for (h of personalHabits(); track h.id) {
              <ion-item>
                <ion-icon slot="start" [name]="h.icon" aria-hidden="true" />
                <ion-checkbox justify="space-between" [checked]="h.done" [disabled]="!canMark() || busyId() === h.id"
                  (ionChange)="toggle(h, $event.detail.checked)" [attr.data-testid]="'habit-' + h.name">
                  <span class="name">{{ h.name }}</span>
                </ion-checkbox>
                <ion-button slot="end" fill="clear" size="small" (click)="manage(h)" [attr.aria-label]="'habits.manage' | translate: { name: h.name }">
                  <ion-icon slot="icon-only" name="ellipsis-vertical" aria-hidden="true" />
                </ion-button>
              </ion-item>
            }
            @if (d.status !== 'finished' && d.status !== 'cancelled') {
              <ion-item button detail="false" (click)="add(true)" data-testid="add-personal-habit">
                <ion-icon slot="start" name="add-circle" color="primary" aria-hidden="true" />
                <ion-label color="primary">{{ 'habits.addPersonal' | translate }}</ion-label>
              </ion-item>
            }
          </ion-list>

          <section class="card activity" data-testid="activity">
            <h2>{{ 'habits.activity' | translate }}</h2>
            <p class="muted small">{{ 'habits.activityHelp' | translate }}</p>
            <div class="water">
              <ion-icon name="water-outline" aria-hidden="true" class="big" />
              <div class="water-text">
                <strong data-testid="water-glasses">{{ (glasses() === 1 ? 'habits.glassesOne' : 'habits.glasses') | translate: { n: glasses() } }}</strong>
                <span class="muted">{{ waterMl() | number }} ml</span>
              </div>
              <ion-button fill="outline" shape="round" size="small" (click)="addWater(-1)" [disabled]="waterMl() <= 0"
                [attr.aria-label]="'habits.lessWater' | translate"><ion-icon slot="icon-only" name="remove-outline" aria-hidden="true" /></ion-button>
              <ion-button shape="round" size="small" (click)="addWater(1)" [attr.aria-label]="'habits.moreWater' | translate"
                data-testid="water-plus"><ion-icon slot="icon-only" name="add-outline" aria-hidden="true" /></ion-button>
            </div>
            <div class="fields">
              <ion-input type="number" inputmode="numeric" fill="outline" labelPlacement="floating" [min]="0" [max]="limits.steps"
                [label]="'habits.steps' | translate" [value]="stepsText()" (ionInput)="stepsText.set($any($event.target).value ?? '')"
                data-testid="activity-steps" />
              <ion-input type="number" inputmode="numeric" fill="outline" labelPlacement="floating" [min]="0" [max]="limits.activeMinutes"
                [label]="'habits.activeMinutes' | translate" [value]="minutesText()" (ionInput)="minutesText.set($any($event.target).value ?? '')"
                data-testid="activity-minutes" />
            </div>
            @if (activityError()) { <p class="form-error" role="alert">{{ activityError()! | translate }}</p> }
            <ion-button expand="block" (click)="saveActivity()" [disabled]="savingActivity()" data-testid="activity-save">
              @if (savingActivity()) { <ion-spinner name="crescent" /> } @else { {{ 'habits.saveActivity' | translate }} }
            </ion-button>
          </section>

          <ion-button expand="block" fill="clear" [routerLink]="['/challenges', id(), 'measurements']" data-testid="go-measurements">
            <ion-icon slot="start" name="body-outline" aria-hidden="true" />{{ 'measurements.title' | translate }}
          </ion-button>
          <p class="disclaimer muted">{{ 'habits.disclaimer' | translate }}</p>
        </div>
      }
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 48px; }
    .challenge-name { margin: 0 0 10px; font-weight: 600; }
    .challenge-name a { color: var(--ion-color-primary); text-decoration: none; }
    .stats { display: grid; grid-template-columns: 1.3fr 1fr 1fr; gap: 8px; align-items: center; }
    .stat { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; }
    .stat strong { font-size: 1.6rem; line-height: 1; }
    .stat span { font-size: 0.78rem; color: var(--ion-color-medium-shade); }
    .stat.streak ion-icon { font-size: 1.6rem; color: #ea580c; }
    .recent { grid-column: 1 / -1; display: flex; gap: 4px; justify-content: center; margin-top: 8px; flex-wrap: wrap; }
    .dot { width: 14px; height: 14px; border-radius: 4px; background: var(--ion-color-step-150, #e5e7eb); }
    .dot.on { background: color-mix(in srgb, var(--ion-color-primary) 55%, transparent); }
    .dot.full { background: var(--ion-color-primary); }
    .notice { display: flex; gap: 8px; align-items: flex-start; padding: 12px; border-radius: 12px; margin: 12px 0;
      background: rgba(var(--ion-color-warning-rgb), 0.15); line-height: 1.4; }
    .notice ion-icon { flex: none; margin-top: 2px; }
    ion-segment { margin: 14px 0 4px; }
    .habits { margin: 14px 0; }
    .pts { margin-right: 16px; font-size: 0.8rem; }
    .name { display: block; font-weight: 600; white-space: normal; }
    .desc { display: block; font-size: 0.82rem; color: var(--ion-color-medium-shade); white-space: normal; }
    .paused { opacity: 0.6; }
    .wrap { white-space: normal; }
    .activity h2 { margin: 0 0 2px; font-size: 1.05rem; }
    .small { font-size: 0.82rem; margin: 0 0 10px; }
    .water { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
    .water .big { font-size: 2rem; color: #0284c7; }
    .water-text { flex: 1; display: flex; flex-direction: column; }
    .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
    .disclaimer { font-size: 0.8rem; text-align: center; margin: 12px 8px 24px; }
  `,
})
export class HabitsPage implements ViewWillEnter {
  readonly id = input.required<string>();

  private readonly repo = inject(HabitRepository);
  private readonly alerts = inject(AlertController);
  private readonly sheets = inject(ActionSheetController);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected readonly limits = ACTIVITY_LIMITS;
  protected readonly data = signal<MyHabitsDay | null>(null);
  protected readonly loading = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly busyId = signal<string | null>(null);
  protected readonly waterMl = signal(0);
  protected readonly stepsText = signal('');
  protected readonly minutesText = signal('');
  protected readonly savingActivity = signal(false);
  protected readonly activityError = signal<string | null>(null);
  private selectedDay: LocalDay | null = null;

  protected readonly challengeHabits = computed(() => this.data()?.habits.filter((h) => !h.personal) ?? []);
  protected readonly personalHabits = computed(() => this.data()?.habits.filter((h) => h.personal) ?? []);
  protected readonly canMark = computed(() => {
    const d = this.data();
    return !!d && d.status === 'active' && d.day >= d.minDay && d.day <= d.maxDay;
  });
  protected readonly glasses = computed(() => glassesFromMl(this.waterMl()));
  /** Días que se pueden marcar, del más reciente al más antiguo. */
  protected readonly days = computed(() => {
    const d = this.data();
    if (!d || d.minDay > d.maxDay) return [];
    const out: LocalDay[] = [];
    for (let day = d.maxDay; day >= d.minDay; day = shiftDay(day, -1)) out.push(day);
    return out;
  });

  ionViewWillEnter(): void {
    void this.load();
  }

  protected async reload(event: Event): Promise<void> {
    await this.load();
    await (event.target as HTMLIonRefresherElement).complete();
  }

  protected dayLabel(day: LocalDay): string {
    const today = this.data()?.today;
    if (day === today) return 'habits.today';
    if (today && day === shiftDay(today, -1)) return 'habits.yesterday';
    return 'habits.onDate';
  }

  protected pickDay(day: LocalDay): void {
    if (!day || day === this.data()?.day) return;
    this.selectedDay = day;
    void this.load();
  }

  /** keepActivity: no pisa el agua y la actividad que la persona está editando (al marcar un hábito). */
  private async load(keepActivity = false): Promise<void> {
    this.loading.set(true);
    try {
      const d = await this.repo.getMyDay(this.id(), this.selectedDay);
      this.data.set(d);
      if (!keepActivity) this.setActivity(d);
      this.errorKey.set(null);
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  private setActivity(d: MyHabitsDay): void {
    this.waterMl.set(d.activity?.waterMl ?? 0);
    this.stepsText.set(d.activity?.steps?.toString() ?? '');
    this.minutesText.set(d.activity?.activeMinutes?.toString() ?? '');
  }

  protected async toggle(h: Habit, done: boolean): Promise<void> {
    const d = this.data();
    if (!d || h.done === done) return;
    this.busyId.set(h.id);
    this.data.set({ ...d, habits: d.habits.map((x) => (x.id === h.id ? { ...x, done } : x)) });
    try {
      await this.repo.setDone(h.id, d.day, done);
      await this.load(true);
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
      await this.load(true);
    } finally {
      this.busyId.set(null);
    }
  }

  protected addWater(glasses: number): void {
    this.waterMl.update((ml) => Math.min(ACTIVITY_LIMITS.waterMl, Math.max(0, ml + glasses * GLASS_ML)));
  }

  protected async saveActivity(): Promise<void> {
    const d = this.data();
    if (!d) return;
    const steps = parseCount(this.stepsText());
    const minutes = parseCount(this.minutesText());
    if (Number.isNaN(steps) || Number.isNaN(minutes) || (steps ?? 0) > ACTIVITY_LIMITS.steps
        || (minutes ?? 0) > ACTIVITY_LIMITS.activeMinutes) {
      this.activityError.set('errors.habits.range');
      return;
    }
    this.activityError.set(null);
    this.savingActivity.set(true);
    try {
      await this.repo.logActivity(d.day, { waterMl: this.waterMl() || null, steps, activeMinutes: minutes });
      await this.toast('habits.activitySaved', 'success');
    } catch (e) {
      this.activityError.set(errorToMessageKey(e));
    } finally {
      this.savingActivity.set(false);
    }
  }

  protected async add(personal: boolean): Promise<void> {
    const values = await this.askHabit(personal ? 'habits.newPersonal' : 'habits.newChallenge', null, personal);
    if (!values) return;
    await this.save(null, { ...values, icon: suggestHabitIcon(values.name), personal, isActive: true });
  }

  protected async manage(h: Habit): Promise<void> {
    const t = (k: string) => this.i18n.instant(k);
    const sheet = await this.sheets.create({
      header: h.name,
      buttons: [
        { text: t('habits.edit'), icon: 'create-outline', data: 'edit' },
        h.isActive
          ? { text: t(h.personal ? 'habits.remove' : 'habits.pause'), icon: 'pause-outline', data: 'pause', role: h.personal ? 'destructive' : undefined }
          : { text: t('habits.resume'), icon: 'play-outline', data: 'resume' },
        { text: t('common.cancel'), role: 'cancel' },
      ],
    });
    await sheet.present();
    const { data } = await sheet.onDidDismiss();
    const base = { name: h.name, description: h.description, icon: h.icon, personal: h.personal, isActive: h.isActive };
    if (data === 'edit') {
      const values = await this.askHabit('habits.edit', h, h.personal);
      if (values) await this.save(h.id, { ...base, ...values });
    } else if (data === 'pause' || data === 'resume') {
      await this.save(h.id, { ...base, isActive: data === 'resume' });
    }
  }

  private async askHabit(titleKey: string, h: Habit | null, personal: boolean): Promise<{ name: string; description: string } | null> {
    const t = (k: string) => this.i18n.instant(k);
    const inputs: { name: string; type: 'text'; placeholder: string; value: string; attributes: Record<string, unknown> }[] = [
      { name: 'name', type: 'text', placeholder: t('habits.namePlaceholder'), value: h?.name ?? '', attributes: { maxlength: 80, 'aria-label': t('habits.name') } },
    ];
    if (!personal) {
      inputs.push({ name: 'description', type: 'text', placeholder: t('habits.descriptionPlaceholder'), value: h?.description ?? '',
        attributes: { maxlength: 500, 'aria-label': t('habits.description') } });
    }
    const alert = await this.alerts.create({
      header: t(titleKey),
      inputs,
      buttons: [{ text: t('common.cancel'), role: 'cancel' }, { text: t('common.save'), role: 'confirm' }],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{ values: { name?: string; description?: string } }>();
    if (role !== 'confirm') return null;
    const name = (data?.values.name ?? '').trim();
    if (name.length < 2) {
      await this.toast('errors.habits.name', 'danger');
      return null;
    }
    return { name, description: (data?.values.description ?? h?.description ?? '').trim() };
  }

  private async save(habitId: string | null, input: { name: string; description: string; icon: string | null; personal: boolean; isActive: boolean }): Promise<void> {
    try {
      await this.repo.saveHabit(this.id(), habitId, input);
      await this.load(true);
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    }
  }

  private async toast(key: string, color: 'success' | 'danger'): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2200, position: 'top', color });
    await t.present();
  }
}

/** '' = no lo registraste (null); un número entero ≥ 0; cualquier otra cosa = NaN. */
function parseCount(text: string): number | null {
  const s = String(text ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 ? n : Number.NaN;
}
