import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonListHeader, IonNote,
  IonSelect, IonSelectOption, IonTitle, IonToolbar, ToastController,
} from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { APP_ENV } from '../../core/config/app-config';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { ThemeService } from '../../core/theme/theme.service';
import { Locale, ThemePreference, WeightUnit } from '../../domain/entities';

@Component({
  selector: 'rf-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonList, IonListHeader, IonItem,
    IonLabel, IonSelect, IonSelectOption, IonIcon, IonNote, TranslatePipe,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/profile" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'settings.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="page-container">
        <ion-list inset="true">
          <ion-item>
            <ion-icon slot="start" name="language-outline" aria-hidden="true" />
            <ion-select [label]="'settings.language' | translate" interface="action-sheet" [value]="i18n.locale()" (ionChange)="setLocale($event.detail.value)">
              <ion-select-option value="es-MX">Español (México)</ion-select-option>
              <ion-select-option value="en">English</ion-select-option>
            </ion-select>
          </ion-item>
          <ion-item>
            <ion-icon slot="start" name="color-palette-outline" aria-hidden="true" />
            <ion-select [label]="'settings.theme' | translate" interface="action-sheet" [value]="theme.preference()" (ionChange)="setTheme($event.detail.value)">
              <ion-select-option value="system">{{ 'settings.themeSystem' | translate }}</ion-select-option>
              <ion-select-option value="light">{{ 'settings.themeLight' | translate }}</ion-select-option>
              <ion-select-option value="dark">{{ 'settings.themeDark' | translate }}</ion-select-option>
            </ion-select>
          </ion-item>
          <ion-item>
            <ion-icon slot="start" name="scale-outline" aria-hidden="true" />
            <ion-select [label]="'settings.unit' | translate" interface="action-sheet" [value]="auth.profile()?.weightUnit ?? 'kg'" (ionChange)="setUnit($event.detail.value)">
              <ion-select-option value="kg">{{ 'settings.kg' | translate }}</ion-select-option>
              <ion-select-option value="lb">{{ 'settings.lb' | translate }}</ion-select-option>
            </ion-select>
          </ion-item>
        </ion-list>

        <ion-list inset="true">
          <ion-list-header>{{ 'settings.about' | translate }}</ion-list-header>
          <ion-item button detail="true" routerLink="/settings/install">
            <ion-icon slot="start" name="download-outline" aria-hidden="true" />
            <ion-label>{{ 'settings.install' | translate }}</ion-label>
          </ion-item>
          <ion-item lines="none">
            <ion-note>{{ 'settings.version' | translate: { version: version } }}</ion-note>
          </ion-item>
        </ion-list>
      </div>
    </ion-content>
  `,
})
export class SettingsPage {
  protected readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18nService);
  protected readonly theme = inject(ThemeService);
  private readonly toasts = inject(ToastController);
  protected readonly version = inject(APP_ENV).appVersion;

  async setLocale(locale: Locale): Promise<void> {
    this.i18n.use(locale);
    await this.persist({ locale });
  }

  async setTheme(theme: ThemePreference): Promise<void> {
    this.theme.set(theme);
    await this.persist({ theme });
  }

  async setUnit(weightUnit: WeightUnit): Promise<void> {
    await this.persist({ weightUnit });
  }

  private async persist(update: Parameters<AuthService['updateProfile']>[0]): Promise<void> {
    try {
      await this.auth.updateProfile(update);
    } catch (e) {
      const t = await this.toasts.create({ message: this.i18n.instant(errorToMessageKey(e)), duration: 2500, color: 'danger', position: 'top' });
      await t.present();
    }
  }
}
