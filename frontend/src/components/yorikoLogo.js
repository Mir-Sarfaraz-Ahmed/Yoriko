export function renderYorikoLogo({
  size = 28,
  variant = 'mark', // 'mark' | 'horizontal' | 'stacked'
  theme = 'auto',   // 'auto' | 'dark' | 'light'
  sunColor = '#D92B2B',
  showDot = false,
  className = '',
} = {}) {
  const bladeColor =
    theme === 'dark' ? '#F5F5F7' : theme === 'light' ? '#0A0A0C' : 'currentColor';

  const markAttrs = variant === 'mark'
    ? 'role="img" aria-label="Yoriko"'
    : 'aria-hidden="true"';

  const mark = `<svg width="${size}" height="${size}" viewBox="22 22 56 56" fill="none" xmlns="http://www.w3.org/2000/svg" ${markAttrs} style="display:block;flex-shrink:0;">
    <path d="M 25 25 L 53.5 53.5 L 53.5 68 L 46.5 75 L 46.5 56.4 L 28.4 38.3 Z" fill="${bladeColor}" />
    <path d="M 75 25 L 71.6 38.3 L 56.4 53.5 L 51.45 48.55 Z" fill="${bladeColor}" />
    <circle cx="50" cy="32.5" r="7.5" fill="${sunColor}" />
  </svg>`;

  if (variant === 'mark') return mark;

  const isStacked = variant === 'stacked';
  const fontSize = Math.round(size * (isStacked ? 0.56 : 0.78));
  const gap = Math.round(size * (isStacked ? 0.22 : 0.3));
  const dot = showDot ? '<span style="opacity:0.9">.</span>' : '';

  return `<span class="yoriko-logo ${isStacked ? 'yoriko-logo--stacked' : 'yoriko-logo--horizontal'} ${className}" style="display:inline-flex;flex-direction:${isStacked ? 'column' : 'row'};align-items:center;gap:${gap}px;color:${bladeColor};user-select:none;">
    ${mark}
    <span class="yoriko-wordmark" style="font-family:'Space Grotesk','Plus Jakarta Sans',system-ui,sans-serif;font-weight:600;font-size:${fontSize}px;line-height:1;letter-spacing:-0.03em;color:${bladeColor};">yoriko${dot}</span>
  </span>`;
}
