import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { ModalController } from '@ionic/angular/modal-controller';
import { TranslatePipe } from '@ngx-translate/core';
import { Celebration } from '../../domain/entities';

const COLORS = ['var(--ion-color-primary)', 'var(--rf-gold)', '#f472b6', '#60a5fa', '#a78bfa'];

/** Pantalla de festejo: insignia nueva o cierre del reto. Confeti solo con CSS (se apaga con "reducir movimiento"). */
@Component({
  selector: 'rf-celebration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonButton, IonIcon, TranslatePipe],
  template: `
    <ion-content class="ion-padding">
      <div class="confetti" aria-hidden="true">
        @for (p of pieces; track $index) {
          <span [style.left.%]="p.left" [style.background]="p.color" [style.animation-delay.ms]="p.delay" [style.animation-duration.ms]="p.duration"></span>
        }
      </div>
      <div class="body" role="dialog" aria-modal="true" [attr.aria-label]="title()">
        @let c = celebration();
        <div class="badge" [class.gold]="gold()">
          <ion-icon [name]="icon()" aria-hidden="true" />
        </div>
        @if (c.type === 'achievement_unlocked') {
          <p class="kicker">{{ 'celebration.badgeTitle' | translate }}</p>
          <h1>{{ 'badges.items.' + c.code + '.name' | translate }}</h1>
          <p>{{ 'badges.items.' + c.code + '.desc' | translate }}</p>
          @if (c.challengeName) { <p class="muted">{{ 'badges.inChallenge' | translate: { name: c.challengeName } }}</p> }
        } @else if (c.type === 'reward_earned') {
          <p class="kicker">{{ 'celebration.rewardTitle' | translate }}</p>
          <h1>{{ c.rewardName }}</h1>
          <p>{{ 'celebration.rewardBody' | translate: { name: c.challengeName } }}</p>
        } @else {
          <p class="kicker">{{ 'celebration.finishedTitle' | translate: { name: c.challengeName } }}</p>
          <h1>{{ c.rank === 1 ? ('celebration.champion' | translate) : ('#' + c.rank) }}</h1>
          <p>{{ 'celebration.finishedBody' | translate: { rank: c.rank, participants: c.participants } }}</p>
        }
        <div class="actions">
          <ion-button expand="block" (click)="close('continue')" data-testid="celebration-continue">{{ 'celebration.continue' | translate }}</ion-button>
          @if (c.challengeId && c.type === 'reward_earned') {
            <ion-button expand="block" fill="clear" (click)="close('rewards')">{{ 'celebration.seeRewards' | translate }}</ion-button>
          } @else if (c.challengeId) {
            <ion-button expand="block" fill="clear" (click)="close('leaderboard')">{{ 'celebration.seeLeaderboard' | translate }}</ion-button>
          }
        </div>
      </div>
    </ion-content>
  `,
  styles: `
    ion-content { --background: var(--ion-background-color); }
    .body { position: relative; z-index: 1; min-height: 100%; display: flex; flex-direction: column; align-items: center;
      justify-content: center; text-align: center; gap: 4px; max-width: 420px; margin: 0 auto; }
    .badge { width: 120px; height: 120px; border-radius: 50%; display: grid; place-items: center; margin-bottom: 16px;
      background: rgba(var(--ion-color-primary-rgb), 0.15); color: var(--ion-color-primary); font-size: 60px;
      animation: pop 0.6s cubic-bezier(0.22, 1, 0.36, 1) both; }
    .badge.gold { background: color-mix(in srgb, var(--rf-gold) 20%, transparent); color: var(--rf-gold); }
    .kicker { margin: 0; font-weight: 700; color: var(--ion-color-primary); text-transform: uppercase; letter-spacing: 0.06em; font-size: 0.85rem; }
    h1 { margin: 4px 0; font-size: 1.8rem; font-weight: 800; letter-spacing: -0.02em; }
    p { margin: 4px 0; line-height: 1.45; }
    .actions { width: 100%; margin-top: 24px; }
    .confetti { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
    .confetti span { position: absolute; top: -12px; width: 8px; height: 14px; border-radius: 2px; opacity: 0;
      animation-name: fall; animation-timing-function: linear; animation-iteration-count: 1; animation-fill-mode: forwards; }
    @keyframes fall {
      0% { transform: translateY(0) rotate(0deg); opacity: 1; }
      100% { transform: translateY(110vh) rotate(720deg); opacity: 0.8; }
    }
    @keyframes pop { from { transform: scale(0.4); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  `,
})
export class CelebrationComponent {
  readonly celebration = input.required<Celebration>();
  private readonly modalCtrl = inject(ModalController);

  protected readonly pieces = Array.from({ length: 40 }, (_, i) => ({
    left: (i * 37) % 100,
    color: COLORS[i % COLORS.length],
    delay: (i * 73) % 900,
    duration: 1800 + ((i * 131) % 1400),
  }));

  protected readonly gold = computed(() => {
    const c = this.celebration();
    if (c.type === 'reward_earned') return true;
    return c.type === 'challenge_finished' ? c.rank === 1 : c.code === 'challenge_champion' || c.code === 'goal_reached';
  });
  protected readonly icon = computed(() => {
    const c = this.celebration();
    if (c.type === 'reward_earned') return c.icon;
    return c.type === 'achievement_unlocked' ? c.icon : c.rank === 1 ? 'trophy' : 'podium';
  });
  protected readonly title = computed(() => this.celebration().type);

  protected close(role: 'continue' | 'leaderboard' | 'rewards'): void {
    void this.modalCtrl.dismiss(null, role);
  }
}
