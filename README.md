# areyos walk

A lightweight 3D web demo showing how **areyos** works inside a fictional multi-floor hospital (`G`, `1`, `2`): scan any QR banner on a wall or pedestal, pick a starting point and destination (including cross-floor routes via Lifts), and walk in first person by reading the static phone map.

- **Stack:** Vite + TypeScript + Three.js (static build, zero backend)
- **Download budget:** `~620 KB` raw `dist/` (`~150 KB` gzipped JS/CSS/HTML + self-hosted Inter woff2 + SVG icon), well under 10 MB
- **Scene footprint (headless Chrome check):** `124–544` draw calls, `1,416–6,938` triangles (including ambient corridor walkers, counter staff, seated visitors, animated lifts, and floor landmarks)
- **Floors & QR banners:** 3 floors (`G`, `1`, `2`), 36 rooms total, **34 QR banners** (`12` on G including the Main Entrance pedestal, `11` on Floor 1, `11` on Floor 2)
- **Controls:**
  - `WASD` / Arrow keys on desktop (`First person` steers forward/back + turn; `Overhead` uses screen-aligned axes)
  - Virtual joystick on touch screens
  - `H` to hide/show UI for clean screen recording
  - All interactive controls (`Map | Places`, `From`/`To` searchable planner with swap, `G | 1 | 2` floors, `First person | Overhead`, `Auto walk`, `Reset`, `Hide UI`, desktop `Full | 16:9 | 9:16`, nearby `Scan QR` / `Take lift`) live inside the phone bezel.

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
The base geometry, walls, rooms, door signs, furniture props, entrance QR pedestal, and walkable A\* graph live in:

- **`src/data/hospital.json`** — validated single-source floorplan
- **`src/data/floors.ts`** — multi-floor department overrides (`G`, `1`, `2`) and wall-mounted QR banners

Both the 3D scene (`HospitalBuilder.ts`) and the 2D phone map (`PhoneMapRenderer.ts`) are generated directly from these files, so they always stay synchronized.

After editing `src/data/hospital.json`, run:
```bash
python scripts/validate-graph.py
```
to confirm every destination is reachable and no route edge intersects a solid wall.

*(To regenerate the default hospital floorplan from scratch, run `python scripts/generate-hospital.py`. On Windows without `python` on `PATH`, run the script using another Python 3 binary, e.g. Blender's bundled Python.)*

## Screen Recording Mode
- Tap **Auto** / **Auto walk** inside the phone to play the journey hands-free.
- Toggle **Full / 16:9 / 9:16** on desktop for horizontal or vertical framing.
- Tap **Hide UI** (or press `H`) to record clean footage; hover the subtle corner **Show UI** button to restore controls.

## Product Note
Just like a real `areyos` deployment, the phone map displays a **fixed route** from the scanned QR banner with **no live tracking pointer**. Follow door signs, framed paintings, clocks, and corridor landmarks.
