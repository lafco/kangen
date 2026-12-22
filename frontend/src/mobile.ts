import { mount } from 'svelte';
import './app.css';
import MobileApp from './MobileApp.svelte';
import { store } from './lib/store.svelte.js';
import { installOffline, onSnapshot, syncAll } from './lib/offline/index';

const target = document.getElementById('app');
if (!target) {
  throw new Error('elemento #app não encontrado');
}

// PWA: registra o service worker quando a página é servida em /mobile
// (produção). Em dev o Vite serve mobile.html, então fica de fora; o escopo
// é /mobile, então o SPA do desktop não é afetado.
if (location.pathname === '/mobile' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/mobile/sw.js', { scope: '/mobile' })
    .catch((err) => console.warn('service worker não registrado:', err));
}

// Recarga ao voltar para o primeiro plano: o iOS retoma o PWA do estado
// suspenso sem recarregar a página, então a UI ficaria presa na versão
// antiga. Depois de um tempo em segundo plano, recarrega — o service worker
// busca o shell na rede (rede-primeiro), então a versão nova chega sozinha.
// Trocar rapidamente de app (menos de 10 s) não recarrega, para não perder
// o que estava fazendo.
const RELOAD_AFTER_HIDDEN_MS = 10_000;
let hiddenAt: number | null = null;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
  } else if (hiddenAt !== null) {
    const away = Date.now() - hiddenAt;
    hiddenAt = null;
    if (away > RELOAD_AFTER_HIDDEN_MS) location.reload();
  }
});

/**
 * Boot da Agenda.
 *
 * A camada offline é instalada **antes** do `mount` (ver
 * `docs/PLANO-MOBILE-OFFLINE.md`): assim a primeira renderização já lê o
 * snapshot do aparelho, mesmo sem rede. O pull do bundle vai em segundo plano
 * e, quando chega, o store reaplica o estado sem perder a tela em que o
 * usuário está.
 */
async function boot(root: HTMLElement): Promise<void> {
  try {
    await installOffline();
  } catch (err) {
    // Cache quebrado não pode impedir o app de abrir: segue só com a rede.
    console.warn('modo offline desligado:', err);
  }
  mount(MobileApp, { target: root });
  onSnapshot(() => void store.reloadFromCache());
  // Pull (dados e conflitos) e depois a fila de uma sessão anterior. Falha sem
  // rede sem atrapalhar a tela, que já está montada com o cache.
  void syncAll();
}

void boot(target);
