import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const appVersion = process.env.APP_VERSION || pkg.version || '1.0.0';
const appBuild = Number(process.env.APP_BUILD || 1);

export default defineConfig({
  root: '.',
  envPrefix: 'VITE_',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD__: JSON.stringify(appBuild),
  },
  build: {
    outDir: 'www',
    emptyOutDir: true
  },
  server: {
    port: 5173,
    open: false
  }
});
