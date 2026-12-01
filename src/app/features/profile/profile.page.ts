import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonAvatar } from '@ionic/angular/ion-avatar';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { NotificationBellComponent } from '../notifications/notification-bell.component';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { BadgeProgress, UserAchievement } from '../../domain/entities';
import { ScoringRepository } from '../../data/repositories/scoring.repository';
import { ACHIEVEMENTS, BadgeGridComponent } from '../scoring/badge-grid.component';

@Component({
  selector: 'rf-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NotificationBellComponent, IonButtons,
    ReactiveFormsModule, RouterLink, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonLabel, IonInput,
    IonButton, IonIcon, IonAvatar, IonNote, IonSpinner, TranslatePipe, BadgeGridComponent,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>{{ 'profile.title' | translate }}</ion-title>
        <ion-buttons slot="end"><rf-notification-bell /></ion-buttons>
      </ion-toolbar>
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

        <section class="card badges">
          <div class="badges-head">
            <h2>{{ 'badges.title' | translate }}</h2>
            <span class="muted">{{ 'badges.count' | translate: { count: unlockedKinds(), total: totalKinds } }}</span>
          </div>
          @if (badges(); as list) {
            <rf-badge-grid [earned]="list" [progress]="badgeProgress()" />
            @if (!list.length) { <p class="muted empty">{{ 'badges.empty' | translate }}</p> }
          }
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
          @if (auth.profile()?.isSuperadmin) {
            <ion-item button detail="true" routerLink="/admin" data-testid="admin-link">
              <ion-icon slot="start" name="shield-checkmark-outline" aria-hidden="true" />
              <ion-label>{{ 'admin.title' | translate }}</ion-label>
            </ion-item>
          }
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
    .badges { margin-bottom: 16px; }
    .badges-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; }
    .badges-head h2 { margin: 0; font-size: 1.05rem; font-weight: 700; }
    .empty { margin: 12px 0 0; font-size: 0.9rem; }
  `,
})
export class ProfilePage implements ViewWillEnter {
  protected readonly auth = inject(AuthService);
  private readonly scoring = inject(ScoringRepository);
  protected readonly badges = signal<UserAchievement[] | null>(null);
  protected readonly badgeProgress = signal<BadgeProgress | null>(null);
  protected readonly totalKinds = ACHIEVEMENTS.length;
  protected readonly unlockedKinds = computed(() => new Set((this.badges() ?? []).map((b) => b.code)).size);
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

  ionViewWillEnter(): void {
    const id = this.auth.user()?.id;
    if (!id) return;
    this.scoring.listMyAchievements(id).then((list) => this.badges.set(list), () => this.badges.set(this.badges() ?? []));
    this.scoring.getBadgeProgress(id).then((p) => this.badgeProgress.set(p), () => undefined);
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
