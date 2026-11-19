<script lang="ts">
  /**
   * Retrato de ficha (PC ou NPC) vindo de `/media`.
   *
   * A imagem não é buscada na primeira renderização: só quando o elemento
   * entra na viewport é que o download começa, e mesmo assim ela é aplicada
   * como `background-image` depois de carregada, com fade. Assim a lista abre
   * com as iniciais e as fotos chegam depois, sem atrasar a tela.
   */
  let {
    url = '',
    name = '',
    color = '',
    size = 40,
    className = '',
  }: {
    url?: string;
    /** Nome usado nas iniciais enquanto a foto não chega. */
    name?: string;
    /** Cor de fundo da ficha, atrás das iniciais. */
    color?: string;
    /** Lado do quadrado, em pixels. */
    size?: number;
    className?: string;
  } = $props();

  let node = $state<HTMLDivElement | null>(null);
  /** A imagem entrou na viewport (ou não há IntersectionObserver). */
  let visible = $state(false);
  /** `background-image` já carregado; vazio enquanto nada foi buscado. */
  let photo = $state('');
  let loaded = $state(false);

  const initials = $derived(
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join(''),
  );

  // Observa a visibilidade: é o gatilho do download.
  $effect(() => {
    const element = node;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      visible = true;
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          visible = true;
          observer.disconnect();
        }
      },
      // Um pouco antes de aparecer, para a foto já estar pronta ao rolar.
      { rootMargin: '300px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  });

  // Só depois de visível a imagem é baixada; o fundo entra quando ela carrega.
  $effect(() => {
    const target = url;
    photo = '';
    loaded = false;
    if (!target || !visible) return;

    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      photo = `url("${target}")`;
      loaded = true;
    };
    image.src = target;
    return () => {
      image.onload = null;
    };
  });
</script>

<div
  class="portrait {className}"
  class:has-photo={!!photo}
  bind:this={node}
  style="--portrait-size: {size}px; --portrait-color: {color || 'var(--panel-2)'}"
  title={name}
>
  <span class="initials" aria-hidden="true">{initials}</span>
  <span class="photo" class:loaded style:background-image={photo || 'none'}></span>
</div>

<style>
  .portrait {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: var(--portrait-size);
    height: var(--portrait-size);
    border: 1px solid var(--border);
    border-radius: 50%;
    background: var(--portrait-color);
    color: color-mix(in srgb, var(--text) 80%, transparent);
    font-size: calc(var(--portrait-size) * 0.34);
    font-weight: 600;
    line-height: 1;
    overflow: hidden;
    user-select: none;
  }

  .initials {
    display: block;
  }

  /* A foto chega depois, como fundo, para não segurar o primeiro render. */
  .photo {
    position: absolute;
    inset: 0;
    background-position: center;
    background-size: cover;
    opacity: 0;
    transition: opacity 260ms ease-out;
  }

  .photo.loaded {
    opacity: 1;
  }
</style>
