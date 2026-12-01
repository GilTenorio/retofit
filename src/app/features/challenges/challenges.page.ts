import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import type { ViewWillEnter } from '@ionic/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ChallengeCardComponent } from './challenge-card.component';
import { ChallengesStore } from './challenges.store';

@Component({
  selector: 'rf-challenges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, IonHeader, IonToolbar, IonTitle, IonContent, IonButtons, IonButton, IonIcon, IonSegment, IonSegmentButton,
    IonLabel, IonRefresher, IonRefresherContent, IonSkeletonText, TranslatePipe, EmptyStateComponent, ChallengeCardComponent,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>{{ 'challenges.title' | translate }}</ion-title>
        <ion-buttons slot="end">
          <ion-button routerLink="/join" [attr.aria-label]="'challenges.join' | translate">
            <ion-icon aria-hidden="true" slot="icon-only" name="enter-outline" />
          </ion-button>
          <ion-button routerLink="/challenges/new" [attr.aria-label]="'challenges.create' | translate">
            <ion-icon aria-hidden="true" slot="icon-only" name="add" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)">
        <ion-refresher-content />
      </ion-refresher>
      <div class="page-container">
        @if (store.fromCache()) {
          <p class="offline" role="status"><ion-icon name="cloud-offline-outline" aria-hidden="true" /> {{ 'challenges.offlineCached' | translate }}</p>
        }

        @if (store.items() === null) {
          @if (store.errorKey(); as err) {
            <rf-empty-state icon="cloud-offline-outline" [title]="err | translate" message="">
              <ion-button fill="outline" (click)="store.refresh()">{{ 'common.retry' | translate }}</ion-button>
            </rf-empty-state>
          } @else {
            @for (i of [1, 2]; track i) {
              <div class="card skeleton">
                <ion-skeleton-text [animated]="true" style="height: 96px; margin: 0" />
                <div class="pad">
                  <ion-skeleton-text [animated]="true" style="width: 60%; height: 18px" />
                  <ion-skeleton-text [animated]="true" style="width: 40%" />
                </div>
              </div>
            }
          }
        } @else if (store.items()!.length === 0) {
          <rf-empty-state icon="flag-outline" [title]="'challenges.emptyTitle' | translate" [message]="'challenges.emptyBody' | translate">
            <div class="actions">
              <ion-button routerLink="/challenges/new"><ion-icon aria-hidden="true" slot="start" name="add" />{{ 'challenges.create' | translate }}</ion-button>
              <ion-button fill="outline" routerLink="/join"><ion-icon aria-hidden="true" slot="start" name="enter-outline" />{{ 'challenges.join' | translate }}</ion-button>
            </div>
          </rf-empty-state>
        } @else {
          <ion-segment [value]="segment()" (ionChange)="segment.set($any($event.detail.value))">
            <ion-segment-button value="current"><ion-label>{{ 'challenges.segmentCurrent' | translate }} ({{ store.current().length }})</ion-label></ion-segment-button>
            <ion-segment-button value="past"><ion-label>{{ 'challenges.segmentPast' | translate }} ({{ store.past().length }})</ion-label></ion-segment-button>
          </ion-segment>

          @let list = segment() === 'current' ? store.current() : store.past();
          <div class="list">
            @for (c of list; track c.id) {
              <rf-challenge-card [challenge]="c" />
            } @empty {
              <p class="muted center">{{ (segment() === 'current' ? 'challenges.emptyBody' : 'challenges.pastEmpty') | translate }}</p>
            }
          </div>

          <div class="actions bottom">
            <ion-button expand="block" routerLink="/challenges/new"><ion-icon aria-hidden="true" slot="start" name="add" />{{ 'challenges.create' | translate }}</ion-button>
            <ion-button expand="block" fill="outline" routerLink="/join"><ion-icon aria-hidden="true" slot="start" name="enter-outline" />{{ 'challenges.join' | translate }}</ion-button>
          </div>
        }
      </div>
    </ion-content>
  `,
  styles: `
    ion-segment { margin-bottom: 16px; }
    .skeleton { padding: 0; overflow: hidden; margin-bottom: 14px; }
    .skeleton .pad { padding: 12px 16px; }
    .actions { display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
    .actions.bottom { margin-top: 8px; }
    .offline { display: flex; gap: 8px; align-items: center; color: var(--ion-color-medium); font-size: 0.875rem; margin: 0 0 12px; }
    .center { text-align: center; padding: 24px 0; }
  `,
})
export class ChallengesPage implements ViewWillEnter {
  protected readonly store = inject(ChallengesStore);
  protected readonly segment = signal<'current' | 'past'>('current');

  ionViewWillEnter(): void {
    // Al volver a la pestaña se refresca en segundo plano (p. ej. después de crear o unirse).
    void this.store.refresh();
  }

  async onRefresh(event: CustomEvent): Promise<void> {
    await this.store.refresh();
    (event.target as HTMLIonRefresherElement).complete();
  }
}
