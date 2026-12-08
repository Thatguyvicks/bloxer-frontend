import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/outfit';
import './index.css';
import App from './App';
import { registerSW } from 'virtual:pwa-register';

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
