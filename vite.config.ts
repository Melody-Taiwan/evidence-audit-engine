import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

// One config, three static pages. base './' keeps every asset URL relative so
// the build works under a GitHub Pages repository subpath.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        scoretrace: resolve(import.meta.dirname, 'apps/scoretrace/index.html'),
        texttrace: resolve(import.meta.dirname, 'apps/texttrace/index.html'),
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
