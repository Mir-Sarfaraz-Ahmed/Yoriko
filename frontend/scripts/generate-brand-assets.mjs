import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const COLORS = {
  black: '#0A0A0C',
  white: '#F5F5F7',
  crimson: '#D92B2B',
};

function buildSvg({ size, bg = null, blade = COLORS.black, markRatio = 0.6 }) {
  // The raw logo spans 50x50 units inside viewBox 0..100 (centered at 50,50)
  const scale = (markRatio / 0.5).toFixed(4);
  const bgRect = bg ? `<rect width="100" height="100" fill="${bg}" />` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  ${bgRect}
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)">
    <path d="M 25 25 L 53.5 53.5 L 53.5 68 L 46.5 75 L 46.5 56.4 L 28.4 38.3 Z" fill="${blade}" />
    <path d="M 75 25 L 71.6 38.3 L 56.4 53.5 L 51.45 48.55 Z" fill="${blade}" />
    <circle cx="50" cy="32.5" r="7.5" fill="${COLORS.crimson}" />
  </g>
</svg>`;
}

const OUTPUTS = [
  // Capacitor source assets (read automatically by @capacitor/assets)
  { file: 'assets/icon-only.png', size: 1024, bg: COLORS.white, blade: COLORS.black, markRatio: 0.60 },
  { file: 'assets/icon-foreground.png', size: 1024, bg: null, blade: COLORS.black, markRatio: 0.45 }, // fits inside 66% circle safe zone
  { file: 'assets/icon-background.png', size: 1024, bg: COLORS.white, blade: COLORS.white, markRatio: 0 },
  { file: 'assets/splash.png', size: 2732, bg: COLORS.white, blade: COLORS.black, markRatio: 0.16 },
  { file: 'assets/splash-dark.png', size: 2732, bg: COLORS.black, blade: COLORS.white, markRatio: 0.16 },

  // Web & PWA icons
  { file: 'public/apple-touch-icon.png', size: 180, bg: COLORS.white, blade: COLORS.black, markRatio: 0.62 },
  { file: 'public/icon-192.png', size: 192, bg: COLORS.white, blade: COLORS.black, markRatio: 0.62 },
  { file: 'public/icon-512.png', size: 512, bg: COLORS.white, blade: COLORS.black, markRatio: 0.62 },
  { file: 'public/icon-maskable-512.png', size: 512, bg: COLORS.white, blade: COLORS.black, markRatio: 0.45 },

  // Standalone transparent cutouts (docs, README, dark/light surfaces)
  { file: 'public/logo-transparent-dark.png', size: 512, bg: null, blade: COLORS.white, markRatio: 0.85 },
  { file: 'public/logo-transparent-light.png', size: 512, bg: null, blade: COLORS.black, markRatio: 0.85 },
];

for (const item of OUTPUTS) {
  await mkdir(path.dirname(item.file), { recursive: true });
  const svg =
    item.markRatio === 0
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${item.size}" height="${item.size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="${item.bg}" /></svg>`
      : buildSvg(item);

  await sharp(Buffer.from(svg)).resize(item.size, item.size).png().toFile(item.file);
  console.log(`Generated ${item.file} (${item.size}x${item.size})`);
}
