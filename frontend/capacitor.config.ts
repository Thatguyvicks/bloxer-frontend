import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android builds use the bundled web app and talk to the configured API host.
 * Set BLOXER_API_URL / BLOXER_SERVER_URL when building a production APK.
 */
const config: CapacitorConfig = {
  appId: 'com.bloxer.app',
  appName: 'Bloxer',
  webDir: 'dist',
  backgroundColor: '#06070b',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
    cleartext: false,
    // During local development you can point the WebView at the Vite dev server:
    // url: 'http://10.0.2.2:5173',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1400,
      launchAutoHide: false,
      backgroundColor: '#0b0b13',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'Dark',
      backgroundColor: '#06070b',
      overlaysWebView: false,
    },
    Keyboard: {
      resize: 'body',
      style: 'dark',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
