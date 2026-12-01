import { Injectable, signal } from '@angular/core';
import { ThemePreference } from '../../domain/entities';

const STORAGE_KEY = 'retofit-theme';

/** Modo claro/oscuro con la clase `ion-palette-dark` de Ionic. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly _preference = signal<ThemePreference>('system');
  readonly preference = this._preference.asReadonly();
  private readonly media = window.matchMedia('(prefers-color-scheme: dark)');

  init(): void {
    this.media.addEventListener('change', () => this.apply());
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Ignorado.
    }
    this.set(saved === 'light' || saved === 'dark' ? saved : 'system');
  }

  set(pref: ThemePreference): void {
    this._preference.set(pref);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Ignorado.
    }
    this.apply();
  }

  private apply(): void {
    const pref = this._preference();
    const dark = pref === 'dark' || (pref === 'system' && this.media.matches);
    document.documentElement.classList.toggle('ion-palette-dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1f17' : '#059669');
  }
}
