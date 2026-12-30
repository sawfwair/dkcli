import { defineConfig } from 'tsup';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/create-theme.ts',
    'src/emit-css.ts',
    'src/emit-json.ts',
    'src/emit-dtcg.ts',
    'src/emit-tailwind.ts',
    'src/diff-themes.ts',
    'src/emit-specimen.ts',
    'src/emit-ts.ts',
    'src/emit-figma.ts'
  ],
  platform: 'neutral',
  target: 'es2022',
  format: ['esm'],
  clean: true,
  dts: {
    entry: {
      index: '.types/index.d.ts',
      'create-theme': '.types/create-theme.d.ts',
      'emit-css': '.types/emit-css.d.ts',
      'emit-json': '.types/emit-json.d.ts',
      'emit-dtcg': '.types/emit-dtcg.d.ts',
      'emit-tailwind': '.types/emit-tailwind.d.ts',
      'diff-themes': '.types/diff-themes.d.ts',
      'emit-specimen': '.types/emit-specimen.d.ts',
      'emit-ts': '.types/emit-ts.d.ts',
      'emit-figma': '.types/emit-figma.d.ts'
    }
  },
  sourcemap: false,
  splitting: false,
  shims: false,
  outDir: 'dist'
});
