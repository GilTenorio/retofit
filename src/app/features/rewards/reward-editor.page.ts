import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ChallengeRewards, PERIODIC_REWARD_CONDITIONS, REWARD_RECURRENCES, REWARD_TYPES, RewardParams, RewardRecurrence, RewardType,
  SUPPORTED_REWARD_CONDITIONS, SupportedRewardCondition,
} from '../../domain/entities';
import { RewardRepository } from '../../data/repositories/reward.repository';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { parseDecimal } from '../progress/weight-format';

export const REWARD_ICONS = [
  'gift-outline', 'trophy-outline', 'medal-outline', 'cash-outline', 'card-outline', 'ticket-outline', 'restaurant-outline',
  'cafe-outline', 'shirt-outline', 'barbell-outline', 'airplane-outline', 'star-outline',
];
const CURRENCIES = ['MXN', 'USD', 'EUR', 'COP', 'ARS', 'CLP', 'PEN', 'GTQ'];
const PARAM_OF: Partial<Record<SupportedRewardCondition, keyof RewardParams>> = {
  rank_position: 'position', progress_percent: 'percent', points_total: 'points', habits_count: 'count', streak: 'days', group_goal: 'percent',
};
const PARAM_MAX: Record<keyof RewardParams, number> = { position: 100, percent: 100, points: 100000, count: 10000, days: 365 };

/** Admin: crear o editar un premio con su condición. El servidor valida todo y entrega los que ya se cumplen. */
@Component({
  selector: 'rf-reward-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonInput,
    IonTextarea, IonSelect, IonSelectOption, IonButton, IonIcon, IonSpinner,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="backUrl()" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ (rewardId() ? 'rewardEditor.editTitle' : 'rewardEditor.newTitle') | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (loading()) {
        <div class="center"><ion-spinner name="crescent" /></div>
      } @else if (!data() || !data()!.isAdmin || (rewardId() && !found())) {
        <rf-empty-state icon="gift-outline" tone="gold"
          [title]="(errorKey() ?? (data() && !data()!.isAdmin ? 'rewardEditor.notAdmin' : 'rewardEditor.notFound')) | translate" message="">
          <ion-button routerLink="/tabs/rewards">{{ 'rewards.title' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        <form class="page-container" (submit)="$event.preventDefault(); save()" novalidate>
          <div class="card fields">
            <ion-input fill="outline" labelPlacement="floating" [label]="'rewardEditor.name' | translate" [maxlength]="80"
              [placeholder]="'rewardEditor.namePlaceholder' | translate" [value]="name()" (ionInput)="name.set($any($event.target).value ?? '')"
              data-testid="reward-name" />
            <ion-textarea fill="outline" labelPlacement="floating" [label]="'rewardEditor.description' | translate" [autoGrow]="true"
              [maxlength]="1000" [value]="description()" (ionInput)="description.set($any($event.target).value ?? '')" />
            <ion-select fill="outline" labelPlacement="floating" interface="popover" [label]="'rewardEditor.type' | translate"
              [value]="type()" (ionChange)="type.set($event.detail.value)" data-testid="reward-type">
              @for (t of types; track t) { <ion-select-option [value]="t">{{ 'rewards.types.' + t | translate }}</ion-select-option> }
            </ion-select>

            <fieldset class="icons">
              <legend>{{ 'rewardEditor.icon' | translate }}</legend>
              @for (i of icons; track i) {
                <button type="button" class="icon" [class.selected]="icon() === i" [attr.aria-pressed]="icon() === i" (click)="icon.set(i)"
                  [attr.aria-label]="i">
                  <ion-icon [name]="i" aria-hidden="true" />
                </button>
              }
            </fieldset>

            <div class="row">
              <ion-input class="grow" type="text" inputmode="decimal" fill="outline" labelPlacement="floating"
                [label]="'rewardEditor.value' | translate" [value]="valueText()" (ionInput)="valueText.set($any($event.target).value ?? '')"
                data-testid="reward-value" />
              <ion-select class="currency" fill="outline" labelPlacement="floating" interface="popover"
                [label]="'rewardEditor.currency' | translate" [value]="currency()" (ionChange)="currency.set($event.detail.value)">
                @for (c of currencies; track c) { <ion-select-option [value]="c">{{ c }}</ion-select-option> }
              </ion-select>
            </div>
            <p class="note"><ion-icon name="alert-circle-outline" aria-hidden="true" /> {{ 'rewardEditor.moneyNote' | translate }}</p>

            <div class="row">
              <ion-input class="grow" type="number" inputmode="numeric" fill="outline" labelPlacement="floating" [min]="1" [max]="1000"
                [label]="'rewardEditor.quantity' | translate" [helperText]="'rewardEditor.quantityHelp' | translate"
                [value]="quantityText()" (ionInput)="quantityText.set($any($event.target).value ?? '')" data-testid="reward-quantity" />
              <ion-input class="grow" type="date" fill="outline" labelPlacement="stacked" [label]="'rewardEditor.deliveryDate' | translate"
                [value]="deliveryDate()" (ionInput)="deliveryDate.set($any($event.target).value ?? '')" />
            </div>
          </div>

          <div class="card fields">
            <h2>{{ 'rewardEditor.condition' | translate }}</h2>
            <ion-select fill="outline" labelPlacement="floating" interface="popover" [label]="'rewardEditor.recurrenceLabel' | translate"
              [value]="recurrence()" (ionChange)="setRecurrence($event.detail.value)" data-testid="reward-recurrence">
              @for (rc of recurrences; track rc) { <ion-select-option [value]="rc">{{ 'rewardEditor.recurrence.' + rc | translate }}</ion-select-option> }
            </ion-select>
            <ion-select fill="outline" labelPlacement="floating" interface="popover" [label]="'rewardEditor.conditionLabel' | translate"
              [value]="condition()" (ionChange)="setCondition($event.detail.value)" data-testid="reward-condition">
              @for (c of availableConditions(); track c) {
                <ion-select-option [value]="c">{{ (recurrence() === 'none' ? 'rewardEditor.conditions.' : 'rewardEditor.periodicConditions.') + c | translate }}</ion-select-option>
              }
            </ion-select>
            @if (paramKey(); as k) {
              <ion-input type="number" inputmode="numeric" fill="outline" labelPlacement="floating" [min]="1" [max]="paramMax()"
                [label]="'rewardEditor.' + k | translate" [value]="paramText()" (ionInput)="paramText.set($any($event.target).value ?? '')"
                data-testid="reward-param" />
            }
            @if (recurrence() === 'none') {
              <p class="help">{{ 'rewardEditor.conditionHelp.' + condition() | translate }}</p>
            } @else {
              <p class="help">{{ 'rewardEditor.periodicHelp.' + recurrence() | translate }}</p>
            }
            @if (recurrence() === 'none' && condition() !== 'manual' && condition() !== 'rank_position') {
              <p class="help muted">{{ 'rewardEditor.quantityFirst' | translate }}</p>
            }
          </div>

          @if (touched()) {
            @for (e of errors(); track e) { <p class="form-error" role="alert">{{ 'rewardEditor.errors.' + e | translate }}</p> }
          }
          @if (serverError()) { <p class="form-error" role="alert">{{ serverError()! | translate }}</p> }

          <ion-button type="submit" expand="block" [disabled]="busy()" data-testid="reward-save">
            @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'rewardEditor.save' | translate }} }
          </ion-button>
          @if (rewardId()) {
            <ion-button expand="block" fill="clear" color="danger" [disabled]="busy()" (click)="remove()" data-testid="reward-delete">
              {{ 'rewardEditor.delete' | translate }}
            </ion-button>
          }
        </form>
      }
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 48px; }
    .fields { display: flex; flex-direction: column; gap: 14px; margin-bottom: 14px; }
    h2 { margin: 0; font-size: 1.05rem; font-weight: 700; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; }
    .grow { flex: 1 1 160px; }
    .currency { flex: 0 0 110px; }
    .icons { border: 0; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
    .icons legend { font-size: 0.85rem; color: var(--ion-color-medium); margin-bottom: 6px; }
    .icon { aspect-ratio: 1; border-radius: 12px; border: 2px solid transparent; display: grid; place-items: center; font-size: 1.4rem;
      background: rgba(var(--ion-color-medium-rgb), 0.12); color: var(--ion-text-color); cursor: pointer; }
    .icon.selected { border-color: var(--rf-gold); background: color-mix(in srgb, var(--rf-gold) 18%, transparent); color: var(--rf-gold); }
    .note { display: flex; gap: 6px; align-items: flex-start; margin: -4px 0 0; font-size: 0.82rem; color: var(--ion-color-medium); line-height: 1.4; }
    .note ion-icon { flex: none; margin-top: 2px; }
    .help { margin: 0; font-size: 0.88rem; line-height: 1.4; }
  `,
})
export class RewardEditorPage implements ViewWillEnter {
  readonly id = input.required<string>();
  readonly rewardId = input<string>();

  private readonly repo = inject(RewardRepository);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  private readonly i18n = inject(I18nService);

  protected readonly types = REWARD_TYPES;
  protected readonly icons = REWARD_ICONS;
  protected readonly currencies = CURRENCIES;
  protected readonly conditions = SUPPORTED_REWARD_CONDITIONS;

  protected readonly data = signal<ChallengeRewards | null>(null);
  protected readonly found = signal(false);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly touched = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly serverError = signal<string | null>(null);

  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly type = signal<RewardType>('gift_card');
  protected readonly icon = signal('gift-outline');
  protected readonly valueText = signal('');
  protected readonly currency = signal('MXN');
  protected readonly quantityText = signal('1');
  protected readonly deliveryDate = signal('');
  protected readonly condition = signal<SupportedRewardCondition>('rank_position');
  protected readonly paramText = signal('1');
  protected readonly recurrence = signal<RewardRecurrence>('none');
  protected readonly recurrences = REWARD_RECURRENCES;
  protected readonly availableConditions = computed<readonly SupportedRewardCondition[]>(() =>
    this.recurrence() === 'none' ? SUPPORTED_REWARD_CONDITIONS : PERIODIC_REWARD_CONDITIONS);

  protected readonly backUrl = computed(() => `/tabs/rewards?challenge=${this.id()}`);
  protected readonly paramKey = computed(() => PARAM_OF[this.condition()] ?? null);
  protected readonly paramMax = computed(() => (this.paramKey() ? PARAM_MAX[this.paramKey()!] : 0));

  private readonly value = computed(() => (this.valueText().trim() ? parseDecimal(this.valueText()) : null));
  private readonly quantity = computed(() => Number(this.quantityText()));
  private readonly param = computed(() => Number(this.paramText()));

  protected readonly errors = computed(() => {
    const errs: string[] = [];
    const n = this.name().trim().length;
    if (n < 2 || n > 80) errs.push('name');
    const v = this.value();
    if (this.valueText().trim() && (v === null || !Number.isFinite(v) || v < 0)) errs.push('value');
    const q = this.quantity();
    if (!Number.isInteger(q) || q < 1 || q > 1000) errs.push('quantity');
    if (this.paramKey()) {
      const p = this.param();
      if (!Number.isInteger(p) || p < (this.paramKey() === 'days' ? 2 : 1) || p > this.paramMax()) errs.push('param');
    }
    return errs;
  });

  async ionViewWillEnter(): Promise<void> {
    this.loading.set(!this.data());
    this.errorKey.set(null);
    try {
      const data = await this.repo.list(this.id());
      this.data.set(data);
      const r = this.rewardId() ? data.rewards.find((x) => x.id === this.rewardId()) : null;
      this.found.set(!!r);
      if (r && !this.touched()) {
        this.name.set(r.name);
        this.description.set(r.description);
        this.type.set(r.type);
        this.icon.set(r.icon);
        this.valueText.set(r.monetaryValue === null ? '' : String(r.monetaryValue));
        this.currency.set(r.currency);
        this.quantityText.set(String(r.quantity));
        this.deliveryDate.set(r.deliveryDate ?? '');
        const supported = (SUPPORTED_REWARD_CONDITIONS as readonly string[]).includes(r.conditionType);
        this.condition.set(supported ? (r.conditionType as SupportedRewardCondition) : 'manual');
        const key = PARAM_OF[this.condition()];
        if (key) this.paramText.set(String(r.params[key] ?? 1));
        this.recurrence.set(r.recurrence ?? 'none');
      }
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected setRecurrence(r: RewardRecurrence): void {
    this.recurrence.set(r);
    if (r !== 'none' && !(PERIODIC_REWARD_CONDITIONS as readonly string[]).includes(this.condition())) this.setCondition('rank_position');
  }

  protected setCondition(c: SupportedRewardCondition): void {
    this.condition.set(c);
    this.paramText.set(c === 'progress_percent' ? '50' : c === 'points_total' ? '500' : '1');
  }

  protected async save(): Promise<void> {
    this.touched.set(true);
    this.serverError.set(null);
    if (this.errors().length || this.busy()) return;
    const key = this.paramKey();
    this.busy.set(true);
    try {
      await this.repo.save({
        challengeId: this.id(),
        rewardId: this.rewardId() ?? null,
        name: this.name(),
        description: this.description(),
        type: this.type(),
        icon: this.icon(),
        monetaryValue: this.value(),
        currency: this.currency(),
        quantity: this.quantity(),
        deliveryDate: this.deliveryDate() || null,
        conditionType: this.condition(),
        params: key ? { [key]: this.param() } : {},
        recurrence: this.recurrence(),
      });
      await this.toast('rewardEditor.saved');
      await this.router.navigateByUrl(this.backUrl(), { replaceUrl: true });
    } catch (e) {
      this.serverError.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const id = this.rewardId();
    if (!id) return;
    const alert = await this.alerts.create({
      header: this.i18n.instant('rewardEditor.delete'),
      message: this.i18n.instant('rewardEditor.deleteConfirm', { name: this.name() }),
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: this.i18n.instant('rewardEditor.deleteShort'), role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'confirm') return;
    this.busy.set(true);
    try {
      await this.repo.remove(id);
      await this.toast('rewardEditor.deleted');
      await this.router.navigateByUrl(this.backUrl(), { replaceUrl: true });
    } catch (e) {
      this.serverError.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  private async toast(key: string): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2200, position: 'top', color: 'success' });
    await t.present();
  }
}
