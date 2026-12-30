<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';
  import { emitThemeCss } from '@dkcli/tokens';

  import { setThemeContext } from '../shared/theme-context.js';
  import { DEFAULT_COMPONENT_THEME } from '../shared/theme.js';

  const inlineVarsCache = new WeakMap<ThemeContract, string>();

  function getInlineThemeVars(contract: ThemeContract): string {
    const cached = inlineVarsCache.get(contract);
    if (cached !== undefined) {
      return cached;
    }
    const css = emitThemeCss(contract);
    const bodyMatch = css.match(/:root\s*\{([\s\S]*?)\}/);
    const declarations = bodyMatch
      ? bodyMatch[1]
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .join(' ')
      : '';
    inlineVarsCache.set(contract, declarations);
    return declarations;
  }

  interface Props extends HTMLAttributes<HTMLElement> {
    theme?: ThemeContract;
    as?: string;
    emitCssVars?: boolean;
    children?: Snippet;
  }

  let {
    theme = DEFAULT_COMPONENT_THEME,
    as = 'div',
    emitCssVars = true,
    class: className = '',
    style = '',
    children,
    ...restProps
  }: Props = $props();

  setThemeContext(() => theme);

  const combinedStyle = $derived(
    [emitCssVars ? getInlineThemeVars(theme) : '', style].filter(Boolean).join(' ')
  );
  const combinedClass = $derived(['dk-theme-provider', className].filter(Boolean).join(' '));
</script>

<svelte:element
  this={as}
  class={combinedClass}
  style={combinedStyle || undefined}
  data-dk-theme={theme.name}
  data-dk-mode={theme.meta.mode}
  data-dk-density={theme.meta.density}
  {...restProps}
>
  {@render children?.()}
</svelte:element>
