import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// O dev server faz proxy para o kangen-server (padrão 127.0.0.1:8787),
// então o front chama a API por caminhos relativos (/api, /health).
export default defineConfig({
  plugins: [svelte()],
  // Fronteira do vertical do RPG: `@kangen/core` é o núcleo (store, api, tipos,
  // primitivos) e `@kangen/rpg` é o pacote em vendor/kangen-rpg/web. Enquanto
  // a fase 2 não vira pacote npm de verdade, os aliases já fixam a importação.
  resolve: {
    alias: {
      '@kangen/core': fileURLToPath(new URL('./src/lib', import.meta.url)),
      '@kangen/rpg': fileURLToPath(new URL('../vendor/kangen-rpg/web/src/lib', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // O dev server lê os .svelte/.ts do pacote em ../vendor/kangen-rpg/web.
    fs: { allow: ['..'] },
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', ws: true },
      '/health': { target: 'http://127.0.0.1:8787' },
      // Retratos e imagens do canvas (servidos pelo kangen-server em /media).
      '/media': { target: 'http://127.0.0.1:8787' },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        mobile: fileURLToPath(new URL('./mobile.html', import.meta.url)),
      },
    },
  },
  // Carimbo do build, exibido ao lado do título "Agenda" para conferir
  // se o celular está rodando a versão mais nova (o iOS segura o PWA em
  // cache/memória, então é fácil ficar numa versão velha sem saber).
  define: {
    __KANGEN_BUILD__: JSON.stringify(
      new Date().toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    ),
  },
  // Os testes cobrem os módulos puros da ficha derivada (`src/lib/sheet/`):
  // parsers do livro, PV e fontes. Rodam no node, sem DOM e sem servidor.
  test: {
    environment: 'node',
    include: [
      'src/**/*.test.ts',
      '../vendor/kangen-rpg/web/src/**/*.test.ts',
    ],
  },
});
