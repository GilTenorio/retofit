import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ProgressPhoto } from '../../domain/entities';
import { PhotoRepository } from '../../data/repositories/photo.repository';
import { ProgressRepository } from '../../data/repositories/progress.repository';
import { AuthService } from '../../core/auth/auth.service';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { ACCEPTED_IMAGE_TYPES, resizeImage } from '../../shared/utils/image';

/** Fotos de progreso privadas: nadie más las ve, ni el admin del reto. */
@Component({
  selector: 'rf-photos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, LocalDayPipe, EmptyStateComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton,
    IonContent, IonButton, IonIcon, IonSpinner, IonModal,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/challenges/' + id() + '/progress'" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'photos.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (loading() && memberId() === null) {
        <div class="center"><ion-spinner name="crescent" /></div>
      } @else if (memberId() === null) {
        <rf-empty-state icon="images-outline" [title]="(errorKey() ?? 'challengeDetail.notFound') | translate" message="">
          <ion-button routerLink="/tabs/challenges">{{ 'home.goToChallenges' | translate }}</ion-button>
        </rf-empty-state>
      } @else {
        <div class="page-container ion-padding">
          <p class="private" role="note"><ion-icon name="lock-closed-outline" aria-hidden="true" /> {{ 'photos.private' | translate }}</p>

          @if (compare(); as c) {
            <section class="card compare" data-testid="photo-compare">
              <h2>{{ 'photos.compare' | translate }}</h2>
              <div class="pair">
                <figure><img [src]="c.first.url" [alt]="'photos.altOn' | translate: { date: (c.first.localDay | localDay: i18n.locale()) }" />
                  <figcaption>{{ c.first.localDay | localDay: i18n.locale() }}</figcaption></figure>
                <figure><img [src]="c.last.url" [alt]="'photos.altOn' | translate: { date: (c.last.localDay | localDay: i18n.locale()) }" />
                  <figcaption>{{ c.last.localDay | localDay: i18n.locale() }}</figcaption></figure>
              </div>
            </section>
          }

          <input #file type="file" [accept]="accepted" hidden (change)="picked($event)" data-testid="photo-input" />
          <ion-button expand="block" (click)="file.click()" [disabled]="uploading()" data-testid="photo-add">
            @if (uploading()) { <ion-spinner name="crescent" /> } @else {
              <ion-icon slot="start" name="camera-outline" aria-hidden="true" />{{ 'photos.add' | translate }}
            }
          </ion-button>
          <p class="muted tip">{{ 'photos.tip' | translate }}</p>

          @if (photos().length) {
            <div class="grid" data-testid="photo-grid">
              @for (p of photos(); track p.id) {
                <button type="button" class="thumb" (click)="open(p)"
                  [attr.aria-label]="'photos.altOn' | translate: { date: (p.localDay | localDay: i18n.locale()) }">
                  @if (p.url) { <img [src]="p.url" alt="" loading="lazy" /> }
                  <span>{{ p.localDay | localDay: i18n.locale() }}</span>
                </button>
              }
            </div>
          } @else if (!loading()) {
            <p class="empty muted">{{ 'photos.empty' | translate }}</p>
          }
        </div>
      }

      <ion-modal [isOpen]="!!selected()" (didDismiss)="selected.set(null)">
        <ng-template>
          <ion-header>
            <ion-toolbar>
              <ion-title>{{ selected()?.localDay ?? '' | localDay: i18n.locale() : 'long' }}</ion-title>
              <ion-buttons slot="end"><ion-button (click)="selected.set(null)">{{ 'common.close' | translate }}</ion-button></ion-buttons>
            </ion-toolbar>
          </ion-header>
          <ion-content class="ion-padding">
            @if (selected(); as s) {
              @if (s.url) { <img class="full" [src]="s.url" [alt]="'photos.altOn' | translate: { date: (s.localDay | localDay: i18n.locale()) }" /> }
              @if (s.note) { <p>{{ s.note }}</p> }
              <ion-button expand="block" fill="clear" color="danger" (click)="remove(s)" data-testid="photo-delete">
                <ion-icon slot="start" name="trash-outline" aria-hidden="true" />{{ 'photos.delete' | translate }}
              </ion-button>
            }
          </ion-content>
        </ng-template>
      </ion-modal>
    </ion-content>
  `,
  styles: `
    .center { display: grid; place-items: center; padding: 48px; }
    .private { display: flex; gap: 8px; align-items: flex-start; padding: 12px; border-radius: 12px; margin: 0 0 14px;
      background: rgba(var(--ion-color-primary-rgb), 0.1); line-height: 1.4; }
    .private ion-icon { flex: none; margin-top: 2px; }
    .compare h2 { margin: 0 0 10px; font-size: 1.05rem; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    figure { margin: 0; }
    figure img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 12px; display: block; }
    figcaption { text-align: center; font-size: 0.82rem; margin-top: 4px; }
    .tip { font-size: 0.8rem; text-align: center; margin: 6px 8px 14px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .thumb { position: relative; padding: 0; border: 0; border-radius: 10px; overflow: hidden; aspect-ratio: 1;
      background: var(--ion-color-step-100, #eee); cursor: pointer; }
    .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .thumb span { position: absolute; left: 0; right: 0; bottom: 0; padding: 2px 4px; font-size: 0.7rem; color: #fff;
      background: rgba(0, 0, 0, 0.55); }
    .empty { text-align: center; margin: 24px; }
    .full { width: 100%; border-radius: 12px; }
  `,
})
export class PhotosPage implements ViewWillEnter {
  readonly id = input.required<string>();

  private readonly repo = inject(PhotoRepository);
  private readonly progress = inject(ProgressRepository);
  private readonly auth = inject(AuthService);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected readonly accepted = ACCEPTED_IMAGE_TYPES.join(',');
  protected readonly memberId = signal<string | null>(null);
  protected readonly photos = signal<ProgressPhoto[]>([]);
  protected readonly selected = signal<ProgressPhoto | null>(null);
  protected readonly loading = signal(false);
  protected readonly uploading = signal(false);
  protected readonly errorKey = signal<string | null>(null);

  /** La primera y la más reciente, para comparar (si hay al menos 2). */
  protected readonly compare = computed(() => {
    const list = this.photos().filter((p) => p.url);
    return list.length >= 2 ? { first: list[list.length - 1], last: list[0] } : null;
  });

  ionViewWillEnter(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const memberId = this.memberId() ?? (await this.progress.getMine(this.id())).memberId;
      this.memberId.set(memberId);
      this.photos.set(await this.repo.list(memberId));
      this.errorKey.set(null);
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected open(p: ProgressPhoto): void {
    this.selected.set(p);
  }

  protected async picked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const uid = this.auth.user()?.id;
    if (!file || !uid || !this.memberId()) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      await this.toast('photos.badType', 'danger');
      return;
    }
    this.uploading.set(true);
    try {
      let image: Blob;
      try {
        image = await resizeImage(file, 1280, 0.8);
      } catch {
        await this.toast('photos.badType', 'danger');
        return;
      }
      await this.repo.add(this.memberId()!, uid, image, null);
      await this.load();
      await this.toast('photos.saved', 'success');
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    } finally {
      this.uploading.set(false);
    }
  }

  protected async remove(p: ProgressPhoto): Promise<void> {
    const t = (k: string) => this.i18n.instant(k);
    const alert = await this.alerts.create({
      header: t('photos.deleteTitle'),
      buttons: [{ text: t('common.cancel'), role: 'cancel' }, { text: t('photos.delete'), role: 'confirm', cssClass: 'alert-danger' }],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'confirm') return;
    try {
      await this.repo.remove(p);
      this.selected.set(null);
      await this.load();
    } catch (e) {
      await this.toast(errorToMessageKey(e), 'danger');
    }
  }

  private async toast(key: string, color: 'success' | 'danger'): Promise<void> {
    const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2200, position: 'top', color });
    await t.present();
  }
}
