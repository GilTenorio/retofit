import { Routes } from '@angular/router';
import { authGuard, guestGuard, superadminGuard } from './core/auth/auth.guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tabs/home' },
  {
    path: 'auth',
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'login' },
      {
        path: 'login',
        canActivate: [guestGuard],
        loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
      },
      {
        path: 'register',
        canActivate: [guestGuard],
        loadComponent: () => import('./features/auth/register.page').then((m) => m.RegisterPage),
      },
      {
        path: 'forgot-password',
        loadComponent: () => import('./features/auth/forgot-password.page').then((m) => m.ForgotPasswordPage),
      },
      {
        path: 'reset-password',
        canActivate: [authGuard],
        loadComponent: () => import('./features/auth/reset-password.page').then((m) => m.ResetPasswordPage),
      },
    ],
  },
  {
    path: 'tabs',
    canActivate: [authGuard],
    loadChildren: () => import('./features/tabs/tabs.routes').then((m) => m.TABS_ROUTES),
  },
  {
    path: 'admin',
    canActivate: [superadminGuard],
    loadComponent: () => import('./features/admin/admin.page').then((m) => m.AdminPage),
  },
  {
    path: 'challenges',
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: '/tabs/challenges' },
      {
        path: 'new',
        loadComponent: () => import('./features/challenges/challenge-form.page').then((m) => m.ChallengeFormPage),
      },
      {
        path: ':id/edit',
        loadComponent: () => import('./features/challenges/challenge-form.page').then((m) => m.ChallengeFormPage),
      },
      {
        path: ':id/goal',
        loadComponent: () => import('./features/progress/goal.page').then((m) => m.GoalPage),
      },
      {
        path: ':id/progress',
        loadComponent: () => import('./features/progress/progress.page').then((m) => m.ProgressPage),
      },
      {
        path: ':id/habits',
        loadComponent: () => import('./features/habits/habits.page').then((m) => m.HabitsPage),
      },
      {
        path: ':id/measurements',
        loadComponent: () => import('./features/habits/measurements.page').then((m) => m.MeasurementsPage),
      },
      {
        path: ':id/photos',
        loadComponent: () => import('./features/habits/photos.page').then((m) => m.PhotosPage),
      },
      {
        path: ':id/rewards/new',
        loadComponent: () => import('./features/rewards/reward-editor.page').then((m) => m.RewardEditorPage),
      },
      {
        path: ':id/rewards/:rewardId',
        loadComponent: () => import('./features/rewards/reward-editor.page').then((m) => m.RewardEditorPage),
      },
      {
        path: ':id',
        loadComponent: () => import('./features/challenges/challenge-detail.page').then((m) => m.ChallengeDetailPage),
      },
    ],
  },
  {
    path: 'join',
    canActivate: [authGuard],
    children: [
      { path: '', loadComponent: () => import('./features/challenges/join.page').then((m) => m.JoinPage) },
      { path: ':code', loadComponent: () => import('./features/challenges/join.page').then((m) => m.JoinPage) },
    ],
  },
  {
    path: 'log',
    canActivate: [authGuard],
    loadComponent: () => import('./features/progress/log-progress.page').then((m) => m.LogProgressPage),
  },
  {
    path: 'notifications',
    canActivate: [authGuard],
    loadComponent: () => import('./features/notifications/notifications.page').then((m) => m.NotificationsPage),
  },
  {
    path: 'settings',
    canActivate: [authGuard],
    loadChildren: () => import('./features/settings/settings.routes').then((m) => m.SETTINGS_ROUTES),
  },
  {
    path: 'setup',
    loadComponent: () => import('./features/settings/setup-required.page').then((m) => m.SetupRequiredPage),
  },
  {
    path: '**',
    loadComponent: () => import('./shared/components/not-found.page').then((m) => m.NotFoundPage),
  },
];
