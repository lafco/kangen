<script lang="ts">
  import { store } from '../store.svelte.js';

  /** "Agora" atualizado enquanto há avisos, para a contagem regressiva. */
  let now = $state(Date.now());

  // O intervalo só existe enquanto houver remoções na janela de desfazer.
  $effect(() => {
    if (store.pendingDeletions.length === 0) return;
    const id = setInterval(() => (now = Date.now()), 500);
    return () => clearInterval(id);
  });

  /** Tempo restante formatado (`1:05` ou `42s`). */
  function remaining(expiresAt: number): string {
    const total = Math.max(0, Math.ceil((expiresAt - now) / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes > 0 ? `${minutes}:${String(seconds).padStart(2, '0')}` : `${seconds}s`;
  }
</script>

{#if store.pendingDeletions.length > 0}
  <div class="undo-stack" role="status" aria-live="polite">
    {#each store.pendingDeletions as pending (pending.rootId)}
      <div class="undo-toast">
        <span class="text">Card “{pending.title}” removido</span>
        <button class="undo" onclick={() => store.undoDeleteTask(pending.rootId)}>Desfazer</button>
        <span class="timer" title="Tempo restante para desfazer">{remaining(pending.expiresAt)}</span>
      </div>
    {/each}
  </div>
{/if}

<style>
  .undo-stack {
    position: fixed;
    bottom: 12px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 80;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    max-width: min(92vw, 380px);
    /* Só os avisos capturam cliques; o resto da tela segue normal. */
    pointer-events: none;
  }

  .undo-toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    padding: 3px 8px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--panel) 88%, transparent);
    font-size: 12px;
    color: var(--muted);
  }

  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .undo {
    flex: 0 0 auto;
    padding: 2px 6px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--accent);
    font-size: 12px;
    font-weight: 600;
  }

  .undo:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .timer {
    flex: 0 0 auto;
    min-width: 2.7em;
    text-align: right;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
</style>
