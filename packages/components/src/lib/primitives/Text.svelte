<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLElement> {
    as?: 'span' | 'p' | 'label' | 'legend';
    size?: string;
    weight?: string;
    tone?: 'default' | 'muted' | 'danger';
  }

  let {
    as = 'span',
    size = '1rem',
    weight = '500',
    tone = 'default',
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();
</script>

<svelte:element
  this={as}
  class={['dk-text', `tone-${tone}`, className].filter(Boolean).join(' ')}
  style={[`--dk-text-size:${size}; --dk-text-weight:${weight};`, style].filter(Boolean).join(' ')}
  {...restProps}
>
  <!-- svelte-ignore slot_element_deprecated (Preserve the legacy slot API.) -->
  <slot />
</svelte:element>

<style>
  .dk-text {
    color: var(--dk-text-color, inherit);
    font-size: var(--dk-text-size);
    font-weight: var(--dk-text-weight);
    line-height: 1.45;
  }

  .tone-muted {
    color: color-mix(in srgb, currentColor 64%, transparent);
  }

  .tone-danger {
    color: #b42318;
  }
</style>
