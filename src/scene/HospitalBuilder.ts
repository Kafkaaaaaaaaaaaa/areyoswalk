import * as THREE from "three";
import type { FloorLayout } from "../types";

/**
 * Generates clean, low-poly hospital geometry directly from hospital.json.
 * Palette strictly follows areyos brand: #FFFFFF, #E8E8E8, #9A9A9A, #4A4A4A, #0A0A0A, #1854C8, #80AAFF.
 */
export class HospitalBuilder {
  public readonly group = new THREE.Group();
  public qrPosterMesh: THREE.Mesh | null = null;

  build(layout: FloorLayout): void {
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

    // 3. Subtle corridor floor strips (slightly cooler light grey for crisp architectural contrast)
    const corrMat = new THREE.MeshLambertMaterial({ color: 0xe9edf3 });
    for (const c of layout.corridors) {
      const cw = c.x1 - c.x0;
      const cd = c.z1 - c.z0;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), corrMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((c.x0 + c.x1) * 0.5, 0.008, (c.z0 + c.z1) * 0.5);
      this.group.add(m);
    }

    // Center corridor subtle hairline guiding stripe (keeps corridors clean & similar-looking!)
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe2e5ea });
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
      s.position.set(x, 0.012, czLine);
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

      // Subtle architectural cap trim on top of walls
      if (yBottom + w.h >= layout.meta.wallHeight - 0.05) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.04, 0.06, w.d + 0.04), capMat);
        cap.position.set(w.x, yBottom + w.h + 0.03, w.z);
        this.group.add(cap);
      }

      // Baseboard plinth along ground-level walls for crisp grounding
      if (yBottom < 0.05) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.04, 0.14, w.d + 0.04), baseMat);
        plinth.position.set(w.x, 0.07, w.z);
        this.group.add(plinth);
      }
    }

    // 6. Readable door signs above every room doorway (sharp CanvasTexture, brand blue bar)
    for (const r of layout.rooms) {
      const signGroup = this.createDoorSign(r.sign.text, r.category === "entrance");
      signGroup.position.set(r.sign.x, r.sign.y, r.sign.z);
      signGroup.rotation.y = r.sign.rotY;
      this.group.add(signGroup);

      // Crisp light brushed-aluminum door frame posts + top transom bar
      const jambMat = new THREE.MeshLambertMaterial({ color: 0xc2c8d2 });
      const jGeo = new THREE.BoxGeometry(0.08, 2.25, 0.34);
      const j1 = new THREE.Mesh(jGeo, jambMat);
      const j2 = new THREE.Mesh(jGeo, jambMat);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(r.door.width, 0.08, 0.34), jambMat);
      const off = r.door.width * 0.5 - 0.04;
      if (Math.abs(r.door.nz) > 0.5) {
        j1.position.set(r.door.x - off, 1.125, r.door.z);
        j2.position.set(r.door.x + off, 1.125, r.door.z);
        topBar.position.set(r.door.x, 2.25, r.door.z);
      } else {
        j1.rotation.y = Math.PI / 2;
        j2.rotation.y = Math.PI / 2;
        topBar.rotation.y = Math.PI / 2;
        j1.position.set(r.door.x, 1.125, r.door.z - off);
        j2.position.set(r.door.x, 1.125, r.door.z + off);
        topBar.position.set(r.door.x, 2.25, r.door.z);
      }
      this.group.add(j1, j2, topBar);
    }

    // 7. Minimal low-poly furniture props (counters, benches, desks, lifts, plants — strictly grey/white/blue)
    this.buildProps(layout);

    // 8. Entrance QR Poster stand (focal point of the intro scan!)
    this.buildQrPoster(layout);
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
        g.add(base, top, strip);
      } else if (p.kind === "bench") {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.09, 0.65), lineMat);
        seat.position.y = 0.46;
        const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.56), slateMat);
        leg1.position.set(-0.9, 0.22, 0);
        const leg2 = leg1.clone();
        leg2.position.x = 0.9;
        g.add(seat, leg1, leg2);
      } else if (p.kind === "desk") {
        const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 1.0), whiteMat);
        top.position.y = 0.76;
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.9), slateMat);
        legL.position.set(-0.9, 0.37, 0);
        const legR = legL.clone();
        legR.position.x = 0.9;
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.04), inkMat);
        screen.position.set(0, 1.06, -0.2);
        g.add(top, legL, legR, screen);
      } else if (p.kind === "liftDoor") {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.35, 0.16), slateMat);
        frame.position.y = 1.175;
        const panelL = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.15, 0.06), lineMat);
        panelL.position.set(-0.48, 1.075, 0.08);
        const panelR = panelL.clone();
        panelR.position.x = 0.48;
        const badge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.05), blueMat);
        badge.position.set(0, 2.26, 0.1);
        g.add(frame, panelL, panelR, badge);
      } else if (p.kind === "plant") {
        // Architectural monochrome planter (keeps palette 100% strictly brand-pure!)
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.46, 10), lineMat);
        pot.position.y = 0.23;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.55, 6), slateMat);
        stem.position.y = 0.65;
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }));
        crown.position.y = 1.08;
        g.add(pot, stem, crown);
      }

      this.group.add(g);
    }
  }

  private buildQrPoster(layout: FloorLayout): void {
    const q = layout.qrPoster;
    const g = new THREE.Group();
    g.position.set(q.x, q.y, q.z);
    g.rotation.y = q.rotY;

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

    // High-contrast QR Poster texture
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

    // Crisp deterministic QR graphic
    const size = 21;
    const cell = 15;
    const ox = Math.floor((512 - size * cell) / 2);
    const oy = 224;
    let seed = 1854;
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
    ctx.fillText("Main Entrance · Ground floor", 256, 616);
    ctx.fillStyle = "#9A9A9A";
    ctx.font = '400 20px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillText("No app · No sign-up", 256, 660);

    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(q.width - 0.02, q.height - 0.02),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.set(0, 1.48, 0.032);
    g.add(face);

    this.qrPosterMesh = face;
    this.group.add(g);
  }
}
