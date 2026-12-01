import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { MyProgress } from '../../domain/entities';
import { daysBetween, isPlausibleWeightKg, latestRecord, roundTo, toKg, toLocalDay, validateGoal } from '../../domain/rules';
import { ChallengeDetail, ChallengeRepository } from '../../data/repositories/challenge.repository';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { displayWeight, parseDecimal } from './weight-format';

/** Definir o corregir el objetivo personal de un reto (peso inicial y peso objetivo). */
@Component({
  selector: 'rf-goal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, DecimalPipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton,
    IonContent, IonInput, IonButton, IonIcon, IonNote, IonSpinner,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/challenges/' + id() + '/progress'" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'goal.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (loading()) {
        <div class="center"><ion-spinner name="crescent" /></div>
      } @else if (!challenge() || !progress()) {
        <rf-empty-state icon="flag-outline" [title]="(errorKey() ?? 'challengeDetail.notFound') | translate" message="">
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        <div class="page-container">
          <p class="intro">{{ 'goal.intro' | translate }}</p>

          @if (locked()) {
            <p class="notice" role="note"><ion-icon name="lock-closed-outline" aria-hidden="true" /> {{ 'goal.lockedNotice' | translate }}</p>
          } @else if (challenge()!.status === 'active') {
            <p class="notice" role="note"><ion-icon name="time-outline" aria-hidden="true" /> {{ 'goal.lateNotice' | translate }}</p>
          } @else {
            <p class="notice info" role="note"><ion-icon name="time-outline" aria-hidden="true" /> {{ 'goal.pendingNotice' | translate }}</p>
          }

          <form class="card fields" (submit)="$event.preventDefault(); save()" novalidate>
            <ion-input type="text" inputmode="decimal" fill="outline" labelPlacement="floating" [disabled]="locked()"
              [label]="'goal.startWeight' | translate: { unit: unit() }" [helperText]="'goal.startHelp' | translate"
              [value]="startText()" (ionInput)="startText.set($any($event.target).value ?? '')" data-testid="goal-start" />
            <ion-input type="text" inputmode="decimal" fill="outline" labelPlacement="floating" [disabled]="locked()"
              [label]="'goal.targetWeight' | translate: { unit: unit() }"
              [value]="targetText()" (ionInput)="targetText.set($any($event.target).value ?? '')" data-testid="goal-target" />

            @if (summary(); as s) {
              <p class="summary" data-testid="goal-summary">
                {{ 'goal.summary' | translate: { kg: (s.kg | number: '1.0-1'), unit: unit(), weeks: (s.weeks | number: '1.0-1'), perWeek: (s.perWeek | number: '1.0-2') } }}
              </p>
            }
            @for (e of validation().errors; track e) {
              @if (touched()) { <p class="form-error" role="alert">{{ 'goal.errors.' + e | translate }}</p> }
            }
            @for (w of validation().warnings; track w) {
              <p class="warning" role="status"><ion-icon name="alert-circle-outline" aria-hidden="true" /> {{ 'goal.warnings.' + w | translate }}</p>
            }
            @if (!heightCm()) {
              <ion-note class="hint">{{ 'goal.heightHint' | translate }}</ion-note>
            }

            @if (!locked()) {
              <ion-button type="submit" expand="block" [disabled]="busy()" data-testid="goal-save">
                @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'goal.save' | translate }} }
              </ion-button>
            }
          </form>

          <p class="disclaimer muted">{{ 'goal.disclaimer' | translate }}</p>
        </div>
      }
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 48px; }
    .intro { margin: 4px 0 12px; line-height: 1.5; }
    .notice { display: flex; gap: 8px; align-items: flex-start; padding: 12px; border-radius: 12px; margin: 0 0 14px;
      background: rgba(var(--ion-color-warning-rgb), 0.15); line-height: 1.4; }
    .notice.info { background: rgba(var(--ion-color-primary-rgb), 0.1); }
    .notice ion-icon { flex: none; margin-top: 2px; }
    .fields { display: flex; flex-direction: column; gap: 14px; }
    .summary { margin: 0; font-weight: 600; color: var(--ion-color-primary); }
    .warning { display: flex; gap: 8px; margin: 0; padding: 10px 12px; border-radius: 10px; line-height: 1.4;
      background: rgba(var(--ion-color-warning-rgb), 0.15); font-size: 0.9rem; }
    .warning ion-icon { flex: none; margin-top: 2px; color: var(--ion-color-warning-shade); }
    .hint { font-size: 0.85rem; }
    .disclaimer { font-size: 0.8rem; text-align: center; margin: 20px 8px; }
  `,
})
export class GoalPage implements ViewWillEnter {
  readonly id = input.required<string>();

  private readonly challenges = inject(ChallengeRepository);
  private readonly repo = inject(ProgressRepository);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected readonly challenge = signal<ChallengeDetail | null>(null);
  protected readonly progress = signal<MyProgress | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly touched = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly startText = signal('');
  protected readonly targetText = signal('');

  protected readonly unit = computed(() => this.auth.profile()?.weightUnit ?? 'kg');
  protected readonly heightCm = computed(() => this.auth.profile()?.heightCm ?? null);
  protected readonly locked = computed(() => !!this.progress()?.goal?.lockedAt);

  private readonly startKg = computed(() => toKg(parseDecimal(this.startText()), this.unit()));
  private readonly targetKg = computed(() => toKg(parseDecimal(this.targetText()), this.unit()));

  /** Fecha desde la que cuenta el objetivo: el inicio del reto, o hoy si ya empezó. */
  private readonly startDate = computed(() => {
    const c = this.challenge()!;
    const today = toLocalDay(new Date(), c.timezone);
    return c.status === 'pending' || today < c.startDate ? c.startDate : today;
  });

  protected readonly validation = computed(() => {
    const c = this.challenge();
    if (!c) return { errors: [], warnings: [] };
    return validateGoal({
      startWeightKg: this.startKg(),
      targetWeightKg: this.targetKg(),
      startDate: this.startDate(),
      targetDate: c.endDate,
      heightCm: this.heightCm(),
    });
  });

  protected readonly summary = computed(() => {
    const c = this.challenge();
    if (!c || this.validation().errors.length) return null;
    const days = daysBetween(this.startDate(), c.endDate);
    const weeks = days / 7;
    const kg = roundTo(parseDecimal(this.startText()) - parseDecimal(this.targetText()), 1);
    return { kg, weeks, perWeek: kg / weeks };
  });

  ionViewWillEnter(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.errorKey.set(null);
    try {
      const [challenge, progress] = await Promise.all([this.challenges.get(this.id()), this.repo.getMine(this.id())]);
      this.challenge.set(challenge);
      this.progress.set(progress);
      const unit = this.unit();
      const goal = progress.goal;
      const start = goal?.startWeightKg ?? latestRecord(progress.records)?.weightKg ?? null;
      this.startText.set(start !== null ? String(displayWeight(start, unit)) : '');
      this.targetText.set(goal ? String(displayWeight(goal.targetWeightKg, unit)) : '');
      this.touched.set(false);
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected async save(): Promise<void> {
    this.touched.set(true);
    if (this.validation().errors.length || !isPlausibleWeightKg(this.startKg())) return;
    this.busy.set(true);
    try {
      await this.repo.setGoal(this.id(), this.startKg(), this.targetKg());
      await this.toast('goal.saved', 'success');
      await this.router.navigateByUrl(`/challenges/${this.id()}/progress`, { replaceUrl: true });
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  private async toast(key: string, color: string): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2200, position: 'top', color });
    await t.present();
  }
}
