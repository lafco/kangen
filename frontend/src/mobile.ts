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

export default app;
