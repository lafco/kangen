// Service worker do PWA da Agenda (/mobile).
//
// A UI vem sempre do servidor, então navegações são rede-primeiro (com
// fallback para a última cópia boa); os assets do Vite têm hash no nome e são
// imutáveis, então cache-primeiro com revalidação em segundo plano. API e
// WebSocket passam direto, sem cache.
const CACHE = 'kangen-mobile-v1';
const SHELL = '/mobile';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Fontes do Google etc.: deixa o navegador cuidar.
  if (url.origin !== self.location.origin) return;

  const { request } = event;

  // Navegação (abrir a Agenda): tenta o servidor e guarda a última versão boa.
  // `cache: 'reload'` pula o cache HTTP — a UI vem sempre fresca do servidor
  // (sem Tailscale, cai no shell em cache).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'reload' })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(SHELL, copy));
          return response;
        })
        .catch(() =>
          caches.match(SHELL).then((hit) => {
            if (hit) return hit;
            return new Response('Sem conexão e sem cache da Agenda.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            });
          }),
        ),
    );
    return;
  }

  // Assets do Vite (nomes com hash): cache-primeiro, revalida em segundo plano.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }

  // API e o resto: sem intervenção.
});
