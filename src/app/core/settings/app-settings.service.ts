import { Injectable, computed, inject, signal } from '@angular/core';
import { AppSettings } from '../../domain/entities';
import { AdminRepository, mapAppSettings } from '../../data/repositories/admin.repository';
import { I18nService } from '../i18n/i18n.service';

/** Configuración general que define el superadmin (aviso para todos, creación de retos). */
@Injectable({ providedIn: 'root' })
export class AppSettingsService {
  private readonly repo = inject(AdminRepository);
  private readonly i18n = inject(I18nService);
  private readonly _settings = signal<AppSettings>(mapAppSettings(null));
  private loadedAt = 0;

  readonly settings = this._settings.asReadonly();

  /** Aviso en el idioma actual (si no hay en inglés, se usa el de español). */
  readonly announcement = computed(() => {
    const s = this._settings();
    const text = this.i18n.locale() === 'en' ? s.announcementEn || s.announcementEs : s.announcementEs || s.announcementEn;
    return text ? { text, level: s.announcementLevel } : null;
  });

  /** Recarga a lo más cada 5 minutos, salvo que se pida forzar. */
  async refresh(force = false): Promise<void> {
    if (!force && Date.now() - this.loadedAt < 5 * 60_000) return;
    try {
      this._settings.set(await this.repo.getSettings());
      this.loadedAt = Date.now();
    } catch {
      // Sin conexión: se queda con lo último que tenía.
    }
  }

  set(s: AppSettings): void {
    this._settings.set(s);
    this.loadedAt = Date.now();
  }
}
