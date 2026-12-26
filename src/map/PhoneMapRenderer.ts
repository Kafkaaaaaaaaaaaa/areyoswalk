import * as THREE from "three";
import type { FloorLayout, RouteResult } from "../types";

/**
 * Shared 2D phone-map canvas renderer driven strictly from hospital.json.
 * Powers BOTH:
 *   1. The live THREE.CanvasTexture on the character's 3D smartphone screen.
 *   2. The crisp bottom-corner overlay canvas (and tap-to-enlarge full modal!).
 *
 * Brand colors only: #FFFFFF, #F4F5F7, #E8E8E8, #9A9A9A, #4A4A4A, #0A0A0A, #1854C8, #80AAFF.
 */
export class PhoneMapRenderer {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private layout: FloorLayout;
  private lastDrawTime = -1;

  constructor(layout: FloorLayout) {
    this.layout = layout;
    this.canvas = document.createElement("canvas");
    this.canvas.width = 512;
    this.canvas.height = 880;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.render(0, 19.3, Math.PI, null, "Scan QR to choose a place", true);
  }

  setLayout(layout: FloorLayout): void {
    this.layout = layout;
    this.lastDrawTime = -1;
  }

  render(
    _playerX: number,
    _playerZ: number,
    _playerYaw: number,
    route: RouteResult | null,
    instruction: string,
    force = false,
    nowMs = performance.now(),
    originNodeId?: string
  ): boolean {
    // Static QR map: no live tracking dot, so redraw only when needed (~4 Hz max if forced)
    if (!force && this.lastDrawTime > 0 && nowMs - this.lastDrawTime < 250) return false;
    this.lastDrawTime = nowMs;

    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);

    // Top flat brand header (no gradients!)
    ctx.fillStyle = "#1854C8";
    ctx.fillRect(0, 0, W, 86);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '600 34px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("areyos", 28, 44);
    ctx.font = '500 20px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = "#DCE7FF";
    ctx.textAlign = "right";
    ctx.fillText(this.layout.meta.floorLabel, W - 28, 45);

    // Next instruction banner (clean flat Action Blue tint)
    ctx.fillStyle = "#F4F7FC";
    ctx.fillRect(0, 86, W, 114);
    ctx.strokeStyle = "#E8E8E8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 200);
    ctx.lineTo(W, 200);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#1854C8";
    ctx.font = '600 18px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.fillText(route ? `TO ${route.destination.shortLabel.toUpperCase()}` : "READY", 28, 120);

    ctx.fillStyle = "#0A0A0A";
    ctx.font = '600 19px Inter, "Segoe UI", system-ui, sans-serif';
    this.drawTruncated(ctx, instruction || "Select a destination", 28, 162, W - 56);

    // Map viewport box (fills width tightly so corridors, route & player arrow read clearly even on corner phone)
    const mapTop = 206;
    const mapBottom = H - 104;
    const mapH = mapBottom - mapTop;
    const mapW = W - 12;
    const b = this.layout.meta.bounds;
    const bw = b.x1 - b.x0;
    const bd = b.z1 - b.z0;
    const scale = Math.min((mapW - 8) / bw, (mapH - 8) / bd);
    const ox = W * 0.5 - ((b.x0 + b.x1) * 0.5) * scale;
    const oy = mapTop + mapH * 0.5 - ((b.z0 + b.z1) * 0.5) * scale;

    const toPx = (wx: number, wz: number): [number, number] => [ox + wx * scale, oy + wz * scale];

    // Corridors background (warm light neutral)
    ctx.fillStyle = "#F4F3EF";
    for (const c of this.layout.corridors) {
      const [x0, y0] = toPx(c.x0, c.z0);
      const [x1, y1] = toPx(c.x1, c.z1);
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }

    // Room fills (mirrors each room's soft pastel color tint from 3D world while keeping route unmistakable!)
    for (const r of this.layout.rooms) {
      const [x0, y0] = toPx(r.bounds.x0, r.bounds.z0);
      const [x1, y1] = toPx(r.bounds.x1, r.bounds.z1);
      const isDest = route?.destination.id === r.id;
      ctx.fillStyle = isDest ? "#DCE9FF" : r.floorTint || "#FFFFFF";
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }

    // Exact walls[] AABBs from hospital.json (matches 3D world 1:1!)
    for (const w of this.layout.walls) {
      if ((w.y ?? 0) > 1.5) continue; // skip lintels overhead
      const [x0, y0] = toPx(w.x - w.w * 0.5, w.z - w.d * 0.5);
      const [x1, y1] = toPx(w.x + w.w * 0.5, w.z + w.d * 0.5);
      ctx.fillStyle = w.kind === "outer" ? "#0A0A0A" : "#4A4A4A";
      ctx.fillRect(x0, y0, Math.max(2, x1 - x0), Math.max(2, y1 - y0));
    }

    // Room labels (strictly auto-fitted inside each room box & nudged clear of destination pin)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const r of this.layout.rooms) {
      const [rx0, ry0] = toPx(r.bounds.x0, r.bounds.z0);
      const [rx1, ry1] = toPx(r.bounds.x1, r.bounds.z1);
      const boxW = rx1 - rx0;
      const boxH = ry1 - ry0;
      const isDest = route?.destination.id === r.id;
      const isEntry = r.category === "entrance";
      let px = (rx0 + rx1) * 0.5;
      let py = (ry0 + ry1) * 0.5;
      let maxLabelW = Math.max(22, boxW - 10);
      let fontSize = isEntry ? 9.5 : boxW < 58 ? 9.5 : 10.5;
      if (isEntry) {
        py = ry1 + 11;
      } else if (isDest) {
        // Place label cleanly away from the doorway pin so neither clips the wall nor pin
        if (r.door.nx > 0.5 || r.door.nx < -0.5) {
          py = ry0 + 13;
          maxLabelW = Math.max(24, boxW - 8);
          fontSize = 9.5;
        } else if (r.door.nz > 0.5) {
          py = ry0 + boxH * 0.30;
        } else if (r.door.nz < -0.5) {
          py = ry1 - boxH * 0.30;
        }
      }
      const label = isEntry ? "Entry" : r.shortLabel;
      ctx.fillStyle = isDest ? "#1854C8" : isEntry ? "#9A9A9A" : "#4A4A4A";
      ctx.font = `${isDest ? "700" : "600"} ${fontSize}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillText(label, px, py, maxLabelW);
    }

    // Subtle landmark ticks along walls (synced 1:1 with real 3D paintings & water stations from hospital.json)
    const lm = this.layout.landmarks;
    if (lm) {
      ctx.fillStyle = "#80AAFF";
      for (const p of lm.paintings) {
        const [px, py] = toPx(p.x, p.z);
        const horiz = Math.abs(Math.cos(p.rotY)) > 0.7;
        const lw = horiz ? 10 : 3.5;
        const lh = horiz ? 3.5 : 10;
        ctx.fillRect(px - lw / 2, py - lh / 2, lw, lh);
      }

      // Water cooler markers (crisp small squares in Brand Blue)
      for (const wc of lm.waterCoolers) {
        const [px, py] = toPx(wc.x, wc.z);
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = "#1854C8";
        ctx.lineWidth = 1.6;
        ctx.fillRect(px - 3.5, py - 3.5, 7, 7);
        ctx.strokeRect(px - 3.5, py - 3.5, 7, 7);
      }
    }

    // QR banner markers (matching every real 3D QR kiosk/banner on this floor)
    const kiosks = this.layout.qrKiosks && this.layout.qrKiosks.length > 0 ? this.layout.qrKiosks : [this.layout.qrPoster];
    for (const k of kiosks) {
      const [kx, ky] = toPx(k.x, k.z);
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = "#0A0A0A";
      ctx.lineWidth = 1.5;
      ctx.fillRect(kx - 4, ky - 4, 8, 8);
      ctx.strokeRect(kx - 4, ky - 4, 8, 8);
      ctx.fillStyle = "#1854C8";
      ctx.fillRect(kx - 1.5, ky - 1.5, 3, 3);
    }

    // Fixed A* route line from QR start point -> destination (never moves; no live player pointer)
    if (route && route.points.length >= 2) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      ctx.strokeStyle = "#1854C8";
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      route.points.forEach(([wx, wz], idx) => {
        const [px, py] = toPx(wx, wz);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = "#80AAFF";
      ctx.lineWidth = 4.5;
      ctx.stroke();

      // Fixed Start marker (scanned QR / chosen origin)
      const [sx, sz] = route.points[0];
      const [spx, spy] = toPx(sx, sz);
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(spx, spy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0A0A0A";
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Fixed Destination pin
      const [dx, dz] = route.points[route.points.length - 1];
      const [dpx, dpy] = toPx(dx, dz);
      ctx.fillStyle = "#0A0A0A";
      ctx.beginPath();
      ctx.arc(dpx, dpy, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(dpx, dpy, 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Even before choosing a destination, clearly mark the QR / chosen Start point
      const lookupId = originNodeId || this.layout.meta.startNodeId;
      const startNode = this.layout.graph.nodes.find((n) => n.id === lookupId);
      if (startNode) {
        const [spx, spy] = toPx(startNode.x, startNode.z);
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(spx, spy, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#0A0A0A";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    // Clean static footer legend (Start / Destination / Route / QR kiosk — NO live tracking dot)
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, H - 96, W, 96);
    ctx.strokeStyle = "#E8E8E8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H - 96);
    ctx.lineTo(W, H - 96);
    ctx.stroke();

    const ly = H - 64;
    ctx.font = '500 15px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    // Start icon
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath(); ctx.arc(46, ly, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#0A0A0A"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = "#4A4A4A";
    ctx.fillText("Start", 60, ly + 0.5);

    // Dest icon
    ctx.fillStyle = "#0A0A0A";
    ctx.beginPath(); ctx.arc(138, ly, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath(); ctx.arc(138, ly, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#4A4A4A";
    ctx.fillText("Destination", 152, ly + 0.5);

    // Route swatch
    ctx.strokeStyle = "#1854C8"; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(276, ly); ctx.lineTo(300, ly); ctx.stroke();
    ctx.strokeStyle = "#80AAFF"; ctx.lineWidth = 3.2; ctx.stroke();
    ctx.fillStyle = "#4A4A4A";
    ctx.fillText("Route", 310, ly + 0.5);

    // QR kiosk swatch
    ctx.fillStyle = "#FFFFFF"; ctx.strokeStyle = "#0A0A0A"; ctx.lineWidth = 2;
    ctx.fillRect(392, ly - 5, 10, 10); ctx.strokeRect(392, ly - 5, 10, 10);
    ctx.fillStyle = "#1854C8"; ctx.fillRect(395, ly - 2, 4, 4);
    ctx.fillStyle = "#4A4A4A";
    ctx.fillText("QR kiosk", 410, ly + 0.5);

    ctx.fillStyle = "#9A9A9A";
    ctx.font = '500 17px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(route ? `${route.distanceMeters} m fixed route · Follow signs & art` : "Tap map to enlarge", W * 0.5, H - 26);

    this.texture.needsUpdate = true;
    return true;
  }

  private drawTruncated(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): void {
    let out = text;
    while (ctx.measureText(out).width > maxW && out.length > 4) {
      out = out.slice(0, -2);
    }
    if (out !== text) out = out.trimEnd() + "...";
    ctx.fillText(out, x, y);
  }
}
