import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Libraries change less often than the app: separate files let
        // returning visitors keep them cached across deploys
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/[\\/]@?firebase[\\/]/.test(id)) return 'firebase'
          if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
            return 'react'
          }
        },
      },
    },
  },
  // The emoji picker and the description editor are loaded lazily.
  // Pre-bundle them so the dev server does not discover them mid-session,
  // re-optimize, and fail the import until the page is reloaded.
  optimizeDeps: {
    include: [
      'emoji-picker-react',
      'emoji-picker-react/data/emojis-nb',
      'emoji-picker-react/data/emojis-en',
      '@tiptap/react',
      '@tiptap/starter-kit',
    ],
  },
})
