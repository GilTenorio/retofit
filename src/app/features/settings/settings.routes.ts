import { Routes } from '@angular/router';

export const SETTINGS_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./settings.page').then((m) => m.SettingsPage) },
  { path: 'install', loadComponent: () => import('./install.page').then((m) => m.InstallPage) },
];
