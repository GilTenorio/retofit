import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Achievement, AchievementCode, UserAchievement } from '../../domain/entities';

/** Catálogo de insignias (mismo orden e iconos que la tabla achievements). */
export const ACHIEVEMENTS: Achievement[] = [
  { code: 'first_step', icon: 'footsteps-outline', sortOrder: 10 },
  { code: 'week_completed', icon: 'calendar-outline', sortOrder: 20 },
  { code: 'streak_30', icon: 'flame-outline', sortOrder: 30 },
  { code: 'halfway', icon: 'trending-down-outline', sortOrder: 40 },
  { code: 'goal_reached', icon: 'flag-outline', sortOrder: 50 },
  { code: 'challenge_champion', icon: 'trophy-outline', sortOrder: 60 },
  { code: 'team_player', icon: 'people-outline', sortOrder: 70 },
];

/** Cuadrícula de insignias: las obtenidas a color (con cuántas veces) y las demás en gris. */
@Component({
  selector: 'rf-badge-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  template: `
    <ul class="grid">
      @for (b of items(); track b.code) {
        <li [class.on]="b.count > 0" [attr.aria-label]="('badges.items.' + b.code + '.name' | translate) + (b.count ? '' : ' · ' + ('badges.locked' | translate))"
          [title]="'badges.items.' + b.code + '.desc' | translate" data-testid="badge">
          <span class="icon"><ion-icon [name]="b.icon" aria-hidden="true" />
            @if (b.count > 1) { <span class="times">×{{ b.count }}</span> }
          </span>
          <span class="name">{{ 'badges.items.' + b.code + '.name' | translate }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    .grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 12px; }
    li { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; opacity: 0.45; filter: grayscale(1); }
    li.on { opacity: 1; filter: none; }
    .icon { position: relative; width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; font-size: 26px;
      background: rgba(var(--ion-color-primary-rgb), 0.15); color: var(--ion-color-primary); }
    .times { position: absolute; right: -4px; bottom: -2px; font-size: 0.7rem; font-weight: 800; background: var(--rf-gold);
      color: #fff; border-radius: 10px; padding: 1px 6px; }
    .name { font-size: 0.75rem; font-weight: 600; line-height: 1.2; }
  `,
})
export class BadgeGridComponent {
  readonly earned = input.required<UserAchievement[]>();

  protected readonly items = computed(() => {
    const counts = new Map<AchievementCode, number>();
    for (const a of this.earned()) counts.set(a.code, (counts.get(a.code) ?? 0) + 1);
    return ACHIEVEMENTS.map((a) => ({ ...a, count: counts.get(a.code) ?? 0 }));
  });
}
