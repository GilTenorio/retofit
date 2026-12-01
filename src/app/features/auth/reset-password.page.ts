import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { ToastController } from '@ionic/angular/toast-controller';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { matchFields, strongPassword } from '../../shared/utils/validators';

@Component({
  selector: 'rf-reset-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, IonContent, IonInput, IonInputPasswordToggle, IonButton, IonSpinner, TranslatePipe],
  styleUrl: './auth-shell.scss',
  template: `
    <ion-content class="ion-padding">
      <main class="auth-container">
        <header class="brand">
          <h1 class="brand-title">{{ 'auth.resetTitle' | translate }}</h1>
        </header>
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <ion-input formControlName="password" type="password" autocomplete="new-password" fill="outline" labelPlacement="floating"
            [label]="'auth.newPassword' | translate" [helperText]="'auth.passwordHint' | translate" [errorText]="'validation.password' | translate">
            <ion-input-password-toggle slot="end" />
          </ion-input>
          <ion-input formControlName="confirm" type="password" autocomplete="new-password" fill="outline" labelPlacement="floating"
            [label]="'auth.confirmPassword' | translate">
            <ion-input-password-toggle slot="end" />
          </ion-input>
          @if (form.errors?.['mismatch'] && form.controls.confirm.touched) {
            <p class="form-error" role="alert">{{ 'auth.passwordsDontMatch' | translate }}</p>
          }
          @if (errorKey()) {
            <p class="form-error" role="alert">{{ errorKey()! | translate }}</p>
          }
          <ion-button expand="block" type="submit" [disabled]="busy()">
            @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'auth.updatePassword' | translate }} }
          </ion-button>
        </form>
      </main>
    </ion-content>
  `,
})
export class ResetPasswordPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastController);
  private readonly i18n = inject(I18nService);

  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      password: ['', [Validators.required, strongPassword]],
      confirm: ['', Validators.required],
    },
    { validators: matchFields('password', 'confirm') },
  );
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      await this.auth.updatePassword(this.form.getRawValue().password);
      const t = await this.toast.create({ message: this.i18n.instant('auth.passwordUpdated'), duration: 2500, color: 'success', position: 'top' });
      await t.present();
      await this.router.navigateByUrl('/tabs/home', { replaceUrl: true });
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }
}
