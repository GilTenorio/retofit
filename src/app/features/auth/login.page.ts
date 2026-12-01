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
import { APP_ENV, isNativeApp } from '../../core/config/app-config';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { safeReturnUrl } from '../../shared/utils/safe-return-url';

@Component({
  selector: 'rf-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, IonContent, IonInput, IonInputPasswordToggle, IonButton, IonIcon, IonSpinner, TranslatePipe],
  styleUrl: './auth-shell.scss',
  template: `
    <ion-content class="ion-padding">
      <main class="auth-container">
        <header class="brand">
          <img class="logo" src="icons/icon-192.png" alt="" width="72" height="72" />
          <h1 class="brand-title">{{ 'auth.loginTitle' | translate }}</h1>
          <p class="subtitle">{{ 'auth.loginSubtitle' | translate }}</p>
        </header>

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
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
            autocomplete="current-password"
            fill="outline"
            labelPlacement="floating"
            [label]="'auth.password' | translate"
            [errorText]="'validation.required' | translate"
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
                {{ 'auth.login' | translate }}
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

        <div class="links">
          <p><a routerLink="/auth/forgot-password">{{ 'auth.forgot' | translate }}</a></p>
          <p>
            {{ 'auth.noAccount' | translate }}
            <a routerLink="/auth/register" [queryParams]="{ returnUrl: returnUrl() }">{{ 'auth.createAccount' | translate }}</a>
          </p>
        </div>
      </main>
    </ion-content>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  // Google en la app nativa necesita enlaces profundos (deep links); por ahora solo en la PWA.
  protected readonly googleEnabled = inject(APP_ENV).googleAuthEnabled && !isNativeApp();

  /** Ruta a la que volver después de entrar (por ejemplo, un enlace de invitación). */
  readonly returnUrl = input<string | undefined>();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.signInWithPassword(email, password);
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()), { replaceUrl: true });
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  async google(): Promise<void> {
    this.errorKey.set(null);
    try {
      await this.auth.signInWithGoogle();
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    }
  }
}
