<script lang="ts">
  /**
   * Recorte de retrato: o arquivo escolhido é exibido num quadro quadrado que
   * se pode arrastar (centralizar) e ampliar; ao confirmar, o quadro é desenhado
   * num canvas e a imagem recortada é devolvida como `Blob` já reduzido.
   *
   * O recorte é do tipo "cobrir": a imagem sempre preenche o quadro, então não
   * há área vazia em nenhum nível de zoom.
   */
  let {
    source,
    onConfirm,
    onCancel,
    busy = false,
  }: {
    /** URL local (`URL.createObjectURL`) da imagem escolhida. */
    source: string;
    onConfirm: (blob: Blob) => void;
    onCancel: () => void;
    /** Upload em andamento: trava os botões. */
    busy?: boolean;
  } = $props();

  /** Lado do retrato gerado, em pixels. */
  const OUTPUT = 320;
  /** Menor e maior zoom permitidos. */
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 4;

  /** Lado do quadro na tela; medido, porque o modal é responsivo. */
  let frame = $state(280);
  let imageEl = $state<HTMLImageElement | null>(null);
  let natural = $state({ w: 0, h: 0 });
  let zoom = $state(1);
  /** Deslocamento do centro da imagem em relação ao centro do quadro. */
  let dx = $state(0);
  let dy = $state(0);
  let drag = $state<{ x: number; y: number; dx: number; dy: number } | null>(null);

  /** Escala que faz a imagem cobrir o quadro com zoom 1. */
  const base = $derived(natural.w > 0 ? Math.max(frame / natural.w, frame / natural.h) : 1);
  const width = $derived(natural.w * base * zoom);
  const height = $derived(natural.h * base * zoom);
  const maxDx = $derived(Math.max(0, (width - frame) / 2));
  const maxDy = $derived(Math.max(0, (height - frame) / 2));

  const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));

  /** Posição e tamanho da imagem dentro do quadro (o `<img>` é absoluto). */
  const imgStyle = $derived(
    `width:${width}px;height:${height}px;` +
      `left:${(frame - width) / 2 + dx}px;top:${(frame - height) / 2 + dy}px`,
  );

  function onImageLoad() {
    const element = imageEl;
    if (!element) return;
    natural = { w: element.naturalWidth, h: element.naturalHeight };
    zoom = 1;
    dx = 0;
    dy = 0;
  }

  function setZoom(next: number) {
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    dx = clamp(dx, maxDx);
    dy = clamp(dy, maxDy);
  }

  function onPointerDown(event: PointerEvent) {
    if (busy) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, dx, dy };
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag) return;
    dx = clamp(drag.dx + (event.clientX - drag.x), maxDx);
    dy = clamp(drag.dy + (event.clientY - drag.y), maxDy);
  }

  function onPointerUp() {
    drag = null;
  }

  function onWheel(event: WheelEvent) {
    if (busy) return;
    event.preventDefault();
    setZoom(zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

  /** Desenha o quadro atual no canvas e devolve o recorte. */
  function confirm() {
    const element = imageEl;
    if (!element || natural.w === 0 || busy) return;

    // Pixels da imagem original por pixel de tela.
    const k = natural.w / width;
    const sx = (width / 2 - dx - frame / 2) * k;
    const sy = (height / 2 - dy - frame / 2) * k;
    const side = frame * k;

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(element, sx, sy, side, side, 0, 0, OUTPUT, OUTPUT);

    // WebP é bem menor; navegador sem suporte devolve PNG com o tipo certo.
    canvas.toBlob(
      (blob) => {
        if (blob) onConfirm(blob);
      },
      'image/webp',
      0.9,
    );
  }

  // Esc cancela, em captura para não fechar a ficha aberta por baixo.
  $effect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  });
</script>

<div class="overlay">
  <button class="backdrop" aria-label="Cancelar" onclick={onCancel}></button>

  <div class="dialog" role="dialog" aria-modal="true" aria-label="Recortar retrato">
    <header>
      <h2>Recortar retrato</h2>
      <button class="ghost" aria-label="Cancelar" onclick={onCancel}>×</button>
    </header>

    <div
      class="frame"
      bind:clientWidth={frame}
      role="application"
      aria-label="Arraste para centralizar a imagem"
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={onPointerUp}
      onwheel={onWheel}
    >
      <img
        bind:this={imageEl}
        src={source}
        alt=""
        draggable="false"
        onload={onImageLoad}
        style={imgStyle}
      />
      <span class="reticle" aria-hidden="true"></span>
    </div>

    <label class="zoom">
      Zoom
      <input
        type="range"
        min={MIN_ZOOM}
        max={MAX_ZOOM}
        step="0.05"
        value={zoom}
        disabled={busy}
        oninput={(event) => setZoom(Number(event.currentTarget.value))}
      />
    </label>

    <p class="hint">Arraste para centralizar · roda do mouse ou a barra mudam o zoom</p>

    <footer>
      <button class="ghost" onclick={onCancel} disabled={busy}>Cancelar</button>
      <button class="primary" onclick={confirm} disabled={busy || natural.w === 0}>
        {busy ? 'Enviando…' : 'Usar imagem'}
      </button>
    </footer>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 120;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    border-radius: 0;
    background: rgba(0, 0, 0, 0.62);
    cursor: default;
  }

  .backdrop:hover {
    border: none;
  }

  .dialog {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(380px, 100%);
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  header h2 {
    margin: 0;
    font-size: 15px;
  }

  .frame {
    position: relative;
    align-self: center;
    width: min(280px, 100%);
    aspect-ratio: 1;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: var(--panel-2);
    overflow: hidden;
    cursor: grab;
    touch-action: none;
  }

  .frame:active {
    cursor: grabbing;
  }

  .frame img {
    position: absolute;
    max-width: none;
    user-select: none;
  }

  /* Marca o centro: ajuda a centralizar o rosto. */
  .reticle {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 8px;
    height: 8px;
    margin: -4px 0 0 -4px;
    border: 1px solid color-mix(in srgb, var(--text) 60%, transparent);
    border-radius: 50%;
    pointer-events: none;
    opacity: 0.7;
  }

  .zoom {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 12px;
  }

  .zoom input {
    flex: 1;
    padding: 0;
    border: none;
    background: transparent;
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    text-align: center;
  }

  footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 4px;
    border-top: 1px solid var(--border);
    background: transparent;
  }
</style>
