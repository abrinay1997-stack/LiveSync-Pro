import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          '/api': { target: 'http://localhost:8787', changeOrigin: false },
        },
      },
      plugins: [react()],
      // Las claves de IA viven solo en el Worker (secretos de Cloudflare); nunca en el bundle.
      // En desarrollo, /api se redirige al Worker local (`cd worker && npx wrangler dev`).
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
