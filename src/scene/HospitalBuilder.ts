import * as THREE from "three";
import type { FloorLayout } from "../types";

export interface LiftDoorRig {
  left: THREE.Mesh;
  right: THREE.Mesh;
  light: THREE.Mesh;
  phase: number;
}

/**
 * Generates clean, low-poly hospital geometry directly from hospital.json.
 * Palette strictly follows areyos brand: #FFFFFF, #E8E8E8, #9A9A9A, #4A4A4A, #0A0A0A, #1854C8, #80AAFF.
 */
export class HospitalBuilder {
  public readonly group = new THREE.Group();
  public qrPosterMesh: THREE.Mesh | null = null;
  public qrPulseRing: THREE.Mesh | null = null;
  public liftDoors: LiftDoorRig[] = [];

  clear(): void {
    const disposedTex = new Set<THREE.Texture>();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          const anyM = m as THREE.Material & { map?: THREE.Texture | null };
          if (anyM.map && !disposedTex.has(anyM.map)) {
            disposedTex.add(anyM.map);
            anyM.map.dispose();
          }
          m.dispose();
        }
      }
    });
    this.group.clear();
    this.liftDoors = [];
    this.qrPosterMesh = null;
    this.qrPulseRing = null;
  }

  build(layout: FloorLayout): void {
    this.clear();
    const { x0, z0, x1, z1 } = layout.meta.bounds;
    const floorW = x1 - x0;
    const floorD = z1 - z0;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    // 1. Soft sage courtyard lawn apron extending past camera bounds to the fog horizon
    const apronMat = new THREE.MeshLambertMaterial({ color: 0xd9e6d5 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(floorW + 140, 0.25, floorD + 140), apronMat);
    apron.position.set(cx, -0.35, cz);
    this.group.add(apron);

    // Exterior front stone walkway & landscaped garden beds flanking the South glass entrance
    const walkwayMat = new THREE.MeshLambertMaterial({ color: 0xeee9df });
    const walkway = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.08, 10.0), walkwayMat);
    walkway.position.set(0, -0.19, layout.meta.bounds.z1 + 5.0);
    this.group.add(walkway);

    const lawnBedMat = new THREE.MeshLambertMaterial({ color: 0x76b078 });
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5c44 });
    const leafDark = new THREE.MeshLambertMaterial({ color: 0x4b8f55 });
    const leafLight = new THREE.MeshLambertMaterial({ color: 0x67ad6e });
    const curbMat = new THREE.MeshLambertMaterial({ color: 0xdad3c8 });
    for (const bx of [-11.5, 11.5]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.14, 6.2), curbMat);
      curb.position.set(bx, -0.16, layout.meta.bounds.z1 + 4.2);
      const bed = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.18, 5.6), lawnBedMat);
      bed.position.set(bx, -0.15, layout.meta.bounds.z1 + 4.2);
      this.group.add(curb, bed);
    }
    const treeSpots: Array<[number, number, number]> = [
      [-8.5, layout.meta.bounds.z1 + 4.0, 1.0],
      [-14.2, layout.meta.bounds.z1 + 4.4, 0.85],
      [8.5, layout.meta.bounds.z1 + 4.0, 1.0],
      [14.2, layout.meta.bounds.z1 + 4.4, 0.85],
      [-48.0, -30.0, 1.1],
      [-48.0, 0.0, 0.95],
      [-48.0, 26.0, 1.05],
      [48.0, -30.0, 1.1],
      [48.0, 0.0, 0.95],
      [48.0, 26.0, 1.05],
    ];
    for (const [tx, tz, sc] of treeSpots) {
      const t = new THREE.Group();
      t.position.set(tx, -0.1, tz);
      t.scale.setScalar(sc);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.8, 7), trunkMat);
      tr.position.y = 0.9;
      const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 0), leafDark);
      c1.position.y = 2.4;
      const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), leafLight);
      c2.position.set(0.6, 2.9, 0.35);
      t.add(tr, c1, c2);
      this.group.add(t);
    }

    // 2. Main hospital slab with subtle clean warm-white tile texture
    const tileTex = this.createTileTexture();
    tileTex.repeat.set(floorW / 4, floorD / 4);
    const floorMat = new THREE.MeshLambertMaterial({ map: tileTex });
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(floorW, floorD), floorMat);
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(cx, 0, cz);
    this.group.add(slab);

    // 3. Corridor floor strips derived dynamically from layout.corridors (warm stone neutral)
    const corrMat = new THREE.MeshLambertMaterial({ color: 0xefede8 });
    const horizCorrs = layout.corridors.filter((c) => c.x1 - c.x0 > c.z1 - c.z0);
    const vertCorrs = layout.corridors.filter((c) => c.x1 - c.x0 <= c.z1 - c.z0);
    for (const c of horizCorrs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(c.x1 - c.x0, c.z1 - c.z0), corrMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((c.x0 + c.x1) * 0.5, 0.008, (c.z0 + c.z1) * 0.5);
      this.group.add(m);
    }
    for (const c of vertCorrs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(c.x1 - c.x0, c.z1 - c.z0), corrMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((c.x0 + c.x1) * 0.5, 0.006, (c.z0 + c.z1) * 0.5);
      this.group.add(m);
    }

    // Center corridor subtle hairline guiding stripe (derived directly from layout.corridors!)
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xdce2ec });
    for (const c of horizCorrs) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1, c.x1 - c.x0 - 2), 0.08), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set((c.x0 + c.x1) * 0.5, 0.012, (c.z0 + c.z1) * 0.5);
      this.group.add(s);
    }
    for (const c of vertCorrs) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.08, Math.max(1, c.z1 - c.z0 - 2)), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set((c.x0 + c.x1) * 0.5, 0.014, (c.z0 + c.z1) * 0.5);
      this.group.add(s);
    }

    // 4. Room floor tints + tasteful subtle interior rugs so every room pops from overhead
    const rugPalette: Record<string, number> = {
      emergency: 0xe8a49c,
      reception: 0x9dbbec,
      pharmacy: 0x94c7a9,
      billing: 0xa2b6e6,
      waiting: 0xd9c5ac,
      washrooms: 0x96c9c7,
      cafeteria: 0xe2b48b,
      insurance: 0x9fb0e3,
      pediatrics: 0x91c2ec,
      lab: 0x8cc2cb,
      lifts: 0x9cb4df,
      "blood-bank": 0xdfa2ad,
      cardiology: 0xdba5b4,
      ecg: 0x8cc3c9,
      icu: 0x96b6e6,
      recovery: 0x96c7aa,
      dental: 0x9cc7c7,
      "opd-1": 0xa1c49d,
      "opd-2": 0xb8aedb,
      skin: 0xe0b2a2,
      radiology: 0x8dbdd6,
      dialysis: 0x8cc4bd,
      physio: 0xa1c997,
      ent: 0xb7acdb,
      eye: 0x94c6b9,
      records: 0xcebda9,
    };
    for (const r of layout.rooms) {
      const rw = r.bounds.x1 - r.bounds.x0;
      const rd = r.bounds.z1 - r.bounds.z0;
      const col = r.floorTint ? new THREE.Color(r.floorTint) : new THREE.Color(0xffffff);
      const rm = new THREE.Mesh(
        new THREE.PlaneGeometry(rw - 0.1, rd - 0.1),
        new THREE.MeshLambertMaterial({ color: col })
      );
      rm.rotation.x = -Math.PI / 2;
      rm.position.set((r.bounds.x0 + r.bounds.x1) * 0.5, 0.01, (r.bounds.z0 + r.bounds.z1) * 0.5);
      this.group.add(rm);

      // Soft decorative department rug in room center (clearly distinguishes rooms from overhead!)
      if (r.category !== "entrance" && r.id !== "pediatrics") {
        const rugCol = rugPalette[r.id];
        if (rugCol) {
          const rug = new THREE.Mesh(
            new THREE.PlaneGeometry(Math.min(5.8, rw * 0.56), Math.min(4.8, rd * 0.48)),
            new THREE.MeshLambertMaterial({ color: rugCol, transparent: true, opacity: 0.42 })
          );
          rug.rotation.x = -Math.PI / 2;
          rug.position.set((r.bounds.x0 + r.bounds.x1) * 0.5, 0.016, (r.bounds.z0 + r.bounds.z1) * 0.5);
          this.group.add(rug);
        }
      }
      // Playful concentric circular rug inside Pediatrics!
      if (r.id === "pediatrics") {
        const rcx = (r.bounds.x0 + r.bounds.x1) * 0.5;
        const rcz = (r.bounds.z0 + r.bounds.z1) * 0.5;
        for (const [rad, cHex, yOff] of [[2.8, 0x8fbbe8, 0.016], [1.9, 0xe79f96, 0.018], [1.0, 0x8ec49e, 0.02]] as const) {
          const disc = new THREE.Mesh(new THREE.CircleGeometry(rad, 24), new THREE.MeshLambertMaterial({ color: cHex }));
          disc.rotation.x = -Math.PI / 2;
          disc.position.set(rcx, yOff, rcz);
          this.group.add(disc);
        }
      }
    }

    // 5. Walls + warm stone baseboards + warm birch top trim
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xfcfaf6 });
    const outerMat = new THREE.MeshLambertMaterial({ color: 0xefeae2 });
    const baseMat = new THREE.MeshLambertMaterial({ color: 0xd0c6b8 });
    const capMat = new THREE.MeshLambertMaterial({ color: 0xe2dad0 });

    for (const w of layout.walls) {
      const yBottom = w.y ?? 0;
      const geo = new THREE.BoxGeometry(w.w, w.h, w.d);
      const mat = w.kind === "outer" ? outerMat : wallMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(w.x, yBottom + w.h * 0.5, w.z);
      this.group.add(mesh);

      // Tiny axis-based Y offset prevents shimmering where perpendicular walls meet
      const axisOff = w.w >= w.d ? 0.002 : 0.0;

      // Subtle architectural cap trim on top of walls
      if (yBottom + w.h >= layout.meta.wallHeight - 0.05) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.02, 0.055, w.d + 0.02), capMat);
        cap.position.set(w.x, yBottom + w.h + 0.028 + axisOff, w.z);
        this.group.add(cap);
      }

      // Baseboard plinth along ground-level walls for crisp grounding
      if (yBottom < 0.05) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.025, 0.14, w.d + 0.025), baseMat);
        plinth.position.set(w.x, 0.07 + axisOff * 0.5, w.z);
        this.group.add(plinth);
      }
    }

    // Subtle architectural corridor pilasters along horizontal walls (auto-skip doors & wall fixtures!)
    const pilasterMat = new THREE.MeshLambertMaterial({ color: 0xe2e6ee });
    const wallFixtures: Array<{ x: number; z: number; r: number }> = [];
    for (const r of layout.rooms) wallFixtures.push({ x: r.door.x, z: r.door.z, r: r.door.width * 0.5 + 0.9 });
    for (const k of layout.qrKiosks ?? []) {
      if (k.mounted === "wall") wallFixtures.push({ x: k.x, z: k.z, r: 0.9 });
    }
    for (const p of layout.landmarks?.paintings ?? []) wallFixtures.push({ x: p.x, z: p.z, r: p.w * 0.5 + 0.4 });
    for (const cl of layout.landmarks?.clocks ?? []) wallFixtures.push({ x: cl.x, z: cl.z, r: 0.6 });
    const pilGeo = new THREE.BoxGeometry(0.16, layout.meta.wallHeight - 0.1, 0.06);
    for (const pz of [-25.86, -22.14, -9.86, -6.14, 6.14, 9.86, 22.14, 25.86]) {
      for (const px of [-28, -20, -12, -4, 4, 12, 20, 28]) {
        if (wallFixtures.some((f) => Math.hypot(f.x - px, f.z - pz) < f.r)) continue;
        const pil = new THREE.Mesh(pilGeo, pilasterMat);
        pil.position.set(px, (layout.meta.wallHeight - 0.1) * 0.5, pz);
        this.group.add(pil);
      }
    }

    // Sleek glass main entrance doors behind spawn point (driven from layout.landmarks!)
    const gd = layout.landmarks?.glassDoors ?? { x: 0, z: layout.meta.bounds.z1 - 0.18, width: 4.6 };
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xdce7ff, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const frameMat = new THREE.MeshLambertMaterial({ color: 0xc2c8d2 });
    const entGlass = new THREE.Mesh(new THREE.PlaneGeometry(gd.width, 2.22), glassMat);
    entGlass.position.set(gd.x, 1.11, gd.z);
    const entMullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.22, 0.08), frameMat);
    entMullion.position.set(gd.x, 1.11, gd.z);
    const entBarMat = new THREE.MeshLambertMaterial({ color: 0x4a4a4a });
    const entBarL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.12), entBarMat);
    entBarL.position.set(gd.x - 0.22, 1.05, gd.z - 0.06);
    const entBarR = entBarL.clone();
    entBarR.position.x = gd.x + 0.22;
    this.group.add(entGlass, entMullion, entBarL, entBarR);

    // 6. Readable door signs above every room doorway (color-coded header bars per department!)
    const jambMat = new THREE.MeshLambertMaterial({ color: 0xbfa992 });
    const dispPlateMat = new THREE.MeshLambertMaterial({ color: 0xd5cec4 });
    const dispBodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const dispCapMat = new THREE.MeshLambertMaterial({ color: 0x2e8b99 });
    const signColorFor = (r: FloorLayout["rooms"][number]): string => {
      if (r.id === "emergency" || r.id === "blood-bank" || r.id === "cardiology") return "#D65A50";
      if (r.category === "diagnostic") return "#2A828F";
      if (r.category === "dining") return "#C86D4A";
      if (r.id === "pharmacy" || r.id === "recovery" || r.id === "physio" || r.id === "opd-1") return "#3B8A66";
      if (r.id === "opd-2" || r.id === "ent") return "#755E96";
      return "#1854C8";
    };
    for (const r of layout.rooms) {
      const signGroup = this.createDoorSign(r.sign.text, r.category === "entrance", signColorFor(r));
      signGroup.position.set(r.sign.x, r.sign.y, r.sign.z);
      signGroup.rotation.y = r.sign.rotY;
      this.group.add(signGroup);

      // Crisp light brushed-aluminum door frame posts + flush top transom bar
      const jGeo = new THREE.BoxGeometry(0.08, 2.25, 0.34);
      const j1 = new THREE.Mesh(jGeo, jambMat);
      const j2 = new THREE.Mesh(jGeo, jambMat);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(r.door.width, 0.08, 0.34), jambMat);
      const off = r.door.width * 0.5 - 0.04;
      if (Math.abs(r.door.nz) > 0.5) {
        j1.position.set(r.door.x - off, 1.125, r.door.z);
        j2.position.set(r.door.x + off, 1.125, r.door.z);
        topBar.position.set(r.door.x, 2.21, r.door.z);
      } else {
        j1.rotation.y = Math.PI / 2;
        j2.rotation.y = Math.PI / 2;
        topBar.rotation.y = Math.PI / 2;
        j1.position.set(r.door.x, 1.125, r.door.z - off);
        j2.position.set(r.door.x, 1.125, r.door.z + off);
        topBar.position.set(r.door.x, 2.21, r.door.z);
      }
      this.group.add(j1, j2, topBar);

      // Wall-mounted hand-sanitizer dispenser with flush mounting backplate beside each room doorway
      if (r.category !== "entrance") {
        const disp = new THREE.Group();
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.27, 0.025), dispPlateMat);
        plate.position.z = -0.032;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.21, 0.075), dispBodyMat);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.048, 0.08), dispCapMat);
        cap.position.y = 0.095;
        disp.add(plate, body, cap);
        const sideShift = r.door.width * 0.5 + 0.34;
        if (Math.abs(r.door.nz) > 0.5) {
          disp.position.set(r.door.x + sideShift, 1.24, r.door.z + r.door.nz * 0.18);
          if (r.door.nz < 0) disp.rotation.y = Math.PI;
        } else {
          disp.rotation.y = r.door.nx > 0 ? Math.PI / 2 : -Math.PI / 2;
          disp.position.set(r.door.x + r.door.nx * 0.18, 1.24, r.door.z + sideShift);
        }
        this.group.add(disp);
      }
    }

    // 7. Minimal low-poly furniture props (counters, benches, desks, lifts, plants — strictly grey/white/blue)
    this.buildProps(layout);

    // 8. Entrance QR Pedestal + wall-mounted QR banners across every corridor wing
    this.buildQrKiosks(layout);

    // 9. Distinctive corridor landmarks loaded directly from hospital.json
    this.buildLandmarks(layout);
  }

  private createArtworkTexture(style: number): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 360;
    const ctx = c.getContext("2d")!;
    // Crisp off-white museum mat
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, 512, 360);
    ctx.strokeStyle = "#E8E8E8";
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, 464, 312);

    ctx.save();
    ctx.beginPath();
    ctx.rect(34, 34, 444, 292);
    ctx.clip();
    ctx.fillStyle = "#F4F7FC";
    ctx.fillRect(34, 34, 444, 292);

    if (style === 0) {
      // "Meadow Horizon" — sage hills, cobalt sun, terracotta ridge
      ctx.fillStyle = "#DCEBF5";
      ctx.fillRect(34, 34, 444, 175);
      ctx.fillStyle = "#D65A50";
      ctx.beginPath(); ctx.arc(348, 122, 46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#5B9E70";
      ctx.beginPath(); ctx.moveTo(34, 260); ctx.lineTo(175, 138); ctx.lineTo(328, 260); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#2A828F";
      ctx.beginPath(); ctx.moveTo(190, 290); ctx.lineTo(352, 166); ctx.lineTo(478, 290); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#C97A57";
      ctx.fillRect(34, 270, 444, 56);
    } else if (style === 1) {
      // "Three Arches" — bold coral, teal & cobalt Bauhaus print
      ctx.fillStyle = "#FAF7F2"; ctx.fillRect(34, 34, 444, 292);
      ctx.fillStyle = "#D65A50";
      ctx.beginPath(); ctx.arc(130, 200, 62, Math.PI, 0); ctx.lineTo(192, 326); ctx.lineTo(68, 326); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#3B8C66";
      ctx.beginPath(); ctx.arc(256, 150, 66, Math.PI, 0); ctx.lineTo(322, 326); ctx.lineTo(190, 326); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#1854C8";
      ctx.beginPath(); ctx.arc(382, 224, 60, Math.PI, 0); ctx.lineTo(442, 326); ctx.lineTo(322, 326); ctx.closePath(); ctx.fill();
    } else if (style === 2) {
      // "Concentric Calm" — blush, sage, teal & cobalt ripples
      ctx.fillStyle = "#FAF7F2"; ctx.fillRect(34, 34, 444, 292);
      const cx = 256, cy = 180;
      const cols = ["#DCEBF5", "#8AC4B8", "#D9756C", "#5B9E70", "#1854C8"];
      [130, 98, 68, 40, 18].forEach((r, i) => {
        ctx.fillStyle = cols[i];
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      });
    } else if (style === 3) {
      // "Color Blocks" — warm modern studio study (no gold/yellow)
      ctx.fillStyle = "#FAF7F2"; ctx.fillRect(34, 34, 444, 292);
      ctx.fillStyle = "#2A828F"; ctx.fillRect(66, 62, 162, 236);
      ctx.fillStyle = "#C97A57"; ctx.fillRect(248, 62, 198, 108);
      ctx.fillStyle = "#755E96"; ctx.fillRect(248, 190, 92, 108);
      ctx.fillStyle = "#67AD6E"; ctx.fillRect(358, 190, 88, 108);
    } else if (style === 4) {
      // "Coastal Waves" — vibrant calm horizontal bands
      ctx.fillStyle = "#FAF7F2"; ctx.fillRect(34, 34, 444, 292);
      const cols = ["#80AAFF", "#2A828F", "#5B9E70", "#C97A57", "#D65A50"];
      cols.forEach((col, i) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 18;
        ctx.beginPath();
        for (let x = 20; x <= 490; x += 12) {
          const y = 92 + i * 48 + Math.sin((x + i * 50) * 0.022) * 14;
          if (x === 20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      });
    } else {
      // "Botanical Steps" — sage, coral, plum & cobalt modernism
      ctx.fillStyle = "#FAF7F2"; ctx.fillRect(34, 34, 444, 292);
      const stripes = [
        [34, 250, 180, 76, "#755E96"],
        [134, 188, 220, 62, "#3B8C66"],
        [224, 126, 220, 62, "#D65A50"],
        [304, 64, 174, 62, "#1854C8"],
      ] as const;
      for (const [x, y, w, h, col] of stripes) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, w, h);
      }
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  private buildLandmarks(layout: FloorLayout): void {
    const lm = layout.landmarks;
    if (!lm) return;

    const frameMat = new THREE.MeshLambertMaterial({ color: 0x0a0a0a });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const slateMat = new THREE.MeshLambertMaterial({ color: 0x9a9a9a });
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x1854c8 });
    const waterBottleMat = new THREE.MeshBasicMaterial({ color: 0xdce7ff, transparent: true, opacity: 0.78 });
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.09, depthWrite: false });

    // Cache the 6 procedural gallery textures instead of recreating per painting
    const artTextures = [0, 1, 2, 3, 4, 5].map((s) => this.createArtworkTexture(s));

    // 1. Framed minimalist gallery paintings (matches PhoneMapRenderer 1:1!)
    for (const art of lm.paintings) {
      const g = new THREE.Group();
      g.position.set(art.x, 1.52, art.z);
      g.rotation.y = art.rotY;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(art.w + 0.1, art.h + 0.1, 0.055), frameMat);
      const canvas = new THREE.Mesh(
        new THREE.PlaneGeometry(art.w, art.h),
        new THREE.MeshBasicMaterial({ map: artTextures[art.style % artTextures.length] })
      );
      canvas.position.z = 0.03;
      g.add(frame, canvas);
      this.group.add(g);
    }

    // 2. Minimalist analog wall clocks at entrance & intersections
    for (const cl of lm.clocks) {
      const g = new THREE.Group();
      g.position.set(cl.x, 2.15, cl.z);
      g.rotation.y = cl.rotY;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 24), frameMat);
      rim.rotation.x = Math.PI / 2;
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.24, 24), whiteMat);
      face.position.z = 0.028;
      const hHand = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.01), frameMat);
      hHand.position.set(0.03, 0.04, 0.036);
      hHand.rotation.z = -0.6;
      const mHand = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.17, 0.01), blueMat);
      mHand.position.set(-0.04, 0.06, 0.04);
      mHand.rotation.z = 0.65;
      g.add(rim, face, hHand, mHand);
      this.group.add(g);
    }

    // 3. Water dispenser stations tucked cleanly against corridor walls
    for (const wc of lm.waterCoolers) {
      const g = new THREE.Group();
      g.position.set(wc.x, 0, wc.z);
      g.rotation.y = wc.rotY;
      const sh = new THREE.Mesh(new THREE.CircleGeometry(0.32, 14), shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.02;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.96, 0.34), whiteMat);
      cab.position.y = 0.48;
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.12), slateMat);
      tray.position.set(0, 0.68, 0.16);
      const tap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), blueMat);
      tap.position.set(0, 0.82, 0.17);
      const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.44, 14), waterBottleMat);
      jug.position.y = 1.18;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), blueMat);
      cap.position.y = 1.42;
      g.add(sh, cab, tray, tap, jug, cap);
      this.group.add(g);
    }

    // 4. Slim warm oak corridor waiting benches tucked flush against spine walls
    const oakMat = new THREE.MeshLambertMaterial({ color: 0xc99c72 });
    const cushionMat = new THREE.MeshLambertMaterial({ color: 0x5c946e });
    for (const b of lm.corridorBenches) {
      const g = new THREE.Group();
      g.position.set(b.x, 0, b.z);
      g.rotation.y = b.rotY;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.48), oakMat);
      seat.position.y = 0.44;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.05, 0.4), cushionMat);
      pad.position.y = 0.5;
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.42), slateMat);
      l1.position.set(-0.78, 0.21, 0);
      const l2 = l1.clone();
      l2.position.x = 0.78;
      g.add(seat, pad, l1, l2);
      this.group.add(g);
    }
  }

  private createTileTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#E1E6EE";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 128, 128);
    ctx.strokeRect(128, 0, 128, 128);
    ctx.strokeRect(0, 128, 128, 128);
    ctx.strokeRect(128, 128, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createDoorSign(label: string, isEntrance: boolean, barHex = "#1854C8"): THREE.Group {
    const g = new THREE.Group();
    const w = 1.9;
    const h = 0.44;
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.05),
      new THREE.MeshLambertMaterial({ color: 0xffffff })
    );
    g.add(backing);

    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = isEntrance ? "#1854C8" : "#FFFFFF";
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = isEntrance ? "#FFFFFF" : barHex;
    ctx.fillRect(0, 0, 512, isEntrance ? 10 : 18);
    ctx.strokeStyle = "#E4DED5";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 506, 122);

    ctx.fillStyle = isEntrance ? "#FFFFFF" : "#0A0A0A";
    ctx.font = '600 54px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 256, 72);

    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.02, h - 0.02),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.z = 0.028;
    g.add(face);
    return g;
  }

  private buildProps(layout: FloorLayout): void {
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const slateMat = new THREE.MeshLambertMaterial({ color: 0x7b828e });
    const inkMat = new THREE.MeshLambertMaterial({ color: 0x383e47 });
    const oakMat = new THREE.MeshLambertMaterial({ color: 0xc99c72 });
    const walnutMat = new THREE.MeshLambertMaterial({ color: 0x8a6443 });
    const terraMat = new THREE.MeshLambertMaterial({ color: 0xc97b57 });
    const soilMat = new THREE.MeshLambertMaterial({ color: 0x5c4636 });
    const leafDark = new THREE.MeshLambertMaterial({ color: 0x4b9055 });
    const leafLight = new THREE.MeshLambertMaterial({ color: 0x67ad6e });
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x1854c8 });
    const coralMat = new THREE.MeshLambertMaterial({ color: 0xd65a50 });
    const sageMat = new THREE.MeshLambertMaterial({ color: 0x4e9468 });
    const tealMat = new THREE.MeshLambertMaterial({ color: 0x2e8b99 });
    const lineMat = new THREE.MeshLambertMaterial({ color: 0xe6e2da });
    const cushionCols = [0x5c946e, 0xd67465, 0x5c91cc];

    for (const p of layout.props) {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.rotY;

      if (p.kind === "counter") {
        const w = p.w ?? 4.0;
        const d = p.d ?? 1.0;
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.95, d), whiteMat);
        base.position.y = 0.475;
        const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.08, d + 0.14), oakMat);
        top.position.y = 0.99;
        // Color-code counter front strip by wing position
        const stripMat = p.x < -18 ? coralMat : (p.z > 28 && p.x > 0 && p.x < 16) ? sageMat : p.x > 18 && p.z < 20 ? tealMat : blueMat;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d + 0.025), stripMat);
        strip.position.y = 0.78;
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(w + 0.5, d + 0.5),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.08, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.019;
        g.add(sh, base, top, strip);
      } else if (p.kind === "bench") {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.09, 0.65), oakMat);
        seat.position.y = 0.46;
        const cCol = cushionCols[Math.abs(Math.round(p.x + p.z)) % cushionCols.length];
        const pad = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.08, 0.56), new THREE.MeshLambertMaterial({ color: cCol }));
        pad.position.y = 0.535;
        const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.56), walnutMat);
        leg1.position.set(-0.9, 0.22, 0);
        const leg2 = leg1.clone();
        leg2.position.x = 0.9;
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(2.45, 0.88),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.08, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.019;
        g.add(sh, seat, pad, leg1, leg2);
      } else if (p.kind === "desk") {
        const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 1.0), oakMat);
        top.position.y = 0.76;
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.9), slateMat);
        legL.position.set(-0.9, 0.37, 0);
        const legR = legL.clone();
        legR.position.x = 0.9;
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.04), inkMat);
        screen.position.set(0, 1.06, -0.2);
        // Cute tiny green desk planter brings warmth into every consultation room
        const dPot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.14, 8), terraMat);
        dPot.position.set(0.68, 0.86, 0.15);
        const dLeaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), leafLight);
        dLeaf.position.set(0.68, 0.99, 0.15);
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(2.25, 1.2),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.08, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.019;
        g.add(sh, top, legL, legR, screen, dPot, dLeaf);
      } else if (p.kind === "liftDoor") {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.38, 0.08), slateMat);
        frame.position.set(0, 1.19, 0.0);
        const interior = new THREE.Mesh(new THREE.BoxGeometry(1.92, 2.15, 0.02), new THREE.MeshBasicMaterial({ color: 0x1a1d22 }));
        interior.position.set(0, 1.075, 0.052);
        const panelL = new THREE.Mesh(new THREE.BoxGeometry(0.94, 2.15, 0.04), lineMat);
        panelL.position.set(-0.48, 1.075, 0.085);
        const panelR = panelL.clone();
        panelR.position.x = 0.48;
        const badge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0x1854c8 }));
        badge.position.set(0, 2.28, 0.095);
        g.add(frame, interior, panelL, panelR, badge);
        this.liftDoors.push({
          left: panelL,
          right: panelR,
          light: badge,
          phase: this.liftDoors.length * 0.48,
        });
      } else if (p.kind === "plant") {
        // Lush layered green plant inside a warm terracotta pot
        const sh = new THREE.Mesh(
          new THREE.CircleGeometry(0.42, 16),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.1, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.02;
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.21, 0.48, 10), terraMat);
        pot.position.y = 0.24;
        const soil = new THREE.Mesh(new THREE.CircleGeometry(0.24, 10), soilMat);
        soil.rotation.x = -Math.PI / 2;
        soil.position.y = 0.485;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.56, 6), walnutMat);
        stem.position.y = 0.68;
        const crown1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), leafDark);
        crown1.position.y = 1.08;
        const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), leafLight);
        crown2.position.set(0.14, 1.24, 0.1);
        g.add(sh, pot, soil, stem, crown1, crown2);
      }

      this.group.add(g);
    }

    // Minimalist round oak cafe tables + colorful sage/terracotta chairs + tiny cups in Cafeteria
    const chairCols = [sageMat, terraMat];
    for (const tbl of layout.landmarks?.cafeTables ?? []) {
      const t = new THREE.Group();
      t.position.set(tbl.x, 0, tbl.z);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.07, 16), oakMat);
      top.position.y = 0.74;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.72, 8), walnutMat);
      stem.position.y = 0.36;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.05, 12), slateMat);
      foot.position.y = 0.025;
      const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.09, 8), whiteMat);
      cup1.position.set(-0.24, 0.82, 0.14);
      const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.09, 8), coralMat);
      cup2.position.set(0.2, 0.82, -0.18);
      t.add(top, stem, foot, cup1, cup2);
      // 4 colorful cafe chairs tucked evenly around each table
      [[0, -1.08], [0, 1.08], [-1.08, 0], [1.08, 0]].forEach(([cx, cz], idx) => {
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.42), chairCols[idx % 2]);
        ch.position.set(cx, 0.22, cz);
        t.add(ch);
      });
      this.group.add(t);
    }

    // Colorful patient care beds inside Emergency, Recovery, ICU Lobby & Dialysis (tucked safely clear of door nodes!)
    const bedSpots: Array<{ x: number; z: number; rotY: number; blanket: number }> = [
      { x: -20.2, z: 30.8, rotY: Math.PI / 2, blanket: 0xd96b64 },  // Emergency bay (clear of counter)
      { x: 21.0, z: -12.8, rotY: Math.PI / 2, blanket: 0x5c946e },  // Recovery bed 1 (south wall)
      { x: 25.0, z: -12.8, rotY: Math.PI / 2, blanket: 0x5c946e },  // Recovery bed 2 (south wall)
      { x: -40.2, z: 3.6, rotY: Math.PI / 2, blanket: 0x2e8b99 },   // Dialysis bay 1 (clear of desk)
      { x: -40.2, z: -3.6, rotY: Math.PI / 2, blanket: 0x2e8b99 },  // Dialysis bay 2 (clear of desk)
      { x: 11.4, z: -13.2, rotY: Math.PI / 2, blanket: 0x4b89cf },  // ICU Lobby care bay
    ];
    for (const bd of bedSpots) {
      const b = new THREE.Group();
      b.position.set(bd.x, 0, bd.z);
      b.rotation.y = bd.rotY;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 2.2), walnutMat);
      frame.position.y = 0.21;
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 2.08), whiteMat);
      mattress.position.y = 0.5;
      const blanket = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.14, 1.32),
        new THREE.MeshLambertMaterial({ color: bd.blanket })
      );
      blanket.position.set(0, 0.55, 0.34);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.38), lineMat);
      pillow.position.set(0, 0.62, -0.74);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.85, 0.1), oakMat);
      head.position.set(0, 0.425, -1.1);
      b.add(frame, mattress, blanket, pillow, head);
      this.group.add(b);
    }
  }

  private buildQrKiosks(layout: FloorLayout): void {
    const kiosks = layout.qrKiosks && layout.qrKiosks.length > 0 ? layout.qrKiosks : [layout.qrPoster];
    kiosks.forEach((k, idx) => {
      this.buildSingleQrKiosk(k, layout.meta.floorLabel, idx === 0);
    });
  }

  private buildSingleQrKiosk(
    q: FloorLayout["qrPoster"],
    floorLabel: string,
    isPrimary: boolean
  ): void {
    const isWall = q.mounted === "wall";
    const g = new THREE.Group();
    g.position.set(q.x, q.y, q.z);
    g.rotation.y = q.rotY;

    if (isWall) {
      // Sleek wall-mounted QR kiosk bezel (flush on wall, zero floor clutter)
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(q.width + 0.08, q.height + 0.08, 0.055),
        new THREE.MeshLambertMaterial({ color: 0x0a0a0a })
      );
      frame.position.set(0, 1.48, 0.028);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(q.width, q.height, 0.04),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      board.position.set(0, 1.48, 0.045);
      g.add(frame, board);
    } else {
      // Sleek freestanding steel pedestal (pole sits BEHIND board so it never pokes through the QR face!)
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.05, 0.44),
        new THREE.MeshLambertMaterial({ color: 0x4a4a4a })
      );
      base.position.set(0, 0.025, -0.04);
      const pole = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 1.25, 0.06),
        new THREE.MeshLambertMaterial({ color: 0x9a9a9a })
      );
      pole.position.set(0, 0.625, -0.065);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(q.width, q.height, 0.06),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      board.position.y = 1.48;
      g.add(base, pole, board);
    }

    // High-contrast QR Kiosk texture with kiosk name & floor label
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 736;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, 512, 736);
    ctx.strokeStyle = "#E8E8E8";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 728);

    // Top brand blue strip
    ctx.fillStyle = "#1854C8";
    ctx.fillRect(0, 0, 512, 112);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '600 54px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("areyos", 256, 58);

    ctx.fillStyle = "#0A0A0A";
    ctx.font = '600 32px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillText("Scan for directions", 256, 174);

    // Crisp deterministic QR graphic (seeded slightly per kiosk label)
    const size = 21;
    const cell = 15;
    const ox = Math.floor((512 - size * cell) / 2);
    const oy = 224;
    let seed = 1854 + (q.label?.length ?? 0) * 97 + Math.round(q.x * 13 + q.z * 7);
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed >>> 24) & 1;
    };
    ctx.fillStyle = "#0A0A0A";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tl = x < 7 && y < 7;
        const tr = x >= size - 7 && y < 7;
        const bl = x < 7 && y >= size - 7;
        let on = false;
        if (tl || tr || bl) {
          const lx = tl || bl ? x : x - (size - 7);
          const ly = tl || tr ? y : y - (size - 7);
          on = lx === 0 || lx === 6 || ly === 0 || ly === 6 || (lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4);
        } else if (x === 7 || y === 7 || (x === size - 8 && y < 8) || (y === size - 8 && x < 8)) {
          on = false;
        } else {
          on = rand() === 1;
        }
        if (on) ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
      }
    }

    // Corner scan brackets in Brand Blue
    ctx.strokeStyle = "#1854C8";
    ctx.lineWidth = 8;
    const pad = 18;
    const bl = 34;
    const bx1 = ox - pad, by1 = oy - pad, bx2 = ox + size * cell + pad, by2 = oy + size * cell + pad;
    [
      [[bx1, by1 + bl], [bx1, by1], [bx1 + bl, by1]],
      [[bx2 - bl, by1], [bx2, by1], [bx2, by1 + bl]],
      [[bx1, by2 - bl], [bx1, by2], [bx1 + bl, by2]],
      [[bx2 - bl, by2], [bx2, by2], [bx2, by2 - bl]],
    ].forEach((pts) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.stroke();
    });

    ctx.fillStyle = "#4A4A4A";
    ctx.font = '500 24px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${q.label || "Directory"} · ${floorLabel}`, 256, 616);
    ctx.fillStyle = "#9A9A9A";
    ctx.font = '400 20px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillText("No app · No sign-up", 256, 660);

    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(q.width - 0.02, q.height - 0.02),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.set(0, 1.48, isWall ? 0.068 : 0.032);
    g.add(face);

    if (isPrimary) {
      const qrPulse = new THREE.Mesh(
        new THREE.RingGeometry(0.56, 0.66, 32),
        new THREE.MeshBasicMaterial({
          color: 0x1854c8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        })
      );
      qrPulse.rotation.x = -Math.PI / 2;
      qrPulse.position.set(0, 0.03, isWall ? 0.55 : 0.05);
      g.add(qrPulse);
      this.qrPulseRing = qrPulse;
      this.qrPosterMesh = face;
    }

    if (!isWall) {
      const qrShadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.54, 20),
        new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.09, depthWrite: false })
      );
      qrShadow.rotation.x = -Math.PI / 2;
      qrShadow.position.set(0, 0.022, -0.02);
      g.add(qrShadow);
    } else {
      // Subtle floor strip cue right beneath wall QR kiosk so visitors notice it from afar
      const cue = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.08),
        new THREE.MeshBasicMaterial({ color: 0x1854c8, transparent: true, opacity: 0.32, depthWrite: false })
      );
      cue.rotation.x = -Math.PI / 2;
      cue.position.set(0, 0.022, 0.24);
      g.add(cue);
    }

    this.group.add(g);
  }
}
