import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

function resolveLatestGitTag() {
  try {
    const out = execSync('git tag --list "v[0-9]*" --sort=-v:refname', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    const first = out.split(/\r?\n/).map((t) => t.trim()).filter(Boolean)[0] || '';
    const m = first.match(/^v?(\d+\.\d+\.\d+)$/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const appVersion =
  process.env.APP_VERSION ||
  resolveLatestGitTag() ||
  (pkg.version && pkg.version !== '1.0.0' ? pkg.version : '2.2.4');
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
