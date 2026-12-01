import type { CapacitorConfig } from '@capacitor/cli';

// Preparado para futuras compilaciones nativas (iOS/Android). Hoy la app se distribuye como PWA.
const config: CapacitorConfig = {
  appId: 'com.retofit.app',
  appName: 'RetoFit',
  webDir: 'dist/retofit',
};

export default config;
