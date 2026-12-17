import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { offline } from './build/offline.ts';

// GitHub Pages project site lives under /<repo>/.
export default defineConfig({
  base: '/Game/',
  // Offline play: writes dist/sw.js, which caches the whole game after the first visit.
  plugins: [offline(resolve(import.meta.dirname, 'build/sw.js'))],
  input: {
    main: resolve(import.meta.dirname, 'index.html'),
    lab: resolve(import.meta.dirname, 'lab.html'),
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1500,
  },
  // The city chunk builder runs as a module worker (new Worker(..., { type: 'module' })).
  worker: { format: 'es' },
  server: { host: true },
  preview: { host: true },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
