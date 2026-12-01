import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { MyProgress } from '../../domain/entities';
import { isPlausibleWeightKg, latestRecord, toKg } from '../../domain/rules';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { isNetworkError } from '../../core/storage/local-db.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ChallengesStore } from '../challenges/challenges.store';
import { CelebrationService } from '../scoring/celebration.service';
import { displayWeight, parseDecimal, toDateTimeLocal } from './weight-format';
import { OfflineWeightsService } from './offline-weights.service';

/** Diferencia contra el último registro (kg) a partir de la cual pedimos confirmar un posible error de captura. */
const BIG_CHANGE_KG = 2;
const MAX_BACKDATE_DAYS = 7;

/** Registrar un pesaje en un reto activo. `?challenge=<id>` preselecciona el reto. */
@Component({
  selector: 'rf-log-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonButton,
    IonIcon, IonInput, IonTextarea, IonSelect, IonSelectOption, IonList, IonItem, IonSpinner,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/home" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'log.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (store.items() === null) {
        <div class="center"><ion-spinner name="crescent" /></div>
      } @else if (!active().length) {
        <rf-empty-state icon="scale-outline" [title]="'log.emptyTitle' | translate"
          [message]="(store.current().length ? 'log.noActive' : 'log.emptyBody') | translate">
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        <form class="page-container" (submit)="$event.preventDefault(); save()" novalidate>
          @if (active().length > 1) {
            <ion-list inset="true" class="select">
              <ion-item>
                <ion-select [label]="'log.challenge' | translate" interface="action-sheet" [value]="selectedId()"
                  (ionChange)="selectedId.set($event.detail.value)" data-testid="log-challenge">
                  @for (c of active(); track c.id) { <ion-select-option [value]="c.id">{{ c.name }}</ion-select-option> }
                </ion-select>
              </ion-item>
            </ion-list>
          } @else {
            <p class="challenge-name">{{ active()[0].name }}</p>
          }

          <div class="card fields">
            <ion-input type="text" inputmode="decimal" fill="outline" labelPlacement="floating" class="weight"
              [label]="'log.weight' | translate: { unit: unit() }" [value]="weightText()" (ionInput)="weightText.set($any($event.target).value ?? '')"
              [helperText]="lastText()" data-testid="log-weight" />
            <ion-input type="datetime-local" fill="outline" labelPlacement="stacked" [label]="'log.when' | translate"
              [value]="whenText()" [min]="minWhen()" [max]="maxWhen()" (ionInput)="whenText.set($any($event.target).value ?? '')"
              [helperText]="'log.whenHelp' | translate" data-testid="log-when" />
            <ion-textarea fill="outline" labelPlacement="floating" [autoGrow]="true" [maxlength]="280" [counter]="true"
              [label]="('log.note' | translate) + ' (' + ('common.optional' | translate) + ')'" [placeholder]="'log.notePlaceholder' | translate"
              [value]="noteText()" (ionInput)="noteText.set($any($event.target).value ?? '')" />
            @if (errorKey()) { <p class="form-error" role="alert">{{ errorKey()! | translate }}</p> }
            <ion-button type="submit" expand="block" [disabled]="busy() || !progress()" data-testid="log-save">
              @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'log.save' | translate }} }
            </ion-button>
          </div>

          @if (progress() && !progress()!.goal) {
            <p class="hint">
              <ion-icon name="flag-outline" aria-hidden="true" /> {{ 'log.needGoal' | translate }}
              <ion-button fill="clear" size="small" [routerLink]="['/challenges', selectedId(), 'goal']">{{ 'goal.set' | translate }}</ion-button>
            </p>
          }
        </form>
      }
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 48px; }
    .challenge-name { margin: 4px 0 12px; font-weight: 700; font-size: 1.05rem; }
    .select { margin: 0 0 14px; }
    .fields { display: flex; flex-direction: column; gap: 14px; }
    .weight { font-size: 1.4rem; font-weight: 700; }
    .hint { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 14px 4px; font-size: 0.9rem; }
  `,
})
export class LogProgressPage implements ViewWillEnter {
  /** Reto preseleccionado (query param). */
  readonly challenge = input<string>();

  protected readonly store = inject(ChallengesStore);
  private readonly repo = inject(ProgressRepository);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  private readonly offline = inject(OfflineWeightsService);
  private readonly celebrations = inject(CelebrationService);
  protected readonly i18n = inject(I18nService);

  protected readonly selectedId = signal<string | null>(null);
  protected readonly progress = signal<MyProgress | null>(null);
  protected readonly weightText = signal('');
  protected readonly whenText = signal('');
  protected readonly noteText = signal('');
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly minWhen = signal('');
  protected readonly maxWhen = signal('');

  protected readonly unit = computed(() => this.auth.profile()?.weightUnit ?? 'kg');
  protected readonly active = computed(() =>
    (this.store.items() ?? []).filter((c) => c.status === 'active' && c.myStatus === 'active'),
  );
  private readonly last = computed(() => latestRecord(this.progress()?.records ?? []));
  protected readonly lastText = computed(() => {
    const last = this.last();
    return last ? this.i18n.instant('log.last', { value: displayWeight(last.weightKg, this.unit()), unit: this.unit() }) : '';
  });

  constructor() {
    // Elegir el reto: el del query param si es válido, si no el primero activo.
    effect(() => {
      const list = this.active();
      const wanted = this.challenge();
      const current = untracked(this.selectedId);
      if (!list.length) return;
      if (current && list.some((c) => c.id === current)) return;
      this.selectedId.set(list.find((c) => c.id === wanted)?.id ?? list[0].id);
    });
    // Cargar mi progreso del reto elegido para precargar el último peso.
    effect(() => {
      const id = this.selectedId();
      if (id) void untracked(() => this.loadProgress(id));
    });
  }

  ionViewWillEnter(): void {
    const now = new Date();
    this.whenText.set(toDateTimeLocal(now));
    this.maxWhen.set(toDateTimeLocal(now));
    this.minWhen.set(toDateTimeLocal(new Date(now.getTime() - MAX_BACKDATE_DAYS * 86_400_000)));
    this.noteText.set('');
    this.errorKey.set(null);
    void this.store.refresh();
  }

  private async loadProgress(id: string): Promise<void> {
    this.progress.set(null);
    try {
      const p = await this.repo.getMine(id);
      if (this.selectedId() !== id) return;
      this.progress.set(p);
      const last = latestRecord(p.records)?.weightKg ?? p.goal?.startWeightKg ?? null;
      if (!this.weightText()) this.weightText.set(last !== null ? String(displayWeight(last, this.unit())) : '');
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    }
  }

  protected async save(): Promise<void> {
    this.errorKey.set(null);
    const p = this.progress();
    const id = this.selectedId();
    if (!p || !id) return;
    const kg = toKg(parseDecimal(this.weightText()), this.unit());
    if (!isPlausibleWeightKg(kg)) {
      this.errorKey.set('log.invalidWeight');
      return;
    }
    const when = this.whenText() ? new Date(this.whenText()) : new Date();
    if (Number.isNaN(when.getTime()) || when.getTime() > Date.now() + 60_000) {
      this.errorKey.set('errors.progress.future');
      return;
    }
    if (when.getTime() < Date.now() - MAX_BACKDATE_DAYS * 86_400_000) {
      this.errorKey.set('errors.progress.tooOld');
      return;
    }
    const last = this.last();
    if (last && Math.abs(kg - last.weightKg) >= BIG_CHANGE_KG && !(await this.confirmBigChange(kg - last.weightKg))) return;

    this.busy.set(true);
    const clientId = crypto.randomUUID();
    try {
      let savedKey = 'log.saved';
      try {
        if (!navigator.onLine) throw new Error('offline');
        await this.repo.addWeight(p.memberId, kg, when, this.noteText(), clientId);
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        // Sin conexión: se guarda en el teléfono y se envía solo al volver la red.
        await this.offline.queue({ clientId, challengeId: id, memberId: p.memberId, weightKg: kg,
          recordedAt: when.toISOString(), note: this.noteText().trim() || null });
        savedKey = 'log.savedOffline';
      }
      const t = await this.toasts.create({ message: this.i18n.instant(savedKey), duration: 2500, position: 'top', color: 'success' });
      await t.present();
      this.weightText.set('');
      await this.router.navigateByUrl(`/challenges/${id}/progress`, { replaceUrl: true });
      // Los puntos e insignias se calculan en la misma transacción del registro: si hubo logro, se celebra ya.
      void this.celebrations.check();
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  private async confirmBigChange(diffKg: number): Promise<boolean> {
    const diff = displayWeight(Math.abs(diffKg), this.unit());
    const alert = await this.alerts.create({
      message: this.i18n.instant('log.bigChange', { diff, unit: this.unit() }),
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: this.i18n.instant('log.confirm'), role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }
}
