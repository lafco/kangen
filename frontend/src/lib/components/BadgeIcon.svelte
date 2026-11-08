<script lang="ts">
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';

  type BadgeType = 'due' | 'repeat' | 'sub' | 'kids';

  let { type }: { type: BadgeType } = $props();

  /** Emojis usados quando o estilo de ícone escolhido é "emoji". */
  const EMOJI: Record<BadgeType, string> = {
    due: '📅',
    repeat: '🔁',
    sub: '✅',
    kids: '🧩',
  };

  /** Ícone de linha correspondente a cada balão (estilo "traço"). */
  const LINE = $derived(
    type === 'due'
      ? 'calendar'
      : type === 'repeat'
        ? 'repeat'
        : type === 'kids'
          ? 'children'
          : 'checklist',
  );
</script>

{#if store.badgeIcon === 'emoji'}
  <span class="emoji" aria-hidden="true">{EMOJI[type]}</span>
{:else if store.badgeIcon === 'line'}
  <Icon name={LINE} size="1.05em" />
{/if}

<style>
  .emoji {
    flex: 0 0 auto;
    font-size: 0.95em;
    line-height: 1;
  }
</style>
