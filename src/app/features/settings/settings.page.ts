import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { AlertController } from '@ionic/angular/alert-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { AccountRepository } from '../../data/repositories/account.repository';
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
    IonLabel, IonSelect, IonSelectOption, IonIcon, IonNote, IonSpinner, TranslatePipe,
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
          <ion-list-header>{{ 'settings.account' | translate }}</ion-list-header>
          <ion-item button detail="false" (click)="exportData()" [disabled]="busy() !== null" data-testid="export-data">
            <ion-icon slot="start" name="download-outline" aria-hidden="true" />
            <ion-label>
              <h3>{{ 'settings.export' | translate }}</h3>
              <p>{{ 'settings.exportHelp' | translate }}</p>
            </ion-label>
            @if (busy() === 'export') { <ion-spinner slot="end" name="crescent" /> }
          </ion-item>
          <ion-item button detail="false" (click)="deleteAccount()" [disabled]="busy() !== null" data-testid="delete-account">
            <ion-icon slot="start" name="trash-outline" color="danger" aria-hidden="true" />
            <ion-label color="danger">
              <h3>{{ 'settings.delete' | translate }}</h3>
              <p>{{ 'settings.deleteHelp' | translate }}</p>
            </ion-label>
            @if (busy() === 'delete') { <ion-spinner slot="end" name="crescent" /> }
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
  private readonly alerts = inject(AlertController);
  private readonly account = inject(AccountRepository);
  protected readonly version = inject(APP_ENV).appVersion;
  protected readonly busy = signal<'export' | 'delete' | null>(null);

  /** Descarga un JSON con todo lo mío. */
  async exportData(): Promise<void> {
    this.busy.set('export');
    try {
      const data = await this.account.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `retofit-mis-datos-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      await this.toast('settings.exported', 'success');
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.busy.set(null);
    }
  }

  /** Pide escribir la palabra de confirmación y elimina la cuenta para siempre. */
  async deleteAccount(): Promise<void> {
    const word = this.i18n.instant('settings.deleteWord');
    const alert = await this.alerts.create({
      header: this.i18n.instant('settings.deleteTitle'),
      message: this.i18n.instant('settings.deleteConfirm', { word }),
      inputs: [{ name: 'word', type: 'text', placeholder: word, attributes: { autocapitalize: 'characters', 'aria-label': word } }],
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: this.i18n.instant('settings.deleteButton'), role: 'confirm', cssClass: 'alert-danger' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss();
    if (role !== 'confirm') return;
    const typed = String((data as { values?: { word?: string } } | undefined)?.values?.word ?? '').trim().toUpperCase();
    if (typed !== word.toUpperCase()) {
      await this.toast('settings.deleteMismatch', 'warning');
      return;
    }
    this.busy.set('delete');
    try {
      await this.account.deleteMyAccount();
      await this.auth.signOut();
      await this.toast('settings.deleted', 'success');
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.busy.set(null);
    }
  }

  private async toast(key: string, color: string): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 3000, color, position: 'top' });
    await t.present();
  }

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
