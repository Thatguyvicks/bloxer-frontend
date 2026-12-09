import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/outfit';
import './index.css';
import App from './App';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';

// Match the dark app chrome on native builds; otherwise the Android status bar
// can stay white when the device is in light mode.
if (Capacitor.isNativePlatform()) {
  void import('@capacitor/status-bar').then(async ({ StatusBar, Style }) => {
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setStyle({ style: Style.Dark });
      if (Capacitor.getPlatform() === 'android') await StatusBar.setBackgroundColor({ color: '#06070b' });
    } catch { /* plugin unavailable */ }
  });
}

registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    window.setInterval(() => void registration.update().catch(() => undefined), 60 * 60 * 1000);
  },
});

const container = document.getElementById('root');
if (!container) throw new Error('Root element not found');

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
