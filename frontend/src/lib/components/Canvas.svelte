<script lang="ts">
  import { store } from '../store.svelte.js';
  import { autofocus, autoGrow, composerKeys } from '../actions';
  import { rankFuzzy } from '../fuzzy.js';
  import Icon from './Icon.svelte';
  import type { CanvasEdge, CanvasNode, CanvasStroke } from '../types';

  /** Ferramenta ativa do canvas. */
  type Tool = 'hand' | 'pencil' | 'eraser';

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
  /** Nó sob o cursor (usado pelo atalho de conexão). */
  let hoveredNodeId = $state<string | null>(null);

  // --- Conexão selecionada (editar rótulo / remover) -------------------------
  let selectedEdgeId = $state<string | null>(null);
  let edgeLabelDraft = $state('');

  // --- Rascunhos (notas) e criação -------------------------------------------
  let noteDraft = $state<Record<string, string>>({});
  let focusNoteId = $state<string | null>(null);
  let placeCount = 0;
  /** Onde posicionar o próximo card/nota (vindo do menu de contexto). */
  let pendingSpot = $state<{ x: number; y: number } | null>(null);
  /** Nó selecionado (para ações por teclado). */
  let selectedNodeId = $state<string | null>(null);

  // --- Modal central de adição (fuzzy) ---------------------------------------
  let addModal = $state<null | { kind: 'card' | 'note' }>(null);
  let addQuery = $state('');
  let addActive = $state(0);

  // --- Imagens (arrastar, redimensionar, ordem) ------------------------------
  let resize = $state<{
    id: string;
    startX: number;
    startY: number;
    w: number;
    h: number;
    minW: number;
    minH: number;
  } | null>(null);
  let resizeDraft = $state<Record<string, { w: number; h: number }>>({});
  let uploading = $state(false);
  let fileInput = $state<HTMLInputElement | null>(null);

  // --- Ferramentas (mão, lápis, borracha) ------------------------------------
  let tool = $state<Tool>('hand');
  let pencilColor = $state('#4f8cff');
  let pencilWidth = $state(2.5);
  let drawing = $state(false);
  let currentPoints = $state<number[]>([]);
  let erasing = $state(false);

  // --- Menu de contexto (botão direito) --------------------------------------
  let menu = $state<{
    x: number;
    y: number;
    worldX: number;
    worldY: number;
    nodeId: string | null;
  } | null>(null);

  let renaming = $state(false);
  let nameDraft = $state('');

  const canvas = $derived(store.selectedCanvas);
  /** Cadeado do mapa: bloqueia tudo que muda o layout. */
  const locked = $derived(canvas?.locked ?? false);
  const nodes = $derived(store.canvasNodes);
  /** Imagens do mapa, na ordem de sobreposição (menor z atrás). */
  const imageNodes = $derived(
    nodes
      .filter((n) => n.kind === 'image')
      .sort((a, b) => a.z - b.z || a.created_at.localeCompare(b.created_at)),
  );
  /** Cards e notas: sempre acima das imagens. */
  const otherNodes = $derived(nodes.filter((n) => n.kind !== 'image'));
  const edges = $derived(store.canvasEdges);
  const strokes = $derived(store.canvasStrokes);
  const selectedEdge = $derived(edges.find((e) => e.id === selectedEdgeId) ?? null);

  /**
   * Cards disponíveis para adicionar: todos os projetos visíveis no perfil,
   * inclusive o projeto interno da Mesa (NPCs e encontros), que a Agenda
   * esconde. Sem isso, um mapa da Mesa não aceitaria os cards que ele mesmo
   * exibe.
   */
  const cardOptions = $derived(
    store.visibleNoteTasks.map((t) => ({ id: t.id, label: t.title })),
  );

  /** Resultados do fuzzy do modal de adição de card. */
  const addMatches = $derived(
    addModal?.kind === 'card' ? rankFuzzy(addQuery, cardOptions, (o) => o.label, 40) : [],
  );

  // --- Geometria --------------------------------------------------------------

  function posOf(node: CanvasNode): { x: number; y: number } {
    return dragPos[node.id] ?? { x: node.x, y: node.y };
  }

  function sizeOf(node: CanvasNode): { w: number; h: number } {
    if (node.kind === 'image') return imageSizeOf(node);
    if (node.kind === 'card') return cardSizeOf(node);
    return sizes[node.id] ?? { w: 190, h: 110 };
  }

  /** Tamanho da imagem: o rascunho enquanto a alça é arrastada. */
  function imageSizeOf(node: CanvasNode): { w: number; h: number } {
    return resizeDraft[node.id] ?? { w: node.width, h: node.height };
  }

  /**
   * Tamanho do card no mundo: rascunho do resize > tamanho gravado > medido no
   * DOM. Cards nascem com tamanho automático (`width`/`height` zero) e passam a
   * ter tamanho próprio depois que a alça é usada.
   */
  function cardSizeOf(node: CanvasNode): { w: number; h: number } {
    const draft = resizeDraft[node.id];
    if (draft) return draft;
    const measured = sizes[node.id];
    return {
      w: node.width > 0 ? node.width : (measured?.w ?? 220),
      h: node.height > 0 ? node.height : (measured?.h ?? 56),
    };
  }

  /** Tamanho explícito do card em CSS (`undefined` = o layout decide). */
  function cardBox(node: CanvasNode): { width?: number; height?: number } {
    const draft = resizeDraft[node.id];
    if (draft) return { width: draft.w, height: draft.h };
    return {
      width: node.width > 0 ? node.width : undefined,
      height: node.height > 0 ? node.height : undefined,
    };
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

  /** Captura de ponteiro tolerante: perder o ponteiro não interrompe o arrasto. */
  function capturePointer(el: HTMLElement, pointerId: number) {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // sem captura o arrasto continua enquanto o ponteiro estiver no elemento
    }
  }

  function releasePointer(el: HTMLElement, pointerId: number) {
    try {
      el.releasePointerCapture(pointerId);
    } catch {
      // já liberado
    }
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

  /** Faz o textarea da nota crescer conforme o conteúdo (sem alça de resize). */
  function autoResize(node: HTMLTextAreaElement, _value: string) {
    const grow = () => {
      node.style.height = 'auto';
      node.style.height = `${node.scrollHeight}px`;
    };
    grow();
    return {
      update: () => grow(),
      destroy() {},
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
      // Botão do meio arrasta o canvas, não seleciona a conexão.
      if (event.button === 1) return;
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

  // --- Ferramentas: desenho (lápis) e borracha --------------------------------

  function pathFromPoints(points: number[]): string {
    if (points.length < 2) return '';
    let d = `M ${points[0]} ${points[1]}`;
    for (let i = 2; i + 1 < points.length; i += 2) {
      d += ` L ${points[i]} ${points[i + 1]}`;
    }
    return d;
  }

  function distToSegment(
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ): number {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  /** Se o ponto do mundo está sobre o traço (a menos de `threshold`). */
  function strokeHit(stroke: CanvasStroke, wx: number, wy: number, threshold: number): boolean {
    const p = stroke.points;
    if (p.length < 4) {
      return p.length >= 2 && Math.hypot(wx - p[0], wy - p[1]) <= threshold;
    }
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (distToSegment(wx, wy, p[i], p[i + 1], p[i + 2], p[i + 3]) <= threshold) return true;
    }
    return false;
  }

  function eraseAt(clientX: number, clientY: number) {
    const w = toWorld(clientX, clientY);
    const threshold = 10 / scale;
    for (let i = strokes.length - 1; i >= 0; i--) {
      if (strokeHit(strokes[i], w.x, w.y, threshold)) {
        void store.eraseCanvasStroke(strokes[i].id);
        return;
      }
    }
  }

  function startStroke(event: PointerEvent) {
    drawing = true;
    const w = toWorld(event.clientX, event.clientY);
    currentPoints = [w.x, w.y];
    capturePointer(event.currentTarget as HTMLElement, event.pointerId);
  }

  function finalizeStroke() {
    if (!drawing) return;
    drawing = false;
    const points = currentPoints;
    currentPoints = [];
    if (points.length >= 4) void store.addCanvasStroke(points, pencilColor, pencilWidth);
  }

  // --- Viewport ---------------------------------------------------------------

  /** Troca a ferramenta ativa (fecha o menu e limpa a seleção ao desenhar). */
  function setTool(next: Tool) {
    // Desenhar e apagar traços mudam o mapa: só com o cadeado aberto.
    if (locked && next !== 'hand') return;
    tool = next;
    menu = null;
    if (next !== 'hand') selectedEdgeId = null;
  }

  /** Trava/destrava o layout do mapa. */
  function toggleLock() {
    if (!canvas) return;
    const next = !canvas.locked;
    if (next) {
      // Nada de ferramenta armada nem arrasto em curso num mapa travado.
      tool = 'hand';
      selectedEdgeId = null;
      linkingFrom = null;
      pan = null;
      drag = null;
      resize = null;
      resizeDraft = {};
      drawing = false;
      currentPoints = [];
      erasing = false;
    }
    void store.setCanvasLocked(canvas.id, next);
  }

  /** Trocar para um mapa travado desarma ferramentas e conexões em curso. */
  $effect(() => {
    if (!locked) return;
    if (tool !== 'hand') tool = 'hand';
    if (linkingFrom) linkingFrom = null;
  });

  function onViewportPointerDown(event: PointerEvent) {
    if (event.button === 2) return; // botão direito abre o menu de contexto

    const el = event.target as HTMLElement;
    // Cliques no menu de contexto ou no popover da conexão não iniciam ferramentas.
    if (el.closest('.ctx-menu') || el.closest('.edge-pop')) return;

    // Botão do meio arrasta o canvas em qualquer ferramenta e sobre qualquer
    // nó: a imagem não pode engolir o pan.
    if (event.button === 1) {
      event.preventDefault();
      dismissMenu();
      startPan(event);
      return;
    }

    if (tool === 'pencil') {
      if (locked || event.button !== 0) return;
      dismissMenu();
      startStroke(event);
      return;
    }
    if (tool === 'eraser') {
      if (locked || event.button !== 0) return;
      dismissMenu();
      erasing = true;
      eraseAt(event.clientX, event.clientY);
      capturePointer(event.currentTarget as HTMLElement, event.pointerId);
      return;
    }

    if (event.button !== 0) return;
    if (el.closest('.node')) return;
    selectedEdgeId = null;
    selectedNodeId = null;
    linkingFrom = null;
    startPan(event);
  }

  /** Inicia o arrasto do canvas (mão). */
  function startPan(event: PointerEvent) {
    selectedEdgeId = null;
    selectedNodeId = null;
    linkingFrom = null;
    drag = null;
    resize = null;
    pan = { x: event.clientX, y: event.clientY, panX, panY };
    capturePointer(event.currentTarget as HTMLElement, event.pointerId);
  }

  function onViewportPointerMove(event: PointerEvent) {
    const w = toWorld(event.clientX, event.clientY);
    pointerWorld = w;
    hoveredNodeId =
      ((event.target as HTMLElement).closest('.node') as HTMLElement | null)?.dataset.nodeId ??
      null;
    if (drawing) {
      currentPoints = [...currentPoints, w.x, w.y];
      return;
    }
    if (erasing) {
      eraseAt(event.clientX, event.clientY);
      return;
    }
    if (pan) {
      panX = pan.panX + (event.clientX - pan.x);
      panY = pan.panY + (event.clientY - pan.y);
    }
  }

  function onViewportPointerUp(event: PointerEvent) {
    if (drawing) finalizeStroke();
    erasing = false;
    pan = null;
    releasePointer(event.currentTarget as HTMLElement, event.pointerId);
  }

  // --- Menu de contexto (botão direito) ---------------------------------------

  function onContextMenu(event: MouseEvent) {
    if (!canvas) return;
    event.preventDefault();
    // Mapa travado: o menu não abre (todas as ações dele mudam o layout).
    if (locked) return;
    const rect = viewportEl?.getBoundingClientRect();
    if (!rect) return;
    const nodeEl = (event.target as HTMLElement).closest('.node') as HTMLElement | null;
    const w = toWorld(event.clientX, event.clientY);
    linkingFrom = null;
    menu = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      worldX: w.x,
      worldY: w.y,
      nodeId: nodeEl?.dataset.nodeId ?? null,
    };
  }

  function dismissMenu() {
    if (menu) menu = null;
  }

  function menuAddCard() {
    const at = menu;
    menu = null;
    if (locked) return;
    if (at) pendingSpot = { x: at.worldX - 110, y: at.worldY - 28 };
    openAddModal('card');
  }

  function menuAddNote() {
    const at = menu;
    menu = null;
    if (locked) return;
    if (at) pendingSpot = { x: at.worldX - 95, y: at.worldY - 20 };
    openAddModal('note');
  }

  function menuImageToFront() {
    const id = menu?.nodeId;
    menu = null;
    if (id && !locked) void store.bringCanvasImageToFront(id);
  }

  function menuImageToBack() {
    const id = menu?.nodeId;
    menu = null;
    if (id && !locked) void store.sendCanvasImageToBack(id);
  }

  function menuConnect() {
    if (menu?.nodeId) {
      tool = 'hand';
      linkingFrom = menu.nodeId;
    }
    menu = null;
  }

  function menuRemove() {
    const id = menu?.nodeId;
    menu = null;
    if (!id) return;
    const node = nodeById(id);
    if (node) removeNode(node);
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

  // --- Imagens e cards -------------------------------------------------------

  /** Alça do canto: cresce/diminui a imagem ou o card no mundo do canvas. */
  function startResize(event: PointerEvent, node: CanvasNode) {
    event.stopPropagation();
    if (locked || event.button !== 0) return;
    const w = toWorld(event.clientX, event.clientY);
    const current = sizeOf(node);
    // Card não desce abaixo de uma linha de título legível.
    const minW = node.kind === 'card' ? 80 : 24;
    const minH = node.kind === 'card' ? 30 : 24;
    resize = {
      id: node.id,
      startX: w.x,
      startY: w.y,
      w: current.w,
      h: current.h,
      minW,
      minH,
    };
    capturePointer(event.currentTarget as HTMLElement, event.pointerId);
  }

  function onResizeMove(event: PointerEvent) {
    if (!resize) return;
    const w = toWorld(event.clientX, event.clientY);
    resizeDraft = {
      ...resizeDraft,
      [resize.id]: {
        w: Math.max(resize.minW, resize.w + (w.x - resize.startX)),
        h: Math.max(resize.minH, resize.h + (w.y - resize.startY)),
      },
    };
  }

  async function endResize(event: PointerEvent) {
    if (!resize) return;
    const done = resize;
    const draft = resizeDraft[done.id];
    resize = null;
    releasePointer(event.currentTarget as HTMLElement, event.pointerId);
    if (draft) {
      await store.updateCanvasNode(done.id, {
        width: Math.round(draft.w),
        height: Math.round(draft.h),
      });
    }
    // O rascunho só cai depois que o tamanho novo volta do servidor: um card
    // que ganha tamanho próprio não pisca no tamanho automático no meio.
    resizeDraft = omit(resizeDraft, done.id);
  }

  function chooseImage() {
    if (locked) return;
    fileInput?.click();
  }

  /** Sobe o arquivo, mede a imagem e insere no centro da tela. */
  async function onImageChosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (locked || !file || uploading) return;

    uploading = true;
    const url = await store.uploadCanvasImage(file);
    uploading = false;
    if (!url) return;

    const natural = await imageNaturalSize(url);
    const maxSide = 700;
    const factor = Math.min(1, maxSide / Math.max(natural.w, natural.h));
    const width = Math.round(natural.w * factor);
    const height = Math.round(natural.h * factor);
    const center = viewportCenter();
    await store.addCanvasImageNode(
      Math.round(center.x - width / 2),
      Math.round(center.y - height / 2),
      url,
      width,
      height,
    );
  }

  /** Tamanho natural da imagem já enviada (300×300 se não carregar). */
  function imageNaturalSize(url: string): Promise<{ w: number; h: number }> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 300, h: img.naturalHeight || 300 });
      img.onerror = () => resolve({ w: 300, h: 300 });
      img.src = url;
    });
  }

  // --- Nós --------------------------------------------------------------------

  function onNodePointerDown(event: PointerEvent, node: CanvasNode) {
    // Mapa travado: o nó só abre (duplo clique) e a nota aceita texto.
    if (locked) return;
    // Com lápis/borracha, o clique atravessa o nó e vai para o desenho.
    if (tool !== 'hand') return;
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
    selectedNodeId = node.id;
    selectedEdgeId = null;
    capturePointer(event.currentTarget as HTMLElement, event.pointerId);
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
    releasePointer(event.currentTarget as HTMLElement, event.pointerId);

    if (!d.moved) {
      dragPos = omit(dragPos, node.id);
      return;
    }

    const p = dragPos[node.id];
    if (p) await store.updateCanvasNode(node.id, { x: p.x, y: p.y });
    dragPos = omit(dragPos, node.id);
  }

  /** Abre a tarefa de um nó de card (duplo clique ou Enter). */
  function openNodeTask(node: CanvasNode) {
    if (node.kind !== 'card' || !node.task_id) return;
    const task = store.taskForNode(node);
    if (task) void store.openTaskInProject(task.project_id, task.id);
  }

  /** Arma a conexão a partir de um nó; o próximo clique escolhe o destino. */
  function beginLink(node: CanvasNode) {
    if (locked) return;
    linkingFrom = node.id;
    if (!pointerWorld) pointerWorld = centerOf(node);
  }

  function startLink(event: PointerEvent, node: CanvasNode) {
    event.stopPropagation();
    if (locked) return;
    pointerWorld = toWorld(event.clientX, event.clientY);
    beginLink(node);
  }

  function removeNode(node: CanvasNode) {
    if (locked) return;
    if (selectedNodeId === node.id) selectedNodeId = null;
    void store.deleteCanvasNode(node.id);
  }

  /** Remove o nó ou a conexão selecionada (atalho Delete). */
  function removeSelection() {
    if (locked) return;
    if (selectedEdgeId) {
      void store.deleteCanvasEdge(selectedEdgeId);
      selectedEdgeId = null;
      return;
    }
    if (selectedNodeId) {
      const node = nodeById(selectedNodeId);
      if (node) removeNode(node);
      else selectedNodeId = null;
    }
  }

  function panBy(dx: number, dy: number) {
    panX += dx;
    panY += dy;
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

  function openAddModal(kind: 'card' | 'note') {
    if (locked) return;
    addModal = { kind };
    addQuery = '';
    addActive = 0;
  }

  function closeAddModal() {
    addModal = null;
    addQuery = '';
    pendingSpot = null;
  }

  async function confirmAddCard(taskId: string) {
    const spot = pendingSpot ?? nextSpot();
    pendingSpot = null;
    addModal = null;
    addQuery = '';
    await store.addCanvasCardNode(taskId, spot.x, spot.y);
  }

  async function confirmAddNote() {
    const text = addQuery.trim();
    const spot = pendingSpot ?? nextSpot();
    pendingSpot = null;
    const node = await store.addCanvasNoteNode(spot.x, spot.y, text);
    addModal = null;
    addQuery = '';
    // Nota vazia: deixa o cursor pronto no próprio nó para escrever.
    if (node && !text) focusNoteId = node.id;
  }

  /** Teclas do modal central (fuzzy de cards / texto da nota). */
  function onAddKeydown(event: KeyboardEvent) {
    if (!addModal) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAddModal();
      return;
    }
    if (addModal.kind === 'card') {
      const rows = addMatches;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (rows.length === 0) return;
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        addActive = (addActive + delta + rows.length) % rows.length;
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const row = rows[addActive];
        if (row) void confirmAddCard(row.item.id);
      }
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void confirmAddNote();
    }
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
    if (locked) return;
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

  /** Se o alvo é um campo de texto (não devemos tratar atalhos). */
  function isTyping(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function onKeydown(event: KeyboardEvent) {
    // O modal de adição tem o próprio tratamento de teclas.
    if (addModal) return;

    if (event.key === 'Escape') {
      if (isTyping(event.target)) {
        (event.target as HTMLElement).blur();
        return;
      }
      if (menu) menu = null;
      else if (linkingFrom) linkingFrom = null;
      else if (selectedEdgeId) selectedEdgeId = null;
      else if (selectedNodeId) selectedNodeId = null;
      else if (tool !== 'hand') tool = 'hand';
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTyping(event.target)) return;
    if (store.editingTaskId) return;

    switch (event.key) {
      case 'h':
      case 'H':
        setTool('hand');
        break;
      case 'w':
      case 'W':
        setTool('pencil');
        break;
      case 'e':
      case 'E':
        setTool('eraser');
        break;
      case 'l':
      case 'L':
        toggleLock();
        break;      case 'v':
      case 'V': {
        // Conectar só no modo mão e com o cursor sobre um card/nota.
        if (tool !== 'hand' || drag || !hoveredNodeId) return;
        const node = nodeById(hoveredNodeId);
        if (node) beginLink(node);
        break;
      }
      case 'g':
      case 'G':
        pendingSpot = null;
        openAddModal('card');
        break;
      case 'n':
        pendingSpot = null;
        openAddModal('note');
        break;
      case '+':
      case '=':
        zoomBy(1.2);
        break;
      case '-':
      case '_':
        zoomBy(1 / 1.2);
        break;
      case '0':
        resetView();
        break;
      case 'Delete':
      case 'Backspace':
        removeSelection();
        break;
      case 'Enter': {
        const node = selectedNodeId ? nodeById(selectedNodeId) : null;
        if (node) openNodeTask(node);
        break;
      }
      case 'ArrowUp':
        panBy(0, 60);
        break;
      case 'ArrowDown':
        panBy(0, -60);
        break;
      case 'ArrowLeft':
        panBy(60, 0);
        break;
      case 'ArrowRight':
        panBy(-60, 0);
        break;
      default:
        return;
    }
    event.preventDefault();
  }
</script>

<svelte:window onkeydown={onKeydown} onclick={dismissMenu} />

<section class="canvas">
  <header class="toolbar">
    {#if renaming}
      <form class="rename" onsubmit={submitRename}>
        <input bind:value={nameDraft} use:autofocus use:composerKeys={cancelRename} />
      </form>
    {:else}
      <h2 class="title">{canvas?.name ?? 'Canvas'}</h2>
      {#if canvas}
        <button class="ghost mini" title="Renomear canvas" onclick={startRename}>
          <Icon name="pencil" size="1em" />
        </button>
      {/if}
    {/if}

    {#if canvas}
      <button
        class="ghost mini"
        class:active={locked}
        title={locked ? 'Destravar o layout do mapa (L)' : 'Travar o layout do mapa (L)'}
        aria-label={locked ? 'Destravar o layout do mapa' : 'Travar o layout do mapa'}
        aria-pressed={locked}
        onclick={toggleLock}
      >
        <Icon name={locked ? 'lock' : 'unlock'} size="1em" />
      </button>
    {/if}

    {#if canvas}
      <div class="tools">
        <button
          class="ghost mini"
          class:active={tool === 'hand'}
          title="Mão: selecionar e mover (H)"
          aria-label="Ferramenta mão"
          onclick={() => setTool('hand')}
        >
          <Icon name="hand" size="1.05em" />
        </button>
        <button
          class="ghost mini"
          class:active={tool === 'pencil'}
          title={locked ? 'Lápis: disponível só com o mapa destravado' : 'Lápis: desenhar (W)'}
          aria-label="Ferramenta lápis"
          disabled={locked}
          onclick={() => setTool('pencil')}
        >
          <Icon name="pencil" size="1.05em" />
        </button>
        <button
          class="ghost mini"
          class:active={tool === 'eraser'}
          title={locked ? 'Borracha: disponível só com o mapa destravado' : 'Borracha (E)'}
          aria-label="Ferramenta borracha"
          disabled={locked}
          onclick={() => setTool('eraser')}
        >
          <Icon name="eraser" size="1.05em" />
        </button>
        {#if tool === 'pencil'}
          <input
            type="color"
            class="swatch"
            bind:value={pencilColor}
            title="Cor do lápis"
            aria-label="Cor do lápis"
          />
          <input
            type="range"
            class="width-range"
            min="1"
            max="10"
            step="0.5"
            bind:value={pencilWidth}
            title="Espessura do lápis"
            aria-label="Espessura do lápis"
          />
        {/if}
      </div>
    {/if}

    <div class="spacer"></div>

    {#if canvas}
      <button
        class="ghost"
        title="Adicionar card (G)"
        disabled={locked}
        onclick={() => {
          pendingSpot = null;
          openAddModal('card');
        }}
      >
        <Icon name="card" size="1em" />
        Card
      </button>
      <button
        class="ghost"
        title="Adicionar nota (N)"
        disabled={locked}
        onclick={() => {
          pendingSpot = null;
          openAddModal('note');
        }}
      >
        <Icon name="notes" size="1em" />
        Nota
      </button>
      <button
        class="ghost"
        title="Adicionar imagem (PNG, JPG, WebP, GIF)"
        disabled={locked || uploading}
        onclick={chooseImage}
      >
        <Icon name="plus" size="1em" />
        {uploading ? 'Enviando…' : 'Imagem'}
      </button>
      <input
        bind:this={fileInput}
        class="hidden-file"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        onchange={onImageChosen}
      />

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
      <p>Você ainda não tem nenhum canvas.</p>
      <p class="hint">Crie um canvas na barra lateral (+ Novo canvas) para começar.</p>
    </div>
  {:else}
    <div
      class="viewport tool-{tool}"
      role="application"
      aria-label="Área do canvas"
      bind:this={viewportEl}
      use:wheelZoom
      onpointerdown={onViewportPointerDown}
      onpointermove={onViewportPointerMove}
      onpointerup={onViewportPointerUp}
      onpointercancel={onViewportPointerUp}
      onpointerleave={() => (hoveredNodeId = null)}
      oncontextmenu={onContextMenu}
      class:linking={linkingFrom !== null}
      class:panning={pan !== null}
      class:locked
    >
      <div class="grid" style="--gs:{24 * scale}px; --gx:{panX}px; --gy:{panY}px"></div>

      <div class="world" style="transform: translate({panX}px, {panY}px) scale({scale})">
        <div class="images">
          {#each imageNodes as node (node.id)}
            <article
              class="node image"
              class:sel={selectedNodeId === node.id}
              style:left="{posOf(node).x}px"
              style:top="{posOf(node).y}px"
              style:width="{imageSizeOf(node).w}px"
              style:height="{imageSizeOf(node).h}px"
              data-node-id={node.id}
              onpointerdown={(e) => onNodePointerDown(e, node)}
              onpointermove={onNodePointerMove}
              onpointerup={(e) => onNodePointerUp(e, node)}
              onpointercancel={(e) => onNodePointerUp(e, node)}
            >
              <img src={node.image_url} alt="" draggable="false" />
              {#if !locked}
                <div class="node-actions no-drag">
                  <button
                    class="ghost mini"
                    title="Trazer para frente"
                    aria-label="Trazer imagem para frente"
                    onclick={() => void store.bringCanvasImageToFront(node.id)}
                  >↑</button>
                  <button
                    class="ghost mini"
                    title="Enviar para trás"
                    aria-label="Enviar imagem para trás"
                    onclick={() => void store.sendCanvasImageToBack(node.id)}
                  >↓</button>
                  <button
                    class="ghost mini danger"
                    title="Remover do mapa"
                    aria-label="Remover imagem do mapa"
                    onclick={() => removeNode(node)}
                  >
                    <Icon name="trash" size="0.9em" />
                  </button>
                </div>
                <span
                  class="resize no-drag"
                  role="separator"
                  aria-label="Redimensionar imagem"
                  title="Redimensionar"
                  onpointerdown={(e) => startResize(e, node)}
                  onpointermove={onResizeMove}
                  onpointerup={endResize}
                  onpointercancel={endResize}
                ></span>
              {/if}
            </article>
          {/each}
        </div>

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

          {#each strokes as stroke (stroke.id)}
            <path
              class="stroke"
              d={pathFromPoints(stroke.points)}
              style="stroke:{stroke.color || 'var(--accent)'}; stroke-width:{stroke.width}"
            />
          {/each}

          {#if drawing && currentPoints.length >= 4}
            <path
              class="stroke"
              d={pathFromPoints(currentPoints)}
              style="stroke:{pencilColor}; stroke-width:{pencilWidth}"
            />
          {/if}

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

        {#each otherNodes as node (node.id)}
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
            data-node-id={node.id}
            class:sel={selectedNodeId === node.id}
            use:measureNode={node.id}
            style:width={node.kind === 'card' && cardBox(node).width !== undefined
              ? `${cardBox(node).width}px`
              : undefined}
            style:height={node.kind === 'card' && cardBox(node).height !== undefined
              ? `${cardBox(node).height}px`
              : undefined}
            onpointerdown={(e) => onNodePointerDown(e, node)}
            onpointermove={onNodePointerMove}
            onpointerup={(e) => onNodePointerUp(e, node)}
            ondblclick={() => openNodeTask(node)}
          >
            {#if node.kind === 'card'}
              {@const task = taskOf(node)}
              <div class="node-head">
                <Icon name="card" size="0.95em" />
                <span class="title-text">{task?.title ?? '(card indisponível)'}</span>
              </div>
              {#if task}
                <div class="node-meta">
                  {#if task.due_date}<span class="pill due">{formatDue(task.due_date)}</span>{/if}
                </div>
              {/if}
            {:else}
              <textarea
                class="note"
                placeholder="Escreva…"
                data-note-id={node.id}
                value={noteValue(node)}
                use:autoResize={noteValue(node)}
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
              {#if !locked}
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
              {/if}
            </div>

            {#if node.kind === 'card' && !locked}
              <span
                class="resize no-drag"
                role="separator"
                aria-label="Redimensionar card"
                title="Redimensionar card"
                onpointerdown={(e) => startResize(e, node)}
                onpointermove={onResizeMove}
                onpointerup={endResize}
                onpointercancel={endResize}
              ></span>
            {/if}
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
          {#if !locked}
            <button class="ghost danger mini" title="Remover conexão" onclick={removeEdge}>
              <Icon name="trash" size="0.9em" />
            </button>
          {/if}
        </div>
      {/if}

      {#if menu}
        <div class="ctx-menu" style:left="{menu.x}px" style:top="{menu.y}px" role="menu">
          <button role="menuitem" class="ctx-item" onclick={menuAddCard}>
            <Icon name="card" size="1em" /> Adicionar card
          </button>
          <button role="menuitem" class="ctx-item" onclick={menuAddNote}>
            <Icon name="notes" size="1em" /> Adicionar nota
          </button>
          {#if menu.nodeId}
            {#if nodeById(menu.nodeId)?.kind === 'image'}
              <div class="ctx-sep"></div>
              <button role="menuitem" class="ctx-item" onclick={menuImageToFront}>
                ↑ Trazer para frente
              </button>
              <button role="menuitem" class="ctx-item" onclick={menuImageToBack}>
                ↓ Enviar para trás
              </button>
            {/if}
            <div class="ctx-sep"></div>
            <button role="menuitem" class="ctx-item" onclick={menuConnect}>
              <Icon name="link" size="1em" /> Criar seta para conectar
            </button>
            <button role="menuitem" class="ctx-item danger" onclick={menuRemove}>
              <Icon name="trash" size="1em" /> Remover
            </button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  {#if addModal}
    <div class="add-overlay">
      <button class="add-backdrop" aria-label="Fechar" onclick={closeAddModal}></button>
      <div
        class="add-modal"
        role="dialog"
        aria-modal="true"
        aria-label={addModal.kind === 'card' ? 'Adicionar card' : 'Adicionar nota'}
      >
        <div class="add-head">
          {addModal.kind === 'card' ? 'Adicionar card' : 'Adicionar nota'}
        </div>
        {#if addModal.kind === 'card'}
          <input
            class="add-input"
            bind:value={addQuery}
            placeholder="Buscar card…"
            autocomplete="off"
            spellcheck="false"
            use:autofocus
            oninput={() => (addActive = 0)}
            onkeydown={onAddKeydown}
          />
          <ul class="add-list">
            {#each addMatches as match, i (match.item.id)}
              <li>
                <button
                  class="add-option"
                  class:active={i === addActive}
                  onclick={() => void confirmAddCard(match.item.id)}
                  onmouseenter={() => (addActive = i)}
                >
                  {match.item.label}
                </button>
              </li>
            {:else}
              <li class="add-empty">Nenhum card encontrado</li>
            {/each}
          </ul>
        {:else}
          <textarea
            class="add-input add-note"
            bind:value={addQuery}
            placeholder="Escreva a nota… (Enter cria · Shift+Enter quebra linha)"
            use:autofocus
            use:autoGrow={addQuery}
            onkeydown={onAddKeydown}
          ></textarea>
          <div class="add-actions">
            <button class="primary" onclick={confirmAddNote}>Adicionar nota</button>
          </div>
        {/if}
      </div>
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

  .tools {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: 8px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  .tools button.active {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--text);
  }

  .width-range {
    width: 72px;
    margin: 0 4px;
    padding: 0;
    background: transparent;
    border: none;
  }

  .add-overlay {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 96px 16px 16px;
  }

  .add-backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    border-radius: 0;
    background: rgba(0, 0, 0, 0.45);
    cursor: default;
  }

  .add-backdrop:hover {
    border: none;
  }

  .add-modal {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 520px;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
    overflow: hidden;
  }

  .add-head {
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
    color: var(--muted);
    font-size: 13px;
  }

  .add-input {
    width: 100%;
    border: none;
    border-radius: 0;
    padding: 14px 16px;
    background: transparent;
    font-size: 15px;
  }

  .add-input:focus {
    outline: none;
    border-color: var(--border);
  }

  .add-note {
    min-height: 120px;
    /* Nota nova: teto maior, porque é o texto principal do modal. */
    --textarea-max: min(50vh, 420px);
  }

  .add-list {
    list-style: none;
    margin: 0;
    padding: 6px;
    max-height: 44vh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .add-option {
    width: 100%;
    padding: 8px 10px;
    border-color: transparent;
    border-radius: 8px;
    background: transparent;
    text-align: left;
    word-break: break-word;
  }

  .add-option.active {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .add-empty {
    padding: 12px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }

  .add-actions {
    display: flex;
    justify-content: flex-end;
    padding: 8px 12px;
    border-top: 1px solid var(--border);
  }

  .viewport.tool-pencil {
    cursor: crosshair;
  }

  .viewport.tool-eraser {
    cursor: cell;
  }

  /* Com lápis/borracha, nós e conexões não capturam o ponteiro (deixa desenhar por cima). */
  .viewport.tool-pencil .node,
  .viewport.tool-eraser .node,
  .viewport.tool-pencil .edge-hit,
  .viewport.tool-eraser .edge-hit {
    pointer-events: none;
  }

  .stroke {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .ctx-menu {
    position: absolute;
    z-index: 20;
    min-width: 210px;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
  }

  .ctx-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-color: transparent;
    border-radius: 6px;
    background: transparent;
    text-align: left;
  }

  .ctx-item:hover,
  .ctx-item:focus {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .ctx-item.danger:hover {
    background: color-mix(in srgb, var(--danger) 18%, transparent);
    border-color: var(--danger);
    color: var(--danger);
  }

  .ctx-sep {
    height: 1px;
    margin: 3px 2px;
    background: var(--border);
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

  /* Arrasto do botão do meio: o cursor de mão vale também sobre imagens e cards. */
  .viewport.panning,
  .viewport.panning .node,
  .viewport.panning .node.image,
  .viewport.panning .edge-hit {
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
    /* Respiro interno para o texto não encostar na borda. */
    padding: 12px 14px;
    border-left-width: 1px;
    border-top: 3px solid var(--node-color, var(--warn));
    /* Fundo sólido tingido pela cor da nota (evita parecer transparente). */
    background: color-mix(in srgb, var(--node-color, var(--warn)) 14%, var(--panel));
  }

  /* Card com tamanho próprio: o conteúdo que não couber é cortado, e um card
   * curto (uma linha) serve de alfinete sobre o mapa. */
  .node.card {
    overflow: hidden;
  }

  /* As ações do card flutuam no canto: num card curto não há espaço abaixo
   * do título para elas. */
  .node.card .node-actions {
    position: absolute;
    top: 2px;
    right: 2px;
    margin: 0;
    padding: 2px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--panel) 88%, transparent);
  }

  /* Mapa travado: nada de cursor de arrasto nos nós. */
  .viewport.locked .node,
  .viewport.locked .node.image,
  .viewport.locked .node:active {
    cursor: default;
  }

  /* Seleção do nó: o anel padrão do app sobre a borda; o `box-shadow` fica
     só com a sombra de profundidade. */
  .node.sel {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
  }

  /* Imagens ficam numa camada abaixo dos cards, notas e traços. */
  .images {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .node.image {
    width: auto;
    height: auto;
    padding: 0;
    border: none;
    border-radius: 2px;
    background: transparent;
    box-shadow: none;
    cursor: grab;
    /* Só a imagem recebe ponteiro: o resto da camada deixa passar o arrasto. */
    pointer-events: auto;
  }

  .node.image.sel {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .node.image img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
    user-select: none;
    -webkit-user-drag: none;
  }

  .node.image .node-actions {
    position: absolute;
    top: 2px;
    right: 2px;
    margin: 0;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: color-mix(in srgb, var(--panel) 88%, transparent);
  }

  .resize {
    position: absolute;
    right: -5px;
    bottom: -5px;
    width: 12px;
    height: 12px;
    border: 1px solid var(--accent);
    border-radius: 3px;
    background: var(--panel);
    cursor: nwse-resize;
    opacity: 0;
    transition: opacity 0.12s;
  }

  .node.image:hover .resize,
  .node.image.sel .resize,
  .node.card:hover .resize,
  .node.card.sel .resize {
    opacity: 1;
  }

  .hidden-file {
    display: none;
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

  .note {
    width: 100%;
    min-height: 60px;
    /* Cresce com o conteúdo; sem alça de resize manual e sem teto. */
    resize: none;
    max-height: none;
    overflow: hidden;
    border: none;
    background: transparent;
    padding: 0;
    font: inherit;
    line-height: 1.45;
    color: var(--text);
  }

  /* O texto não tem borda: o anel por dentro do `textarea` passaria por cima
     da primeira letra, então ele vai no nó, que tem o respiro do padding. */
  .note:focus {
    outline: none;
  }

  .node.note:has(.note:focus) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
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
