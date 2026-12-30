<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    size?: string;
    label?: string | undefined;
  }

  let {
    size = '1rem',
    label = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();
</script>

<span
  class={['dk-icon', className].filter(Boolean).join(' ')}
  style={[`--dk-icon-size:${size};`, style].filter(Boolean).join(' ')}
  aria-hidden={label ? undefined : 'true'}
  aria-label={label}
  {...restProps}
>
  <!-- svelte-ignore slot_element_deprecated (Preserve the legacy slot API.) -->
  <slot />
</span>

<style>
  .dk-icon {
    align-items: center;
    display: inline-flex;
    font-size: var(--dk-icon-size);
    justify-content: center;
    line-height: 1;
    min-width: var(--dk-icon-size);
  }
</style>
