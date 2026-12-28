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
    id: 'preset:wave',
    label: 'Minimalist Wave',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#0E1A2B"/>
      <path d="M6 38 Q18 26 32 36 T58 34 L58 64 L6 64 Z" fill="#0A84FF" opacity="0.65"/>
      <path d="M6 46 Q20 34 34 44 T58 42 L58 64 L6 64 Z" fill="#38BDF8" opacity="0.85"/>
      <circle cx="44" cy="20" r="6" fill="#F5F5F7" opacity="0.9"/>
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
    id: 'preset:leaf',
    label: 'Emerald Leaf',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#0E2018"/>
      <path d="M18 46 C18 24 34 16 48 16 C48 32 40 46 18 46 Z" fill="#30D158"/>
      <path d="M18 46 Q32 32 44 20" stroke="#0E2018" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    </svg>`
  },
  {
    id: 'preset:horizon',
    label: 'Amber Horizon',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#22190D"/>
      <path d="M16 38 A16 16 0 0 1 48 38 Z" fill="#FF9F0A"/>
      <line x1="12" y1="42" x2="52" y2="42" stroke="#FBBF24" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="18" y1="48" x2="46" y2="48" stroke="#FBBF24" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>
    </svg>`
  },
  {
    id: 'preset:crest',
    label: 'Slate Crest',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="32" fill="#171C24"/>
      <path d="M32 14 L48 22 V35 C48 44 40.5 50.5 32 53 C23.5 50.5 16 44 16 35 V22 Z" fill="#334155" stroke="#94A3B8" stroke-width="1.8"/>
      <polygon points="32,22 39,34 32,44 25,34" fill="#F5F5F7" opacity="0.9"/>
    </svg>`
  }
];

const PRESET_MAP = new Map(PRESET_AVATARS.map((p) => [p.id, p]));

export function isValidImageAvatar(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return /^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed) ||
    /^https?:\/\//i.test(trimmed);
}

export function getPresetAvatar(id) {
  if (typeof id !== 'string') return null;
  return PRESET_MAP.get(id.trim()) || null;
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
