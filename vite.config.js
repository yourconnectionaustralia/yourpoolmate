// File: vite.config.js
// Your Pool Mate — Vite config
// PWA support: public/manifest.webmanifest + public/sw.js (registered in
// src/main.jsx, production builds only). No vite-plugin-pwa — the manifest
// and service worker are plain static files copied from /public.

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // React and Supabase change far less often than the app. In their own
        // files, a phone keeps them across most releases.
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
          if (/node_modules\/(@supabase|iceberg-js|tslib)\//.test(id)) return 'supabase'
        },
      },
    },
  },
})
