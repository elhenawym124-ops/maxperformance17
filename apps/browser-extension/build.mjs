import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function runBuilds() {
  console.log('🔨 [1/3] Building MaxP Side Panel UI...');
  await build({
    configFile: false,
    root: __dirname,
    plugins: [react()],
    publicDir: resolve(__dirname, 'public'),
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          sidepanel: resolve(__dirname, 'index.html'),
        },
        output: {
          entryFileNames: 'assets/[name].js',
          chunkFileNames: 'assets/[name].js',
          assetFileNames: 'assets/[name].[ext]',
        },
      },
    },
  });

  console.log('🔨 [2/3] Building MV3 Background Service Worker (background.js)...');
  await build({
    configFile: false,
    root: __dirname,
    publicDir: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(__dirname, 'src/background/index.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('🔨 [3/3] Building Self-Contained DOM Agent Content Script (content.js)...');
  await build({
    configFile: false,
    root: __dirname,
    publicDir: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(__dirname, 'src/content/domAgent.ts'),
        name: 'MaxPDomAgent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('✅ MaxP Multi-Browser Extension built cleanly into dist/');
}

runBuilds().catch((err) => {
  console.error('❌ Extension build failed:', err);
  process.exit(1);
});
