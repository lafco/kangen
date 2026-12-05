<script lang="ts">
  type IconName = 'calendar' | 'flag' | 'repeat' | 'checklist' | 'check' | 'gear' | 'notes' | 'card' | 'plus' | 'children' | 'pencil' | 'trash' | 'map' | 'link' | 'hand' | 'eraser' | 'keyboard' | 'tag' | 'eye' | 'eye-off' | 'bookmark' | 'bookmark-filled' | 'chevron-left' | 'chevron-right' | 'arrow-left' | 'grip-vertical' | 'plant' | 'sprout' | 'archive' | 'restore' | 'shield' | 'book' | 'monster' | 'spell' | 'item' | 'paw' | 'scroll' | 'award' | 'lock' | 'unlock';

  let { name, size = '1em' }: { name: IconName; size?: string } = $props();
</script>

<svg
  class="icon"
  style="width: {size}; height: {size}"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2.1"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'calendar'}
    <rect width="18" height="18" x="3" y="4" rx="3" />
    <path d="M8 2v4M16 2v4M3 10h18" />
  {:else if name === 'flag'}
    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
    <path d="M4 22v-7" />
  {:else if name === 'repeat'}
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
  {:else if name === 'checklist'}
    <path d="m3 17 2 2 4-4" />
    <path d="m3 7 2 2 4-4" />
    <path d="M13 6h8M13 12h8M13 18h8" />
  {:else if name === 'check'}
    <path d="M20 6 9 17l-5-5" />
  {:else if name === 'notes'}
    <path d="M4 4a2 2 0 0 1 2-2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
    <path d="M14 2v6h6" />
    <path d="M8 13h8M8 17h6" />
  {:else if name === 'plant'}
    <path d="M7 20h10" />
    <path d="M10 20c5.5-2.5.8-6.4 3-10" />
    <path
      d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"
    />
    <path
      d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-3.2.1-4.9 1-5.9 2z"
    />
  {:else if name === 'sprout'}
    <path d="M12 21v-8" />
    <path d="M12 13C12 9.7 9.3 7 6 7c0 3.3 2.7 6 6 6z" />
    <path d="M12 13c0-3.3 2.7-6 6-6 0 3.3-2.7 6-6 6z" />
  {:else if name === 'book'}
    <path d="M12 7v14" />
    <path
      d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"
    />
  {:else if name === 'monster'}
    <circle cx="11" cy="4" r="2" />
    <circle cx="18" cy="8" r="2" />
    <circle cx="20" cy="16" r="2" />
    <path
      d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"
    />
  {:else if name === 'spell'}
    <path
      d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"
    />
  {:else if name === 'item'}
    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
    <path d="M3 6h18" />
    <path d="M16 10a4 4 0 0 1-8 0" />
  {:else if name === 'card'}
    <rect width="18" height="14" x="3" y="5" rx="2" />
    <path d="M7 9.5h7M7 13h4" />
  {:else if name === 'plus'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'children'}
    <path d="M7 5v10a2 2 0 0 0 2 2h6" />
    <circle cx="7" cy="4" r="1.6" />
    <rect x="15" y="13" width="6" height="4" rx="1.2" />
    <rect x="15" y="19" width="6" height="4" rx="1.2" />
  {:else if name === 'gear'}
    <path
      d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
    />
    <circle cx="12" cy="12" r="3" />
  {:else if name === 'pencil'}
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
  {:else if name === 'trash'}
    <path d="M3 6h18" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  {:else if name === 'map'}
    <rect x="2" y="9" width="7" height="6.5" rx="2" />
    <circle cx="18.5" cy="6" r="3" />
    <circle cx="18.5" cy="18.5" r="3" />
    <path d="M9 11.5h3.5a3 3 0 0 0 3-3v-1M12.5 13.5a3 3 0 0 1 3 3v1" />
  {:else if name === 'link'}
    <path d="M9 12h6" />
    <path d="M10 8H8a4 4 0 0 0 0 8h2" />
    <path d="M14 8h2a4 4 0 0 1 0 8h-2" />
  {:else if name === 'hand'}
    <path d="M18 11V6a2 2 0 0 0-4 0v5" />
    <path d="M14 10V4a2 2 0 0 0-4 0v6" />
    <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
    <path
      d="M18 8a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"
    />
  {:else if name === 'eraser'}
    <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
    <path d="M22 21H7" />
    <path d="m5 11 9 9" />
  {:else if name === 'keyboard'}
    <rect width="20" height="16" x="2" y="4" rx="2" />
    <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01" />
    <path d="M8 12h.01M12 12h.01M16 12h.01" />
    <path d="M7 16h10" />
  {:else if name === 'tag'}
    <path d="M20.59 13.41 11 3.83A2 2 0 0 0 9.59 3H4a1 1 0 0 0-1 1v5.59a2 2 0 0 0 .59 1.41l9.58 9.59a2 2 0 0 0 2.83 0l4.59-4.59a2 2 0 0 0 0-2.83z" />
    <circle cx="7.5" cy="7.5" r="1" />
  {:else if name === 'eye'}
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  {:else if name === 'bookmark'}
    <path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
  {:else if name === 'bookmark-filled'}
    <path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" fill="currentColor" />
  {:else if name === 'eye-off'}
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    <path d="m3 3 18 18" />
  {:else if name === 'chevron-left'}
    <path d="m15 18-6-6 6-6" />
  {:else if name === 'chevron-right'}
    <path d="m9 18 6-6-6-6" />
  {:else if name === 'arrow-left'}
    <path d="m12 19-7-7 7-7" />
    <path d="M19 12H5" />
  {:else if name === 'grip-vertical'}
    <circle cx="9" cy="12" r="1" />
    <circle cx="9" cy="5" r="1" />
    <circle cx="9" cy="19" r="1" />
    <circle cx="15" cy="12" r="1" />
    <circle cx="15" cy="5" r="1" />
    <circle cx="15" cy="19" r="1" />
  {:else if name === 'archive'}
    <rect width="20" height="5" x="2" y="3" rx="1" />
    <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
    <path d="M10 12h4" />
  {:else if name === 'shield'}
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="M12 7v6" />
  {:else if name === 'restore'}
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
  {:else if name === 'paw'}
    <circle cx="6.5" cy="9" r="1.7" />
    <circle cx="10" cy="5.5" r="1.7" />
    <circle cx="14" cy="5.5" r="1.7" />
    <circle cx="17.5" cy="9" r="1.7" />
    <path d="M12 12c3 0 5 2 5 4.2 0 1.8-1.6 2.8-3.3 2.4a6 6 0 0 0-3.4 0C8.6 19 7 18 7 16.2 7 14 9 12 12 12z" />
  {:else if name === 'scroll'}
    <path d="M6 3h12a2 2 0 0 1 0 4H8a2 2 0 0 0 0 4h10" />
    <path d="M18 7v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5" />
    <path d="M9 12h7M9 15h5" />
  {:else if name === 'award'}
    <circle cx="12" cy="9" r="6" />
    <path d="m8.5 14-1.5 8 5-3 5 3-1.5-8" />
  {:else if name === 'lock'}
    <rect width="18" height="11" x="3" y="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  {:else if name === 'unlock'}
    <rect width="18" height="11" x="3" y="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 9.33-2.5" />
  {/if}
</svg>

<style>
  .icon {
    flex: 0 0 auto;
    display: block;
    overflow: visible;
  }
</style>
