import { Routes } from '@angular/router';
import { TabsPage } from './tabs.page';

export const TABS_ROUTES: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      { path: 'home', loadComponent: () => import('../dashboard/dashboard.page').then((m) => m.DashboardPage) },
      { path: 'challenges', loadComponent: () => import('../challenges/challenges.page').then((m) => m.ChallengesPage) },
      { path: 'leaderboard', loadComponent: () => import('../leaderboard/leaderboard.page').then((m) => m.LeaderboardPage) },
      { path: 'rewards', loadComponent: () => import('../rewards/rewards.page').then((m) => m.RewardsPage) },
      { path: 'profile', loadComponent: () => import('../profile/profile.page').then((m) => m.ProfilePage) },
      { path: '', pathMatch: 'full', redirectTo: 'home' },
    ],
  },
];
