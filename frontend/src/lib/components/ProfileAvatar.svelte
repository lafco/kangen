<script lang="ts">
  import appaFace from '../assets/appa-face.jpg';
  import type { AvatarId } from '../profileAvatars';

  let { icon, size = '1.6em' }: { icon: AvatarId; size?: string } = $props();
</script>

{#if icon === 'appa'}
  <img
    class="avatar"
    style="width: {size}; height: {size}"
    src={appaFace}
    alt=""
    aria-hidden="true"
  />
{:else}
  <svg
    class="avatar"
    style="width: {size}; height: {size}"
    viewBox="0 0 48 48"
    aria-hidden="true"
  >
    {#if icon === 'appa-svg'}
      <circle cx="24" cy="24" r="23" fill="#e0f2fe" />
    <!-- Chifres -->
    <path d="M10 21c-2.6-1.2-3.6-4.3-1.6-6.1 1.9 1.4 3.7 2.2 5.6 2.4z" fill="#a06a44" />
    <path d="M38 21c2.6-1.2 3.6-4.3 1.6-6.1-1.9 1.4-3.7 2.2-5.6 2.4z" fill="#a06a44" />
    <!-- Rosto -->
    <ellipse cx="24" cy="27" rx="15.5" ry="12.5" fill="#f8f4e8" />
    <!-- Flecha de Appa -->
    <path d="M24 13.5 18 21.5h4v5h4v-5h4z" fill="#9a6a43" />
    <!-- Olhos -->
    <ellipse cx="17.5" cy="27" rx="2.1" ry="2.8" fill="#2b2118" />
    <ellipse cx="30.5" cy="27" rx="2.1" ry="2.8" fill="#2b2118" />
    <circle cx="18.2" cy="26.1" r="0.7" fill="#fff" />
    <circle cx="31.2" cy="26.1" r="0.7" fill="#fff" />
    <!-- Focinho -->
    <path d="M22 31.5h4l-2 2z" fill="#5b3f2b" />
    <path
      d="M24 33.5c-.8 1.4-2 1.6-3 1M24 33.5c.8 1.4 2 1.6 3 1"
      stroke="#5b3f2b"
      stroke-width="1.2"
      fill="none"
      stroke-linecap="round"
    />
    <!-- Listras e bochechas -->
    <path d="M12.5 30.5h3M32.5 30.5h3" stroke="#9a6a43" stroke-width="1.3" stroke-linecap="round" />
    <ellipse cx="15" cy="31.5" rx="2" ry="1.2" fill="#f2b8a2" opacity="0.75" />
    <ellipse cx="33" cy="31.5" rx="2" ry="1.2" fill="#f2b8a2" opacity="0.75" />
  {:else if icon === 'momo'}
    <circle cx="24" cy="24" r="23" fill="#ffe8d6" />
    <!-- Orelhas grandes -->
    <path d="M12 16c-4-4-5-9-1-11 4-1 8 3 9 8z" fill="#d9b38c" />
    <path d="M36 16c4-4 5-9 1-11-4-1-8 3-9 8z" fill="#d9b38c" />
    <path d="M13 15c-2.5-2.5-3-6-.5-7 2.5-.5 5 2 6 5z" fill="#f4c7b8" />
    <path d="M35 15c2.5-2.5 3-6 .5-7-2.5-.5-5 2-6 5z" fill="#f4c7b8" />
    <!-- Rosto -->
    <circle cx="24" cy="27" r="13" fill="#f8f4e8" />
    <!-- Olhos verdes -->
    <ellipse cx="18.5" cy="25" rx="3.5" ry="4" fill="#8bc34a" />
    <ellipse cx="29.5" cy="25" rx="3.5" ry="4" fill="#8bc34a" />
    <circle cx="18.5" cy="25" r="1.7" fill="#2b2118" />
    <circle cx="29.5" cy="25" r="1.7" fill="#2b2118" />
    <circle cx="19.2" cy="24.2" r="0.6" fill="#fff" />
    <circle cx="30.2" cy="24.2" r="0.6" fill="#fff" />
    <!-- Focinho -->
    <path d="M22 30h4l-2 2z" fill="#8a5a3b" />
    <path
      d="M24 32c-.7 1.3-1.8 1.5-2.7 1M24 32c.7 1.3 1.8 1.5 2.7 1"
      stroke="#8a5a3b"
      stroke-width="1.1"
      fill="none"
      stroke-linecap="round"
    />
    <path d="M20 16.5l1.5 3M28 16.5l-1.5 3" stroke="#b98a5f" stroke-width="1.2" stroke-linecap="round" />
  {:else if icon === 'aang'}
    <circle cx="24" cy="24" r="23" fill="#dbeafe" />
    <!-- Orelhas -->
    <circle cx="10.5" cy="27" r="3" fill="#f2d3b3" />
    <circle cx="37.5" cy="27" r="3" fill="#f2d3b3" />
    <!-- Cabeça -->
    <circle cx="24" cy="26" r="14" fill="#f2d3b3" />
    <!-- Flecha dos Nômades do Ar -->
    <path d="M24 12 17.5 20.5h4.2v5h4.6v-5h4.2z" fill="#3b82f6" />
    <!-- Olhos -->
    <ellipse cx="18.5" cy="27" rx="1.7" ry="2.3" fill="#3b3b3b" />
    <ellipse cx="29.5" cy="27" rx="1.7" ry="2.3" fill="#3b3b3b" />
    <path
      d="M16.5 23.5c1-.7 2.3-.8 3.5-.3M28 23.2c1.2-.5 2.5-.4 3.5.3"
      stroke="#8a5a3b"
      stroke-width="1.2"
      fill="none"
      stroke-linecap="round"
    />
    <!-- Sorriso -->
    <path
      d="M20 32c1.2 1.6 2.6 2.2 4 2.2s2.8-.6 4-2.2"
      stroke="#8a5a3b"
      stroke-width="1.3"
      fill="none"
      stroke-linecap="round"
    />
    <ellipse cx="15.5" cy="31" rx="2" ry="1.2" fill="#f2a7a0" opacity="0.8" />
    <ellipse cx="32.5" cy="31" rx="2" ry="1.2" fill="#f2a7a0" opacity="0.8" />
  {:else if icon === 'air'}
    <circle cx="24" cy="24" r="23" fill="#e0f2fe" />
    <g transform="translate(24 24)">
      <circle r="16" fill="none" stroke="#9a6a43" stroke-width="2.2" />
      <path
        d="M0-14c5 0 8 3 8 6.8 0 3.4-2.4 5.9-5.6 5.9-2.5 0-4.5-1.8-4.5-4.1 0-2 1.4-3.5 3.3-3.5"
        fill="none"
        stroke="#9a6a43"
        stroke-width="2.6"
        stroke-linecap="round"
      />
      <path
        d="M0-14c5 0 8 3 8 6.8 0 3.4-2.4 5.9-5.6 5.9-2.5 0-4.5-1.8-4.5-4.1 0-2 1.4-3.5 3.3-3.5"
        fill="none"
        stroke="#9a6a43"
        stroke-width="2.6"
        stroke-linecap="round"
        transform="rotate(120)"
      />
      <path
        d="M0-14c5 0 8 3 8 6.8 0 3.4-2.4 5.9-5.6 5.9-2.5 0-4.5-1.8-4.5-4.1 0-2 1.4-3.5 3.3-3.5"
        fill="none"
        stroke="#9a6a43"
        stroke-width="2.6"
        stroke-linecap="round"
        transform="rotate(240)"
      />
    </g>
  {:else if icon === 'panda'}
    <circle cx="24" cy="24" r="23" fill="#f9a8d4" />
    <!-- Orelhas -->
    <circle cx="13" cy="14" r="6" fill="#7c3aed" />
    <circle cx="35" cy="14" r="6" fill="#7c3aed" />
    <circle cx="13" cy="14" r="3" fill="#c4b5fd" />
    <circle cx="35" cy="14" r="3" fill="#c4b5fd" />
    <!-- Rosto -->
    <ellipse cx="24" cy="27" rx="15" ry="13" fill="#8b5cf6" />
    <!-- Manchas dos olhos -->
    <ellipse cx="17.5" cy="25.5" rx="5" ry="4.5" fill="#ede9fe" transform="rotate(-15 17.5 25.5)" />
    <ellipse cx="30.5" cy="25.5" rx="5" ry="4.5" fill="#ede9fe" transform="rotate(15 30.5 25.5)" />
    <!-- Olhos -->
    <circle cx="18" cy="26" r="2" fill="#3b0764" />
    <circle cx="30" cy="26" r="2" fill="#3b0764" />
    <circle cx="18.7" cy="25.3" r="0.6" fill="#fff" />
    <circle cx="30.7" cy="25.3" r="0.6" fill="#fff" />
    <!-- Focinho -->
    <path d="M22 31h4l-2 2.2z" fill="#3b0764" />
    <path
      d="M24 33.2c-.8 1.4-2 1.6-3 1M24 33.2c.8 1.4 2 1.6 3 1"
      stroke="#3b0764"
      stroke-width="1.2"
      fill="none"
      stroke-linecap="round"
    />
    <ellipse cx="12.5" cy="31" rx="2.3" ry="1.4" fill="#f472b6" opacity="0.9" />
    <ellipse cx="35.5" cy="31" rx="2.3" ry="1.4" fill="#f472b6" opacity="0.9" />
  {:else if icon === 'bunny'}
    <circle cx="24" cy="24" r="23" fill="#fbcfe8" />
    <!-- Orelhas -->
    <ellipse cx="17" cy="13" rx="4.5" ry="9.5" fill="#fff7fb" transform="rotate(-12 17 13)" />
    <ellipse cx="31" cy="13" rx="4.5" ry="9.5" fill="#fff7fb" transform="rotate(12 31 13)" />
    <ellipse cx="17" cy="13" rx="2.3" ry="6" fill="#f9a8d4" transform="rotate(-12 17 13)" />
    <ellipse cx="31" cy="13" rx="2.3" ry="6" fill="#f9a8d4" transform="rotate(12 31 13)" />
    <!-- Rosto -->
    <ellipse cx="24" cy="28" rx="14" ry="12.5" fill="#fff7fb" />
    <!-- Olhos -->
    <circle cx="18.5" cy="27" r="2" fill="#4a2b3a" />
    <circle cx="29.5" cy="27" r="2" fill="#4a2b3a" />
    <circle cx="19.2" cy="26.3" r="0.6" fill="#fff" />
    <circle cx="30.2" cy="26.3" r="0.6" fill="#fff" />
    <!-- Focinho -->
    <path d="M22.5 31h3l-1.5 2z" fill="#e879a6" />
    <path
      d="M24 33c-.7 1.2-1.7 1.4-2.5.9M24 33c.7 1.2 1.7 1.4 2.5.9"
      stroke="#d1608c"
      stroke-width="1.1"
      fill="none"
      stroke-linecap="round"
    />
    <ellipse cx="13.5" cy="31.5" rx="2.2" ry="1.3" fill="#f9a8d4" />
    <ellipse cx="34.5" cy="31.5" rx="2.2" ry="1.3" fill="#f9a8d4" />
  {:else if icon === 'cat'}
    <circle cx="24" cy="24" r="23" fill="#ede9fe" />
    <!-- Orelhas -->
    <path d="M10 21 12 9l9 6z" fill="#8b5cf6" />
    <path d="M38 21 36 9l-9 6z" fill="#8b5cf6" />
    <path d="M13 18.5l1-6 4.5 3z" fill="#f0abfc" />
    <path d="M35 18.5l-1-6-4.5 3z" fill="#f0abfc" />
    <!-- Rosto -->
    <ellipse cx="24" cy="27" rx="14" ry="12.5" fill="#a78bfa" />
    <!-- Olhos -->
    <ellipse cx="18.5" cy="26" rx="3" ry="3.4" fill="#fef9c3" />
    <ellipse cx="29.5" cy="26" rx="3" ry="3.4" fill="#fef9c3" />
    <ellipse cx="18.5" cy="26" rx="1.2" ry="3" fill="#3b0764" />
    <ellipse cx="29.5" cy="26" rx="1.2" ry="3" fill="#3b0764" />
    <!-- Focinho -->
    <path d="M22.5 30.5h3l-1.5 2z" fill="#3b0764" />
    <path
      d="M24 32.5c-.6 1.1-1.6 1.3-2.4.8M24 32.5c.6 1.1 1.6 1.3 2.4.8"
      stroke="#3b0764"
      stroke-width="1.1"
      fill="none"
      stroke-linecap="round"
    />
    <!-- Bigodes -->
    <path d="M13 29h4M13 32l4-1M35 29h-4M35 32l-4-1" stroke="#ddd6fe" stroke-width="1.2" stroke-linecap="round" />
  {:else if icon === 'flower'}
    <circle cx="24" cy="24" r="23" fill="#fce7f3" />
    <!-- Pétalas -->
    <g fill="#f472b6">
      <circle cx="24" cy="12" r="7" />
      <circle cx="34.4" cy="19.6" r="7" />
      <circle cx="30.4" cy="31.9" r="7" />
      <circle cx="17.6" cy="31.9" r="7" />
      <circle cx="13.6" cy="19.6" r="7" />
    </g>
    <g fill="#f9a8d4">
      <circle cx="24" cy="12" r="4.2" />
      <circle cx="34.4" cy="19.6" r="4.2" />
      <circle cx="30.4" cy="31.9" r="4.2" />
      <circle cx="17.6" cy="31.9" r="4.2" />
      <circle cx="13.6" cy="19.6" r="4.2" />
    </g>
    <!-- Miolo -->
    <circle cx="24" cy="24" r="6" fill="#fde047" />
    <circle cx="22" cy="22.5" r="0.9" fill="#a16207" />
    <circle cx="26" cy="22.5" r="0.9" fill="#a16207" />
    <path
      d="M22 25.5c1 1.2 3 1.2 4 0"
      stroke="#a16207"
      stroke-width="1"
      fill="none"
      stroke-linecap="round"
    />
    {/if}
  </svg>
{/if}

<style>
  .avatar {
    display: block;
    flex: 0 0 auto;
    border-radius: 50%;
    object-fit: cover;
  }
</style>
