import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IonAccordion } from '@ionic/angular/ion-accordion';
import { IonAccordionGroup } from '@ionic/angular/ion-accordion-group';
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
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToggle } from '@ionic/angular/ion-toggle';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import { TranslatePipe } from '@ngx-translate/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ChallengeInput, ChallengeMode, ChallengeStatus, DEFAULT_POINTS_CONFIG, LogFrequency, PointsConfig, RankingCriterion,
} from '../../domain/entities';
import { ChallengeInputError, addDays, daysBetween, deviceTimeZone, toLocalDay, validateChallengeInput } from '../../domain/rules';
import { ChallengeRepository } from '../../data/repositories/challenge.repository';
import { challengeToInput } from '../../data/mappers/challenge.mapper';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { ACCEPTED_IMAGE_TYPES, resizeImage } from '../../shared/utils/image';
import { ChallengesStore } from './challenges.store';

/** Modalidades disponibles en el MVP (hábitos y objetivo grupal llegan en fases posteriores). */
const MVP_MODES: ChallengeMode[] = ['individual_goal', 'points', 'consistency', 'goal_percentage'];
const POINT_KEYS: (keyof PointsConfig)[] = ['weightLog', 'weekCompleted', 'milestoneHalfway', 'goalReached', 'habitCompleted'];
const COMMON_TIMEZONES = [
  'America/Mexico_City', 'America/Cancun', 'America/Monterrey', 'America/Chihuahua', 'America/Mazatlan',
  'America/Hermosillo', 'America/Tijuana', 'America/Bogota', 'America/Lima', 'America/Santiago',
  'America/Argentina/Buenos_Aires', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'Europe/Madrid', 'UTC',
];

@Component({
  selector: 'rf-challenge-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule, TranslatePipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonList,
    IonListHeader, IonItem, IonLabel, IonInput, IonTextarea, IonSelect, IonSelectOption, IonToggle, IonCheckbox, IonNote,
    IonButton, IonIcon, IonSpinner, IonAccordionGroup, IonAccordion,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="id() ? '/challenges/' + id() : '/tabs/challenges'" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ (id() ? 'challengeForm.editTitle' : 'challengeForm.newTitle') | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (loading()) {
        <div class="center"><ion-spinner name="crescent" /></div>
      } @else {
      <form class="page-container" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <!-- Portada -->
        <div class="cover" [style.background-image]="coverPreview() ? 'url(' + coverPreview() + ')' : null">
          <input #file type="file" hidden [accept]="acceptedTypes" (change)="onCover($event)" />
          <ion-button size="small" fill="solid" color="light" (click)="file.click()">
            <ion-icon aria-hidden="true" slot="start" name="image-outline" />
            {{ (coverPreview() ? 'challengeForm.coverChange' : 'challengeForm.coverAdd') | translate }}
          </ion-button>
        </div>
        <ion-note class="hint">{{ 'challengeForm.coverHelp' | translate }}</ion-note>

        <div class="card fields">
          <ion-input formControlName="name" fill="outline" labelPlacement="floating" [maxlength]="80" [counter]="true"
            [label]="'challengeForm.name' | translate" [placeholder]="'challengeForm.namePlaceholder' | translate"
            [errorText]="'challengeForm.errors.name_length' | translate" />
          <ion-textarea formControlName="description" fill="outline" labelPlacement="floating" [autoGrow]="true" [maxlength]="2000"
            [label]="'challengeForm.description' | translate" [placeholder]="'challengeForm.descriptionPlaceholder' | translate" />
          <div class="row">
            <ion-input formControlName="startDate" type="date" fill="outline" labelPlacement="stacked"
              [label]="'challengeForm.startDate' | translate" />
            <ion-input formControlName="endDate" type="date" fill="outline" labelPlacement="stacked"
              [label]="'challengeForm.endDate' | translate" />
          </div>
          @if (durationDays() > 0) {
            <ion-note class="hint">{{ 'challengeForm.duration' | translate: { days: durationDays() } }}</ion-note>
          }
          <ion-input formControlName="maxParticipants" type="number" inputmode="numeric" fill="outline" labelPlacement="floating"
            [label]="'challengeForm.maxParticipants' | translate" [min]="2" [max]="500" />
        </div>

        <ion-list inset="true" class="toggles">
          <ion-item>
            <ion-toggle formControlName="requiresApproval">
              {{ 'challengeForm.requiresApproval' | translate }}
              <p class="sub">{{ 'challengeForm.requiresApprovalHelp' | translate }}</p>
            </ion-toggle>
          </ion-item>
          <ion-item>
            <ion-toggle formControlName="allowWeightSharing">
              {{ 'challengeForm.allowWeightSharing' | translate }}
              <p class="sub">{{ 'challengeForm.allowWeightSharingHelp' | translate }}</p>
            </ion-toggle>
          </ion-item>
        </ion-list>

        <div class="card fields">
          <ion-textarea formControlName="rules" fill="outline" labelPlacement="floating" [autoGrow]="true" [maxlength]="4000"
            [label]="'challengeForm.rules' | translate" [placeholder]="'challengeForm.rulesPlaceholder' | translate" />
        </div>

        @if (locked()) {
          <p class="locked" role="note"><ion-icon name="lock-closed-outline" aria-hidden="true" /> {{ 'challengeForm.lockedNotice' | translate }}</p>
        }

        <ion-accordion-group [value]="locked() ? null : 'advanced'">
          <ion-accordion value="advanced">
            <ion-item slot="header"><ion-label>{{ 'challengeForm.advanced' | translate }}</ion-label></ion-item>
            <div slot="content" class="advanced">
              <ion-list>
                <ion-item>
                  <ion-select formControlName="rankingCriterion" interface="popover" [label]="'challengeForm.criterion' | translate">
                    <ion-select-option value="progress">{{ 'challenges.criterion.progress' | translate }}</ion-select-option>
                    <ion-select-option value="points">{{ 'challenges.criterion.points' | translate }}</ion-select-option>
                  </ion-select>
                </ion-item>
                <ion-note class="hint pad">{{ 'challengeForm.criterionHelp' | translate }}</ion-note>
                <ion-item>
                  <ion-select formControlName="logFrequency" interface="popover" [label]="'challengeForm.frequency' | translate">
                    <ion-select-option value="daily">{{ 'challenges.frequency.daily' | translate }}</ion-select-option>
                    <ion-select-option value="weekly">{{ 'challenges.frequency.weekly' | translate }}</ion-select-option>
                  </ion-select>
                </ion-item>
                @if (frequency() === 'weekly') {
                  <ion-item>
                    <ion-select formControlName="weighInWeekday" interface="popover" [label]="'challengeForm.weekday' | translate">
                      @for (d of weekdays; track d) {
                        <ion-select-option [value]="d">{{ 'challenges.weekdays.d' + d | translate }}</ion-select-option>
                      }
                    </ion-select>
                  </ion-item>
                }
                <ion-item>
                  <ion-select formControlName="timezone" interface="action-sheet" [label]="'challengeForm.timezone' | translate">
                    @for (tz of timezones; track tz) {
                      <ion-select-option [value]="tz">{{ tz.replaceAll('_', ' ') }}</ion-select-option>
                    }
                  </ion-select>
                </ion-item>
                <ion-note class="hint pad">{{ 'challengeForm.timezoneHelp' | translate }}</ion-note>
              </ion-list>

              <ion-list>
                <ion-list-header><ion-label>{{ 'challengeForm.modes' | translate }}</ion-label></ion-list-header>
                @for (m of modes; track m) {
                  <ion-item>
                    <ion-checkbox [checked]="selectedModes().includes(m)" (ionChange)="toggleMode(m, $event.detail.checked)">
                      {{ 'challenges.modes.' + m | translate }}
                    </ion-checkbox>
                  </ion-item>
                }
              </ion-list>

              <ion-list formGroupName="points">
                <ion-list-header>
                  <ion-label>{{ 'challengeForm.points' | translate }}</ion-label>
                  <ion-button size="small" fill="clear" (click)="resetPoints()" [disabled]="locked()">{{ 'challengeForm.resetPoints' | translate }}</ion-button>
                </ion-list-header>
                <ion-note class="hint pad">{{ 'challengeForm.pointsHelp' | translate }}</ion-note>
                @for (k of pointKeys; track k) {
                  <ion-item>
                    <ion-input [formControlName]="k" type="number" inputmode="numeric" [min]="0" [max]="1000"
                      [label]="'challengeForm.pointsKeys.' + k | translate" labelPlacement="start" class="points" />
                  </ion-item>
                }
              </ion-list>
            </div>
          </ion-accordion>
        </ion-accordion-group>

        @if (errors().length) {
          <ul class="form-error" role="alert">
            @for (e of errors(); track e) { <li>{{ 'challengeForm.errors.' + e | translate }}</li> }
          </ul>
        }
        @if (errorKey()) {
          <p class="form-error" role="alert">{{ errorKey()! | translate }}</p>
        }

        <ion-button expand="block" type="submit" class="submit" [disabled]="busy()">
          @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ (id() ? 'challengeForm.save' : 'challengeForm.create') | translate }} }
        </ion-button>
      </form>
      }
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 48px; }
    .cover { height: 140px; border-radius: 16px; display: flex; align-items: flex-end; justify-content: flex-end; padding: 10px;
      background: linear-gradient(135deg, var(--ion-color-primary), var(--ion-color-primary-shade)); background-size: cover; background-position: center; }
    .hint { display: block; font-size: 0.8rem; margin: 6px 4px 14px; }
    .hint.pad { margin: 4px 16px 10px; }
    .fields { display: flex; flex-direction: column; gap: 14px; margin-bottom: 14px; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .toggles { margin: 0 0 14px; }
    .sub { margin: 2px 0 0; font-size: 0.8rem; color: var(--ion-color-medium); white-space: normal; }
    .locked { display: flex; gap: 8px; color: var(--ion-color-warning-shade); font-size: 0.875rem; }
    ion-accordion-group { margin-bottom: 16px; border-radius: 16px; overflow: hidden; }
    .points { text-align: right; }
    ul.form-error { padding-left: 20px; }
    .submit { margin: 8px 0 32px; }
  `,
})
export class ChallengeFormPage implements OnInit {
  /** Presente en /challenges/:id/edit (binding de parámetros de ruta). */
  readonly id = input<string | undefined>();

  private readonly repo = inject(ChallengeRepository);
  private readonly store = inject(ChallengesStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastController);
  private readonly i18n = inject(I18nService);
  private readonly fb = inject(FormBuilder);

  protected readonly acceptedTypes = ACCEPTED_IMAGE_TYPES.join(',');
  protected readonly modes = MVP_MODES;
  protected readonly pointKeys = POINT_KEYS;
  protected readonly weekdays = [1, 2, 3, 4, 5, 6, 7];
  protected readonly timezones = [...new Set([deviceTimeZone(), ...COMMON_TIMEZONES])];

  private readonly tomorrow = addDays(toLocalDay(new Date(), deviceTimeZone()), 1);
  protected readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(80)]],
    description: [''],
    startDate: [this.tomorrow],
    endDate: [addDays(this.tomorrow, 30)],
    timezone: [deviceTimeZone()],
    maxParticipants: [20],
    requiresApproval: [false],
    allowWeightSharing: [true],
    logFrequency: ['daily' as LogFrequency],
    weighInWeekday: [1 as number | null],
    rankingCriterion: ['progress' as RankingCriterion],
    rules: [''],
    points: this.fb.nonNullable.group({ ...DEFAULT_POINTS_CONFIG }),
  });

  protected readonly selectedModes = signal<ChallengeMode[]>(['individual_goal', 'points']);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly errors = signal<ChallengeInputError[]>([]);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly coverPreview = signal<string | null>(null);
  private readonly status = signal<ChallengeStatus>('pending');
  private coverFile: Blob | null = null;

  protected readonly locked = computed(() => this.status() !== 'pending');
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly frequency = computed(() => this.values().logFrequency);
  protected readonly durationDays = computed(() => {
    const v = this.values();
    return v.startDate && v.endDate ? daysBetween(v.startDate, v.endDate) : 0;
  });

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) return;
    this.loading.set(true);
    try {
      const c = await this.repo.get(id);
      if (!c) {
        await this.router.navigateByUrl('/tabs/challenges', { replaceUrl: true });
        return;
      }
      const input = challengeToInput(c);
      this.status.set(c.status);
      this.coverPreview.set(c.coverUrl);
      this.selectedModes.set(input.modes);
      this.form.reset({
        name: input.name, description: input.description, startDate: input.startDate, endDate: input.endDate,
        timezone: input.timezone, maxParticipants: input.maxParticipants, requiresApproval: input.requiresApproval,
        allowWeightSharing: input.allowWeightSharing, logFrequency: input.logFrequency,
        weighInWeekday: input.weighInWeekday ?? 1, rankingCriterion: input.rankingCriterion, rules: input.rules,
        points: input.pointsConfig,
      });
      if (!this.timezones.includes(input.timezone)) this.timezones.unshift(input.timezone);
      if (c.status !== 'pending') {
        for (const name of ['startDate', 'timezone', 'logFrequency', 'weighInWeekday', 'rankingCriterion', 'points'] as const) {
          this.form.controls[name].disable();
        }
      }
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggleMode(mode: ChallengeMode, checked: boolean): void {
    this.selectedModes.update((list) => (checked ? [...new Set([...list, mode])] : list.filter((m) => m !== mode)));
  }

  protected resetPoints(): void {
    this.form.controls.points.setValue({ ...DEFAULT_POINTS_CONFIG });
  }

  protected async onCover(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    (event.target as HTMLInputElement).value = '';
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      this.errors.set(['cover_type' as ChallengeInputError]);
      return;
    }
    try {
      this.coverFile = await resizeImage(file);
    } catch {
      this.coverFile = file;
    }
    this.coverPreview.set(URL.createObjectURL(this.coverFile));
  }

  private toInput(): ChallengeInput {
    const v = this.form.getRawValue();
    const points = Object.fromEntries(Object.entries(v.points).map(([k, n]) => [k, Number(n)])) as unknown as PointsConfig;
    return {
      name: v.name, description: v.description, startDate: v.startDate, endDate: v.endDate, timezone: v.timezone,
      maxParticipants: Number(v.maxParticipants), requiresApproval: v.requiresApproval, logFrequency: v.logFrequency,
      weighInWeekday: v.logFrequency === 'weekly' ? Number(v.weighInWeekday) : null, rankingCriterion: v.rankingCriterion,
      modes: this.selectedModes(), rules: v.rules, pointsConfig: points, allowWeightSharing: v.allowWeightSharing,
    };
  }

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    this.errorKey.set(null);
    const input = this.toInput();
    const today = toLocalDay(new Date(), input.timezone);
    const errors = validateChallengeInput(input, today, !this.id());
    this.errors.set(errors);
    if (errors.length) return;

    this.busy.set(true);
    try {
      const id = this.id() ?? (await this.repo.create(input));
      if (this.id()) await this.repo.update(id, input);
      let coverFailed = false;
      if (this.coverFile) {
        try {
          await this.repo.uploadCover(id, this.coverFile);
        } catch {
          coverFailed = true;
        }
      }
      void this.store.refresh();
      const msg = coverFailed ? 'challengeForm.coverFailed' : this.id() ? 'common.saved' : 'challengeForm.created';
      const t = await this.toasts.create({ message: this.i18n.instant(msg), duration: 2500, position: 'top', color: coverFailed ? 'warning' : 'success' });
      await t.present();
      await this.router.navigate(['/challenges', id], { replaceUrl: true });
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }
}
