import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// O dev server faz proxy para o kanb-server (padrão 127.0.0.1:8787),
// então o front chama a API por caminhos relativos (/api, /health).
export default defineConfig({
  plugins: [svelte()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/health': 'http://127.0.0.1:8787',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
