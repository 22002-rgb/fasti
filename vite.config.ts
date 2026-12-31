import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        importScripts: ['push.js'],
        // Each file must be exactly the one built. If any is not, such as while a new version is still
        // spreading, the update is dropped, the old version stays whole, and it is tried again later.
        manifestTransforms: [(entries) => ({
          manifest: entries.map((e) => ({ ...e, integrity: `sha256-${createHash('sha256').update(readFileSync(`dist/${e.url}`)).digest('base64')}` })),
        })],
        // Without these a new version waits until every copy of the app is fully closed.
        skipWaiting: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        id: '/',
        name: 'Fasti',
        short_name: 'Fasti',
        description: 'Today at a glance, and the year behind it.',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        background_color: '#FAF9F7',
        theme_color: '#FAF9F7',
        shortcuts: [{ name: 'Add', url: '/#add', icons: [{ src: 'icon-192.png', sizes: '192x192' }] }],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
})
