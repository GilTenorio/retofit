import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'ios' | 'android' | 'windows' | 'mac' | 'other';

/**
 * Detección de nuevas versiones, de instalación y del evento beforeinstallprompt
 * (que solo existe en navegadores Chromium; Safari usa instrucciones manuales).
 */
@Injectable({ providedIn: 'root' })
export class PwaService {
  private readonly swUpdate = inject(SwUpdate);
  private deferredPrompt: BeforeInstallPromptEvent | null = null;

  readonly updateReady = signal(false);
  readonly canPromptInstall = signal(false);
  readonly isStandalone = signal(this.detectStandalone());
  readonly online = signal(navigator.onLine);

  init(): void {
    window.addEventListener('online', () => this.online.set(true));
    window.addEventListener('offline', () => this.online.set(false));
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e as BeforeInstallPromptEvent;
      this.canPromptInstall.set(true);
    });
    window.addEventListener('appinstalled', () => {
      this.isStandalone.set(true);
      this.canPromptInstall.set(false);
    });
    window.matchMedia('(display-mode: standalone)').addEventListener('change', () =>
      this.isStandalone.set(this.detectStandalone()),
    );

    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates
        .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
        .subscribe(() => this.updateReady.set(true));
      // Revisa actualizaciones al volver a la app.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void this.swUpdate.checkForUpdate().catch(() => undefined);
      });
    }
  }

  async applyUpdate(): Promise<void> {
    await this.swUpdate.activateUpdate();
    document.location.reload();
  }

  async promptInstall(): Promise<void> {
    if (!this.deferredPrompt) return;
    await this.deferredPrompt.prompt();
    await this.deferredPrompt.userChoice;
    this.deferredPrompt = null;
    this.canPromptInstall.set(false);
  }

  platform(): InstallPlatform {
    const ua = navigator.userAgent;
    const iPadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    if (/iPhone|iPad|iPod/.test(ua) || iPadOs) return 'ios';
    if (/Android/.test(ua)) return 'android';
    if (/Windows/.test(ua)) return 'windows';
    if (/Macintosh/.test(ua)) return 'mac';
    return 'other';
  }

  private detectStandalone(): boolean {
    const nav = navigator as Navigator & { standalone?: boolean };
    return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  }
}
