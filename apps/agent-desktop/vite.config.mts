/// <reference types="vitest" />
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

const alias = {
  '@': path.resolve(__dirname, 'src/renderer'),
  '@shared': path.resolve(__dirname, 'src/shared'),
};

/** Production ships a strict CSP; Vite's dev server injects inline scripts, so dev drops the meta tag. */
const devWithoutCsp = (): Plugin => ({
  name: 'agent-studio:dev-without-csp',
  apply: 'serve',
  transformIndexHtml(html) {
    return html.replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, '');
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), devWithoutCsp()],
  root: path.resolve(__dirname, 'src/renderer'),
  base: './',
  build: {
    outDir: path.resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
  },
  server: {
    port: 5175,
  },
  resolve: { alias },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: [path.resolve(__dirname, 'src/renderer/test/setup.ts')],
    // Globs are relative to `root` (src/renderer); shared and main code is tested from its own folder.
    include: ['**/*.test.{ts,tsx}', '../shared/**/*.test.ts', '../main/**/*.test.ts'],
    css: false,
    pool: 'threads',
  },
});
