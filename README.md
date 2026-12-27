# Yoriko

**Calm clarity for your money.** Yoriko is an offline-first personal finance manager built for the web and Android—instant logging with zero spinners, automatic cloud sync, and private backups you control.

- **Web App:** [https://yoriko.vercel.app](https://yoriko.vercel.app)
- **Latest Android APK:** [Download yoriko.apk](https://github.com/Mir-Sarfaraz-Ahmed/Yoriko/releases/latest/download/yoriko.apk)

## Stack

- **Frontend:** Vanilla HTML, CSS, and JavaScript bundled with **Vite**
- **Offline Storage:** **Dexie.js** (IndexedDB) for zero-latency local reads and writes
- **Cloud Sync & Auth:** **Supabase** (PostgreSQL + Row-Level Security + Auth)
- **Mobile:** **Capacitor 8** (Android)
- **Backups & Exports:** JSON Vault (export/import), PDF (`jspdf`), and CSV

## Features

- Multi-wallet tracking (`Cash`, `Bank`, `UPI`, `Card`) with live balance calculation
- Fast expense, income, and wallet-to-wallet transfer logging with an integrated on-screen numpad
- Friends / IOUs ledger with lending, borrowing, and settlement tracking
- Custom categories with drag-and-drop and animated reordering
- OLED Dark & Light modes with 4 curated accent themes
- Offline-first delta sync queue with automatic retry when back online

## Local Development

```bash
cd frontend
npm install
cp .env.example .env.local   # Add your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (UTF-8 without BOM)
npm run dev
```

### Build & Android Sync

```bash
cd frontend
npm run build
npx cap sync android
```

---

Crafted by [Mir Sarfaraz Ahmed](https://github.com/Mir-Sarfaraz-Ahmed).
