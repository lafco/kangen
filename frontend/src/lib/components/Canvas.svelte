<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, composerKeys } from '../actions';
  import Icon from './Icon.svelte';
  import FuzzySelect from './FuzzySelect.svelte';
  import type { CanvasEdge, CanvasNode } from '../types';

  // --- Transformação do viewport (zoom e pan) --------------------------------
  const MIN_SCALE = 0.3;
  const MAX_SCALE = 2.5;

  let scale = $state(1);
  let panX = $state(0);
  let panY = $state(0);
  let viewportEl = $state<HTMLDivElement | null>(null);

  // --- Medidas dos nós (para as conexões) ------------------------------------
  let sizes = $state<Record<string, { w: number; h: number }>>({});

  // --- Arrasto / pan / ligação -----------------------------------------------
  let drag = $state<{
    id: string;
    startX: number;
    startY: number;
    nodeX: number;
    nodeY: number;
    moved: boolean;
  } | null>(null);
  /** Posição otimista do nó durante o arrasto. */
  let dragPos = $state<Record<string, { x: number; y: number }>>({});

  let pan = $state<{ x: number; y: number; panX: number; panY: number } | null>(null);

  let linkingFrom = $state<string | null>(null);
  let pointerWorld = $state<{ x: number; y: number } | null>(null);

  // --- Conexão selecionada (editar rótulo / remover) -------------------------
  let selectedEdgeId = $state<string | null>(null);
  let edgeLabelDraft = $state('');

  // --- Rascunhos (notas) e criação -------------------------------------------
  let noteDraft = $state<Record<string, string>>({});
  let focusNoteId = $state<string | null>(null);
  let pickerOpen = $state(false);
  let placeCount = 0;

  let renaming = $state(false);
  let nameDraft = $state('');

  const canvas = $derived(store.selectedCanvas);
  const nodes = $derived(store.canvasNodes);
  const edges = $derived(store.canvasEdges);
  const selectedEdge = $derived(edges.find((e) => e.id === selectedEdgeId) ?? null);

  /** Cards disponíveis para adicionar (todas as tarefas, de qualquer projeto). */
  const cardOptions = $derived(
    store.calendarTasks.map((t) => ({ id: t.id, label: t.title })),
  );

  // --- Geometria --------------------------------------------------------------

  function posOf(node: CanvasNode): { x: number; y: number } {
    return dragPos[node.id] ?? { x: node.x, y: node.y };
  }

  function sizeOf(node: CanvasNode): { w: number; h: number } {
    return sizes[node.id] ?? { w: node.kind === 'note' ? 190 : 220, h: node.kind === 'note' ? 110 : 56 };
  }

  function centerOf(node: CanvasNode): { x: number; y: number } {
    const p = posOf(node);
    const s = sizeOf(node);
    return { x: p.x + s.w / 2, y: p.y + s.h / 2 };
  }

  /** Ponto onde a reta (centro → alvo) cruza a borda do retângulo. */
  function edgePoint(
    rect: { x: number; y: number; w: number; h: number },
    target: { x: number; y: number },
  ): { x: number; y: number } {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const dx = target.x - cx;
    const dy = target.y - cy;
    if (dx === 0 && dy === 0) return { x: cx, y: cy };
    const sx = dx === 0 ? Infinity : rect.w / 2 / Math.abs(dx);
    const sy = dy === 0 ? Infinity : rect.h / 2 / Math.abs(dy);
    const s = Math.min(sx, sy);
    return { x: cx + dx * s, y: cy + dy * s };
  }

  function nodeById(id: string): CanvasNode | undefined {
    return nodes.find((n) => n.id === id);
  }

  function pathFor(edge: CanvasEdge): string {
    const from = nodeById(edge.from_node_id);
    const to = nodeById(edge.to_node_id);
    if (!from || !to) return '';
    const fc = centerOf(from);
    const tc = centerOf(to);
    const a = edgePoint({ ...posOf(from), ...sizeOf(from) }, tc);
    const b = edgePoint({ ...posOf(to), ...sizeOf(to) }, fc);
    const dx = (b.x - a.x) * 0.5;
    return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
  }

  function midpoint(edge: CanvasEdge): { x: number; y: number } {
    const from = nodeById(edge.from_node_id);
    const to = nodeById(edge.to_node_id);
    if (!from || !to) return { x: 0, y: 0 };
    const a = centerOf(from);
    const b = centerOf(to);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function tempPath(): string {
    if (!linkingFrom || !pointerWorld) return '';
    const from = nodeById(linkingFrom);
    if (!from) return '';
    const a = edgePoint({ ...posOf(from), ...sizeOf(from) }, pointerWorld);
    return `M ${a.x} ${a.y} L ${pointerWorld.x} ${pointerWorld.y}`;
  }

  function toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = viewportEl?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - panX) / scale, y: (clientY - rect.top - panY) / scale };
  }

  function viewportCenter(): { x: number; y: number } {
    const rect = viewportEl?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (rect.width / 2 - panX) / scale, y: (rect.height / 2 - panY) / scale };
  }

  /** Próxima posição livre (evita empilhar nós novos no mesmo ponto). */
  function nextSpot(): { x: number; y: number } {
    const c = viewportCenter();
    const n = placeCount++;
    return { x: c.x - 110 + (n % 6) * 34, y: c.y - 28 + (n % 6) * 30 };
  }

  function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
    const next = { ...record };
    delete next[key];
    return next;
  }

  // --- Ações ------------------------------------------------------------------

  /** Observa o tamanho do nó para desenhar as conexões nas bordas certas. */
  function measureNode(node: HTMLElement, id: string) {
    const update = () => {
      sizes = { ...sizes, [id]: { w: node.offsetWidth, h: node.offsetHeight } };
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return {
      destroy() {
        ro.disconnect();
      },
    };
  }

  /** Foca o textarea de uma nota recém-criada (depois do DOM atualizar). */
  $effect(() => {
    const id = focusNoteId;
    if (!id) return;
    const el = viewportEl?.querySelector<HTMLTextAreaElement>(`[data-note-id="${id}"]`);
    if (el) {
      el.focus();
      focusNoteId = null;
    }
  });

  /** Detecção de clique na linha de uma conexão (via action, para o SVG). */
  function hitEdge(node: SVGPathElement, id: string) {
    const handler = (event: PointerEvent) => {
      event.stopPropagation();
      const edge = edges.find((e) => e.id === id);
      if (edge) selectEdge(edge);
    };
    node.addEventListener('pointerdown', handler);
    return {
      destroy() {
        node.removeEventListener('pointerdown', handler);
      },
    };
  }

  function wheelZoom(node: HTMLElement) {
    const handler = (event: WheelEvent) => {
      event.preventDefault();
      const rect = viewportEl?.getBoundingClientRect();
      if (!rect) return;
      const cx = event.clientX - rect.left;
      const cy = event.clientY - rect.top;
      const worldX = (cx - panX) / scale;
      const worldY = (cy - panY) / scale;
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
      panX = cx - worldX * next;
      panY = cy - worldY * next;
      scale = next;
    };
    node.addEventListener('wheel', handler, { passive: false });
    return {
      destroy() {
        node.removeEventListener('wheel', handler);
      },
    };
  }

  // --- Viewport ---------------------------------------------------------------

  function onViewportPointerDown(event: PointerEvent) {
    if (event.button !== 0 && event.button !== 1) return;
    if ((event.target as HTMLElement).closest('.node')) return;
    selectedEdgeId = null;
    linkingFrom = null;
    pan = { x: event.clientX, y: event.clientY, panX, panY };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onViewportPointerMove(event: PointerEvent) {
    pointerWorld = toWorld(event.clientX, event.clientY);
    if (pan) {
      panX = pan.panX + (event.clientX - pan.x);
      panY = pan.panY + (event.clientY - pan.y);
    }
  }

  function onViewportPointerUp(event: PointerEvent) {
    pan = null;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
  }

  function zoomBy(factor: number) {
    const rect = viewportEl?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const worldX = (cx - panX) / scale;
    const worldY = (cy - panY) / scale;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
    panX = cx - worldX * next;
    panY = cy - worldY * next;
    scale = next;
  }

  function resetView() {
    scale = 1;
    panX = 0;
    panY = 0;
  }

  // --- Nós --------------------------------------------------------------------

  function onNodePointerDown(event: PointerEvent, node: CanvasNode) {
    if (event.button !== 0) return;

    // Está criando uma conexão: este clique escolhe o destino.
    if (linkingFrom) {
      event.stopPropagation();
      if (node.id !== linkingFrom) void store.addCanvasEdge(linkingFrom, node.id);
      linkingFrom = null;
      return;
    }

    if ((event.target as HTMLElement).closest('.no-drag')) {
      event.stopPropagation();
      return;
    }

    event.stopPropagation();
    const w = toWorld(event.clientX, event.clientY);
    const p = posOf(node);
    drag = { id: node.id, startX: w.x, startY: w.y, nodeX: p.x, nodeY: p.y, moved: false };
    selectedEdgeId = null;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onNodePointerMove(event: PointerEvent) {
    if (!drag) return;
    const w = toWorld(event.clientX, event.clientY);
    const dx = w.x - drag.startX;
    const dy = w.y - drag.startY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    dragPos = { ...dragPos, [drag.id]: { x: drag.nodeX + dx, y: drag.nodeY + dy } };
  }

  async function onNodePointerUp(event: PointerEvent, node: CanvasNode) {
    if (!drag) return;
    const d = drag;
    drag = null;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);

    if (!d.moved) {
      dragPos = omit(dragPos, node.id);
      // Clique simples num card abre a tarefa.
      if (node.kind === 'card' && node.task_id) {
        const task = store.taskForNode(node);
        if (task) void store.openTaskInProject(task.project_id, task.id);
      }
      return;
    }

    const p = dragPos[node.id];
    if (p) await store.updateCanvasNode(node.id, { x: p.x, y: p.y });
    dragPos = omit(dragPos, node.id);
  }

  function startLink(event: PointerEvent, node: CanvasNode) {
    event.stopPropagation();
    linkingFrom = node.id;
    pointerWorld = toWorld(event.clientX, event.clientY);
  }

  function removeNode(node: CanvasNode) {
    const label = node.kind === 'note' ? 'esta nota' : 'este card';
    if (confirm(`Remover ${label} do mapa?`)) void store.deleteCanvasNode(node.id);
  }

  // --- Notas ------------------------------------------------------------------

  function noteValue(node: CanvasNode): string {
    return noteDraft[node.id] ?? node.text;
  }

  function onNoteInput(node: CanvasNode, event: Event) {
    const value = (event.currentTarget as HTMLTextAreaElement).value;
    noteDraft = { ...noteDraft, [node.id]: value };
  }

  function commitNote(node: CanvasNode) {
    const value = noteDraft[node.id];
    if (value === undefined || value === node.text) return;
    void store.updateCanvasNode(node.id, { text: value });
  }

  function setNodeColor(node: CanvasNode, color: string) {
    void store.updateCanvasNode(node.id, { color });
  }

  // --- Cards ------------------------------------------------------------------

  async function addCard(taskId: string) {
    pickerOpen = false;
    const spot = nextSpot();
    await store.addCanvasCardNode(taskId, spot.x, spot.y);
  }

  async function addNote() {
    const spot = nextSpot();
    const node = await store.addCanvasNoteNode(spot.x, spot.y);
    if (node) focusNoteId = node.id;
  }

  // --- Conexões ---------------------------------------------------------------

  function selectEdge(edge: CanvasEdge) {
    selectedEdgeId = edge.id;
    edgeLabelDraft = edge.label;
  }

  function commitEdgeLabel() {
    if (!selectedEdge) return;
    if (edgeLabelDraft === selectedEdge.label) return;
    void store.updateCanvasEdge(selectedEdge.id, edgeLabelDraft);
  }

  function removeEdge() {
    if (!selectedEdge) return;
    void store.deleteCanvasEdge(selectedEdge.id);
    selectedEdgeId = null;
  }

  /** Posição (em tela) de um ponto do mundo, para posicionar o popover. */
  function screenOf(world: { x: number; y: number }): { x: number; y: number } {
    return { x: world.x * scale + panX, y: world.y * scale + panY };
  }

  // --- Métodos auxiliares de exibição -----------------------------------------

  function taskOf(node: CanvasNode) {
    return store.taskForNode(node);
  }

  function projectColor(projectId: string): string {
    return store.projects.find((p) => p.id === projectId)?.color ?? 'var(--accent)';
  }

  function formatDue(date: string): string {
    const [, month, day] = date.split('-');
    return `${day}/${month}`;
  }

  // --- Renomear ---------------------------------------------------------------

  function startRename() {
    if (!canvas) return;
    nameDraft = canvas.name;
    renaming = true;
  }

  async function submitRename(event: SubmitEvent) {
    event.preventDefault();
    const value = nameDraft.trim();
    if (value && canvas) await store.renameCanvas(canvas.id, value);
    renaming = false;
  }

  function cancelRename() {
    renaming = false;
  }

  // --- Teclado ----------------------------------------------------------------

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    if (linkingFrom) {
      linkingFrom = null;
    } else if (selectedEdgeId) {
      selectedEdgeId = null;
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<section class="canvas">
  <header class="toolbar">
    {#if renaming}
      <form class="rename" onsubmit={submitRename}>
        <input bind:value={nameDraft} use:autofocus use:composerKeys={cancelRename} />
      </form>
    {:else}
      <h2 class="title">{canvas?.name ?? 'Mapa mental'}</h2>
      {#if canvas}
        <button class="ghost mini" title="Renomear mapa" onclick={startRename}>
          <Icon name="pencil" size="1em" />
        </button>
      {/if}
    {/if}

    <div class="spacer"></div>

    {#if canvas}
      {#if pickerOpen}
        <div class="picker">
          <FuzzySelect
            options={cardOptions}
            placeholder="Buscar card…"
            emptyText="Nenhum card"
            onSelect={addCard}
          />
        </div>
      {/if}
      <button class="ghost" onclick={() => (pickerOpen = !pickerOpen)}>
        <Icon name="card" size="1em" />
        Card
      </button>
      <button class="ghost" onclick={addNote}>
        <Icon name="notes" size="1em" />
        Nota
      </button>

      <div class="zoom">
        <button class="ghost mini" title="Diminuir zoom" onclick={() => zoomBy(1 / 1.2)}>−</button>
        <span class="pct">{Math.round(scale * 100)}%</span>
        <button class="ghost mini" title="Aumentar zoom" onclick={() => zoomBy(1.2)}>+</button>
        <button class="ghost mini" title="Centralizar" onclick={resetView}>⤢</button>
      </div>
    {/if}
  </header>

  {#if !canvas}
    <div class="empty-state">
      <p>Você ainda não tem nenhum mapa mental.</p>
      <p class="hint">Crie um mapa na barra lateral (+ Novo mapa) para começar.</p>
    </div>
  {:else}
    <div
      class="viewport"
      role="application"
      aria-label="Área do mapa mental"
      bind:this={viewportEl}
      use:wheelZoom
      onpointerdown={onViewportPointerDown}
      onpointermove={onViewportPointerMove}
      onpointerup={onViewportPointerUp}
      onpointercancel={onViewportPointerUp}
      class:linking={linkingFrom !== null}
    >
      <div class="grid" style="--gs:{24 * scale}px; --gx:{panX}px; --gy:{panY}px"></div>

      <div class="world" style="transform: translate({panX}px, {panY}px) scale({scale})">
        <svg class="edges">
          <defs>
            <marker
              id="canvas-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--muted)" />
            </marker>
            <marker
              id="canvas-arrow-sel"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
            </marker>
          </defs>

          {#each edges as edge (edge.id)}
            <path class="edge-hit" d={pathFor(edge)} use:hitEdge={edge.id} />
            <path
              class="edge"
              class:sel={edge.id === selectedEdgeId}
              d={pathFor(edge)}
              marker-end={edge.id === selectedEdgeId
                ? 'url(#canvas-arrow-sel)'
                : 'url(#canvas-arrow)'}
            />
            {#if edge.label}
              <text class="edge-label" x={midpoint(edge).x} y={midpoint(edge).y}>{edge.label}</text>
            {/if}
          {/each}

          {#if linkingFrom && pointerWorld}
            <path class="edge temp" d={tempPath()} />
          {/if}
        </svg>

        {#each nodes as node (node.id)}
          <article
            class="node {node.kind}"
            class:completed={node.kind === 'card' && taskOf(node)?.completed}
            style:left="{posOf(node).x}px"
            style:top="{posOf(node).y}px"
            style:--node-color={node.kind === 'note'
              ? node.color || 'var(--warn)'
              : taskOf(node)
                ? projectColor(taskOf(node)!.project_id)
                : 'var(--muted)'}
            use:measureNode={node.id}
            onpointerdown={(e) => onNodePointerDown(e, node)}
            onpointermove={onNodePointerMove}
            onpointerup={(e) => onNodePointerUp(e, node)}
          >
            {#if node.kind === 'card'}
              {@const task = taskOf(node)}
              <div class="node-head">
                <Icon name="card" size="0.95em" />
                <span class="title-text">{task?.title ?? '(card indisponível)'}</span>
              </div>
              {#if task}
                <div class="node-meta">
                  {#if task.priority > 0}<span class="pill prio">P{task.priority}</span>{/if}
                  {#if task.due_date}<span class="pill due">{formatDue(task.due_date)}</span>{/if}
                </div>
              {/if}
            {:else}
              <textarea
                class="note"
                placeholder="Escreva…"
                data-note-id={node.id}
                value={noteValue(node)}
                oninput={(e) => onNoteInput(node, e)}
                onblur={() => commitNote(node)}
              ></textarea>
            {/if}

            <div class="node-actions no-drag">
              {#if node.kind === 'note'}
                <input
                  type="color"
                  class="swatch"
                  value={node.color || '#ffcc66'}
                  title="Cor da nota"
                  aria-label="Cor da nota"
                  onchange={(e) => setNodeColor(node, e.currentTarget.value)}
                />
              {/if}
              <button
                class="ghost mini"
                title="Conectar a outro nó"
                aria-label="Conectar a outro nó"
                onpointerdown={(e) => startLink(e, node)}
              >
                <Icon name="link" size="0.95em" />
              </button>
              <button
                class="ghost mini danger"
                title="Remover do mapa"
                aria-label="Remover do mapa"
                onclick={() => removeNode(node)}
              >
                <Icon name="trash" size="0.9em" />
              </button>
            </div>
          </article>
        {/each}
      </div>

      {#if edges.length === 0 && nodes.length === 0}
        <div class="overlay-hint">
          Adicione um <strong>Card</strong> ou uma <strong>Nota</strong> para começar o mapa.
        </div>
      {/if}

      {#if linkingFrom}
        <div class="link-hint">Clique em outro nó para conectar · Esc cancela</div>
      {/if}

      {#if selectedEdge}
        {@const mid = screenOf(midpoint(selectedEdge))}
        <div class="edge-pop" style:left="{mid.x}px" style:top="{mid.y}px">
          <input
            placeholder="Rótulo da conexão"
            bind:value={edgeLabelDraft}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitEdgeLabel();
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            onblur={commitEdgeLabel}
          />
          <button class="ghost danger mini" title="Remover conexão" onclick={removeEdge}>
            <Icon name="trash" size="0.9em" />
          </button>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .canvas {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .toolbar {
    position: relative;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--panel);
  }

  .title {
    margin: 0;
    font-size: 15px;
  }

  .rename input {
    width: 200px;
    padding: 4px 8px;
  }

  .spacer {
    flex: 1;
  }

  .toolbar button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .mini {
    padding: 4px 6px;
    line-height: 1;
  }

  .picker {
    position: relative;
    width: 220px;
  }

  .zoom {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: 6px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  .pct {
    min-width: 44px;
    text-align: center;
    color: var(--muted);
    font-size: 12px;
  }

  .viewport {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    cursor: grab;
    touch-action: none;
    background: var(--bg);
  }

  .viewport.linking {
    cursor: crosshair;
  }

  .viewport:active {
    cursor: grabbing;
  }

  .grid {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image: radial-gradient(circle, var(--border) 1px, transparent 1px);
    background-size: var(--gs) var(--gs);
    background-position: var(--gx) var(--gy);
    opacity: 0.6;
  }

  .world {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
  }

  .edges {
    position: absolute;
    top: 0;
    left: 0;
    width: 1px;
    height: 1px;
    overflow: visible;
    pointer-events: none;
  }

  .edge {
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.8;
  }

  .edge.sel {
    stroke: var(--accent);
    stroke-width: 2.4;
  }

  .edge.temp {
    stroke: var(--accent);
    stroke-dasharray: 5 4;
  }

  .edge-hit {
    fill: none;
    stroke: transparent;
    stroke-width: 14;
    pointer-events: stroke;
    cursor: pointer;
  }

  .edge-label {
    fill: var(--muted);
    font-size: 11px;
    text-anchor: middle;
    dominant-baseline: middle;
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 3px;
  }

  .node {
    position: absolute;
    width: 220px;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-left: 3px solid var(--node-color, var(--accent));
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
    cursor: grab;
    user-select: none;
  }

  .node:active {
    cursor: grabbing;
  }

  .node.note {
    width: 190px;
    border-left-width: 1px;
    border-top: 3px solid var(--node-color, var(--warn));
  }

  .node-head {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--node-color, var(--accent));
  }

  .node-head .title-text {
    flex: 1;
    min-width: 0;
    color: var(--text);
    font-weight: 500;
    display: -webkit-box;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }

  .node.completed .title-text {
    color: var(--muted);
    text-decoration: line-through;
  }

  .node-meta {
    display: flex;
    gap: 4px;
    margin-top: 6px;
  }

  .pill {
    font-size: 11px;
    padding: 0 6px;
    border-radius: 999px;
    border: 1px solid var(--border);
    color: var(--muted);
  }

  .pill.prio {
    color: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 40%, transparent);
  }

  .note {
    width: 100%;
    min-height: 74px;
    resize: vertical;
    border: none;
    background: transparent;
    padding: 0;
    font: inherit;
    color: var(--text);
  }

  .note:focus {
    outline: none;
  }

  .node-actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 2px;
    margin-top: 4px;
    opacity: 0;
    transition: opacity 0.12s;
  }

  .node:hover .node-actions {
    opacity: 1;
  }

  .swatch {
    width: 16px;
    height: 16px;
    min-width: 16px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: transparent;
    cursor: pointer;
    -webkit-appearance: none;
    appearance: none;
    overflow: hidden;
  }

  .swatch::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  .swatch::-webkit-color-swatch {
    border: none;
    border-radius: 3px;
  }

  .overlay-hint {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    color: var(--muted);
    pointer-events: none;
    text-align: center;
  }

  .link-hint {
    position: absolute;
    bottom: 14px;
    left: 50%;
    transform: translateX(-50%);
    padding: 5px 12px;
    border: 1px solid var(--accent);
    border-radius: 999px;
    background: var(--panel);
    color: var(--text);
    font-size: 12px;
  }

  .edge-pop {
    position: absolute;
    z-index: 6;
    display: flex;
    gap: 4px;
    transform: translate(-50%, -50%);
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  }

  .edge-pop input {
    width: 150px;
    padding: 4px 7px;
  }

  .empty-state {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    color: var(--muted);
  }

  .empty-state .hint {
    font-size: 13px;
  }
</style>
