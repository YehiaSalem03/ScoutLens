/**
 * Production build. Design position: Node cannot import the workspace package
 * `@scoutlens/shared` (TypeScript source, extensionless imports) and Nest needs decorator
 * metadata that plain type-stripping does not emit, so SWC compiles the API and bundles the
 * shared package into dist/; every other dependency stays external and loads from node_modules.
 */
import { defineConfig } from 'vite';
import swc from 'unplugin-swc';

export default defineConfig({
  plugins: [swc.vite()],
  build: {
    ssr: true,
    target: 'node24',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: {
        main: 'src/main.ts',
        'gen-openapi': 'src/openapi/gen-openapi.ts',
        'ai-answers': 'src/scripts/ai-answers.ts',
      },
      output: { entryFileNames: '[name].js', format: 'esm' },
    },
  },
  ssr: { noExternal: ['@scoutlens/shared'] },
});
