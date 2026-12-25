import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'online.maxp.app',
  appName: 'MaxP',
  // The app opens the live site, so the APK carries only the page shown when it cannot be reached.
  webDir: 'native-shell',
  server: {
    url: 'https://maxp.online',
    androidScheme: 'https',
    cleartext: true,
    errorPath: 'index.html',
    allowNavigation: [
      'maxp.online',
      '*.maxp.online',
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: true,
      backgroundColor: '#ffffff',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0f172a',
    },
  },
};

export default config;
