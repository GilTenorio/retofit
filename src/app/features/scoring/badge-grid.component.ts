import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonIcon } from '@ionic/angular/ion-icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Achievement, AchievementCode, BadgeProgress, UserAchievement } from '../../domain/entities';
import { I18nService } from '../../core/i18n/i18n.service';

/** Catálogo de insignias (mismo orden e iconos que la tabla achievements). */
export const ACHIEVEMENTS: Achievement[] = [
  { code: 'first_step', icon: 'footsteps-outline', sortOrder: 10 },
  { code: 'early_bird', icon: 'sunny-outline', sortOrder: 15 },
  { code: 'week_completed', icon: 'calendar-outline', sortOrder: 20 },
  { code: 'streak_7', icon: 'flash-outline', sortOrder: 25 },
  { code: 'streak_30', icon: 'flame-outline', sortOrder: 30 },
  { code: 'habit_streak_7', icon: 'leaf-outline', sortOrder: 32 },
  { code: 'habit_streak_30', icon: 'ribbon-outline', sortOrder: 34 },
  { code: 'comeback', icon: 'refresh-outline', sortOrder: 36 },
  { code: 'halfway', icon: 'trending-down-outline', sortOrder: 40 },
  { code: 'goal_reached', icon: 'flag-outline', sortOrder: 50 },
  { code: 'points_500', icon: 'star-outline', sortOrder: 55 },
  { code: 'points_1000', icon: 'sparkles-outline', sortOrder: 56 },
  { code: 'challenge_champion', icon: 'trophy-outline', sortOrder: 60 },
  { code: 'podium', icon: 'podium-outline', sortOrder: 65 },
  { code: 'team_player', icon: 'people-outline', sortOrder: 70 },
  { code: 'veteran', icon: 'medal-outline', sortOrder: 80 },
];

/** Insignias que se ganan al llegar a un número: de dónde sale el avance y cuál es la meta. */
export const BADGE_TARGETS: Partial<Record<AchievementCode, { metric: keyof BadgeProgress; target: number }>> = {
  streak_7: { metric: 'weightStreak', target: 7 },
  streak_30: { metric: 'weightStreak', target: 30 },
  habit_streak_7: { metric: 'habitStreak', target: 7 },
  habit_streak_30: { metric: 'habitStreak', target: 30 },
  points_500: { metric: 'points', target: 500 },
  points_1000: { metric: 'points', target: 1000 },
  veteran: { metric: 'finishedChallenges', target: 3 },
};

export interface BadgeItem extends Achievement {
  count: number;
  /** Avance hacia una insignia bloqueada que depende de un número. */
  current: number | null;
  target: number | null;
}

export function badgeItems(earned: UserAchievement[], progress: BadgeProgress | null): BadgeItem[] {
  const counts = new Map<AchievementCode, number>();
  for (const a of earned) counts.set(a.code, (counts.get(a.code) ?? 0) + 1);
  return ACHIEVEMENTS.map((a) => {
    const count = counts.get(a.code) ?? 0;
    const t = BADGE_TARGETS[a.code];
    const current = !count && t && progress ? Math.min(progress[t.metric], t.target) : null;
    return { ...a, count, current, target: current === null ? null : t!.target };
  });
}

/** Cuadrícula de insignias: las obtenidas a color (con cuántas veces), las demás en gris con su avance. */
@Component({
  selector: 'rf-badge-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  template: `
    <ul class="grid">
      @for (b of items(); track b.code) {
        <li [class.on]="b.count > 0" data-testid="badge">
          <button type="button" (click)="details(b)"
            [attr.aria-label]="('badges.items.' + b.code + '.name' | translate) + (b.count ? '' : ' · ' + ('badges.locked' | translate))">
            <span class="icon"><ion-icon [name]="b.icon" aria-hidden="true" />
              @if (b.count > 1) { <span class="times">×{{ b.count }}</span> }
            </span>
            <span class="name">{{ 'badges.items.' + b.code + '.name' | translate }}</span>
            @if (b.current !== null && b.target) {
              <span class="bar" aria-hidden="true"><span [style.width.%]="(b.current / b.target) * 100"></span></span>
              <span class="of">{{ b.current }}/{{ b.target }}</span>
            }
          </button>
        </li>
      }
    </ul>
  `,
  styles: `
    .grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 12px; }
    li { opacity: 0.55; }
    li.on { opacity: 1; }
    li:not(.on) .icon { filter: grayscale(1); }
    button { all: unset; box-sizing: border-box; width: 100%; cursor: pointer; display: flex; flex-direction: column; align-items: center;
      gap: 6px; text-align: center; border-radius: 12px; padding: 4px 2px; }
    button:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .icon { position: relative; width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; font-size: 26px;
      background: rgba(var(--ion-color-primary-rgb), 0.15); color: var(--ion-color-primary); }
    .times { position: absolute; right: -4px; bottom: -2px; font-size: 0.7rem; font-weight: 800; background: var(--rf-gold);
      color: #fff; border-radius: 10px; padding: 1px 6px; }
    .name { font-size: 0.75rem; font-weight: 600; line-height: 1.2; }
    .bar { width: 56px; height: 4px; border-radius: 2px; background: rgba(var(--ion-color-medium-rgb), 0.3); overflow: hidden; }
    .bar span { display: block; height: 100%; background: var(--ion-color-primary); }
    .of { font-size: 0.7rem; margin-top: -4px; }
  `,
})
export class BadgeGridComponent {
  readonly earned = input.required<UserAchievement[]>();
  readonly progress = input<BadgeProgress | null>(null);

  private readonly alerts = inject(AlertController);
  private readonly i18n = inject(I18nService);

  protected readonly items = computed(() => badgeItems(this.earned(), this.progress()));

  protected async details(b: BadgeItem): Promise<void> {
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.instant(k, p);
    const status = b.count
      ? t(b.count > 1 ? 'badges.earnedTimes' : 'badges.earned', { count: b.count })
      : b.current !== null ? t('badges.progress', { current: b.current, target: b.target }) : t('badges.locked');
    const alert = await this.alerts.create({
      header: t(`badges.items.${b.code}.name`),
      message: `${t(`badges.items.${b.code}.desc`)} ${status}`,
      buttons: [t('common.close')],
    });
    await alert.present();
  }
}
