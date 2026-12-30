<script lang="ts">
  import type { ThemeContract } from '@dkcli/core';

  import Badge from '../badge/Badge.svelte';
  import Button from '../button/Button.svelte';
  import ThemeProvider from './ThemeProvider.svelte';

  interface Props {
    theme: ThemeContract;
    overrideTheme?: ThemeContract;
    emitCssVars?: boolean;
  }

  let { theme, overrideTheme = undefined, emitCssVars = true }: Props = $props();
</script>

<ThemeProvider {theme} {emitCssVars} data-testid="provider">
  <Button data-testid="inherited-btn" class="custom-btn">Inherited</Button>
  <Badge data-testid="inherited-badge" tone="brand">Status</Badge>
  {#if overrideTheme}
    <Button theme={overrideTheme} data-testid="override-btn">Override</Button>
  {/if}
</ThemeProvider>
