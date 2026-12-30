import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const devCsp: Plugin = {
  name: 'education-ops-dev-csp',
  apply: 'serve',
  transformIndexHtml(html) {
    return html
      .replace("connect-src 'none'", "connect-src 'self' ws://localhost:5188 http://localhost:5188")
      .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
  },
};

export default defineConfig({
  plugins: [react(), devCsp],
  root: path.resolve(__dirname, 'src/renderer'),
  base: './',
  build: {
    outDir: path.resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
  },
  server: {
    port: 5188,
    strictPort: true,
    watch: {
      // atomic editor/patch temp files inside the watched tree crash chokidar with EBUSY on Windows
      ignored: ['**/*.tmp', '**/.*.tmpdir/**', '**/.tmp*/**'],
    },
  },
});
