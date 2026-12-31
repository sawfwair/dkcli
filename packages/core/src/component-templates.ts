import type { ComponentSpec } from './component-spec.ts';

export type ComponentFramework = 'react' | 'svelte' | 'html';

export type GeneratedComponentFile = {
  filename: string;
  content: string;
  framework: ComponentFramework;
  componentId: string;
};

function toPascalCase(slug: string): string {
  return slug
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function axisPropsTs(spec: ComponentSpec): string {
  return spec.axes
    .map((axis) => {
      const union = axis.values.map((value) => `'${value}'`).join(' | ');
      return `  ${axis.name}?: ${union};`;
    })
    .join('\n');
}

function axisDefaultsDestructure(spec: ComponentSpec): string {
  return spec.axes.map((axis) => `${axis.name} = '${axis.default}'`).join(', ');
}

function dataAxisAttrsReact(spec: ComponentSpec): string {
  return spec.axes.map((axis) => `data-${axis.name}={${axis.name}}`).join(' ');
}

function dataAxisAttrsSvelte(spec: ComponentSpec): string {
  return spec.axes.map((axis) => `data-${axis.name}={${axis.name}}`).join(' ');
}

function renderReactComponent(spec: ComponentSpec): string {
  const name = toPascalCase(spec.id);
  const axisTypes = axisPropsTs(spec);
  const axisDefaults = axisDefaultsDestructure(spec);
  const axisAttrs = dataAxisAttrsReact(spec);
  const roleAttr = spec.a11y.role ? ` role="${spec.a11y.role}"` : '';

  if (spec.id === 'button') {
    return `import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ${name}Props extends ButtonHTMLAttributes<HTMLButtonElement> {
${axisTypes}
  loading?: boolean;
  children?: ReactNode;
}

export function ${name}({
  ${axisDefaults},
  loading = false,
  disabled = false,
  className = '',
  children,
  ...rest
}: ${name}Props) {
  return (
    <button
      type="button"
      data-dk="button"
      ${axisAttrs}
      data-disabled={disabled ? 'true' : undefined}
      data-loading={loading ? 'true' : undefined}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={\`dk-button \${className}\`.trim()}
      {...rest}
    >
      <span data-dk-slot="label">{children}</span>
    </button>
  );
}
`;
  }

  if (spec.id === 'text-field') {
    return `import type { InputHTMLAttributes } from 'react';

export interface ${name}Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
${axisTypes}
  label: string;
  helperText?: string;
  errorText?: string;
}

export function ${name}({
  ${axisDefaults},
  id,
  label,
  helperText,
  errorText,
  disabled = false,
  className = '',
  ...rest
}: ${name}Props) {
  const invalid = Boolean(errorText);
  return (
    <div
      data-dk="text-field"
      ${axisAttrs}
      data-disabled={disabled ? 'true' : undefined}
      data-invalid={invalid ? 'true' : undefined}
      className={\`dk-text-field \${className}\`.trim()}
    >
      <label data-dk-slot="label" htmlFor={id}>{label}</label>
      <input
        id={id}
        data-dk-slot="control"
        disabled={disabled}
        aria-invalid={invalid || undefined}
        {...rest}
      />
      {errorText ? (
        <p data-dk-slot="helper" role="alert">{errorText}</p>
      ) : helperText ? (
        <p data-dk-slot="helper">{helperText}</p>
      ) : null}
    </div>
  );
}
`;
  }

  if (spec.id === 'badge' || spec.id === 'alert' || spec.id === 'card') {
    const tag = spec.id === 'badge' ? 'span' : spec.id === 'card' ? 'article' : 'div';
    return `import type { HTMLAttributes, ReactNode } from 'react';

export interface ${name}Props extends HTMLAttributes<HTMLElement> {
${axisTypes}
  title?: string;
  children?: ReactNode;
}

export function ${name}({
  ${axisDefaults},
  title,
  className = '',
  children,
  ...rest
}: ${name}Props) {
  return (
    <${tag}
      data-dk="${spec.id}"
      ${axisAttrs}${roleAttr}
      className={\`dk-${spec.id} \${className}\`.trim()}
      {...rest}
    >
      {title ? <strong data-dk-slot="title">{title}</strong> : null}
      <span data-dk-slot="body">{children}</span>
    </${tag}>
  );
}
`;
  }

  if (spec.id === 'switch') {
    return `import type { ButtonHTMLAttributes } from 'react';

export interface ${name}Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
${axisTypes}
  checked?: boolean;
  label?: string;
  onCheckedChange?: (checked: boolean) => void;
}

export function ${name}({
  ${axisDefaults},
  checked = false,
  disabled = false,
  label,
  onCheckedChange,
  className = '',
  ...rest
}: ${name}Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-dk="switch"
      ${axisAttrs}
      data-checked={checked ? 'true' : undefined}
      data-disabled={disabled ? 'true' : undefined}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={\`dk-switch \${className}\`.trim()}
      {...rest}
    >
      <span data-dk-slot="track"><span data-dk-slot="thumb" /></span>
      {label ? <span data-dk-slot="label">{label}</span> : null}
    </button>
  );
}
`;
  }

  return `import type { HTMLAttributes, ReactNode } from 'react';

export interface ${name}Props extends HTMLAttributes<HTMLDivElement> {
${axisTypes}
  disabled?: boolean;
  children?: ReactNode;
}

/**
 * ${name} — generated from DesignKit ComponentSpec ("${spec.id}").
 * Style slots: ${spec.slots.map((slot) => slot.name).join(', ')}
 * Intended ARIA role: ${spec.a11y.role}${spec.a11y.keyboardModel ? ` | Keyboard: ${spec.a11y.keyboardModel}` : ''}
 */
export function ${name}({
  ${axisDefaults ? `${axisDefaults},\n  ` : ''}disabled = false,
  className = '',
  children,
  ...rest
}: ${name}Props) {
  return (
    <div
      data-dk="${spec.id}"
      ${axisAttrs}
      data-disabled={disabled ? 'true' : undefined}${roleAttr}
      className={\`dk-${spec.id} \${className}\`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}
`;
}

function renderSvelteComponent(spec: ComponentSpec): string {
  const axisTypes = axisPropsTs(spec);
  const axisDefaults = axisDefaultsDestructure(spec);
  const axisAttrs = dataAxisAttrsSvelte(spec);
  const roleAttr = spec.a11y.role ? ` role="${spec.a11y.role}"` : '';

  if (spec.id === 'button') {
    return `<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    ${axisDefaults},
    disabled = false,
    loading = false,
    onclick,
    children
  }: {
${axisTypes}
    disabled?: boolean;
    loading?: boolean;
    onclick?: (event: MouseEvent) => void;
    children?: Snippet;
  } = $props();
</script>

<button
  type="button"
  data-dk="button"
  ${axisAttrs}
  data-disabled={disabled ? 'true' : undefined}
  data-loading={loading ? 'true' : undefined}
  disabled={disabled || loading}
  aria-busy={loading || undefined}
  class="dk-button"
  {onclick}
>
  <span data-dk-slot="label">{@render children?.()}</span>
</button>
`;
  }

  return `<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    ${axisDefaults ? `${axisDefaults},\n    ` : ''}disabled = false,
    children
  }: {
${axisTypes}
    disabled?: boolean;
    children?: Snippet;
  } = $props();
</script>

<!-- DesignKit ${spec.id} | Slots: ${spec.slots.map((slot) => slot.name).join(', ')} -->
<div
  data-dk="${spec.id}"
  ${axisAttrs}
  data-disabled={disabled ? 'true' : undefined}${roleAttr}
  class="dk-${spec.id}"
>
  {@render children?.()}
</div>
`;
}

function renderHtmlSnippet(spec: ComponentSpec): string {
  const defaults = spec.axes.map((axis) => `data-${axis.name}="${axis.default}"`).join(' ');
  const roleAttr = spec.a11y.role ? ` role="${spec.a11y.role}"` : '';
  const slotsMarkup = spec.slots
    .filter((slot) => slot.name !== 'root')
    .map((slot) => `  <span data-dk-slot="${slot.name}">${slot.name}</span>`)
    .join('\n');

  if (spec.id === 'button') {
    return `<!-- DesignKit Button (zero-JS HTML + dk-components.css) -->
<button type="button" data-dk="button" ${defaults} class="dk-button">
  <span data-dk-slot="label">Action</span>
</button>
`;
  }

  return `<!-- DesignKit ${toPascalCase(spec.id)} (zero-JS HTML + dk-components.css) -->
<div data-dk="${spec.id}" ${defaults}${roleAttr} class="dk-${spec.id}">
${slotsMarkup || '  <span data-dk-slot="content">Content</span>'}
</div>
`;
}

/** Generates owned source files for one or more DesignKit component specs in React, Svelte 5, or HTML. */
export function generateComponentSource(
  spec: ComponentSpec,
  framework: ComponentFramework
): GeneratedComponentFile {
  const pascal = toPascalCase(spec.id);
  if (framework === 'react') {
    return {
      filename: `${pascal}.tsx`,
      content: renderReactComponent(spec),
      framework,
      componentId: spec.id
    };
  }
  if (framework === 'svelte') {
    return {
      filename: `${pascal}.svelte`,
      content: renderSvelteComponent(spec),
      framework,
      componentId: spec.id
    };
  }
  return {
    filename: `${spec.id}.html`,
    content: renderHtmlSnippet(spec),
    framework,
    componentId: spec.id
  };
}

/** Combines theme tokens, base reset, and compiled component slot CSS into a standalone zero-JS stylesheet (`@dkcli/css`). */
export function emitStandaloneCssBundle(themeCss: string, componentsCss: string): string {
  const baseRules = `/* DesignKit Standalone CSS Bundle (@dkcli/css) */
[data-dk] {
  box-sizing: border-box;
  font-family: var(--type-font-body, system-ui, -apple-system, sans-serif);
}

[data-dk="button"] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs, 0.5rem);
  min-height: var(--control-height, 2.75rem);
  padding: 0 var(--space-sm, 0.9rem);
  border-radius: var(--radius-md, 0.75rem);
  border: 1px solid var(--dk-root-border, transparent);
  background: var(--dk-root-background, var(--color-primary));
  color: var(--dk-root-color, var(--color-on-primary));
  font-weight: 600;
  cursor: pointer;
  transition: background var(--motion-fast, 120ms) var(--motion-easing, ease);
}

[data-dk="button"]:focus-visible,
[data-dk] :focus-visible {
  outline: 2px solid var(--color-focus-ring, var(--color-primary));
  outline-offset: 2px;
}

[data-dk="badge"] {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.65rem;
  border-radius: var(--radius-pill, 999px);
  background: var(--dk-root-background, var(--color-primary-tint));
  color: var(--dk-root-color, var(--color-on-primary-tint));
  font-size: var(--type-sm, 0.875rem);
  font-weight: 600;
}

[data-dk="card"] {
  display: grid;
  gap: var(--space-sm, 0.75rem);
  padding: var(--space-md, 1.25rem);
  border-radius: var(--radius-lg, 1rem);
  background: var(--dk-root-background, var(--color-surface-container));
  color: var(--dk-root-color, var(--color-on-surface));
  border: 1px solid var(--dk-root-border, var(--color-outline));
}

[data-dk="alert"] {
  display: grid;
  gap: 0.25rem;
  padding: var(--space-sm, 0.85rem) var(--space-md, 1rem);
  border-radius: var(--radius-md, 0.75rem);
  background: var(--dk-root-background, var(--color-primary-tint));
  color: var(--dk-root-color, var(--color-on-primary-tint));
  border: 1px solid var(--dk-root-border, var(--color-outline));
}

[data-dk="text-field"] {
  display: grid;
  gap: 0.4rem;
}

[data-dk="text-field"] [data-dk-slot="control"] {
  min-height: var(--control-height, 2.75rem);
  padding: 0 0.85rem;
  border-radius: var(--radius-md, 0.75rem);
  border: 1px solid var(--color-outline);
  background: var(--color-surface-lowest, var(--color-surface));
  color: var(--color-on-surface);
  font: inherit;
}`;

  return [themeCss.trim(), '', baseRules, '', componentsCss.trim()].filter(Boolean).join('\n');
}
