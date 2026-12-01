import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular/ion-icon';
import { TranslatePipe } from '@ngx-translate/core';
import { MyRewardStanding, Reward } from '../../domain/entities';
import { RewardProgress } from '../../domain/rules';
import { I18nService } from '../../core/i18n/i18n.service';
import { remainingText } from './reward-format';

/** Inicio: el premio que tengo más cerca y cuánto me falta. */
@Component({
  selector: 'rf-next-reward-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IonIcon],
  template: `
    <a class="card next" routerLink="/tabs/rewards" [queryParams]="{ challenge: challengeId() }" data-testid="next-reward">
      <span class="icon" aria-hidden="true"><ion-icon aria-hidden="true" [name]="reward().icon" /></span>
      <div class="text">
        <p class="kicker">{{ 'rewards.next' | translate }}</p>
        <h3>{{ reward().name }}</h3>
        <div class="bar" aria-hidden="true"><span [style.width.%]="pct()"></span></div>
        <p class="remaining">{{ remaining() }}</p>
        <p class="muted small">{{ 'rewards.nextIn' | translate: { name: challengeName() } }}</p>
      </div>
      <ion-icon name="chevron-forward" class="chev" aria-hidden="true" />
    </a>
  `,
  styles: `
    .next { display: flex; align-items: center; gap: 14px; text-decoration: none; color: inherit; margin-bottom: 12px; }
    .icon { width: 52px; height: 52px; flex: none; border-radius: 16px; display: grid; place-items: center; font-size: 1.6rem;
      background: color-mix(in srgb, var(--rf-gold) 18%, transparent); color: var(--rf-gold-text); }
    .text { flex: 1; min-width: 0; }
    .kicker { margin: 0; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--rf-gold-text); }
    h3 { margin: 2px 0 6px; font-size: 1rem; font-weight: 700; }
    .bar { height: 6px; border-radius: 3px; background: rgba(var(--ion-color-medium-rgb), 0.2); overflow: hidden; }
    .bar span { display: block; height: 100%; background: var(--rf-gold); border-radius: 3px; }
    .remaining { margin: 6px 0 0; font-size: 0.9rem; font-weight: 600; }
    .small { margin: 2px 0 0; font-size: 0.8rem; }
    .chev { color: var(--ion-color-medium); flex: none; }
  `,
})
export class NextRewardCardComponent {
  readonly challengeId = input.required<string>();
  readonly challengeName = input.required<string>();
  readonly reward = input.required<Reward>();
  readonly progress = input.required<RewardProgress>();
  readonly me = input.required<MyRewardStanding>();
  private readonly i18n = inject(I18nService);

  protected readonly pct = computed(() => Math.round(this.progress().ratio * 100));
  protected readonly remaining = computed(() =>
    remainingText(this.progress(), this.me(), this.i18n.locale(), (k, p) => this.i18n.instant(k, p)),
  );
}
