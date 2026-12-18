import { defineConfig } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(projectRoot, 'src'),
  publicDir: resolve(projectRoot, 'public'),
  base: './',
  build: {
    outDir: resolve(projectRoot, 'www'),
    emptyOutDir: true,
    sourcemap: false
  }
});
