#!/usr/bin/env node
// Dirige o SPA pelo Chrome DevTools Protocol (sem puppeteer): navega, clica,
// digita, fotografa e junta os erros de console.
//
// Uso: node tools/ui-check.mjs [url] ; variáveis SAIDA (prefixo dos PNG) e
// CDP_PORT (porta de depuração). O Chrome precisa rodar com
// --remote-debugging-port (ver scripts/ui-check.sh).
import { writeFileSync } from 'node:fs';

const ALVO = process.argv[2] ?? 'http://127.0.0.1:8795/';
// `MODO=hrpg`: o servidor roda só o vertical de RPG e a sidebar é reduzida.
const MODO = process.env.MODO ?? 'full';
const DEPORT = process.env.CDP_PORT ?? '9333';
const pasta = process.env.SAIDA ?? '/tmp/ui';

const lista = await (await fetch(`http://127.0.0.1:${DEPORT}/json/list`)).json();
const pagina = lista.find((t) => t.type === 'page');
const ws = new WebSocket(pagina.webSocketDebuggerUrl);

let id = 0;
const pendentes = new Map();
const erros = [];
const passos = [];

ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pendentes.has(msg.id)) {
    const { resolve, reject } = pendentes.get(msg.id);
    pendentes.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    const txt = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
    if (msg.params.type === 'error') erros.push(`console.error: ${txt}`);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    erros.push(`exception: ${d.text} ${d.exception?.description ?? ''}`);
  }
  if (msg.method === 'Log.entryAdded') {
    const e = msg.params.entry;
    if (e.level === 'error') erros.push(`log: ${e.text} ${e.url ?? ''}`);
  }
});

const env = (metodo, params = {}) =>
  new Promise((resolve, reject) => {
    const meu = ++id;
    pendentes.set(meu, { resolve, reject });
    ws.send(JSON.stringify({ id: meu, method: metodo, params }));
  });

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const avalia = async (expr) => {
  const r = await env('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${expr} -> ${r.exceptionDetails.text}`);
  return r.result.value;
};

/** Repete a expressão até virar verdadeira: a UI atualiza no ritmo da API. */
const ate = async (expr, limite = 8000) => {
  const fim = Date.now() + limite;
  while (Date.now() < fim) {
    if (await avalia(expr)) return true;
    await dormir(250);
  }
  return false;
};

const foto = async (nome) => {
  const r = await env('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${pasta}-${nome}.png`, Buffer.from(r.data, 'base64'));
};

const clicar = async (texto) => {
  const ok = await avalia(`(() => {
    const b = [...document.querySelectorAll('button')].find(
      (el) => el.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(texto)}
    );
    if (!b) return false;
    b.click();
    return true;
  })()`);
  await dormir(700);
  return ok;
};

/** Clica no card/linha que contém o texto (dentro da área principal). */
const abrir = async (texto) =>
  avalia(`(() => {
    const alvos = [...document.querySelectorAll('main button, main [role="button"], .mesa button')];
    const el = alvos.find((node) => node.textContent.includes(${JSON.stringify(texto)}));
    if (!el) return false;
    el.click();
    return true;
  })()`);

/** Digita no campo com `placeholder` que contenha o texto. */
const digitar = async (placeholder, valor, enter = true) =>
  avalia(`(() => {
    const el = [...document.querySelectorAll('input, textarea')].find((i) =>
      (i.placeholder ?? '').includes(${JSON.stringify(placeholder)})
    );
    if (!el) return false;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(valor)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.focus();
    ${enter ? `el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));` : ''}
    return true;
  })()`);

/** Lê a API pela própria página: prova que a UI gravou de verdade. */
const apiGet = async (caminho) =>
  avalia(`fetch(${JSON.stringify(caminho)}).then((r) => r.json())`);

const tecla = async (key) => {
  await avalia(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true }))`);
  await dormir(600);
};

// O título da sessão é um `input`: o `textContent` da página não o vê.
const PAGINA = `(() => {
  const campos = [...document.querySelectorAll('input, textarea')].map((i) => i.value).join(' ');
  return document.body.textContent + ' ' + campos;
})()`;
const textoPagina = () => avalia(PAGINA);

/** Espera uma condição sobre o texto da página (inclui campos). */
const exigirTexto = async (nome, trecho) => {
  const ok = await ate(`${PAGINA}.includes(${JSON.stringify(trecho)})`);
  passos.push({ nome, ok });
  if (!ok) erros.push(`${nome} (não achei "${trecho}")`);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${nome}`);
  return ok;
};

const exigir = async (nome, expr, detalhe = '') => {
  const ok = await ate(expr);
  passos.push({ nome, ok });
  if (!ok) erros.push(`${nome}${detalhe ? ` (${detalhe})` : ''}`);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${nome}`);
  return ok;
};

await new Promise((r) => ws.addEventListener('open', r));
await env('Page.enable');
await env('Runtime.enable');
await env('Log.enable');

// No modo `full` o perfil de RPG vem do localStorage; no `hrpg` o servidor já
// abre na Mesa.
await env('Page.navigate', { url: ALVO });
await dormir(2500);
if (MODO !== 'hrpg') {
  await avalia(`localStorage.setItem('kangen.preferences', JSON.stringify({ profile: 'dnd' }))`);
  await env('Page.reload');
  await dormir(4500);
} else {
  await dormir(2000);
}

// Uma instalação nova pode não ter campanha nenhuma: a sidebar basta.
await exigir('app carregou', '!!document.querySelector("aside, nav, .sidebar") && document.body.textContent.length > 50');

const abas = '[...document.querySelectorAll("aside button")].map((b) => b.textContent.trim())';
if (MODO === 'hrpg') {
  // A sidebar do modo hrpg tem só a Mesa e as campanhas.
  await exigir('sidebar com Mesa/Notas/Canvas e sem Agenda/Plantas', `['Mesa', 'Notas', 'Canvas'].every((t) => ${abas}.includes(t)) && !${abas}.some((t) => ['Agenda', 'Plantas'].includes(t))`);
  await exigir('abre direto na Mesa', `${abas}.includes('Mesa') && document.body.textContent.includes('Sessões')`);
} else {
  await clicar('Mesa');
}
await foto('1-mesa');

// --- Sessões ---
await clicar('Nova sessão');
const tituloSessao = `Sessão de teste ${Date.now() % 10000}`;
await digitar('Título da sessão', tituloSessao);
await exigirTexto('sessão criada aparece na lista', tituloSessao);
await foto('2-sessao');

// --- Encontros: criar, abrir, pôr monstro ---
await clicar('Encontros');
await clicar('Novo encontro');
const nomeEncontro = `Encontro de teste ${Date.now() % 10000}`;
await digitar('Nome do encontro', nomeEncontro);
await exigirTexto('encontro criado aparece na lista', nomeEncontro);
await foto('3-encontro');
await abrir(nomeEncontro);
await exigir('modal do encontro abriu', '!!document.querySelector("dialog, [role=\\"dialog\\"], .modal, .task-modal")');
await foto('4-encontro-aberto');

const temCampoMonstro = await digitar('Adicionar monstro', 'goblin', false);
await dormir(1500);
await exigir('campo de monstro do encontro existe', String(temCampoMonstro));
const opcoes = await avalia(`[...document.querySelectorAll('[role="option"], li[role="button"], .fuzzy-option')].map((e) => e.textContent.trim()).slice(0, 3)`);
console.log('     opções:', JSON.stringify(opcoes));
const escolheu = await avalia(`(() => {
  const el = document.querySelector('[role="option"], li[role="button"], .fuzzy-option');
  if (!el) return false;
  el.click();
  return true;
})()`);
await dormir(1500);
await exigir('monstro entrou no encontro', '!/Monstros \\(0\\)/.test(document.body.textContent)');
await foto('5-encontro-com-monstro');

// Combate
const iniciou = await clicar('Iniciar combate');
await exigir('combate inicia pelo encontro', 'document.body.textContent.toLowerCase().includes("rodada")');
await foto('6-combate');

// Dano no combatente focado e avanço de rodada.
const antes = await avalia('document.body.textContent');
const digitaDano = await avalia(String.raw`(() => {
  const campo = [...document.querySelectorAll('input')].find((el) =>
    (el.getAttribute('aria-label') ?? '').startsWith('Dano em')
  );
  if (!campo) return false;
  campo.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(campo, '4');
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  return true;
})()`);
await dormir(1500);
await exigir('campo de dano existe', String(digitaDano));
await exigir('dano muda o PV do combatente', 'document.body.textContent !== ' + JSON.stringify(antes));
await foto('6b-dano');
const proximo = (await clicar('Próximo')) || (await clicar('Nova rodada'));
await exigir('avança o turno ou a rodada', String(proximo));
await foto('6c-turno');

// O painel do combate cobre a Mesa: fecha antes de seguir (o combate continua).
await avalia(`document.querySelector('[aria-label="Fechar o painel do combate"]')?.click()`);
await dormir(800);
await tecla('Escape');

// --- NPCs ---
await clicar('NPCs');
await clicar('Novo NPC');
const nomeNpc = `NPC de teste ${Date.now() % 10000}`;
await digitar('Nome do NPC', nomeNpc);
await exigirTexto('NPC criado aparece na lista', nomeNpc);
await foto('7-npc');
await abrir(nomeNpc);
await exigir('ficha de NPC abre', '/atitude|situação|PV/i.test(document.body.textContent)');
await foto('7b-npc-aberto');
await tecla('Escape');

// --- PCs: criar a ficha e abrir ---
await clicar('PCs');
const nomePC = 'Ficha de teste';
if (!(await avalia(`document.body.textContent.includes(${JSON.stringify(nomePC)})`))) {
  await clicar('Nova ficha');
  await digitar('Nome do personagem', nomePC);
  await exigirTexto('ficha criada aparece na lista', nomePC);
}
await foto('8a-pcs');
await abrir(nomePC);
await exigir('ficha abre pelo card', '/identidade/i.test(document.body.textContent) && document.body.textContent.includes("Nível")');
await foto('8-ficha');
await tecla('Escape');

// --- Bestiário ---
await clicar('Bestiário');
await digitar('Buscar por nome', 'goblin');
await exigir('busca do bestiário devolve cartões', 'document.querySelectorAll("button.monster").length > 0');
await foto('9-bestiario');
await abrir('Goblin');
await exigir('ficha do monstro abre', 'document.body.textContent.includes("CA") && document.body.textContent.includes("Goblin")');
await foto('10-monstro');
await tecla('Escape');

// --- Magias ---
await clicar('Magias');
await digitar('Buscar por nome', 'bola de fogo');
await exigirTexto('busca acha Bola de Fogo', 'Bola de Fogo');
await foto('11-magias');
await abrir('Bola de Fogo');
await exigir('ficha da magia abre', '/escola|tempo de conjura/i.test(document.body.textContent)');
await foto('12-magia');
await tecla('Escape');

// --- Notas (o módulo de anotações vale no RPG também) ---
await clicar('Notas');
await exigir('aba de Notas abre', '/nota|notes/i.test(document.body.textContent)');
await foto('14-notas');
const novaNota = await clicar('Nova nota');
const tituloNota = `Nota de teste ${Date.now() % 10000}`;
if (novaNota) {
  // O título da nota grava no `blur`.
  await digitar('Título', tituloNota, false);
  // `blur()` só dispara evento se o campo estiver focado: manda o evento.
  await avalia(`(() => {
    const el = document.querySelector('input.note-title');
    el?.focus();
    el?.dispatchEvent(new FocusEvent('blur'));
  })()`);
  await dormir(1200);
  const notas = (await apiGet('/api/v1/journal?all=true')) ?? [];
  await exigir('nota gravada no servidor', String(notas.some((n) => n.title === tituloNota)));
  await foto('15-nota-nova');
}

// --- Canvas (mapa mental) ---
await clicar('Canvas');
await exigir('aba de Canvas abre', '/canvas|mapa|Nenhum/i.test(document.body.textContent)');
await foto('16-canvas');
const novoCanvas = await clicar('+ Novo canvas');
const nomeCanvas = `Mapa de teste ${Date.now() % 10000}`;
if (novoCanvas) {
  await digitar('Nome do canvas', nomeCanvas, false);
  await clicar('Criar');
  await dormir(1200);
  const mapas = (await apiGet('/api/v1/canvases')) ?? [];
  await exigir('canvas gravado no servidor', String(mapas.some((c) => c.name === nomeCanvas)));
  await foto('17-canvas-novo');
}

// --- Itens (de volta na Mesa) ---
await clicar('Mesa');
await clicar('Itens');
await exigir('aba de itens lista o catálogo', 'document.querySelectorAll("main button").length > 20');
await digitar('Buscar por nome', 'poção');
await foto('13-itens');
await exigirTexto('busca de item filtra', 'Poção');

console.log('');
const falhas = passos.filter((p) => !p.ok).length;
if (erros.length === 0) console.log(`sem erros: ${passos.length} passos`);
else {
  console.log(`${falhas} falhas, ${erros.length} sinais:`);
  for (const e of erros.slice(0, 25)) console.log(' -', e);
}
ws.close();
process.exit(falhas > 0 ? 1 : 0);
