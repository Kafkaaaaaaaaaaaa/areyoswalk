# areyos walk

A lightweight 3D web demo showing how **areyos** works inside an expanded single-floor fictional hospital (**88 m × 68 m**, `5,984 m²`): scan any QR banner on a wall or pedestal, pick a starting point and destination, and walk from a clean overhead architectural view by reading the static phone map.

- **Stack:** Vite + TypeScript + Three.js (static build, zero backend)
- **Download budget:** `~633 KB` raw `dist/` (`~152 KB` gzipped JS/CSS/HTML + self-hosted Inter woff2 + SVG icon), well under 10 MB
- **Scene footprint (headless Chrome check):** `299–345` draw calls, `3,398–4,232` triangles (including 10 ambient walkers, 6 counter staff, 5 seated visitors, courtyard garden trees, patient beds, cafe seating, rugs, animated lifts, and corridor landmarks)
- **Scale & palette:** One expansive **5 × 4 corridor grid**, **26 searchable departments** (+ Main Entrance) with soft department-coded floor tints, rugs, color-coded door sign bars, warm oak furniture, terracotta greenery, **24 QR banners**, **18 vibrant gallery paintings**, **5 clocks**, **4 water coolers**, and **11 planters** (while keeping the `areyos` UI chrome strictly in brand blue `#1854C8` / `#80AAFF` / ink / white)
- **Controls:**
  - `WASD` / Arrow keys on desktop (screen-aligned North/South/West/East matching the map)
  - Virtual joystick on touch screens
  - `H` to hide/show UI for clean screen recording
  - All interactive controls (`Map | Places`, `From`/`To` searchable planner with `↑↓` swap, `Auto walk`, `Reset`, `Hide UI`, desktop `Full | 16:9 | 9:16`, nearby `Scan QR`) live inside the phone bezel.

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
All walls, rooms, door signs, furniture props, QR banners, corridor landmarks (`paintings`, `clocks`, `waterCoolers`, `corridorBenches`, `cafeTables`, `glassDoors`), and the walkable A\* graph live in one single file:

- **`src/data/hospital.json`**

Both the 3D scene (`HospitalBuilder.ts`) and the 2D phone map (`PhoneMapRenderer.ts`) are generated directly from that file, so they always stay synchronized.

After editing `src/data/hospital.json`, run:
```bash
python scripts/validate-graph.py
```
to confirm all `729` department pairs are reachable, zero edges clip a solid wall, zero duplicate nodes exist, and every wall-mounted QR banner, painting, and clock sits flush on a solid wall facing a corridor with zero overlaps.

*(To regenerate the default `88 m × 68 m` hospital floorplan from scratch, run `python scripts/generate-hospital.py`. On Windows without `python` on `PATH`, run the script using another Python 3 binary, e.g. Blender's bundled Python.)*

## Screen Recording Mode
- Tap **Auto** / **Auto walk** inside the phone to play the journey hands-free.
- Toggle **Full / 16:9 / 9:16** on desktop for horizontal or vertical framing.
- Tap **Hide UI** (or press `H`) to record clean footage; hover the subtle corner **Show UI** button to restore controls.

## Product Note
Just like a real `areyos` deployment, the phone map displays a **fixed route** from the scanned QR banner with **no live tracking pointer**. Follow door signs, framed paintings, clocks, and corridor landmarks.
