import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonProgressBar } from '@ionic/angular/ion-progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengeSummary } from '../../domain/entities';
import { challengeTimeline, toLocalDay } from '../../domain/rules';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { statusColor, timelineLabel } from './challenge-labels';

@Component({
  selector: 'rf-challenge-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IonBadge, IonIcon, IonProgressBar, TranslatePipe, LocalDayPipe],
  template: `
    @let c = challenge();
    <a class="card challenge" [routerLink]="['/challenges', c.id]" [attr.aria-label]="c.name">
      <div class="cover" [style.background-image]="c.coverUrl ? 'url(' + c.coverUrl + ')' : null">
        @if (!c.coverUrl) { <ion-icon name="trophy" aria-hidden="true" /> }
        <ion-badge [color]="statusColor()">{{ 'challenges.status.' + c.status | translate }}</ion-badge>
      </div>
      <div class="body">
        <h3>{{ c.name }}</h3>
        <p class="dates">
          <ion-icon name="calendar-outline" aria-hidden="true" />
          {{ c.startDate | localDay: i18n.locale() }} – {{ c.endDate | localDay: i18n.locale() }}
        </p>
        @if (c.status === 'active') {
          <ion-progress-bar [value]="elapsed() / 100" color="primary" [attr.aria-label]="label().key | translate: label().params" />
        }
        <div class="meta">
          <span class="when">{{ label().key | translate: label().params }}</span>
          <span><ion-icon name="people-outline" aria-hidden="true" /> {{ c.memberCount }}</span>
        </div>
        <div class="chips">
          @if (c.myRole === 'admin') {
            <span class="chip admin">{{ 'challenges.role.admin' | translate }}</span>
          }
          @if (c.myStatus === 'pending') {
            <span class="chip pending">{{ 'challenges.requestPending' | translate }}</span>
          }
          @if (c.pendingRequests > 0) {
            <span class="chip alert">{{ 'challenges.pendingRequests' | translate: { count: c.pendingRequests } }}</span>
          }
        </div>
      </div>
    </a>
  `,
  styles: `
    .challenge { display: block; padding: 0; overflow: hidden; text-decoration: none; color: inherit; margin-bottom: 14px;
      transition: transform 0.15s ease; }
    .challenge:active { transform: scale(0.98); }
    .cover { height: 96px; background: linear-gradient(135deg, var(--ion-color-primary), var(--ion-color-primary-shade));
      background-size: cover; background-position: center; position: relative; display: grid; place-items: center; }
    .cover > ion-icon { font-size: 40px; color: rgba(255, 255, 255, 0.85); }
    .cover ion-badge { position: absolute; top: 10px; right: 10px; }
    .body { padding: 12px 16px 14px; }
    h3 { margin: 0 0 4px; font-size: 1.1rem; font-weight: 700; }
    .dates { margin: 0 0 10px; color: var(--ion-color-medium); font-size: 0.85rem; display: flex; gap: 6px; align-items: center; }
    ion-progress-bar { border-radius: 4px; height: 6px; margin-bottom: 10px; }
    .meta { display: flex; justify-content: space-between; font-size: 0.9rem; }
    .meta span { display: inline-flex; gap: 4px; align-items: center; }
    .when { font-weight: 600; color: var(--ion-color-primary); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .chips:empty { display: none; }
    .chip { font-size: 0.75rem; padding: 2px 8px; border-radius: 999px; font-weight: 600; }
    .chip.admin { background: rgba(var(--ion-color-primary-rgb), 0.12); color: var(--ion-color-primary); }
    .chip.pending { background: rgba(var(--ion-color-warning-rgb), 0.18); color: var(--ion-color-warning-shade); }
    .chip.alert { background: rgba(var(--ion-color-danger-rgb), 0.12); color: var(--ion-color-danger); }
  `,
})
export class ChallengeCardComponent {
  readonly challenge = input.required<ChallengeSummary>();
  protected readonly i18n = inject(I18nService);
  protected readonly label = computed(() => timelineLabel(this.challenge()));
  protected readonly statusColor = computed(() => statusColor(this.challenge().status));
  protected readonly elapsed = computed(() => {
    const c = this.challenge();
    return challengeTimeline(c, toLocalDay(new Date(), c.timezone)).elapsedPercent;
  });
}
