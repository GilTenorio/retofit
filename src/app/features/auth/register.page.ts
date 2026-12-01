import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { APP_ENV, isNativeApp } from '../../core/config/app-config';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { safeReturnUrl } from '../../shared/utils/safe-return-url';
import { strongPassword } from '../../shared/utils/validators';

@Component({
  selector: 'rf-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule, RouterLink, IonContent, IonInput, IonInputPasswordToggle, IonButton, IonIcon, IonSpinner,
    TranslatePipe, EmptyStateComponent,
  ],
  styleUrl: './auth-shell.scss',
  template: `
    <ion-content class="ion-padding">
      <main class="auth-container">
        @if (sentTo(); as email) {
          <rf-empty-state
            icon="checkmark-circle-outline"
            [title]="'auth.checkEmailTitle' | translate"
            [message]="'auth.checkEmailBody' | translate: { email }"
          >
            <ion-button fill="outline" routerLink="/auth/login">{{ 'auth.backToLogin' | translate }}</ion-button>
          </rf-empty-state>
        } @else {
          <header class="brand">
            <img class="logo" src="icons/icon-192.png" alt="" width="72" height="72" />
            <h1 class="brand-title">{{ 'auth.registerTitle' | translate }}</h1>
            <p class="subtitle">{{ 'auth.registerSubtitle' | translate }}</p>
          </header>

          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <ion-input
              formControlName="displayName"
              autocomplete="given-name"
              fill="outline"
              labelPlacement="floating"
              [maxlength]="60"
              [label]="'auth.displayName' | translate"
              [errorText]="'validation.nameLength' | translate"
            />
            <ion-input
              formControlName="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              fill="outline"
              labelPlacement="floating"
              [label]="'auth.email' | translate"
              [errorText]="'validation.email' | translate"
            />
            <ion-input
              formControlName="password"
              type="password"
              autocomplete="new-password"
              fill="outline"
              labelPlacement="floating"
              [label]="'auth.password' | translate"
              [helperText]="'auth.passwordHint' | translate"
              [errorText]="'validation.password' | translate"
            >
              <ion-input-password-toggle slot="end" />
            </ion-input>

            @if (errorKey()) {
              <p class="form-error" role="alert">{{ errorKey()! | translate }}</p>
            }

            <div class="actions">
              <ion-button expand="block" type="submit" [disabled]="busy()">
                @if (busy()) {
                  <ion-spinner name="crescent" />
                } @else {
                  {{ 'auth.register' | translate }}
                }
              </ion-button>
            </div>
          </form>

          @if (googleEnabled) {
            <div class="divider">{{ 'common.or' | translate }}</div>
            <ion-button expand="block" fill="outline" color="medium" (click)="google()" [disabled]="busy()">
              <ion-icon slot="start" name="logo-google" aria-hidden="true" />
              {{ 'auth.google' | translate }}
            </ion-button>
          }

          <p class="fine-print">{{ 'auth.acceptTerms' | translate }}</p>
          <div class="links">
            {{ 'auth.haveAccount' | translate }}
            <a routerLink="/auth/login" [queryParams]="{ returnUrl: returnUrl() }">{{ 'auth.login' | translate }}</a>
          </div>
        }
      </main>
    </ion-content>
  `,
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  // Google en la app nativa necesita enlaces profundos (deep links); por ahora solo en la PWA.
  protected readonly googleEnabled = inject(APP_ENV).googleAuthEnabled && !isNativeApp();

  readonly returnUrl = input<string | undefined>();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    displayName: ['', [Validators.required, Validators.maxLength(60)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, strongPassword]],
  });
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly sentTo = signal<string | null>(null);

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      const { email, password, displayName } = this.form.getRawValue();
      const needsConfirmation = await this.auth.signUp(email, password, displayName, this.i18n.locale());
      if (needsConfirmation) {
        this.sentTo.set(email.trim());
      } else {
        await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()), { replaceUrl: true });
      }
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  async google(): Promise<void> {
    try {
      await this.auth.signInWithGoogle();
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    }
  }
}
