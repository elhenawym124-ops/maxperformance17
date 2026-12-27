/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  root: path.resolve(__dirname, 'src/renderer'),
  base: './',
  build: { outDir: path.resolve(__dirname, 'dist/renderer'), emptyOutDir: true },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['**/*.test.{ts,tsx}', '../shared/**/*.test.ts', '../main/**/*.test.ts'],
    css: false,
    pool: 'threads',
  },
});
