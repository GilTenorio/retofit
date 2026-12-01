import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';

/** Estado vacío personalizado: icono, título, texto y un espacio para acciones. */
@Component({
  selector: 'rf-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  template: `
    <div class="empty" role="status">
      <div class="icon-wrap" [class.gold]="tone() === 'gold'">
        <ion-icon [name]="icon()" aria-hidden="true" />
      </div>
      <h2>{{ title() }}</h2>
      <p>{{ message() }}</p>
      <ng-content />
    </div>
  `,
  styles: `
    .empty { text-align: center; padding: 48px 24px; max-width: 420px; margin: 0 auto; animation: fade-in 0.4s ease-out; }
    .icon-wrap {
      width: 88px; height: 88px; margin: 0 auto 16px; border-radius: 50%;
      display: grid; place-items: center;
      background: rgba(var(--ion-color-primary-rgb), 0.12); color: var(--ion-color-primary);
    }
    .icon-wrap.gold { background: var(--rf-gold-soft); color: var(--rf-gold); }
    ion-icon { font-size: 42px; }
    h2 { font-size: 1.25rem; font-weight: 700; margin: 0 0 8px; }
    p { color: var(--ion-color-medium); margin: 0 0 20px; line-height: 1.5; }
    @keyframes fade-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  `,
})
export class EmptyStateComponent {
  readonly icon = input.required<string>();
  readonly title = input.required<string>();
  readonly message = input<string>('');
  readonly tone = input<'primary' | 'gold'>('primary');
}
