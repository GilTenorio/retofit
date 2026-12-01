import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AlertController, IonAvatar, IonButton, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList,
  IonNote, IonSpinner, IonTitle, IonToolbar, ToastController,
} from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';

@Component({
  selector: 'rf-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule, RouterLink, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonLabel, IonInput,
    IonButton, IonIcon, IonAvatar, IonNote, IonSpinner, TranslatePipe,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar><ion-title>{{ 'profile.title' | translate }}</ion-title></ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="page-container">
        <section class="hero">
          <ion-avatar class="avatar">
            @if (auth.profile()?.avatarUrl; as url) {
              <img [src]="url" alt="" referrerpolicy="no-referrer" />
            } @else {
              <span class="initials" aria-hidden="true">{{ initials() }}</span>
            }
          </ion-avatar>
          <h1>{{ auth.profile()?.displayName }}</h1>
          <p class="muted">{{ auth.user()?.email }}</p>
        </section>

        <form class="card" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <ion-input formControlName="displayName" fill="outline" labelPlacement="floating" [maxlength]="60"
            [label]="'profile.displayName' | translate" [errorText]="'validation.nameLength' | translate" />
          <ion-input formControlName="heightCm" type="number" inputmode="decimal" fill="outline" labelPlacement="floating"
            [label]="'profile.height' | translate" [helperText]="'profile.heightHelp' | translate" [errorText]="'validation.height' | translate" />
          @if (errorKey()) {
            <p class="form-error" role="alert">{{ errorKey()! | translate }}</p>
          }
          <ion-button expand="block" type="submit" [disabled]="busy() || form.pristine">
            @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'common.save' | translate }} }
          </ion-button>
        </form>

        <p class="privacy"><ion-icon name="shield-checkmark-outline" aria-hidden="true" /> {{ 'profile.privacyNote' | translate }}</p>

        <ion-list inset="true">
          <ion-item button detail="true" routerLink="/settings">
            <ion-icon slot="start" name="settings-outline" aria-hidden="true" />
            <ion-label>{{ 'profile.settings' | translate }}</ion-label>
          </ion-item>
          <ion-item button detail="false" (click)="confirmLogout()">
            <ion-icon slot="start" name="log-out-outline" color="danger" aria-hidden="true" />
            <ion-label color="danger">{{ 'profile.logout' | translate }}</ion-label>
          </ion-item>
        </ion-list>
        <ion-note class="version">RetoFit</ion-note>
      </div>
    </ion-content>
  `,
  styles: `
    .hero { text-align: center; margin: 8px 0 20px; }
    .avatar { width: 88px; height: 88px; margin: 0 auto 12px; background: rgba(var(--ion-color-primary-rgb), 0.15); display: grid; place-items: center; }
    .initials { font-size: 2rem; font-weight: 800; color: var(--ion-color-primary); }
    h1 { margin: 0; font-size: 1.4rem; font-weight: 800; }
    ion-input { margin-bottom: 14px; }
    .privacy { display: flex; gap: 8px; align-items: flex-start; color: var(--ion-color-medium); font-size: 0.875rem; margin: 16px 4px; }
    .privacy ion-icon { color: var(--ion-color-primary); font-size: 1.2rem; flex-shrink: 0; }
    .version { display: block; text-align: center; }
  `,
})
export class ProfilePage {
  protected readonly auth = inject(AuthService);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  private readonly i18n = inject(I18nService);

  protected readonly form = inject(FormBuilder).group({
    displayName: ['', [Validators.required, Validators.maxLength(60)]],
    heightCm: [null as number | null, [Validators.min(50), Validators.max(260)]],
  });
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);

  constructor() {
    effect(() => {
      const p = this.auth.profile();
      if (p && this.form.pristine) {
        this.form.reset({ displayName: p.displayName, heightCm: p.heightCm });
      }
    });
  }

  protected initials(): string {
    const name = this.auth.profile()?.displayName ?? '';
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
  }

  async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      const { displayName, heightCm } = this.form.getRawValue();
      const height = heightCm === null || String(heightCm) === '' ? null : Number(heightCm);
      await this.auth.updateProfile({ displayName: displayName ?? '', heightCm: height });
      this.form.markAsPristine();
      const t = await this.toasts.create({ message: this.i18n.instant('common.saved'), duration: 1800, position: 'top', color: 'success' });
      await t.present();
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  async confirmLogout(): Promise<void> {
    const alert = await this.alerts.create({
      message: this.i18n.instant('profile.logoutConfirm'),
      buttons: [
        { text: this.i18n.instant('common.cancel'), role: 'cancel' },
        { text: this.i18n.instant('profile.logout'), role: 'destructive', handler: () => void this.auth.signOut() },
      ],
    });
    await alert.present();
  }
}
