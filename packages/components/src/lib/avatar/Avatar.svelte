<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_AVATAR_THEME,
    getAvatarCompiledStyles,
    getAvatarRecipeCase,
    serializeAvatarSlotStyles
  } from './avatar.recipe.js';
  import type { AvatarShape, AvatarSize } from './avatar.spec.js';

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    name: string;
    src?: string | undefined;
    alt?: string | undefined;
    size?: AvatarSize;
    shape?: AvatarShape;
    theme?: ThemeContract;
  }

  let {
    name,
    src = undefined,
    alt = undefined,
    size = 'md',
    shape = 'circle',
    theme = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();
  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_AVATAR_THEME));
  const styles = $derived(getAvatarCompiledStyles(activeTheme));
  const compiledCase = $derived(getAvatarRecipeCase(styles, { size, shape }));
  const slotStyles = $derived(serializeAvatarSlotStyles(compiledCase));
  const initials = $derived(
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((segment) => segment[0]?.toUpperCase() ?? '')
      .join('')
  );
</script>

<span
  class={['dk-avatar', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  aria-label={src ? undefined : alt ?? name}
  data-size={size}
  data-shape={shape}
  {...restProps}
>
  {#if src}
    <img class="avatar-image" style={slotStyles.image} {src} alt={alt ?? name} />
  {:else}
    <span class="avatar-fallback" style={slotStyles.fallback}>{initials}</span>
  {/if}
</span>

<style>
  .dk-avatar {
    align-items: center;
    background: var(--dk-avatar-bg);
    border: var(--dk-avatar-ring-width) solid var(--dk-avatar-ring);
    border-radius: var(--dk-avatar-radius);
    color: var(--dk-avatar-fg);
    display: inline-flex;
    inline-size: var(--dk-avatar-size);
    justify-content: center;
    min-block-size: var(--dk-avatar-size);
    overflow: hidden;
  }

  .avatar-image {
    block-size: 100%;
    inline-size: 100%;
    object-fit: cover;
  }

  .avatar-fallback {
    color: var(--dk-avatar-fallback-color);
    font-size: var(--dk-avatar-fallback-size);
    font-weight: var(--dk-avatar-fallback-weight);
    line-height: 1;
  }
</style>
