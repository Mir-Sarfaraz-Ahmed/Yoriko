# Yoriko — Project Handoff

## 1. Architecture & Stack
- **Frontend:** Vanilla HTML/CSS/JS + **Vite** (`vite build` → `frontend/www/`). **No React/JSX.**
- **Offline-First Storage:** **Dexie.js** (`yoriko_db` over IndexedDB) with `profiles`, `wallets`, `categories`, `transactions`, `debts`, `sync_queue`, and `sync_meta`.
- **Cloud Backend & Auth:** **Supabase** (`@supabase/supabase-js`) using `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `frontend/.env.local` (UTF-8 without BOM, gitignored; template in `frontend/.env.example`).
- **Mobile:** **Capacitor 8** Android (`com.yoriko.financemanager`, app name `Yoriko`). `backend/` (legacy Spring Boot) is untouched.
- **UI Prefs in `localStorage`:** `yoriko_theme`, `yoriko_accent`, `yoriko_sidebar_collapsed`, `yoriko_avatar` (plus Supabase auth key `yoriko_supabase_auth`).

### Key Files
- `frontend/index.html` — `#intro-stage`, `#landing-view`, `#auth-view`, `#app-shell`, modals (Backup & Restore, Edit Profile).
- `frontend/styles.css` — All themes (`dark`/`light`), accents, OLED glass, Sun-Cut FLIP, bento grid, and mobile/safe-area rules.
- `frontend/app.js` — Routing, FLIP intro, auth/theme/avatar UI, Dexie/sync wiring, CSV/PDF (`jspdf` + `jspdf-autotable`).
- `frontend/src/lib/supabase.js` — Supabase client + `isSupabaseConfigured` guard.
- `frontend/src/lib/db.js` — Dexie `yoriko_db` schema & cache reset.
- `frontend/src/lib/auth.js` — `signUp`, `signIn`, `signOut`, `getSession`, `onAuthStateChange`.
- `frontend/src/lib/sync.js` — Coalesced `sync_queue`, FK-safe `pushQueue`, conflict-safe `pullDeltas`, `calculateWalletBalance`, `ensureDefaultCategories`.
- `frontend/src/lib/backup.js` — Lossless Yoriko v1 JSON export/import + legacy Moneta (Neon) auto-converter (`[{ "moneta_export": "..." }]` unwrapping, SHA-256 deterministic UUIDs, Merge/Replace).
- `frontend/src/lib/avatars.js` — 8 inline SVG presets (`preset:*`), `renderUserAvatar`, and `256×256` WebP/JPEG `<canvas>` cropper.
- `frontend/src/components/yorikoLogo.js` — Reusable vanilla JS logo helper (`renderYorikoLogo`).
- `frontend/scripts/generate-brand-assets.mjs` — Generates `frontend/assets/*.png` and `frontend/public/*.png` via `sharp`.
- `frontend/vite.config.js` / `frontend/capacitor.config.json` — Vite (`outDir: 'www'`) and Capacitor config (`SplashScreen.backgroundColor: '#0A0A0C'`).

### Live Supabase Schema Alignment
- `profiles`: `id`, `display_name`, `currency`, `theme_accent`, `created_at`, `updated_at` (avatar stored in `localStorage` + `auth.updateUser` metadata; `profiles.avatar_url` update is wrapped in safe try/catch).
- `wallets`: `id`, `user_id`, `name`, `type` (`cash`/`bank`/`upi`/`card`), `initial_balance`, `currency`, `color`, `icon`, `is_archived`, `created_at`, `updated_at`, `deleted_at` (no `low_balance_threshold`).
- `categories`: `id`, `user_id`, `name`, `type` (`expense`/`income`), `color`, `icon`, `created_at`, `updated_at`, `deleted_at`.
- `transactions`: `id`, `user_id`, `wallet_id`, `to_wallet_id`, `category_id`, `type` (`expense`/`income`/`transfer`), `amount`, `description`, `occurred_at`, `created_at`, `updated_at`, `deleted_at`.
- `debts`: `id`, `user_id`, `person_name`, `direction` (`lent`/`borrowed` check constraint), `amount`, `due_date` (`date` `YYYY-MM-DD`), `note`, `is_settled`, `created_at`, `updated_at`, `deleted_at`.

## 2. Git & CI Rules
- **DO NOT push to `origin`** (`Personal-Finance-Manager.git`, **SHA-1**). It is intentionally left untouched.
- **Push ONLY to `https://github.com/Mir-Sarfaraz-Ahmed/Yoriko.git`** (`main`, **SHA-256** repo).
  - Local `Personal-Finance-Manager` is SHA-1 and cannot push directly to SHA-256 `Yoriko`. Sync changes via a clean SHA-256 clone (currently maintained during sessions at scratch `yoriko_check`) or clone `Yoriko.git` directly as the working directory.
- **Latest pushed commit on `Yoriko` `main` (before this file):** `2792caa` (*Add Dark/Light theme toggles to Landing and Auth screens and generalize preview bank name*).
- **Standing rule:** Auto-push verified changes to `Yoriko` `main` until user says not to. Never commit `.env.local` or `frontend/android/app/src/main/assets/public/`.
- **CI (`.github/workflows/build-android-apk.yml`):**
  - Replaced `actions/checkout@v4` with a SHA-256-safe `git clone --depth=1 --branch "${GITHUB_REF_NAME:-main}"` using `${{ github.token }}` (`permissions: contents: read`) and immediately clears the token from `origin`.
  - `frontend/android/gradlew` is tracked executable (`100755`).
  - Passes `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from repo Actions secrets into `npm run sync:web` / `npx cap sync android` and uploads `Yoriko-debug-apk`.

## 3. Brand & UI Invariants
- **Logo:** Katana-blade `Y` SVG (`viewBox="22 22 56 56"`), left blade `M 25 25 L 53.5 53.5 L 53.5 68 L 46.5 75 L 46.5 56.4 L 28.4 38.3 Z`, right blade `M 75 25 L 71.6 38.3 L 56.4 53.5 L 51.45 48.55 Z`, sun `<circle cx="50" cy="32.5" r="7.5" fill="#D92B2B" />`.
- **Palette & Type:** OLED dark `#0A0A0C`, light `#F5F5F7`, Yoriichi crimson `#D92B2B`, wordmark in `Space Grotesk` (`600`, `-0.03em`). Blades use `currentColor`.
- **Assets:** `frontend/public/favicon.svg`, `manifest.webmanifest`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, transparent cutouts, and 74 Android mipmaps/splash drawables (`@capacitor/assets generate --android`).
- **Option C Routing:** Active session → `#app-shell`; logged out + native Capacitor (or `#app`/`?app=1`) → `#auth-view`; logged out + web → `#landing-view` (generic `Bank` preview copy, 3 equal-height bento cards: *Instant Offline Logging*, *Automatic Cloud Sync*, *Private & Always Yours*).
- **Split-Layer Sun-Cut FLIP Intro (`#intro-stage`):** Runs once per boot. `.intro-backdrop` (pre-promoted GPU layer, `var(--bg)`) fades independently while `.intro-logo-mover` glides via `translate3d`/`scale` (double `rAF`) into `#landing-hero-mark`, `#auth-logo-mark`, or on-screen `#sidebar-logo-mark` (fallback scale-fade if sidebar collapsed). Staggered children use `.is-intro-prepared` → `.is-intro-revealed` CSS transitions (never mid-fade keyframes).
- **Auth Screen (`#auth-view`):** Masked `44px` grid, breathing crimson horizon glow, obsidian glass card + crimson top hairline, dynamic subtitle per tab, sliding tab pill, left SVG input icons, password visibility toggle, Yoriichi crimson CTA, floating top-left `← Back to overview` pill (web-only), trust strip.
- **Theme Toggles:** Single source of truth (`state.theme`, `yoriko_theme`, `applyThemeAndAccent`). Synced across `#landing-theme-toggle`, `#auth-theme-toggle`, sidebar `#theme-toggle`, and `<meta name="theme-color">` (`#0A0A0C` / `#F5F5F7`) with temporary `.theme-transitioning` (`200ms`).
- **Backup & Profile:** Sidebar **Backup & Restore** modal houses JSON export/import + **Export PDF** / **Export CSV** (Neon SQL box and legacy hint line removed from UI; converter stays active). Unified **Edit Profile** modal opens from sidebar button, sidebar avatar, or top-right avatar.

## 4. Open / Next Items
- **Local repo state:** `Personal-Finance-Manager` still shows local working-tree edits because commits are pushed via the SHA-256 `Yoriko` clone (`origin` untouched). Also an empty untracked root `package-lock.json` exists locally—do not commit it.
- **Android splash polish (optional):** `@capacitor/splash-screen` is **not** installed in `frontend/package.json` yet, and `frontend/android/app/src/main/res/values-night/styles.xml` does not exist (`values/styles.xml` uses `@drawable/splash` without explicit `android:windowBackground`).
- **CI / APK verification:** `gh` CLI is not installed and `Yoriko` is private; confirm the latest GitHub Actions run (`Build Android APK`) passes end-to-end and verify `Yoriko-debug-apk` downloads and launches cleanly on device.
- **Visual browser check:** Chrome remote debugging was unavailable during automation—spot-check `#intro-stage` FLIP landing, landing/auth light & dark toggles, and mobile (`390×844`) layout in a live browser.
- **Optional schema addition:** Add `low_balance_threshold numeric(14,2)` to `public.wallets` if cloud-synced low-balance alerts are wanted later.
