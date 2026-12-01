import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ToastController } from '@ionic/angular/toast-controller';
import { TranslatePipe } from '@ngx-translate/core';
import { ChallengePreview } from '../../domain/entities';
import { challengeTimeline, extractInviteCode, isValidInviteCode, toLocalDay } from '../../domain/rules';
import { ChallengeRepository } from '../../data/repositories/challenge.repository';
import { errorToMessageKey } from '../../core/errors/error-message';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalDayPipe } from '../../shared/pipes/local-day.pipe';
import { ChallengesStore } from './challenges.store';

@Component({
  selector: 'rf-join',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, TranslatePipe, LocalDayPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent,
    IonInput, IonButton, IonIcon, IonSpinner,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/challenges" [text]="'common.back' | translate" /></ion-buttons>
        <ion-title>{{ 'join.title' | translate }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="page-container">
        @if (!preview()) {
          <form class="card" (ngSubmit)="search()">
            <div class="icon"><ion-icon name="enter-outline" aria-hidden="true" /></div>
            <ion-input name="code" [(ngModel)]="codeText" fill="outline" labelPlacement="floating" class="code-input"
              autocapitalize="characters" autocomplete="off" [spellcheck]="false"
              [label]="'join.codeLabel' | translate" [helperText]="'join.codeHelp' | translate" />
            @if (errorKey()) { <p class="form-error" role="alert">{{ errorKey()! | translate }}</p> }
            <ion-button expand="block" type="submit" [disabled]="busy() || !codeText.trim()">
              @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ 'join.search' | translate }} }
            </ion-button>
          </form>
        } @else {
          @let p = preview()!;
          <article class="card preview">
            <div class="cover" [style.background-image]="p.coverUrl ? 'url(' + p.coverUrl + ')' : null">
              @if (!p.coverUrl) { <ion-icon name="trophy" aria-hidden="true" /> }
            </div>
            <div class="body">
              <h2>{{ p.name }}</h2>
              @if (p.ownerName) { <p class="muted">{{ 'join.organizer' | translate: { name: p.ownerName } }}</p> }
              <p class="meta">
                <span><ion-icon name="calendar-outline" aria-hidden="true" /> {{ p.startDate | localDay: i18n.locale() }} – {{ p.endDate | localDay: i18n.locale() }}</span>
                <span><ion-icon name="people-outline" aria-hidden="true" /> {{ 'challenges.members' | translate: { count: p.memberCount, max: p.maxParticipants } }}</span>
              </p>
              @if (p.description) { <p class="desc">{{ p.description }}</p> }

              @if (p.alreadyMember) {
                <p class="notice ok">{{ 'join.alreadyMember' | translate }}</p>
                <ion-button expand="block" (click)="open(p.challengeId)">{{ 'join.open' | translate }}</ion-button>
              } @else if (!joinable()) {
                <p class="notice bad">{{ 'join.closed' | translate }}</p>
              } @else if (p.memberCount >= p.maxParticipants) {
                <p class="notice bad">{{ 'join.full' | translate }}</p>
              } @else {
                @if (p.requiresApproval) { <p class="notice">{{ 'join.approvalNotice' | translate }}</p> }
                @if (errorKey()) { <p class="form-error" role="alert">{{ errorKey()! | translate }}</p> }
                <ion-button expand="block" (click)="join()" [disabled]="busy()">
                  @if (busy()) { <ion-spinner name="crescent" /> } @else { {{ (p.requiresApproval ? 'join.requestButton' : 'join.joinButton') | translate }} }
                </ion-button>
              }
              <ion-button expand="block" fill="clear" (click)="reset()">{{ 'join.otherCode' | translate }}</ion-button>
            </div>
          </article>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .icon { width: 64px; height: 64px; border-radius: 50%; margin: 4px auto 16px; display: grid; place-items: center;
      background: rgba(var(--ion-color-primary-rgb), 0.12); color: var(--ion-color-primary); font-size: 30px; }
    .code-input { margin-bottom: 18px; font-size: 1.3rem; letter-spacing: 0.15em; font-weight: 700; }
    .preview { padding: 0; overflow: hidden; }
    .cover { height: 130px; display: grid; place-items: center; background: linear-gradient(135deg, var(--ion-color-primary), var(--ion-color-primary-shade));
      background-size: cover; background-position: center; }
    .cover ion-icon { font-size: 48px; color: rgba(255, 255, 255, 0.85); }
    .body { padding: 16px; }
    h2 { margin: 0 0 4px; font-weight: 800; }
    .meta { display: flex; flex-direction: column; gap: 6px; font-size: 0.9rem; }
    .meta span { display: inline-flex; gap: 6px; align-items: center; }
    .desc { white-space: pre-line; line-height: 1.5; }
    .notice { padding: 10px 12px; border-radius: 12px; background: rgba(var(--ion-color-warning-rgb), 0.15); font-size: 0.9rem; }
    .notice.ok { background: rgba(var(--ion-color-success-rgb), 0.15); }
    .notice.bad { background: rgba(var(--ion-color-danger-rgb), 0.12); }
  `,
})
export class JoinPage implements OnInit {
  /** Presente en /join/:code (enlace de invitación). */
  readonly code = input<string | undefined>();

  private readonly repo = inject(ChallengeRepository);
  private readonly store = inject(ChallengesStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastController);
  protected readonly i18n = inject(I18nService);

  protected codeText = '';
  protected readonly preview = signal<ChallengePreview | null>(null);
  protected readonly busy = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly joinable = signal(true);

  ngOnInit(): void {
    const code = this.code();
    if (code) {
      this.codeText = code;
      void this.search();
    }
  }

  async search(): Promise<void> {
    const code = extractInviteCode(this.codeText);
    this.errorKey.set(null);
    if (!isValidInviteCode(code)) {
      this.errorKey.set('join.invalidCode');
      return;
    }
    this.busy.set(true);
    try {
      const p = await this.repo.preview(code);
      if (!p) {
        this.errorKey.set('join.notFound');
        return;
      }
      this.codeText = code;
      const t = challengeTimeline(p, toLocalDay(new Date(), 'UTC'));
      this.joinable.set(t.joinable);
      this.preview.set(p);
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  async join(): Promise<void> {
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      const { challengeId, result } = await this.repo.join(this.codeText);
      void this.store.refresh();
      const key = result === 'pending' ? 'join.pendingSent' : result === 'joined' ? 'join.joined' : 'join.alreadyMember';
      const t = await this.toasts.create({ message: this.i18n.instant(key), duration: 2500, position: 'top', color: 'success' });
      await t.present();
      await this.open(challengeId);
    } catch (e) {
      this.errorKey.set(errorToMessageKey(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected open(id: string): Promise<boolean> {
    return this.router.navigate(['/challenges', id], { replaceUrl: true });
  }

  protected reset(): void {
    this.preview.set(null);
    this.codeText = '';
    this.errorKey.set(null);
  }
}
