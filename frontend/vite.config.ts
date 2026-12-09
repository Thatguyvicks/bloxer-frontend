import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        // Kenney packs are a downloadable asset library; caching every preview and
        // source texture during first install would defeat lazy resource delivery.
        globIgnores: ['**/assets/kenney/**'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Cache only models actually opened by a player/editor; never precache the full 147 MB library.
            urlPattern: ({ url }) => url.pathname.startsWith('/assets/kenney/'),
            handler: 'CacheFirst',
            options: { cacheName: 'bloxer-kenney-models', expiration: { maxEntries: 1200, maxAgeSeconds: 60 * 60 * 24 * 45 } },
          },
          {
            urlPattern: ({ url }) =>
              url.pathname === '/api/assets/manifest' || url.pathname === '/api/assets/packs',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'bloxer-assets-meta', expiration: { maxEntries: 40, maxAgeSeconds: 86400 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/assets/file/'),
            handler: 'CacheFirst',
            options: { cacheName: 'bloxer-resource-files', expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            urlPattern: ({ url, request }) => request.destination === 'image' && url.pathname.startsWith('/uploads'),
            handler: 'CacheFirst',
            options: { cacheName: 'bloxer-images', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 } },
          },
        ],
        // Never cache API responses containing private data or authentication tokens.
        navigateFallbackDenylist: [/^\/api/],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: { port: 5173, host: true },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', '@react-three/fiber', '@react-three/drei'],
          vendor: ['react', 'react-dom', 'react-router-dom', 'framer-motion', 'zustand'],
        },
      },
    },
  },
});
