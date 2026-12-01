import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterRenderEffect, input, viewChild } from '@angular/core';
import {
  Chart, Filler, LineController, LineElement, LinearScale, PointElement, Tooltip, type ChartConfiguration,
} from 'chart.js';

// Solo los módulos que usa la gráfica de peso (el resto de Chart.js no entra al bundle).
Chart.register(LineController, LineElement, PointElement, LinearScale, Tooltip, Filler);

export interface WeightPoint {
  /** Milisegundos epoch. */
  x: number;
  /** Peso en la unidad del usuario. */
  y: number;
}

/** Gráfica de línea del peso con la línea del objetivo. Eje X numérico (fechas) sin adaptador de fechas. */
@Component({
  selector: 'rf-weight-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wrap"><canvas #canvas role="img" [attr.aria-label]="ariaLabel()"></canvas></div>`,
  styles: `
    :host { display: block; }
    .wrap { position: relative; height: 220px; }
  `,
})
export class WeightChartComponent implements OnDestroy {
  readonly points = input.required<WeightPoint[]>();
  readonly goal = input<number | null>(null);
  readonly unit = input<string>('kg');
  readonly locale = input<string>('es-MX');
  readonly weightLabel = input<string>('Peso');
  readonly goalLabel = input<string>('Objetivo');
  readonly ariaLabel = input<string>('');

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart: Chart<'line', WeightPoint[]> | null = null;

  constructor() {
    afterRenderEffect(() => this.render());
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  private render(): void {
    const points = this.points();
    const goal = this.goal();
    const unit = this.unit();
    const locale = this.locale();
    const styles = getComputedStyle(this.canvas().nativeElement);
    const primary = styles.getPropertyValue('--ion-color-primary').trim() || '#10b981';
    const gold = styles.getPropertyValue('--rf-gold').trim() || '#f59e0b';
    const muted = styles.getPropertyValue('--ion-color-medium').trim() || '#94a3b8';
    const primaryRgb = styles.getPropertyValue('--ion-color-primary-rgb').trim() || '16, 185, 129';
    const mutedRgb = styles.getPropertyValue('--ion-color-medium-rgb').trim() || '148, 163, 184';

    const xs = points.map((p) => p.x);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const pad = points.length > 1 ? 0 : 86_400_000;
    const goalLine: WeightPoint[] = goal !== null && points.length ? [{ x: minX - pad, y: goal }, { x: maxX + pad, y: goal }] : [];
    const dayFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
    const fullFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

    const config: ChartConfiguration<'line', WeightPoint[]> = {
      type: 'line',
      data: {
        datasets: [
          {
            label: this.weightLabel(),
            data: points,
            borderColor: primary,
            backgroundColor: `rgba(${primaryRgb}, 0.15)`,
            fill: 'origin',
            tension: 0.3,
            pointRadius: points.length > 40 ? 0 : 3,
            pointHoverRadius: 5,
            borderWidth: 2.5,
          },
          {
            label: this.goalLabel(),
            data: goalLine,
            borderColor: gold,
            borderDash: [6, 6],
            borderWidth: 1.5,
            pointRadius: 0,
            pointHoverRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? false : { duration: 400 },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: {
            type: 'linear',
            min: minX - pad,
            max: maxX + pad,
            grid: { display: false },
            ticks: { color: muted, maxTicksLimit: 5, callback: (v) => dayFmt.format(new Date(Number(v))) },
          },
          y: {
            grace: '5%',
            ticks: { color: muted, maxTicksLimit: 5, callback: (v) => `${v} ${unit}` },
            grid: { color: `rgba(${mutedRgb}, 0.2)` },
          },
        },
        plugins: {
          tooltip: {
            filter: (item) => item.datasetIndex === 0,
            callbacks: {
              title: (items) => fullFmt.format(new Date(items[0].parsed.x ?? 0)),
              label: (item) => `${item.parsed.y} ${unit}`,
            },
          },
        },
      },
    };

    if (this.chart) {
      this.chart.data = config.data;
      this.chart.options = config.options!;
      this.chart.update();
    } else {
      this.chart = new Chart(this.canvas().nativeElement, config);
    }
  }
}
