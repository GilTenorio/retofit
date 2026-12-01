import { Injectable, inject, signal } from '@angular/core';
import { TranslateLoader, TranslateService, TranslationObject } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { Locale } from '../../domain/entities';
import { EN } from './translations.en';
import { ES_MX } from './translations.es-MX';

const STORAGE_KEY = 'retofit-locale';
export const SUPPORTED_LOCALES: readonly Locale[] = ['es-MX', 'en'];

/** Las traducciones viajan dentro del bundle: funcionan sin conexión y sin rutas relativas. */
export class BundledTranslateLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return of(lang === 'en' ? EN : ES_MX);
  }
}

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly translate = inject(TranslateService);
  private readonly _locale = signal<Locale>('es-MX');
  readonly locale = this._locale.asReadonly();

  init(): void {
    this.translate.addLangs([...SUPPORTED_LOCALES]);
    this.use(this.detect());
  }

  use(locale: Locale): void {
    this._locale.set(locale);
    this.translate.use(locale);
    document.documentElement.lang = locale === 'en' ? 'en' : 'es-MX';
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Navegación privada: no se recuerda la preferencia.
    }
  }

  instant(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  private detect(): Locale {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'es-MX') return saved;
    } catch {
      // Ignorado.
    }
    return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es-MX';
  }
}
