// Conecta ao WebSocket de eventos do kangen e imprime o que chegar.
// Uso: node scripts/ws-check.mjs [ws://127.0.0.1:8787/api/v1/ws]
const url = process.argv[2] ?? 'ws://127.0.0.1:8787/api/v1/ws';
const token = process.env.APP_TOKEN;
const target = token ? `${url}?token=${encodeURIComponent(token)}` : url;

const socket = new WebSocket(target);

socket.onopen = () => console.log('conectado:', target);
socket.onmessage = (event) => console.log('evento:', String(event.data));
socket.onerror = (event) => console.error('erro:', event?.message ?? event);
socket.onclose = () => {
  console.log('fechado');
  process.exit(0);
};

// Encerra sozinho depois de alguns segundos.
setTimeout(() => socket.close(), 8000);
