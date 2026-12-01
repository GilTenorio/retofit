import type { CapacitorConfig } from '@capacitor/cli';

// App nativa (Android; iOS cuando haya una Mac). Usa el mismo código que la PWA.
// Compilar: npm run build:native y luego npm run cap:android (abre Android Studio).
const config: CapacitorConfig = {
  appId: 'com.retofit.app',
  appName: 'RetoFit',
  webDir: 'dist/retofit',
  android: {
    // Las fotos de progreso se eligen con el selector de archivos del sistema (cámara o galería).
    allowMixedContent: false,
  },
};

export default config;
