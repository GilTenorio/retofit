import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { RouteReuseStrategy, provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { isNativeApp } from './core/config/app-config';
import { IonicRouteStrategy } from '@ionic/angular/ionic-route-strategy';
import { provideIonicAngular } from '@ionic/angular/provide';
import { provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { routes } from './app.routes';
import { BundledTranslateLoader, I18nService } from './core/i18n/i18n.service';
import { PwaService } from './core/pwa/pwa.service';
import { ThemeService } from './core/theme/theme.service';
import { registerAppIcons } from './shared/utils/icons';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideIonicAngular({ mode: 'ios', useSetInputAPI: true }),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // Rutas con hash (/#/...) para que recargar en GitHub Pages no devuelva 404.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    provideTranslateService({
      loader: provideTranslateLoader(BundledTranslateLoader),
      fallbackLang: 'es-MX',
    }),
    provideServiceWorker('ngsw-worker.js', {
      // En la app nativa los archivos ya vienen dentro del paquete: no hace falta service worker.
      enabled: !isDevMode() && !isNativeApp(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(() => {
      registerAppIcons();
      inject(I18nService).init();
      inject(ThemeService).init();
      inject(PwaService).init();
    }),
  ],
};
