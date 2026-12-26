# areyos walk

A lightweight 3D web game showing how **areyos** works in a fictional single-floor hospital: scan an entrance QR poster, pick a destination, and walk the corridor route by following the live map on the phone in hand.

- **Stack:** Vite + TypeScript + Three.js (static build, zero backend)
- **Download budget:** `589 KB` raw `dist/` (~`190 KB` gzipped JS/CSS/HTML + font + SVG), well under 10 MB
- **Scene footprint (headless Chrome check):** `157–492` draw calls, `1,798–6,544` triangles (including ambient visitors, staff, seated guests, and animated lifts)
- **Controls:** `WASD` / Arrow keys on desktop, on-screen virtual joystick on touch screens, `H` to hide UI for screen recording.

## Run Locally
```bash
npm install
npm run dev
```

## Build & Deploy (Static)
```bash
npm run build
```
Upload the generated `dist/` folder to any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages, or a subfolder such as `areyos.in/walk`).

## Swap in a Real Venue Floor Plan
All walls, rooms, door signs, furniture props, the entrance QR poster, and the walkable A\* graph live in one single file:

- **`src/data/hospital.json`**

Both the 3D scene (`HospitalBuilder.ts`) and the live 2D phone map (`PhoneMapRenderer.ts`) are generated directly from that file, so they always stay synchronized.

After editing `src/data/hospital.json`, run:
```bash
python scripts/validate-graph.py
```
to confirm every destination is reachable and no route edge intersects a solid wall.

*(To regenerate the default fictional hospital floorplan from scratch, run `python scripts/generate-hospital.py`. On Windows without `python` on `PATH`, run the script using another Python 3 binary, e.g. Blender's bundled Python.)*

## Screen Recording Mode
- Click **Auto walk** to play the full journey hands-free with cinematic camera cuts (over-the-shoulder phone glance, third-person junction walk, top-down reveal).
- Toggle **Full / 16:9 / 9:16** for horizontal or vertical recording framing.
- Click **Hide UI** (or press `H`) to record clean footage; hover the subtle corner **Show UI** button to restore controls.

## Product Note
Inside the game, the moving walker dot and wrong-turn recalculation demonstrate walking through the space interactively. On a real building, `areyos` provides fixed written step-by-step directions opened from a static QR code (no app, no sign-up, no hardware, no live tracking).
