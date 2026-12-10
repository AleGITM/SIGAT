import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import localAccounts from './dev/localAccounts.mjs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localAccounts()],
  server: {
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        zonas: fileURLToPath(new URL('./zonas-preview.html', import.meta.url)),
      },
    },
  },
})
