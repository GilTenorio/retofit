import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengeSummary, MyProgress, WeightUnit } from '../../domain/entities';
import { computeProgress, toLocalDay } from '../../domain/rules';
import { I18nService } from '../../core/i18n/i18n.service';
import { ProgressRingComponent } from '../../shared/components/progress-ring.component';
import { displayWeight } from './weight-format';

/** Tarjeta del dashboard: mi avance en un reto activo y acceso rápido a registrar peso y a mis hábitos. */
@Component({
  selector: 'rf-progress-summary-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IonButton, IonIcon, ProgressRingComponent],
  template: `
    @let c = challenge();
    <article class="card">
      <a class="main" [routerLink]="['/challenges', c.id, 'progress']">
        <rf-progress-ring [value]="snapshot()?.goalProgressPercent ?? 0" [size]="84" [label]="'progress.title' | translate"
          [tone]="(snapshot()?.goalProgressPercent ?? 0) >= 100 ? 'gold' : 'primary'" />
        <div class="text">
          <h3>{{ c.name }}</h3>
          @if (!progress()) {
            <p class="muted">…</p>
          } @else if (!progress()!.goal) {
            <p class="muted">{{ 'goal.missing' | translate }}</p>
          } @else if (lost() > 0) {
            <p data-testid="lost-so-far">{{ 'progress.lostSoFar' | translate: { kg: lost(), unit: unit() } }}</p>
          } @else {
            <p class="muted">{{ 'progress.ofGoal' | translate }}</p>
          }
        </div>
      </a>
      <div class="actions">
        <ion-button size="small" routerLink="/log" [queryParams]="{ challenge: c.id }">
          <ion-icon aria-hidden="true" slot="start" name="scale-outline" />{{ 'home.logNow' | translate }}
        </ion-button>
        <ion-button size="small" fill="outline" [routerLink]="['/challenges', c.id, 'habits']" data-testid="home-habits">
          <ion-icon aria-hidden="true" slot="start" name="checkmark-circle-outline" />{{ 'habits.title' | translate }}
        </ion-button>
      </div>
    </article>
  `,
  styles: `
    .card { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
    .main { flex: 1; display: flex; align-items: center; gap: 14px; color: inherit; text-decoration: none; min-width: 200px; }
    h3 { margin: 0 0 4px; font-size: 1rem; font-weight: 700; }
    p { margin: 0; font-size: 0.9rem; }
    .actions { display: flex; flex-direction: column; gap: 4px; }
    .actions ion-button { margin: 0; }
  `,
})
export class ProgressSummaryCardComponent {
  readonly challenge = input.required<ChallengeSummary>();
  readonly progress = input<MyProgress | null>(null);
  readonly unit = input<WeightUnit>('kg');
  protected readonly i18n = inject(I18nService);

  protected readonly snapshot = computed(() => {
    const p = this.progress();
    if (!p?.goal) return null;
    return computeProgress({
      startWeightKg: p.goal.startWeightKg,
      targetWeightKg: p.goal.targetWeightKg,
      targetDate: p.goal.targetDate,
      today: toLocalDay(new Date(), this.challenge().timezone),
      records: p.records,
    });
  });

  protected readonly lost = computed(() => {
    const p = this.progress();
    const s = this.snapshot();
    if (!p?.goal || !s) return 0;
    return displayWeight(p.goal.startWeightKg - s.currentWeightKg, this.unit());
  });
}
