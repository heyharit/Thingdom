# UnDoomBoard (by UnDooming)

**Quiet the feed. Map your mind.**

An infinite, hand-drawn whiteboard, diagramming, and visual-thinking app built for tablets and desktops — zero Excalidraw logos/links, zero paid AI credits, **\$0 forever on Firebase Spark**, hosted at **`https://thingdoms.web.app/undoomboard`**.

> **Context & Handoff Guide (for future development / new chat sessions):**  
> This README documents every design decision, constraint, architecture choice, and file boundary established so far so work can continue seamlessly without re-explaining background requirements.

---

## Core Design Principles & Non-Negotiable Constraints

1. **\$0 Forever (Zero Paid APIs / Zero AI Credits):**
   - Excalidraw's paid AI features are disabled (`aiEnabled={false}`).
   - Diagrams (`Flow`), Giphy GIF search (public client key matching MemeType's client flow), Wikipedia photo lookup, IndexedDB offline storage, and Firebase Spark Firestore + Auth + Hosting are all 100% free-tier / zero-cost.
2. **Zero Third-Party Excalidraw Branding:**
   - All Excalidraw logos, badges, and external links are stripped or replaced with **UnDoomBoard** / **UnDooming** branding powered by `icon.jpg`.
   - User-chosen UI labels stay clean and intentional:
     - Welcome tagline: `Quiet the feed. Map your mind.`
     - Diagram converter term: **Flow** / **Text to Flow** (instead of "Mermaid")
     - Laser modes: **Hold + Grace**, **Pin**, **Live Fade**
3. **Single Firebase Project (`thingdoms`):**
   - Everything (Hosting + Auth + Cloud Firestore) stays inside **`thingdoms`** (configured in `.env`). Do **not** split into another Firebase project.
   - Sibling apps in `thingdoms` share the same Firestore instance (`groups`, `members`, `timers`). **Never overwrite or remove those existing rules** when editing `firestore.rules`.
4. **Google OAuth Intentionally Removed:**
   - Sign-in uses **Username + Passcode only** (no Google popup, no email UI, no `Authorized domains` hassle on tablets/LAN).
5. **Privacy by Default + Explicit Public Links:**
   - All synced boards live privately per UID (`undoomUsers/{uid}`) and can only be read/written by that signed-in account.
   - Nothing is public unless explicitly switched on per board via **Share -> Make Public** (`undoomPublic/{publicId}`).
6. **Subpath-Safe Hosting (`https://thingdoms.web.app/undoomboard`):**
   - `E:\Webd\thingdom\firebase.json` serves `public: "thgd"` with `"cleanUrls": true` (no root SPA rewrite).
   - Therefore every URL in HTML/JS/PWA (`%BASE_URL%`, `import.meta.env.BASE_URL`, `VitePWA` `base`/`scope`) must resolve under `/undoomboard/` so both `/undoomboard` (without trailing slash) and `/undoomboard/` work cleanly without asset 404s or affecting sibling `thingdoms` routes.

---

## What Has Been Built (Feature Inventory & Implementation Notes)

### 1. Custom Splatter Branding (`icon.jpg`)
- Source artwork `icon.jpg` was exported into `public/` (`brand-icon.jpg`, `favicon.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`).
- `src/components/UnDoomingLogo.jsx` renders `<UnDoomingMark />` using `${import.meta.env.BASE_URL}brand-icon.jpg` and displays `UnDoomBoard` + `Quiet the feed. Map your mind.`.
- Theme accent color matches dark ink (`#111217`) in `index.html` and `vite.config.js`.

### 2. Giphy & Wikipedia Visual Stream (`Alt+G` / `Giphy` Pill / Inline `/gif`)
- Implemented in `src/components/MemeStreamPanel.jsx` and `src/lib/visualSearch.js` (inspired by MemeType's instant typing workflow).
- **Why `"embeddable"` instead of `"image"` elements:** HTML5 canvas renders Excalidraw `type: "image"` as a frozen Frame-1 bitmap. To make **animated GIFs keep playing live on the canvas**, `App.jsx` (`buildVisualEmbedElement`, `validateEmbeddable`, `renderEmbeddable`) drops them as `type: "embeddable"` elements rendered with native `<img>` tags inside `.ud-canvas-gif-card`. Only lightweight GIF URLs + compact `customData.variants` (capped to 20 entries) are saved in IndexedDB & Firestore.
- **Ways to insert/control GIFs:**
  - **Giphy Stream drawer (`Alt+G`):** Toggle between **GIFs (Giphy)** and **Photos (Wiki)**, type a line + `Enter` -> **Auto-Drop** immediately inserts onto viewport center; toggle **Caption** pill on/off; swap variants with **Next**, **Pick (36)** grid, **Add Copy**, or **Drop Stream onto Canvas** (3-column layout).
  - **Smart parser (`parseVisualInput`):** `mind blown`, `mind blown_3`, `caption (search)_2`, `caption | search`, `[...]`, direct GIF/image URLs, Giphy share links, or Giphy IDs.
  - **Inline canvas typing:** Pick Text tool (`8`), type `/gif mind blown` or `gif: dancing cat`, exit editing (`Esc` / click outside) -> `replaceTextWithGifCommand` swaps that text box directly into a live animated GIF card.
  - **Canvas floating bar:** Selecting any placed GIF card shows `.ud-gif-selection-bar` (**Next GIF** / **Stream**), automatically hidden while Laser tool is active so bars never overlap.

### 3. Multi-Stroke Hold + Pin Laser (`src/components/HoldLaserOverlay.jsx`)
- Built to solve a tablet UX requirement: while drawing multi-stroke shapes with the Laser tool (e.g. lifting the pen once to complete `->` arrow heads), classic Excalidraw live fade erases the shaft too early.
- **Three switchable modes** in bottom `.ud-laser-bar` (persisted locally):
  - **Hold + Grace:** Ink stays solid while drawing and waits ~1.2s after your final pen lift before fading out together, letting you draw multi-stroke arrows cleanly.
  - **Pin:** Keeps all laser strokes pinned indefinitely until clicking **Clear** or pressing `Esc`.
  - **Live Fade:** Classic tail fade.

### 4. Text to Flow & Starter Shapes
- **Text to Flow (`src/components/MermaidModal.jsx`):** Local offline conversion (`@excalidraw/mermaid-to-excalidraw`), UI labels renamed cleanly to **Flow**.
- **Starter Shapes (`src/lib/defaultLibraries.js`, `src/lib/storage.js`):** Preloads starter UnDooming shape pack into Excalidraw's library cleanly; restorable anytime via **Main Menu -> Restore Starter Shapes**.

### 5. Offline IndexedDB Persistence & Boards Drawer (`Alt+B`)
- `src/lib/storage.js` auto-saves board index, scenes, pasted images, library items, theme, and laser mode locally via `idb-keyval`.
- **Important backward-compatibility note:** Storage keys (`undooming:*`) and Firebase collection names (`undoomUsers` / `undoomPublic`) remain stable — do not rename IndexedDB keys lightly without migrating existing user data.
- `src/components/BoardsDrawer.jsx`: Create, switch, filter, rename, duplicate, delete, import `.undoomboard` / full JSON backups, export boards (`.undoomboard`) or workspace `.json` backups, and see Cloud/Local + Public status pills.

### 6. Private Username + Passcode Cloud Sync (`src/lib/firebaseSync.js`, `CloudSyncModal.jsx`)
- Uses `thingdoms` **Firebase Auth (`Email/Password` provider enabled)** + **Cloud Firestore** (`firebase/firestore`).
- **Username mapping:** User enters only **Username** (`min 3 chars`, `[a-z0-9._-]`) + **Passcode** (`min 6 chars/digits`). Behind the scenes `normalizeUsername` maps it to `${slug}@undoomboard.app` + stores raw `displayName` so the UI displays `@username` everywhere.
- **Firestore data layout:**
  - `undoomUsers/{uid}/boardsMeta/{boardId}` (board name, timestamps, `isPublic`, `publicId`, `deleted`)
  - `undoomUsers/{uid}/boardsData/{boardId}` (`sceneJson` + `updatedAt`)
  - `undoomUsers/{uid}/files/{fileId}` (pasted binary images split individually to stay comfortably below Firestore's 1 MiB document cap; files > ~920 KB are skipped safely)
  - `undoomUsers/{uid}/meta/library` (synced custom shape pack)
- Real-time multi-device sync runs via `onSnapshot` (`subscribeCloudBoardsMeta`) + timestamp reconciliation (`syncWorkspace`), with live edits auto-pushed after ~1.2s debounce.

### 7. Selective Per-Board Public Sharing (`ShareBoardModal.jsx` + `?share=<id>`)
- **Publishing (`Share` pill or Globe icon in Boards drawer):**
  - Requires signed-in Username + Passcode vault so snapshots can be authenticated and revoked cleanly.
  - `publishPublicBoard` writes parent doc `undoomPublic/{publicId}` **first**, then writes referenced image assets to `undoomPublic/{publicId}/files/{fileId}` (important ordering so Firestore rule `get(...).data.ownerUid == request.auth.uid` passes cleanly).
  - Subsequent edits to an active public board automatically refresh its public snapshot on auto-sync.
  - `unpublishPublicBoard` deletes subcollection `files` **first**, then deletes the parent `undoomPublic/{publicId}` doc.
- **Public Read-Only Showcase (`?share=<publicId>`):**
  - Opening `?share=...` skips modifying local IndexedDB (`isShareViewingRef` guards auto-save), loads `fetchPublicBoard(publicId)` into `<Excalidraw viewModeEnabled={true} />` with animated GIFs still playing cleanly.
  - Visitors can pan/zoom/inspect/export PNG or click **Copy to My Boards** (`handleCloneSharedBoard`) to save an independent local copy and strip `?share=` from the URL.
  - Revoked/non-existent links display a clean fallback card returning to the visitor's own UnDoomBoard workspace.

---

## Project Folder Structure (`E:\Webd\thingdom\undoomboard-src`)

- **Source code:** `E:\Webd\thingdom\undoomboard-src` (editable Vite/React project, excluded from Firebase Hosting)
- **Built website:** `E:\Webd\thingdom\thgd\undoomboard` (compiled static files served at `https://thingdoms.web.app/undoomboard`)
- **Root task forwarder:** `E:\Webd\thingdom\package.json` lets you run `npm run dev`, `npm run build`, and `npm run deploy` directly from `E:\Webd\thingdom`

Inside `undoomboard-src/`:
- `index.html` — Root HTML (`%BASE_URL%` favicon, Apple icon, `EXCALIDRAW_ASSET_PATH` pointing to `%BASE_URL%board-assets/`)
- `vite.config.js` — Supports `VITE_BASE_PATH` (`/` for `dev`, `/undoomboard/` for production), bundles local canvas fonts/locales under `board-assets/`, configures Workbox PWA scoped cleanly
- `scripts/build-subpath.mjs` — Builds production bundle for `/undoomboard/` and automatically syncs `dist/` -> `..\thgd\undoomboard`
- `firestore.rules` — Complete merged Firestore Rules for `thingdoms` (preserves sibling `groups`/`members`/`timers` rules + adds `undoomUsers` & `undoomPublic`)
- `.env` / `.env.example` — `thingdoms` Firebase web SDK keys (`.env` is gitignored — never copy `.env` into `thgd/`)
- `icon.jpg` & `public/*` — Original splatter mark + generated favicons / PWA icons
- `src/App.jsx` — Main orchestration, Excalidraw mount, Giphy embeddables, `/gif` text command, Share showcase viewer, Boards & Sync state
- `src/index.css` — Theme variables, top-right pills, drawers, Giphy Stream tiles, canvas GIF cards + caption pills, laser bar, selection bar
- `src/components/` — `MemeStreamPanel.jsx`, `HoldLaserOverlay.jsx`, `BoardsDrawer.jsx`, `CloudSyncModal.jsx`, `ShareBoardModal.jsx`, `MermaidModal.jsx`, `UnDoomingLogo.jsx`
- `src/lib/` — `visualSearch.js`, `firebaseSync.js`, `storage.js`, `defaultLibraries.js`

---

## Daily Commands (Run Directly from `E:\Webd\thingdom`)

### Local Development
```bash
cd E:\Webd\thingdom
npm run dev        # starts UnDoomBoard dev server at http://localhost:5173/
```
Over local Wi-Fi on a tablet/phone (inside `E:\Webd\thingdom\undoomboard-src`):
```bash
npm run dev -- --host
```

### Build & Deploy to `https://thingdoms.web.app/undoomboard`
1. Build & auto-sync into `E:\Webd\thingdom\thgd\undoomboard`:
   ```bash
   cd E:\Webd\thingdom
   npm run build
   ```
   *(If building for root `/` elsewhere, run `npm --prefix undoomboard-src run build:root`.)*

2. Deploy hosting live:
   ```bash
   firebase deploy --only hosting
   ```
   *(Or run `npm run deploy` to do both `npm run build` + `firebase deploy --only hosting` in one step.)*

---

## One-Time `thingdoms` Firebase Console Setup Checklist

1. **Authentication -> Sign-in method:** Enable **Email/Password** (used behind the scenes for Username + Passcode).
2. **Firestore Database -> Rules:** Paste the complete merged [`firestore.rules`](./firestore.rules) file and click **Publish**.
