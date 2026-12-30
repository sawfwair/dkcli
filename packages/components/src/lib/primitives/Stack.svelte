<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLDivElement> {
    direction?: 'horizontal' | 'vertical';
    gap?: string;
    align?: string;
    justify?: string;
    wrap?: boolean;
  }

  let {
    direction = 'vertical',
    gap = '0.75rem',
    align = 'stretch',
    justify = 'flex-start',
    wrap = false,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();
</script>

<div
  class={['dk-stack', className].filter(Boolean).join(' ')}
  style={[
    `--dk-stack-gap:${gap}; --dk-stack-align:${align}; --dk-stack-justify:${justify}; --dk-stack-direction:${direction === 'vertical' ? 'column' : 'row'}; --dk-stack-wrap:${wrap ? 'wrap' : 'nowrap'};`,
    style
  ]
    .filter(Boolean)
    .join(' ')}
  {...restProps}
>
  <!-- svelte-ignore slot_element_deprecated (Preserve the legacy slot API.) -->
  <slot />
</div>

<style>
  .dk-stack {
    align-items: var(--dk-stack-align);
    display: flex;
    flex-direction: var(--dk-stack-direction);
    flex-wrap: var(--dk-stack-wrap);
    gap: var(--dk-stack-gap);
    justify-content: var(--dk-stack-justify);
  }
</style>
