import { mount } from 'svelte';
import './app.css';
import MobileApp from './MobileApp.svelte';

const target = document.getElementById('app');
if (!target) {
  throw new Error('elemento #app não encontrado');
}

const app = mount(MobileApp, { target });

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

export default app;
