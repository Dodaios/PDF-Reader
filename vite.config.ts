import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2023', chunkSizeWarningLimit: 850 },
  server: { host: '127.0.0.1' },
  preview: {
    cors: false,
    headers: { 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' },
  },
})
