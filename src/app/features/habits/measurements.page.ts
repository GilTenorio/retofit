import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { BodyMeasurement, BodyMeasurementInput, MEASUREMENT_FIELDS, MeasurementField } from '../../domain/entities';
import { isValidMeasurement, measurementChanges } from '../../domain/rules';
import { HabitRepository } from '../../data/repositories/habit.repository';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { parseDecimal } from '../progress/weight-format';

/** Medidas corporales opcionales (cintura, cadera, pecho, brazo, muslo). Solo las ves tú, salvo que compartas tu peso con el admin. */
@Component({
  selector: 'rf-measurements',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, DecimalPipe, LocalDayPipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons,
    IonBackButton, IonContent, IonButton, IonIcon, IonSpinner, IonInput, IonList, IonListHeader, IonItem, IonLabel,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/challenges/' + id() + '/habits'" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'measurements.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (loading() && memberId() === null) {
        <div class="center"><ion-spinner name="crescent" /></div>
      } @else if (memberId() === null) {
        <rf-empty-state icon="body-outline" [title]="(errorKey() ?? 'challengeDetail.notFound') | translate" message="">
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        <div class="page-container ion-padding">
          <p class="intro">{{ 'measurements.intro' | translate }}</p>

          @if (summary().length) {
            <section class="card summary" data-testid="measurement-summary">
              @for (s of summary(); track s.field) {
                <div class="stat">
                  <span class="label">{{ 'measurements.fields.' + s.field | translate }}</span>
                  <strong>{{ s.latest | number: '1.0-1' }} cm</strong>
                  @if (s.change !== null) {
                    <span class="change" [class.down]="s.change < 0">{{ s.change > 0 ? '+' : '' }}{{ s.change | number: '1.0-1' }} cm</span>
                  }
                </div>
              }
            </section>
          }

          <form class="card form" (submit)="$event.preventDefault(); save()" novalidate>
            <h2>{{ 'measurements.new' | translate }}</h2>
            <div class="grid">
              @for (f of fields; track f) {
                <ion-input type="text" inputmode="decimal" fill="outline" labelPlacement="floating"
                  [label]="('measurements.fields.' + f | translate) + ' (cm)'" [value]="texts()[f]"
                  (ionInput)="setText(f, $any($event.target).value ?? '')" [attr.data-testid]="'measure-' + f" />
              }
            </div>
            @if (formError()) { <p class="form-error" role="alert">{{ formError()! | translate }}</p> }
            <ion-button type="submit" expand="block" [disabled]="busy()" data-testid="measure-save">
              @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'common.save' | translate }} }
            </ion-button>
            <p class="muted small">{{ 'measurements.tip' | translate }}</p>
          </form>

          @if (list().length) {
            <ion-list inset="true">
              <ion-list-header><ion-label>{{ 'measurements.history' | translate }}</ion-label></ion-list-header>
              @for (m of list(); track m.id) {
                <ion-item>
                  <ion-label class="wrap">
                    <h3>{{ m.localDay | localDay: i18n.locale() : 'long' }}</h3>
                    <p>{{ describe(m) }}</p>
                  </ion-label>
                  <ion-button slot="end" fill="clear" color="danger" size="small" (click)="remove(m)"
                    [attr.aria-label]="'measurements.delete' | translate">
                    <ion-icon slot="icon-only" name="trash-outline" aria-hidden="true" />
                  </ion-button>
                </ion-item>
              }
            </ion-list>
          } @else if (!loading()) {
            <p class="empty muted">{{ 'measurements.empty' | translate }}</p>
          }
        </div>
      }
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 48px; }
    .intro { margin: 4px 0 12px; line-height: 1.5; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .stat { display: flex; flex-direction: column; gap: 2px; }
    .stat .label { font-size: 0.78rem; color: var(--ion-color-medium-shade); }
    .stat strong { font-size: 1.15rem; }
    .change { font-size: 0.8rem; color: var(--ion-color-medium-shade); }
    .change.down { color: var(--ion-color-primary); font-weight: 600; }
    .form h2 { margin: 0 0 10px; font-size: 1.05rem; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
    .small { font-size: 0.8rem; margin: 10px 0 0; }
    .wrap { white-space: normal; }
    .empty { display: block; text-align: center; margin: 20px; }
  `,
})
export class MeasurementsPage implements ViewWillEnter {
  readonly id = input.required<string>();

  private readonly repo = inject(HabitRepository);
  private readonly progress = inject(ProgressRepository);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected readonly fields = MEASUREMENT_FIELDS;
  protected readonly memberId = signal<string | null>(null);
  protected readonly list = signal<BodyMeasurement[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly texts = signal<Record<MeasurementField, string>>(emptyTexts());

  protected readonly summary = computed(() => {
    const changes = measurementChanges(this.list());
    return MEASUREMENT_FIELDS.filter((f) => changes[f]).map((f) => ({ field: f, ...changes[f]! }));
  });

  ionViewWillEnter(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const memberId = this.memberId() ?? (await this.progress.getMine(this.id())).memberId;
      this.memberId.set(memberId);
      this.list.set(await this.repo.listMeasurements(memberId));
      this.errorKey.set(null);
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected setText(f: MeasurementField, v: string): void {
    this.texts.update((t) => ({ ...t, [f]: v }));
  }

  protected describe(m: BodyMeasurement): string {
    const fmt = new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 1 });
    return MEASUREMENT_FIELDS.filter((f) => m[f] !== null)
      .map((f) => `${this.i18n.instant('measurements.fields.' + f)} ${fmt.format(m[f]!)} cm`)
      .join(' · ');
  }

  protected async save(): Promise<void> {
    const input: BodyMeasurementInput = {};
    let any = false;
    for (const f of MEASUREMENT_FIELDS) {
      const raw = this.texts()[f].trim();
      if (!raw) continue;
      const v = parseDecimal(raw);
      if (!Number.isFinite(v) || !isValidMeasurement(f, v)) {
        this.formError.set('measurements.invalid');
        return;
      }
      input[f] = Math.round(v * 10) / 10;
      any = true;
    }
    if (!any) {
      this.formError.set('measurements.atLeastOne');
      return;
    }
    this.formError.set(null);
    this.busy.set(true);
    try {
      await this.repo.addMeasurement(this.memberId()!, input);
      this.texts.set(emptyTexts());
      await this.load();
      const t = await this.toasts.create({ message: this.i18n.instant('measurements.saved'), duration: 2000, position: 'top', color: 'success' });
      await t.present();
    } catch (e) {
      this.formError.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(m: BodyMeasurement): Promise<void> {
    const t = (k: string) => this.i18n.instant(k);
    const alert = await this.alerts.create({
      header: t('measurements.deleteTitle'),
      buttons: [{ text: t('common.cancel'), role: 'cancel' }, { text: t('measurements.delete'), role: 'confirm', cssClass: 'alert-danger' }],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'confirm') return;
    try {
      await this.repo.deleteMeasurement(m.id);
      await this.load();
    } catch (e) {
      const toast = await this.toasts.create({ message: t(errorToMessageKey(e)), duration: 2500, position: 'top', color: 'danger' });
      await toast.present();
    }
  }
}

function emptyTexts(): Record<MeasurementField, string> {
  return { waistCm: '', hipCm: '', chestCm: '', armCm: '', thighCm: '' };
}
