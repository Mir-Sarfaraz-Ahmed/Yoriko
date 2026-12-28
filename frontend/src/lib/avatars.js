export const PRESET_AVATARS = [
  {
    id: 'preset:sun',
    label: 'Crimson Sun',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#181214"/>
      <circle cx="32" cy="27" r="13" fill="#D92B2B"/>
      <path d="M12 46 Q32 38 52 46 L52 64 L12 64 Z" fill="#0A0A0C"/>
      <path d="M16 44 Q32 39 48 44" stroke="rgba(245,245,247,0.35)" stroke-width="1.5" fill="none"/>
    </svg>`
  },
  {
    id: 'preset:katana',
    label: 'Katana Geometric',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#121216"/>
      <path d="M16 18 L34 36 L34 48 L28 52 L28 38 L19 29 Z" fill="#F5F5F7"/>
      <path d="M48 18 L45 29 L36 38 L32 34 Z" fill="#F5F5F7"/>
      <circle cx="32" cy="22" r="5" fill="#D92B2B"/>
    </svg>`
  },
  {
    id: 'preset:yoriichi',
    label: 'Sun Breather',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="yorBg" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stop-color="#3B0D11"/>
          <stop offset="100%" stop-color="#0E090B"/>
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="32" fill="url(#yorBg)"/>
      <circle cx="32" cy="27" r="15" fill="#D92B2B" opacity="0.95"/>
      <g stroke="#FDE68A" stroke-width="1.2" stroke-linecap="round" opacity="0.55">
        <line x1="32" y1="7" x2="32" y2="11"/>
        <line x1="15" y1="16" x2="18.5" y2="18.5"/>
        <line x1="49" y1="16" x2="45.5" y2="18.5"/>
      </g>
      <path d="M12 48 Q26 30 46 28 Q35 37 22 46 Z" fill="#F97316" opacity="0.6"/>
      <path d="M10 53 Q27 36 52 33 Q38 44 20 55 Z" fill="#EF4444" opacity="0.85"/>
      <path d="M27 28 C27 22 37 22 37 28 L35 33 L39 42 L43 58 L21 58 L25 42 L29 33 Z" fill="#0B090C"/>
      <path d="M25 27 L39 27 L37 29 L27 29 Z" fill="#0B090C"/>
      <path d="M22 46 Q32 41 42 46" stroke="#F5F5F7" stroke-width="1.4" fill="none" opacity="0.5"/>
    </svg>`
  },
  {
    id: 'preset:origami',
    label: 'Origami Fold',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#1B1626"/>
      <polygon points="32,12 52,46 32,38" fill="#A78BFA"/>
      <polygon points="32,12 12,46 32,38" fill="#7C3AED"/>
      <polygon points="12,46 32,38 32,52" fill="#5B21B6"/>
      <polygon points="52,46 32,38 32,52" fill="#C4B5FD" opacity="0.85"/>
    </svg>`
  },
  {
    id: 'preset:lunar',
    label: 'Lunar Ring',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#13151B"/>
      <circle cx="32" cy="32" r="18" stroke="#F5F5F7" stroke-width="2.5" fill="none" opacity="0.85"/>
      <path d="M36 19 A14 14 0 1 1 22 42 A11 11 0 1 0 36 19 Z" fill="#F5F5F7"/>
      <circle cx="45" cy="21" r="2.6" fill="#D92B2B"/>
    </svg>`
  },
  {
    id: 'preset:blade',
    label: 'Katana',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#0F1117"/>
      <path d="M12 46 Q30 14 54 16 Q36 28 18 50 Z" fill="#D92B2B" opacity="0.82"/>
      <path d="M16 50 L25 41 L28 44 L19 53 Z" fill="#1C1917"/>
      <path d="M18 48 L20 50 M21 45 L23 47 M24 42 L26 44" stroke="#E5E7EB" stroke-width="1.2" opacity="0.7"/>
      <ellipse cx="27" cy="42" rx="4.6" ry="2.2" transform="rotate(-45 27 42)" fill="#F59E0B" stroke="#78350F" stroke-width="0.9"/>
      <path d="M28.5 40.5 L50 15 L52 17 L30.5 42.5 Z" fill="#E5E7EB"/>
      <path d="M29.8 41.2 L51 16 L51.8 16.8 L30.5 42.4 Z" fill="#9CA3AF" opacity="0.65"/>
    </svg>`
  },
  {
    id: 'preset:torii',
    label: 'Kyoto Torii',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#101320"/>
      <circle cx="32" cy="24" r="13.5" fill="#F4F4F5" opacity="0.92"/>
      <path d="M4 46 Q20 38 36 44 T60 42 L60 64 L4 64 Z" fill="#1B2034" opacity="0.9"/>
      <path d="M12 24 Q32 28 52 24 L50 28 Q32 31 14 28 Z" fill="#DC2626"/>
      <rect x="16" y="33" width="32" height="3.2" rx="1" fill="#B91C1C"/>
      <rect x="20" y="28" width="4.2" height="24" fill="#DC2626"/>
      <rect x="39.8" y="28" width="4.2" height="24" fill="#DC2626"/>
      <rect x="30" y="28" width="4" height="5.5" fill="#111114"/>
      <rect x="8" y="51" width="48" height="13" fill="#090B12" opacity="0.9"/>
    </svg>`
  },
  {
    id: 'preset:kitsune',
    label: 'Kitsune Mask',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#121216"/>
      <path d="M19 28 L16 11 L28 21 Z" fill="#F5F5F7"/>
      <path d="M45 28 L48 11 L36 21 Z" fill="#F5F5F7"/>
      <path d="M20 24 L18.5 14.5 L25.5 21 Z" fill="#D92B2B"/>
      <path d="M44 24 L45.5 14.5 L38.5 21 Z" fill="#D92B2B"/>
      <path d="M17 29 Q17 19 32 19 Q47 19 47 29 L43 42 Q38 51 32 54 Q26 51 21 42 Z" fill="#F5F5F7"/>
      <path d="M28 24 L32 29 L36 24 L32 26 Z" fill="#D92B2B"/>
      <path d="M21 33 Q25 30 29 34 Q25 35 21 33 Z" fill="#111114"/>
      <path d="M43 33 Q39 30 35 34 Q39 35 43 33 Z" fill="#111114"/>
      <path d="M20 38 Q25 38 28 42 Q23 41 20 38 Z" fill="#D92B2B"/>
      <path d="M44 38 Q39 38 36 42 Q41 41 44 38 Z" fill="#D92B2B"/>
      <path d="M30 43 L32 45 L34 43 Z" fill="#111114"/>
    </svg>`
  }
];

const PRESET_MAP = new Map(PRESET_AVATARS.map((p) => [p.id, p]));
const LEGACY_PRESET_MAP = {
  'preset:wave': 'preset:yoriichi',
  'preset:leaf': 'preset:blade',
  'preset:horizon': 'preset:torii',
  'preset:crest': 'preset:kitsune'
};

export function isValidImageAvatar(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return /^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed) ||
    /^https?:\/\//i.test(trimmed);
}

export function getPresetAvatar(id) {
  if (typeof id !== 'string') return null;
  const clean = id.trim();
  return PRESET_MAP.get(clean) || PRESET_MAP.get(LEGACY_PRESET_MAP[clean]) || null;
}

export function renderUserAvatar(el, { avatar = '', name = 'U' } = {}) {
  if (!el) return;
  const clean = typeof avatar === 'string' ? avatar.trim() : '';
  const initial = (name && String(name).trim() ? String(name).trim()[0] : 'U').toUpperCase();

  el.classList.remove('has-media-avatar');

  if (isValidImageAvatar(clean)) {
    const img = document.createElement('img');
    img.referrerPolicy = 'no-referrer';
    img.src = clean;
    img.alt = name ? `${name}'s avatar` : 'User avatar';
    img.className = 'user-avatar-img';
    img.onerror = () => {
      el.classList.remove('has-media-avatar');
      el.textContent = initial;
    };
    el.innerHTML = '';
    el.appendChild(img);
    el.classList.add('has-media-avatar');
    return;
  }

  const preset = getPresetAvatar(clean);
  if (preset) {
    el.innerHTML = preset.svg;
    el.classList.add('has-media-avatar');
    return;
  }

  el.textContent = initial;
}

/**
 * Center-crop an uploaded image file to 1:1 square and resize to 256x256
 * (image/webp quality 0.82, falling back to image/jpeg if WebP isn't supported).
 */
export async function cropImageFileToDataUrl(file, size = 256) {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read this image. Please try another file.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Could not read image dimensions.');
    }

    const side = Math.min(srcW, srcH);
    const sx = (srcW - side) / 2;
    const sy = (srcH - side) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported in this browser.');

    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

    let dataUrl = canvas.toDataURL('image/webp', 0.82);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
