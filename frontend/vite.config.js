import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  envPrefix: 'VITE_',
  build: {
    outDir: 'www',
    emptyOutDir: true
  },
  server: {
    port: 5173,
    open: false
  }
});
