import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonFab } from '@ionic/angular/ion-fab';
import { IonFabButton } from '@ionic/angular/ion-fab-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonTabBar } from '@ionic/angular/ion-tab-bar';
import { IonTabButton } from '@ionic/angular/ion-tab-button';
import { IonTabs } from '@ionic/angular/ion-tabs';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'rf-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonFab, IonFabButton, RouterLink, TranslatePipe],
  template: `
    <ion-tabs>
      <ion-fab slot="fixed" vertical="bottom" horizontal="end" class="log-fab">
        <ion-fab-button routerLink="/log" [attr.aria-label]="'tabs.log' | translate">
          <ion-icon name="add" aria-hidden="true" />
        </ion-fab-button>
      </ion-fab>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="home">
          <ion-icon name="home-outline" aria-hidden="true" />
          <ion-label>{{ 'tabs.home' | translate }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="challenges">
          <ion-icon name="flag-outline" aria-hidden="true" />
          <ion-label>{{ 'tabs.challenges' | translate }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="leaderboard">
          <ion-icon name="podium-outline" aria-hidden="true" />
          <ion-label>{{ 'tabs.leaderboard' | translate }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="rewards">
          <ion-icon name="gift-outline" aria-hidden="true" />
          <ion-label>{{ 'tabs.rewards' | translate }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="profile">
          <ion-icon name="person-outline" aria-hidden="true" />
          <ion-label>{{ 'tabs.profile' | translate }}</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
  styles: `
    ion-tab-bar { --border: 0; box-shadow: 0 -1px 0 rgba(0, 0, 0, 0.06); padding-bottom: env(safe-area-inset-bottom); }
    .log-fab { bottom: calc(64px + env(safe-area-inset-bottom)); }
    ion-fab-button { --box-shadow: 0 8px 24px rgba(var(--ion-color-primary-rgb), 0.45); }
  `,
})
export class TabsPage {}
