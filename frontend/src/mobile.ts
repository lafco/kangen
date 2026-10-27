import { mount } from 'svelte';
import './app.css';
import MobileApp from './MobileApp.svelte';

const target = document.getElementById('app');
if (!target) {
  throw new Error('elemento #app não encontrado');
}

const app = mount(MobileApp, { target });

export default app;
