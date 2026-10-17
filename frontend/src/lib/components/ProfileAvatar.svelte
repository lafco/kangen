<script lang="ts">
  import appaFace from '../assets/appa-face.jpg';
  import bobGaryLambendo from '../assets/bob-gary-lambendo.jpg';
  import bobMusculoso from '../assets/bob-musculoso.jpg';
  import bobNormal from '../assets/bob-normal.jpg';
  import bobPensativo from '../assets/bob-pensativo.jpg';
  import type { AvatarId } from '../profileAvatars';

  const AVATAR_SOURCES: Record<AvatarId, string> = {
    appa: appaFace,
    'bob-normal': bobNormal,
    'bob-musculoso': bobMusculoso,
    'bob-pensativo': bobPensativo,
    'bob-gary-lambendo': bobGaryLambendo,
  };

  let { icon, size = '1.6em' }: { icon: AvatarId; size?: string } = $props();
</script>

<img
  class="avatar"
  style="width: {size}; height: {size}"
  src={AVATAR_SOURCES[icon]}
  alt=""
  aria-hidden="true"
/>

<style>
  .avatar {
    display: block;
    flex: 0 0 auto;
    border-radius: 50%;
    object-fit: cover;
  }
</style>
