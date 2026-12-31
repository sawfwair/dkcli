import { HARMONIES, SPRING_PRESETS } from '@dkcli/core';

import { COMPOSE_VARIANTS, LAYOUT_SCENARIOS } from './layout-audit.ts';
import { OPTICAL_TYPES, safePad } from './shared.ts';

export const CLI_COMMANDS = [
  'init',
  'add',
  'import',
  'figma',
  'build',
  'watch',
  'check',
  'diff',
  'preview',
  'mcp',
  'cms',
  'components',
  'project',
  'perfect',
  'palette',
  'distinct',
  'contrast',
  'glass',
  'layout',
  'compose',
  'scale',
  'optical',
  'ease',
  'jerk',
  'typeset',
  'text',
  'linebreak',
  'audit',
  'target',
  'saliency',
  'future'
] as const;

export const COMMAND_SUMMARIES: Record<(typeof CLI_COMMANDS)[number], string> = {
  init: 'Scaffold a portable DesignKit theme project (dk.project.json) and optional --ai agent setup',
  add: 'Copy owned React, Svelte 5, or zero-JS HTML+CSS components into your project',
  import: 'Ingest existing CSS, cluster near-duplicate colors, auto-fix APCA/dark mode, emit dk.project.json',
  figma: 'Pull, diff, and push Figma Variables with perceptual ΔE & APCA regression checks',
  build: 'Emit CSS, standalone CSS bundle, Tailwind v4, W3C DTCG, TypeScript, Figma, HTML, or JSON tokens',
  watch: 'Watch a theme project (and optional CSS) and rebuild/check on every save',
  check: 'Verify a theme project, CSS audit, or rendered Chrome check (--rendered --url)',
  diff: 'Compare two theme projects or contracts with OKLCH ΔE and APCA regressions',
  preview: 'Generate a self-contained interactive HTML design system specimen',
  mcp: 'Run the Model Context Protocol (MCP) JSON-RPC server over stdio',
  cms: 'Sign in and manage CMS sites, pages, builds, and email exports',
  components: 'Verify mathematical component proofs and compare themes',
  project: 'Verify, qualify, and patch portable theme projects',
  perfect: 'Compile palette, scale, contrast, motion, and layout proofs',
  palette: 'Generate an OKLCH color palette from a hex color',
  distinct: 'Measure color differences and simulate color vision deficiency',
  contrast: 'Check text contrast with APCA',
  glass: 'Generate layered glass material CSS',
  layout: 'Solve stack layout constraints',
  compose: 'Score composition heuristics for rectangles',
  scale: 'Generate spacing and sizing scales',
  optical: 'Return optical correction values',
  ease: 'Convert spring physics into CSS linear() easing',
  jerk: 'Generate minimum-jerk timing curves',
  typeset: 'Estimate text widths, hyphenate, and balance lines',
  text: 'Recommend text spacing and line length',
  linebreak: 'Compare balanced and greedy line breaking',
  audit: 'Score CSS against DesignKit heuristics',
  target: 'Estimate targeting, choice, and steering time',
  saliency: 'Estimate visual importance in a JSON design document',
  future: 'Group content and generate layout CSS'
};

const COMMAND_GROUPS: Array<{ title: string; commands: ReadonlyArray<(typeof CLI_COMMANDS)[number]> }> = [
  { title: 'Project workflow', commands: ['init', 'add', 'import', 'build', 'watch', 'check', 'diff', 'preview', 'project', 'components'] },
  {
    title: 'Foundations & motion',
    commands: ['palette', 'distinct', 'contrast', 'scale', 'text', 'typeset', 'linebreak', 'ease', 'jerk', 'optical', 'glass']
  },
  { title: 'Proof & layout analysis', commands: ['perfect', 'audit', 'layout', 'compose', 'target', 'saliency', 'future'] },
  { title: 'Integrations', commands: ['figma', 'mcp', 'cms'] }
];

function renderMainHelp(): string {
  const lines = ['Usage: dk <command> [options]', '', 'Commands:'];
  for (const group of COMMAND_GROUPS) {
    lines.push('', `  ${group.title}:`);
    for (const command of group.commands) {
      lines.push(`    ${safePad(command, 11)} ${COMMAND_SUMMARIES[command]}`);
    }
  }
  lines.push(
    '',
    'Global options:',
    '  --format=<text|json|css|tailwind|dtcg>  Output format (command support varies)',
    '  --json                                  Shorthand for --format=json',
    '  --tailwind                              Shorthand for --format=tailwind',
    '  --dtcg                                  Shorthand for --format=dtcg',
    '  -h, --help                              Show help',
    '',
    'Examples:',
    '  dk init --name "Northstar" --seed "#295dff"',
    '  dk build --format=tailwind --dark',
    '  dk check --css src/app.css --strict',
    '  dk mcp',
    '  dk components verify --all',
    '  dk perfect --seed "#295dff" --ratio perfect-fourth --motion snappy'
  );
  return lines.join('\n');
}

export const HELP: Record<string, string> = {
  main: renderMainHelp(),
  init: `Scaffold a portable DesignKit theme project JSON file.

Usage: dk init [options]

Options:
  --name=<name>           Theme name (default: "DesignKit Project")
  --id=<id>               Project ID slug (derived from name by default)
  --seed=<hex>            6-digit hex seed color (default: #295dff)
  --ratio=<name|number>   Scale ratio (default: perfect-fourth)
  --mode=<light|dark>     Color mode (default: light)
  --density=<mode>        comfortable or compact (default: comfortable)
  --motion=<preset>       snappy, calm, expressive, or reduced (default: snappy)
  --output=<file>         Output file path (default: dk.project.json)
  --ai                    Also scaffold .mcp.json, .agents/skills/designkit/SKILL.md, and .cursor/rules/designkit.mdc
  --force                 Overwrite an existing project file
  --json                  Print the created project JSON to stdout`,
  add: `Copy owned React, Svelte 5, or zero-JS HTML+CSS components into your repo.

Usage: dk add <component...> [options]

Options:
  --framework=<react|svelte|html> Target framework (default: react)
  --out=<dir>                     Output directory (default: src/components/dk)
  --css-out=<file>                Output path for compiled standalone CSS bundle
  --input=<project.json>          Project file (auto-discovers dk.project.json)
  --all                           Add all 38 shipped components
  --dry-run                       Inspect generated files without writing to disk
  --json                          Output JSON manifest`,
  import: `Ingest an existing CSS stylesheet, cluster near-duplicate colors, auto-repair APCA contrast & dark-mode hazards, and emit a DesignKit project.

Usage: dk import <styles.css> [options]

Options:
  --name=<name>                   Project name (default: "Imported DesignKit")
  --output=<file>                 Write generated dk.project.json
  --fix-out=<file>                Write auto-repaired CSS stylesheet
  --cluster-threshold=<number>    ΔE2000 color clustering threshold (default: 3.5)
  --format=<text|json|diff>       Output format (default: text)`,
  figma: `Pull, diff, and push Figma Variables with perceptual ΔE and APCA regression checks.

Usage: dk figma <pull|push> [options]

Options:
  --file=<vars.json>              Local Figma Variables JSON file (for pull)
  --file-key=<key>                Figma file key for REST API pull/push (uses FIGMA_TOKEN)
  --input=<project.json>          Project file (auto-discovers dk.project.json)
  --output=<file>                 Write updated project (pull) or REST push payload (push)
  --format=<text|json|markdown>   Output format`,
  build: `Compile a theme project and emit CSS, Tailwind v4 @theme, W3C DTCG JSON, TypeScript as const, Figma Variables JSON, HTML specimen, or DesignKit JSON.

Usage: dk build [options]

Options:
  --input=<project.json>          Project file (auto-discovers dk.project.json / .dkproject.json)
  --format=<css|tailwind|dtcg|ts|figma|json|html> Output format (default: css)
  --color-format=<hex|oklch>      Color syntax for CSS/Tailwind output
  --dark                          Also emit a paired dark theme
  --dark-mode=<attribute|media|light-dark> Dark CSS strategy (default: light-dark)
  --oklch-fallback                Emit @supports (color: oklch(0 0 0)) block for hex CSS
  --components                    Append framework-agnostic static CSS for shipped components (with css/tailwind)
  --name=<slug[,slug]>            Filter components when using --components
  --export-name=<ident>           Custom export identifier for --format=ts
  --watch                         Stay running and rebuild whenever the project file changes
  --output=<file>                 Write generated tokens to a file`,
  watch: `Watch a DesignKit theme project (and optional CSS stylesheet) and rebuild/check on every save.

Usage: dk watch [options]

Options:
  --input=<project.json>          Project file (auto-discovers dk.project.json / .dkproject.json)
  --format=<css|tailwind|dtcg|ts|figma|json|html> Output format (default: css)
  --output=<file>                 Write generated tokens to a file on every save
  --css=<file>                    Optional CSS stylesheet to audit on every save
  --dark                          Include paired dark theme
  --components                    Include static component CSS rules
  --once                          Run a single build/check pass and exit`,
  check: `Verify a theme project and optionally audit a CSS stylesheet in one command.

Usage: dk check [options]

Options:
  --input=<project.json>        Project file (auto-discovers dk.project.json / .dkproject.json)
  --css=<file>                  Optional CSS stylesheet to audit alongside project verification
  --format=<text|json|github>   Output format (default: text; github emits GitHub Actions annotations)
  --strict                      Exit 1 after emitting the report if any check fails
  --json                        Shorthand for --format=json`,
  diff: `Compare two theme projects or compiled theme contracts for token diffs, OKLCH ΔE, and APCA contrast regressions.

Usage: dk diff <before.json> <after.json> [options]

Options:
  --before=<file>                         Baseline project or theme JSON
  --after=<file>                          Updated project or theme JSON
  --format=<text|markdown|json|github>    Output format (default: text)
  --strict                                Exit 1 if any semantic APCA contrast regressions are detected`,
  preview: `Generate a self-contained interactive HTML design system specimen (Light/Dark toggle, CVD filters, spring playground, copyable tokens).

Usage: dk preview [options]

Options:
  --input=<project.json>  Project file (auto-discovers dk.project.json / .dkproject.json)
  --output=<file.html>    Write the HTML specimen to a file (prints HTML to stdout if omitted)
  --title=<title>         Custom document title`,
  mcp: `Run the DesignKit Model Context Protocol (MCP) JSON-RPC 2.0 server over stdio.

Usage: dk mcp

Tools exposed:
  dk_palette, dk_contrast, dk_fix_contrast, dk_scale, dk_audit, dk_theme, dk_component_css, dk_diff_themes, dk_specimen, dk_ease, dk_typeset, dk_perfect, dk_project_verify
Resources exposed:
  dk://ratios, dk://spring-presets, dk://harmonies
Prompts exposed:
  design-system-from-brand, audit-and-repair-css`,
  cms: `Manage CMS sites, pages, builds, and email exports.

Usage: dk cms login [options]
       dk cms sites <list|create|update> [options]
  dk cms pages <list|create|update|build|publish|submit|export-email> [options]

Sign in:
  dk cms login [--base-url=<url>] [--scope="openid profile email dkcms:read dkcms:write"]
  dk cms login --legacy-auth [--callback-port=<port>]

Sites:
  dk cms sites list [--json]
  dk cms sites create --slug=<slug> --name=<name> --query="..." [--base-color=<hex>] [--ratio=<name>] [--motion=<preset>] [--mode=<light|dark>]
  dk cms sites update <site-id|slug> [--slug=<slug>] [--name=<name>] [--query="..."]

Pages:
  dk cms pages list <site-id|slug> [--json]
  dk cms pages create <site-id|slug> --slug=<slug> --file=<campaign.json> [--title=<title>] [--summary="..."]
  dk cms pages update <site-id|slug> <page-id|slug> --slug=<slug> --file=<campaign.json> [--title=<title>] [--summary="..."]
  dk cms pages build <site-id|slug> <page-id|slug> [--iterations=<n>] [--embedding-mode=<heuristic|auto|ml>] [--embedding-model=<model>] [--refinement-mode=<heuristic|auto|runtime>]
  dk cms pages publish <site-id|slug> <page-id|slug> --build=<build-id>
  dk cms pages submit <site-id|slug> --slug=<slug> --file=<campaign.json> [--title=<title>] [--summary="..."] [--publish] [--iterations=<n>] [--embedding-mode=<heuristic|auto|ml>] [--embedding-model=<model>] [--refinement-mode=<heuristic|auto|runtime>]
  dk cms pages export-email --build=<build-id> --format=<html|text|json>
  dk cms pages export-email <site-id|slug> <page-id|slug> --format=<html|text|json>

Notes:
  For page creation or updates, set --file to an EmailCampaignContent JSON file.
  Email export reads the --build value or the page's published build.
  Sign-in uses the OAuth or OpenID Connect device flow when discovery metadata is available. Otherwise, sign-in uses browser authorization.`,
  components: `Verify mathematical component proofs. Rendered evidence is not collected.

Usage: dk components verify [options]
       dk components matrix [options]

Options:
  --all                      Verify every shipped component (default if --name is omitted)
  --name=<slug[,slug]>       Verify one or more component slugs or names
  --theme=<id[,id]|all>      Theme preset IDs: cobalt, sage, ember, linen (default: all)
  --strict                   Exit 1 after emitting the report if a declared proof fails or is unsupported

Formats:
  text (default), json

Examples:
  dk components verify --all
  dk components verify --name=table --theme=ember --json
  dk components matrix --theme=cobalt`,
  project: `Verify mathematical fixtures, collect runtime measurements, or apply a token patch.

Usage: dk project verify --input=<project.json> [--format=json] [--strict]
       dk project qualify --input=<project.json> --runtime-url=<url> [options]
       dk project patch --input=<project.json> --patch=<patch.json> --output=<project.json>

Options:
  --input=<file>                    Portable version 1 theme project
  --runtime-url=<url>               Explicit HTTP or HTTPS qualification runtime
  --runtime-token=<token>           Bearer token for an authenticated runtime
  --artifact-fingerprint=<sha256>   Require this prepared package fingerprint
  --browser=<engine>               Request chromium, firefox, or webkit
  --color-scheme=<scheme>           Request light or dark browser color scheme
  --zoom=<factor>                  Request CSS zoom 1 (100%) or 2 (200%)
  --cases=<component:caseId,...>     Select 1 to 12 named scenes
  --font-fixture=release-sans-v1     Load the same-origin ABeeZee fixture
  --patch=<file>                    Identity-bound token override patch
  --output=<file>                   Save the revised project after a valid patch
  --strict                          Exit 1 after emitting failed or incomplete proof reports

Formats:
  verify and qualify: text (default), json
  patch: JSON on stdout and in the output file

Scope:
  verify checks all 38 shipped components using declared and recorded widths.
  Mathematical fixtures estimate layout and APCA; they do not certify accessibility.
  qualify validates runtime receipt identity and provenance fields. Runtime claims
  are not signed attestations. No runtime URL is inferred from the environment.`,
  perfect: `Compile palette, scale, contrast, motion, and layout proofs.

Usage: dk perfect [options]

Options:
  --seed=<hex>               Seed color (default: #295dff)
  --ratio=<name>             Ratio name from dk scale (default: perfect-fourth)
  --motion=<preset>          Spring preset: ${Object.keys(SPRING_PRESETS).join(', ')}
  --mode=<light|dark>        Surface mode (default: light)
  --engine=<basic|advanced|auto>
  --strict                   Exit 1 after emitting the artifact if a mathematical proof fails

Formats:
  css (default), text, json`,
  palette: `Generate and optimize OKLCH color palettes.

Usage: dk palette <hex> [options]

Options:
  --mode=<light|dark|both>   Theme mode (default: both)
  --prefix=<string>          CSS variable prefix (default: color)
  --harmony=<type>           Harmony: ${Object.keys(HARMONIES).join(', ')}
  --engine=<basic|advanced|auto>
  --goal=<ui|viz>
  --space=<oklch|cam16-ucs|jzazbz>
  --gamut=<srgb|p3|hdr>
  --cvd-model=<simple|machado>
  --optimize                 Force optimization mode

Formats:
  css (default), json, tailwind`,
  distinct: `Measure color differences and simulate color vision deficiency.

Usage: dk distinct [seed-hex] [options]

Options:
  --harmony=<type>           Harmony used when seed is provided (default: split-complementary)
  --colors=<list|file>       Comma-separated color list or JSON file path
  --threshold=<n>            Minimum acceptable ΔE00 (default: 12)
  --space=<oklch|cam16-ucs|jzazbz>
  --gamut=<srgb|p3|hdr>
  --cvd-model=<simple|machado>
  --severity=<0-1>
  --vision=<none|protan|deutan|tritan>
  --stdin                    Read a JSON color list from stdin

Formats:
  text (default), json`,
  contrast: `Check text contrast with APCA.

Usage: dk contrast <fg-hex> <bg-hex> [options]

Options:
  --size=<px>                Font size in pixels (default: 16)
  --weight=<n>               Font weight (default: 400)

Formats:
  css (default), text, json`,
  glass: `Generate CSS for layered glass effects.

Usage: dk glass [options]

Options:
  --blur=<px>                Backdrop blur radius (default: 12)
  --opacity=<0-1>            Background opacity (default: 0.08)
  --tint=<hex>               Fill color (default: mode-dependent)
  --mode=<light|dark>        Glass mode (default: light)
  --layers=<1-3>             Glass layers for depth (default: 1)
  --border-opacity=<0-1>     Border opacity (default: 0.15)
  --saturation=<percent>     Backdrop saturation (default: 120)
  --noise=<0-1>              Noise intensity (default: 0)
  --radius=<px>              Border radius (default: 16)
  --selector=<string>        CSS selector (default: .glass)

Formats:
  css (default), json`,
  layout: `Solve stack layout constraints.

Usage: dk layout [options]

Options:
  --scenario=<name>          Scenario: ${Object.keys(LAYOUT_SCENARIOS).join(', ')}
  --items=<file>             JSON file containing layout items
  --input=<file>             JSON design document for advanced layout
  --engine=<basic|advanced|auto>
  --importance=<heuristic|ml|auto>
  --runtime-url=<url>        Runtime URL for remote ml or auto importance analysis
  --stdin                    Read layout items as JSON from stdin
  --container=<px>           Container width (default: 860)
  --gap=<px>                 Gap between items (default: 24)
  --padding=<px>             Rail padding (default: 28)
  --align=<start|center|end> Alignment (default: start)

Formats:
  text (default), json`,
  compose: `Score composition heuristics.

Usage: dk compose [options]

Options:
  --variant=<name>           Variant: ${Object.keys(COMPOSE_VARIANTS).join(', ')}
  --rects=<file>             JSON file containing rectangles
  --input=<file>             JSON design document for advanced composition
  --importance=<heuristic|ml|auto>
  --runtime-url=<url>        Runtime URL for remote ml or auto importance analysis
  --stdin                    Read rectangles as JSON from stdin
  --frame=<width>x<height>   Frame size (default: 360x320)

Formats:
  text (default), json`,
  scale: `Generate spacing and sizing scales.

Usage: dk scale [options]

Options:
  --base=<px>                Base size in pixels (default: 16)
  --ratio=<name|number>      Ratio name or custom number (default: golden)
  --steps=<n>                Steps above base (default: 6)
  --down=<n>                 Steps below base (default: 2)
  --unit=<px|rem>            Output unit (default: rem)
  --prefix=<string>          CSS variable prefix (default: space)
  --naming=<natural|signed>  Step naming (default: natural)
  --fluid                    Generate a fluid clamp() scale
  --base-min=<px>            Fluid minimum base size
  --base-max=<px>            Fluid maximum base size
  --vw-min=<px>              Minimum viewport width, at least 0 (default: 320)
  --vw-max=<px>              Maximum viewport width, greater than --vw-min (default: 1440)

Formats:
  css (default), json, tailwind`,
  optical: `Get optical correction presets.

Usage: dk optical <type> [options]

Types:
  ${OPTICAL_TYPES.join(', ')}

Options:
  --size=<px>                Element or font size in pixels (default: 48)

Formats:
  css (default), text, json`,
  ease: `Convert spring physics into CSS easing.

Usage: dk ease [options]

Options:
  --preset=<name>            Preset: ${Object.keys(SPRING_PRESETS).join(', ')}
  --mass=<n>                 Spring mass (default: 1)
  --stiffness=<n>            Spring stiffness (default: 180)
  --damping=<n>              Spring damping (default: 12)
  --samples=<n>              Sample count (default: 50)

Formats:
  css (default), text, json`,
  jerk: `Generate a minimum-jerk motion curve.

Usage: dk jerk [options]

Options:
  --duration=<s>             Motion duration (default: 0.6)
  --samples=<n>              Sample count (default: 32)

Formats:
  css (default), text, json`,
  typeset: `Estimate text widths, hyphenate, and balance lines.

Usage: dk typeset [options]

Options:
  --engine=<basic|advanced|auto>
  --font=<px>                Font size in pixels (default: 18)
  --width-px=<px>            Container width in pixels (default: 620)
  --text=<string>            Input text
  --language=<code>          Language code (default: en)
  --white-space=<normal|pre-wrap>
  --hyphenate                Enable hyphenation
  --opsz=<auto|off>          Optical sizing mode (default: auto)

Formats:
  css (default), text, json`,
  text: `Recommend text spacing and line length.

Usage: dk text [options]

Options:
  --engine=<basic|advanced|auto>
  --font=<px>                Font size in pixels (default: 18)
  --measure=<px>             Container width in pixels (default: 620)
  --width-px=<px>            Alias for --measure
  --text=<string>            Input text
  --language=<code>          Language code (default: en)
  --white-space=<normal|pre-wrap>
  --hyphenate                Enable hyphenation
  --opsz=<auto|off>          Optical sizing mode (default: auto)
  --contrast=<Lc>            Contrast in APCA Lc (default: 72)
  --profile=<default|low-vision>

Formats:
  css (default), text, json`,
  linebreak: `Compare balanced and greedy line breaks.

Usage: dk linebreak [text] [options]

Options:
  --text=<string>            Input text
  --file=<path>              Read text from a file
  --stdin                    Read text from stdin
  --engine=<basic|advanced|auto>
  --width-px=<px>            Width-aware balancing target
  --flow=<lead>x<lines>x<body>
  --font=<px>                Font size in pixels (default: 18)
  --language=<code>          Language code (default: en)
  --white-space=<normal|pre-wrap>
  --hyphenate                Enable hyphenation
  --opsz=<auto|off>          Optical sizing mode (default: auto)
  --chars=<n>                Maximum characters per line (default: 22)
  --lines=<n>                Target line count (default: 3)

Formats:
  text (default), json`,
  audit: `Score source CSS against DesignKit heuristics. Rendered evidence is not collected.

Usage: dk audit (--css=<file> | --stdin) [options]

Options:
  --mode=<source>            Source CSS audit mode (default: source)
  --strict                   Exit 1 after emitting the report for failed checks or unresolved contrast

Formats:
  css (default), text, json`,
  target: `Estimate targeting, choice, and steering time.

Usage: dk target [options]

Options:
  --distance=<px>            Pointer travel distance (default: 320)
  --width=<px>               Target width (default: 44)
  --choices=<n>              Number of choices (default: 9)
  --modality=<mouse|touch>
  --path-length=<px>         Steering path length (default: 180)
  --path-width=<px>          Steering path width (default: 28)

Formats:
  text (default), json`,
  saliency: `Estimate visual importance in a design document.

Usage: dk saliency (--input=<file> | --stdin) [options]

Options:
  --importance=<heuristic|ml|auto>
  --runtime-url=<url>        Runtime URL for remote ml or auto importance analysis

Formats:
  text (default), json`,
  future: `Group content and generate layout CSS.

Usage: dk future --items=<file> [--query="..."] [options]
       cat items.json | dk future --stdin --query="..."

Options:
  --items=<file>             JSON array of {id, role, label, text} items
  --query=<string>           Semantic query describing the layout goal
  --audit                    Run dk audit on the generated layout CSS
  --refine                   Repeat refinement until topology stabilizes
  --iterations=<n>           Maximum refinement passes (default: 3)
  --runtime-url=<url>        Server URL for language model refinement
  --stdin                    Read items JSON from stdin

Formats:
  css (default), json, text

Refinement modes:
  --refine                   Adjust roles locally from anchor scores
  --refine --runtime-url=<url>  Use the server language model to refine content`
};


export function renderHelp(command: string | undefined, executableName: string): string {
  const template = HELP[command ?? ''] ?? HELP.main;
  return template.replace(/\bdk\b/g, executableName);
}
