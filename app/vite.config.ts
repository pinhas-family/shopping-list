/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registration is ours (features/offline-sync/app-update.ts): it
      // checks on foreground return and reloads when a new worker takes
      // over. The generated registerSW.js did neither.
      injectRegister: false,
      workbox: {
        // With injectRegister:false the plugin no longer adds these;
        // without them a new worker waits forever behind the open app.
        skipWaiting: true,
        clientsClaim: true,
        navigateFallback: 'index.html',
        runtimeCaching: [{
          urlPattern: /\.mp4$/,
          handler: 'CacheFirst',
          options: { cacheName: 'install-video', expiration: { maxEntries: 2 } },
        }],
      },
      manifest: {
        name: 'רשימת קניות משפחתית',
        short_name: 'קניות',
        dir: 'rtl',
        lang: 'he',
        display: 'standalone',
        theme_color: '#1f6fd0',
        background_color: '#f3f7fc',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: './src/shared/test-setup.ts',
  },
})
