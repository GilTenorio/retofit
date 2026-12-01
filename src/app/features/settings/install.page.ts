import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { TranslatePipe } from '@ngx-translate/core';
import { InstallPlatform, PwaService } from '../../core/pwa/pwa.service';

interface Guide { platform: InstallPlatform; icon: string; title: string; steps: string }

/**
 * Instrucciones de instalación por plataforma. No depende solo de beforeinstallprompt,
 * que Safari (iPhone, iPad, macOS) no implementa.
 */
@Component({
  selector: 'rf-install',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonButton, IonIcon, TranslatePipe],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/settings" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'pwa.installTitle' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="page-container">
        @if (pwa.isStandalone()) {
          <p class="card installed"><ion-icon name="checkmark-circle-outline" aria-hidden="true" /> {{ 'pwa.installed' | translate }}</p>
        } @else if (pwa.canPromptInstall()) {
          <ion-button expand="block" (click)="pwa.promptInstall()">
            <ion-icon slot="start" name="download-outline" aria-hidden="true" />
            {{ 'pwa.installNow' | translate }}
          </ion-button>
        }
        @for (g of guides; track g.platform) {
          <section class="card guide" [class.current]="g.platform === current">
            <h2><ion-icon [name]="g.icon" aria-hidden="true" /> {{ g.title | translate }}</h2>
            <p>{{ g.steps | translate }}</p>
          </section>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .guide { margin-top: 14px; }
    .guide.current { outline: 2px solid var(--ion-color-primary); }
    h2 { display: flex; align-items: center; gap: 8px; font-size: 1.05rem; margin: 0 0 6px; }
    p { margin: 0; line-height: 1.5; color: var(--ion-color-step-700, inherit); }
    .installed { display: flex; gap: 8px; align-items: center; color: var(--ion-color-primary); font-weight: 600; }
  `,
})
export class InstallPage {
  protected readonly pwa = inject(PwaService);
  protected readonly current = this.pwa.platform();
  private readonly all: Guide[] = [
    { platform: 'ios', icon: 'logo-apple', title: 'pwa.iosTitle', steps: 'pwa.iosSteps' },
    { platform: 'android', icon: 'logo-android', title: 'pwa.androidTitle', steps: 'pwa.androidSteps' },
    { platform: 'windows', icon: 'logo-windows', title: 'pwa.windowsTitle', steps: 'pwa.windowsSteps' },
    { platform: 'mac', icon: 'desktop-outline', title: 'pwa.macTitle', steps: 'pwa.macSteps' },
  ];
  /** La plataforma actual aparece primero. */
  protected readonly guides = [...this.all].sort((a, b) => Number(b.platform === this.current) - Number(a.platform === this.current));
}
