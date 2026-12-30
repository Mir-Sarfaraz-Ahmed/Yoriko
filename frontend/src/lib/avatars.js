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
  }
];

const FALLBACK_PRESET_ID = 'preset:sun';
const PRESET_MAP = new Map(PRESET_AVATARS.map((p) => [p.id, p]));
const LEGACY_PRESET_MAP = {
  // Removed slots (3, 4, 6, 8) and legacy IDs safely fall back to Slot 1
  'preset:yoriichi': FALLBACK_PRESET_ID,
  'preset:origami': FALLBACK_PRESET_ID,
  'preset:blade': FALLBACK_PRESET_ID,
  'preset:kitsune': FALLBACK_PRESET_ID,
  'preset:wave': FALLBACK_PRESET_ID,
  'preset:leaf': FALLBACK_PRESET_ID,
  'preset:horizon': 'preset:torii',
  'preset:crest': FALLBACK_PRESET_ID,
  yoriichi: FALLBACK_PRESET_ID,
  origami: FALLBACK_PRESET_ID,
  blade: FALLBACK_PRESET_ID,
  katana: FALLBACK_PRESET_ID,
  kitsune: FALLBACK_PRESET_ID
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
  if (!clean) return null;
  return (
    PRESET_MAP.get(clean) ||
    PRESET_MAP.get(LEGACY_PRESET_MAP[clean]) ||
    (clean.startsWith('preset:') ? PRESET_MAP.get(FALLBACK_PRESET_ID) : null) ||
    null
  );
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
