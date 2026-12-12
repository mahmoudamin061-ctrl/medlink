import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    manifest: { name: 'MedLink', short_name: 'MedLink', description: 'One connected history. Concept prototype, sample data.',
      theme_color: '#0a1628', background_color: '#0a1628', display: 'standalone', start_url: '/',
      icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }] },
    workbox: { globPatterns: ['**/*.{js,css,html,svg}'], skipWaiting: true, clientsClaim: true, cleanupOutdatedCaches: true }
  })]
})
