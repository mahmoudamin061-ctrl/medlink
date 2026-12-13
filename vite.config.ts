import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    manifest: { name: 'MedLink', short_name: 'MedLink', description: 'One connected history. Concept prototype, sample data.',
      theme_color: '#0a1c38', background_color: '#0a1c38', display: 'standalone', start_url: '/',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      ] },
    workbox: { globPatterns: ['**/*.{js,css,html,svg,png}'], skipWaiting: true, clientsClaim: true, cleanupOutdatedCaches: true }
  })]
})
