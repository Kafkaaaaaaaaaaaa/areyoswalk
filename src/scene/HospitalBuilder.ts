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

    // 1. Subtle exterior studio apron so cutaway edges sit grounded
    const apronMat = new THREE.MeshLambertMaterial({ color: 0xf4f4f6 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(floorW + 18, 0.25, floorD + 18), apronMat);
    apron.position.set(cx, -0.35, cz);
    this.group.add(apron);

    // 2. Main hospital slab with subtle clean tile texture (1 tiny procedural canvas texture!)
    const tileTex = this.createTileTexture();
    tileTex.repeat.set(floorW / 4, floorD / 4);
    const floorMat = new THREE.MeshLambertMaterial({ map: tileTex });
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(floorW, floorD), floorMat);
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(cx, 0, cz);
    this.group.add(slab);

    // 3. Non-overlapping corridor floor strips (zero coplanar z-fighting on mobile GPUs!)
    const corrMat = new THREE.MeshLambertMaterial({ color: 0xe9edf3 });
    const horizCorrs = [
      { x0: -18, z0: -14, x1: 18, z1: -10 },
      { x0: -18, z0: -2, x1: 18, z1: 2 },
      { x0: -18, z0: 10, x1: 18, z1: 14 },
    ];
    const vertCorrSegs = [
      // West vertical connectors
      { x0: -18, z0: -10, x1: -14, z1: -2 },
      { x0: -18, z0: 2, x1: -14, z1: 10 },
      // Center vertical connectors + foyer
      { x0: -2, z0: -10, x1: 2, z1: -2 },
      { x0: -2, z0: 2, x1: 2, z1: 10 },
      { x0: -2, z0: 14, x1: 2, z1: 21.8 },
      // East vertical connectors
      { x0: 14, z0: -10, x1: 18, z1: -2 },
      { x0: 14, z0: 2, x1: 18, z1: 10 },
    ];
    for (const c of [...horizCorrs, ...vertCorrSegs]) {
      const cw = c.x1 - c.x0;
      const cd = c.z1 - c.z0;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), corrMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((c.x0 + c.x1) * 0.5, 0.008, (c.z0 + c.z1) * 0.5);
      this.group.add(m);
    }

    // Center corridor subtle hairline guiding stripe (staggered Y prevents junction z-fighting)
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xdce2ec });
    for (const z of [-12, 0, 12]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.08), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0.012, z);
      this.group.add(s);
    }
    for (const x of [-16, 0, 16]) {
      const len = x === 0 ? 34 : 26;
      const czLine = x === 0 ? 4 : 0;
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.08, len), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(x, 0.014, czLine);
      this.group.add(s);
    }

    // 4. Room floor tints (subtle neutral/light-blue shading)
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
    }

    // 5. Walls + crisp baseboards + top trim (clean bright white & light grey hospital interior)
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xfafbfd });
    const outerMat = new THREE.MeshLambertMaterial({ color: 0xf0f3f7 });
    const baseMat = new THREE.MeshLambertMaterial({ color: 0xcbd2dd });
    const capMat = new THREE.MeshLambertMaterial({ color: 0xe0e4ec });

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

    // Crisp subtle corridor pilasters along horizontal walls (adds rhythm without blocking foyer QR stand)
    const pilasterMat = new THREE.MeshLambertMaterial({ color: 0xe2e6ee });
    const pilasterCoords: Array<[number, number]> = [
      [-12, -10.14], [-4, -10.14], [4, -10.14], [12, -10.14],
      [-12, -1.86], [-4, -1.86], [4, -1.86], [12, -1.86],
      [-12, 1.86], [-4, 1.86], [4, 1.86], [12, 1.86],
      [-12, 10.14], [-4, 10.14], [4, 10.14], [12, 10.14],
    ];
    for (const [px, pz] of pilasterCoords) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.16, layout.meta.wallHeight - 0.1, 0.06), pilasterMat);
      pil.position.set(px, (layout.meta.wallHeight - 0.1) * 0.5, pz);
      this.group.add(pil);
    }

    // Sleek glass main entrance doors behind spawn point (gives authentic clinic framing!)
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xdce7ff, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const frameMat = new THREE.MeshLambertMaterial({ color: 0xc2c8d2 });
    const entGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.22), glassMat);
    entGlass.position.set(0, 1.11, 21.82);
    const entMullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.22, 0.08), frameMat);
    entMullion.position.set(0, 1.11, 21.82);
    const entBarL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.12), new THREE.MeshLambertMaterial({ color: 0x4a4a4a }));
    entBarL.position.set(-0.22, 1.05, 21.76);
    const entBarR = entBarL.clone();
    entBarR.position.x = 0.22;
    this.group.add(entGlass, entMullion, entBarL, entBarR);

    // 6. Readable door signs above every room doorway (sharp CanvasTexture, brand blue bar)
    for (const r of layout.rooms) {
      const signGroup = this.createDoorSign(r.sign.text, r.category === "entrance");
      signGroup.position.set(r.sign.x, r.sign.y, r.sign.z);
      signGroup.rotation.y = r.sign.rotY;
      this.group.add(signGroup);

      // Crisp light brushed-aluminum door frame posts + flush top transom bar (no lintel z-fighting)
      const jambMat = new THREE.MeshLambertMaterial({ color: 0xc2c8d2 });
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

      // Tiny wall-mounted hand-sanitizer dispenser with flush mounting backplate beside each room doorway
      if (r.category !== "entrance") {
        const disp = new THREE.Group();
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.27, 0.025), new THREE.MeshLambertMaterial({ color: 0xcbd2dd }));
        plate.position.z = -0.032;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.21, 0.075), new THREE.MeshLambertMaterial({ color: 0xffffff }));
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.048, 0.08), new THREE.MeshLambertMaterial({ color: 0x1854c8 }));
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

    // 8. Entrance QR Poster + wall-mounted QR kiosks across every wing & lift lobby
    this.buildQrKiosks(layout);

    // 9. Distinctive corridor landmarks (paintings vary per floor so each level has its own feel!)
    this.buildLandmarks(layout.meta.floorIndex ?? 0);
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
      // "Horizon Blue" — layered geometric landscape
      ctx.fillStyle = "#DCE7FF";
      ctx.fillRect(34, 34, 444, 170);
      ctx.fillStyle = "#1854C8";
      ctx.beginPath(); ctx.arc(348, 122, 48, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#80AAFF";
      ctx.beginPath(); ctx.moveTo(34, 250); ctx.lineTo(175, 136); ctx.lineTo(320, 250); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#0A0A0A";
      ctx.beginPath(); ctx.moveTo(190, 290); ctx.lineTo(345, 168); ctx.lineTo(478, 290); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#4A4A4A";
      ctx.fillRect(34, 270, 444, 56);
    } else if (style === 1) {
      // "Three Arches" — bold Bauhaus hospital foyer print
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(34, 34, 444, 292);
      ctx.fillStyle = "#1854C8";
      ctx.beginPath(); ctx.arc(130, 200, 62, Math.PI, 0); ctx.lineTo(192, 326); ctx.lineTo(68, 326); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#80AAFF";
      ctx.beginPath(); ctx.arc(256, 150, 66, Math.PI, 0); ctx.lineTo(322, 326); ctx.lineTo(190, 326); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#0A0A0A";
      ctx.beginPath(); ctx.arc(382, 224, 60, Math.PI, 0); ctx.lineTo(442, 326); ctx.lineTo(322, 326); ctx.closePath(); ctx.fill();
    } else if (style === 2) {
      // "Concentric Rings" — MRI / calm ripple study
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(34, 34, 444, 292);
      const cx = 256, cy = 180;
      [130, 98, 68, 40, 16].forEach((r, i) => {
        ctx.fillStyle = i % 2 === 0 ? (i === 0 ? "#E8E8E8" : i === 2 ? "#80AAFF" : "#0A0A0A") : "#FFFFFF";
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = "#1854C8";
      ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill();
    } else if (style === 3) {
      // "Grid Study" — architectural composition
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(34, 34, 444, 292);
      ctx.fillStyle = "#1854C8"; ctx.fillRect(66, 62, 162, 236);
      ctx.fillStyle = "#80AAFF"; ctx.fillRect(248, 62, 198, 108);
      ctx.fillStyle = "#0A0A0A"; ctx.fillRect(248, 190, 92, 108);
      ctx.fillStyle = "#CBD2DD"; ctx.fillRect(358, 190, 88, 108);
    } else if (style === 4) {
      // "Quiet Waves" — minimal horizontal bands
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(34, 34, 444, 292);
      const cols = ["#DCE7FF", "#80AAFF", "#1854C8", "#4A4A4A", "#0A0A0A"];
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
      // "Diagonal Steps" — crisp monochrome & blue modernism
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(34, 34, 444, 292);
      const stripes = [
        [34, 250, 180, 76, "#0A0A0A"],
        [134, 188, 220, 62, "#4A4A4A"],
        [224, 126, 220, 62, "#80AAFF"],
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

  private buildLandmarks(floorIndex = 0): void {
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x0a0a0a });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const slateMat = new THREE.MeshLambertMaterial({ color: 0x9a9a9a });
    const lineMat = new THREE.MeshLambertMaterial({ color: 0xe2e6ee });
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x1854c8 });
    const waterBottleMat = new THREE.MeshBasicMaterial({ color: 0xdce7ff, transparent: true, opacity: 0.78 });

    // 1. Framed minimalist gallery paintings positioned flush on corridor walls (matches PhoneMapRenderer!)
    const paintings: Array<{ x: number; z: number; rotY: number; w: number; h: number; style: number }> = [
      { x: -1.86, z: 17.5, rotY: Math.PI / 2, w: 1.8, h: 1.26, style: 1 },   // Entrance foyer ("Three Arches")
      { x: 0.0, z: -13.86, rotY: 0, w: 2.6, h: 1.65, style: 0 },             // North spine hero ("Horizon Blue")
      { x: -17.86, z: 0.0, rotY: Math.PI / 2, w: 2.3, h: 1.5, style: 2 },    // West end central ("Concentric Rings")
      { x: 17.86, z: 0.0, rotY: -Math.PI / 2, w: 2.3, h: 1.5, style: 3 },    // East end central ("Grid Study")
      { x: -5.4, z: -1.86, rotY: 0, w: 1.65, h: 1.18, style: 4 },            // Central Hub NW ("Quiet Waves")
      { x: 5.4, z: 1.86, rotY: Math.PI, w: 1.65, h: 1.18, style: 5 },        // Central Hub SE ("Diagonal Steps")
      { x: -14.14, z: -4.2, rotY: -Math.PI / 2, w: 1.8, h: 1.25, style: 2 }, // Opposite Radiology
      { x: 14.14, z: 5.5, rotY: Math.PI / 2, w: 1.8, h: 1.25, style: 3 },    // Opposite Billing
      { x: -5.5, z: -10.14, rotY: Math.PI, w: 1.65, h: 1.18, style: 0 },     // North corridor west
      { x: 5.5, z: 10.14, rotY: 0, w: 1.65, h: 1.18, style: 4 },             // South corridor east
    ];

    for (const art of paintings) {
      const g = new THREE.Group();
      g.position.set(art.x, 1.52, art.z);
      g.rotation.y = art.rotY;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(art.w + 0.1, art.h + 0.1, 0.055), frameMat);
      const canvas = new THREE.Mesh(
        new THREE.PlaneGeometry(art.w, art.h),
        new THREE.MeshBasicMaterial({ map: this.createArtworkTexture((art.style + floorIndex * 2) % 6) })
      );
      canvas.position.z = 0.03;
      g.add(frame, canvas);
      this.group.add(g);
    }

    // 2. Minimalist analog wall clocks at entrance & central intersections
    const clockSpots: Array<{ x: number; z: number; rotY: number }> = [
      { x: 1.86, z: 19.6, rotY: -Math.PI / 2 },  // Main Entrance East wall
      { x: 5.4, z: -1.86, rotY: 0 },             // Central Hub NE wall
      { x: 5.5, z: -10.14, rotY: Math.PI },      // North Junction SE wall
    ];
    for (const cl of clockSpots) {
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

    // 3. Sleek water dispenser stations tucked cleanly against corridor walls
    for (const [wx, wz, rotY] of [[-11.2, 1.66, Math.PI], [11.2, 1.66, Math.PI]] as const) {
      const g = new THREE.Group();
      g.position.set(wx, 0, wz);
      g.rotation.y = rotY;
      const sh = new THREE.Mesh(
        new THREE.CircleGeometry(0.32, 14),
        new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.09, depthWrite: false })
      );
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

    // 4. Sculptural twin monochrome floor planters at Central Hub & North Junction outer corners
    const planterSpots: Array<[number, number]> = [
      [-1.55, -13.45], [1.55, -13.45],
      [-11.8, -10.55], [11.8, -10.55],
      [-11.8, 10.55], [11.8, 10.55],
    ];
    for (const [px, pz] of planterSpots) {
      const g = new THREE.Group();
      g.position.set(px, 0, pz);
      const sh = new THREE.Mesh(
        new THREE.CircleGeometry(0.36, 14),
        new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.08, depthWrite: false })
      );
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.02;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.48, 10), lineMat);
      pot.position.y = 0.24;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.56, 6), slateMat);
      stem.position.y = 0.72;
      const crown = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.28, 0),
        new THREE.MeshLambertMaterial({ color: 0xcbd2dd })
      );
      crown.position.y = 1.12;
      g.add(sh, pot, stem, crown);
      this.group.add(g);
    }

    // 5. Sleek slim corridor waiting benches tucked flush against outer walls
    for (const [bx, bz, rotY] of [[-17.55, -3.6, Math.PI / 2], [17.55, -3.6, -Math.PI / 2]] as const) {
      const g = new THREE.Group();
      g.position.set(bx, 0, bz);
      g.rotation.y = rotY;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.48), lineMat);
      seat.position.y = 0.44;
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.42), slateMat);
      l1.position.set(-0.78, 0.21, 0);
      const l2 = l1.clone();
      l2.position.x = 0.78;
      g.add(seat, l1, l2);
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

  private createDoorSign(label: string, isEntrance: boolean): THREE.Group {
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
    ctx.fillStyle = "#1854C8";
    ctx.fillRect(0, 0, 512, 14);
    ctx.strokeStyle = "#E8E8E8";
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
    const slateMat = new THREE.MeshLambertMaterial({ color: 0x9a9a9a });
    const inkMat = new THREE.MeshLambertMaterial({ color: 0x4a4a4a });
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x1854c8 });
    const lineMat = new THREE.MeshLambertMaterial({ color: 0xe8e8e8 });

    for (const p of layout.props) {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.rotY;

      if (p.kind === "counter") {
        const w = p.w ?? 4.0;
        const d = p.d ?? 1.0;
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.95, d), whiteMat);
        base.position.y = 0.475;
        const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.08, d + 0.14), lineMat);
        top.position.y = 0.99;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d + 0.02), blueMat);
        strip.position.y = 0.8;
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(w + 0.5, d + 0.5),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.07, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.019;
        g.add(sh, base, top, strip);
      } else if (p.kind === "bench") {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.09, 0.65), lineMat);
        seat.position.y = 0.46;
        const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.56), slateMat);
        leg1.position.set(-0.9, 0.22, 0);
        const leg2 = leg1.clone();
        leg2.position.x = 0.9;
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(2.45, 0.88),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.07, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.019;
        g.add(sh, seat, leg1, leg2);
      } else if (p.kind === "desk") {
        const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 1.0), whiteMat);
        top.position.y = 0.76;
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.9), slateMat);
        legL.position.set(-0.9, 0.37, 0);
        const legR = legL.clone();
        legR.position.x = 0.9;
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.04), inkMat);
        screen.position.set(0, 1.06, -0.2);
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(2.25, 1.2),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.07, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.019;
        g.add(sh, top, legL, legR, screen);
      } else if (p.kind === "liftDoor") {
        // Staggered Z layers prevent any z-fighting when doors slide open/closed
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
        // Architectural monochrome planter + subtle grounded contact shadow
        const sh = new THREE.Mesh(
          new THREE.CircleGeometry(0.38, 16),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.09, depthWrite: false })
        );
        sh.rotation.x = -Math.PI / 2;
        sh.position.y = 0.02;
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.46, 10), lineMat);
        pot.position.y = 0.23;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.55, 6), slateMat);
        stem.position.y = 0.65;
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }));
        crown.position.y = 1.08;
        g.add(sh, pot, stem, crown);
      }

      this.group.add(g);
    }

    // Minimalist round cafe tables inside Cafeteria for lived-in balance
    for (const [tx, tz] of [[5.2, 5.2], [10.6, 5.2]]) {
      const t = new THREE.Group();
      t.position.set(tx, 0, tz);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 16), whiteMat);
      top.position.y = 0.74;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.72, 8), slateMat);
      stem.position.y = 0.36;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.05, 12), lineMat);
      foot.position.y = 0.025;
      t.add(top, stem, foot);
      this.group.add(t);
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
