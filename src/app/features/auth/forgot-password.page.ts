import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

@Component({
  selector: 'rf-forgot-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule, RouterLink, IonHeader, IonToolbar, IonButtons, IonBackButton, IonContent, IonInput, IonButton,
    IonSpinner, TranslatePipe, EmptyStateComponent,
  ],
  styleUrl: './auth-shell.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/auth/login" [text]="'common.back' | translate" /></ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <main class="auth-container">
        @if (sentTo(); as email) {
          <rf-empty-state icon="checkmark-circle-outline" [title]="'auth.checkEmailTitle' | translate" [message]="'auth.linkSent' | translate: { email }">
            <ion-button fill="outline" routerLink="/auth/login">{{ 'auth.backToLogin' | translate }}</ion-button>
          </rf-empty-state>
        } @else {
          <header class="brand">
            <h1 class="brand-title">{{ 'auth.forgotTitle' | translate }}</h1>
            <p class="subtitle">{{ 'auth.forgotSubtitle' | translate }}</p>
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
            @if (errorKey()) {
              <p class="form-error" role="alert">{{ errorKey()! | translate }}</p>
            }
            <ion-button expand="block" type="submit" [disabled]="busy()">
              @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'auth.sendLink' | translate }} }
            </ion-button>
          </form>
        }
      </main>
    </ion-content>
  `,
})
export class ForgotPasswordPage {
  private readonly auth = inject(AuthService);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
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
      const { email } = this.form.getRawValue();
      await this.auth.sendPasswordReset(email);
      // Mismo mensaje exista o no la cuenta, para no revelar qué correos están registrados.
      this.sentTo.set(email.trim());
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }
}
