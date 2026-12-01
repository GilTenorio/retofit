import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Indicador circular de progreso (0–100) accesible. */
@Component({
  selector: 'rf-progress-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 120 120"
      role="progressbar"
      [attr.aria-valuenow]="clamped()"
      aria-valuemin="0"
      aria-valuemax="100"
      [attr.aria-label]="label()"
    >
      <circle cx="60" cy="60" [attr.r]="radius" class="track" />
      <circle
        cx="60"
        cy="60"
        [attr.r]="radius"
        class="bar"
        [class.gold]="tone() === 'gold'"
        [attr.stroke-dasharray]="circumference"
        [attr.stroke-dashoffset]="offset()"
      />
      <text x="60" y="58" text-anchor="middle" class="value">{{ clamped() | number: '1.0-0' }}%</text>
      @if (caption()) {
        <text x="60" y="78" text-anchor="middle" class="caption">{{ caption() }}</text>
      }
    </svg>
  `,
  styles: `
    :host { display: inline-block; }
    circle { fill: none; stroke-width: 10; }
    .track { stroke: rgba(var(--ion-color-primary-rgb), 0.15); }
    .bar {
      stroke: var(--ion-color-primary); stroke-linecap: round;
      transform: rotate(-90deg); transform-origin: 60px 60px;
      transition: stroke-dashoffset 0.8s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .bar.gold { stroke: var(--rf-gold); }
    .value { font-size: 24px; font-weight: 800; fill: var(--ion-text-color, currentColor); }
    .caption { font-size: 10px; fill: var(--ion-color-medium); }
  `,
  imports: [DecimalPipe],
})
export class ProgressRingComponent {
  readonly value = input.required<number>();
  readonly size = input(140);
  readonly caption = input<string>('');
  readonly label = input<string>('Progreso');
  readonly tone = input<'primary' | 'gold'>('primary');

  protected readonly radius = 50;
  protected readonly circumference = 2 * Math.PI * 50;
  protected readonly clamped = computed(() => Math.min(100, Math.max(0, this.value() || 0)));
  protected readonly offset = computed(() => this.circumference * (1 - this.clamped() / 100));
}
