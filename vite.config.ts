import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { readFileSync } from 'node:fs';

// Never pass a private repository name or the event payload to the browser.
function publicRepository() {
  const event = process.env.GITHUB_EVENT_PATH;
  if (!event) return process.env.GITHUB_ACTIONS ? null : undefined;
  const { repository } = JSON.parse(readFileSync(event, 'utf8'));
  return repository?.private === false && (!repository.visibility || repository.visibility === 'public')
    ? repository.full_name ?? null : null;
}

export default defineConfig({
  plugins: [react()],
  define: { __PUBLIC_REPOSITORY__: JSON.stringify(publicRepository()) ?? 'undefined' },
  base: process.env.VITE_BASE_PATH || '/quakeweather/', // GitHub Pages base path
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src/client'),
      '@shared': path.resolve(__dirname, './src/shared'),
      '@server': path.resolve(__dirname, './src/server'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'mapbox-gl': ['mapbox-gl'],
          'react-vendor': ['react', 'react-dom'],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
});

