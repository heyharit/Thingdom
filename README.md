# Thingdom

**The Kingdom of Cool Things — experimental web utilities & UnDoomBoard infinite visual canvas.**

Live Site: [thingdoms.web.app](https://thingdoms.web.app) • UnDoomBoard: [thingdoms.web.app/undoomboard](https://thingdoms.web.app/undoomboard)

---

## Repository Structure

- **`undoomboard-src/`** — **UnDoomBoard**, an infinite hand-drawn whiteboard, diagramming, and visual-thinking web app built with React, Vite, IndexedDB offline storage, and Firebase Spark (Auth + Cloud Firestore). See [undoomboard-src/README.md](undoomboard-src/README.md) for full architecture notes.
- **`thgd/`** — Hosted static site & subpath-safe utilities served via Firebase Hosting (`cleanUrls: true`):
  - Attendance Drop Calculator & GPA Guides
  - Resume Guide
  - Glitch Morphism & BunkMate utilities
  - Built UnDoomBoard subpath bundle (`/undoomboard`)

---

## UnDoomBoard Highlights

- Offline-first IndexedDB board storage + optional private per-user Firestore cloud sync (`undoomUsers/{uid}`)
- Explicit per-board public sharing links (`undoomPublic/{publicId}`)
- Text-to-Flow diagramming, sticky notes, tablet ink overlay, laser pointer modes, and PNG/SVG export
- Runs at **$0/month** on Firebase Spark with subpath-safe Vite builds

---

## Local Development

```bash
# Run UnDoomBoard dev server
npm run dev

# Build UnDoomBoard for subpath hosting
npm run build
```

Configure Firebase keys in `undoomboard-src/.env` based on `undoomboard-src/.env.example`.
