import * as THREE from "three";
import type { RouteResult } from "../types";

/**
 * Renders the 3D floor-level A* route ribbon (#80AAFF with subtle #1854C8 casing)
 * and a calm destination pin floating above the target room doorway/interior.
 */
export class RouteVisual {
  public readonly group = new THREE.Group();
  private pinGroup: THREE.Group | null = null;
  private pinRing: THREE.Mesh | null = null;

  clear(): void {
    while (this.group.children.length) {
      const ch = this.group.children[0];
      this.group.remove(ch);
      if (ch instanceof THREE.Mesh) {
        ch.geometry.dispose();
        if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose());
        else ch.material.dispose();
      }
    }
    this.pinGroup = null;
    this.pinRing = null;
  }

  setRoute(route: RouteResult | null): void {
    this.clear();
    if (!route || route.points.length < 2) return;

    const cp = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < route.points.length - 1; i++) {
      const [ax, az] = route.points[i];
      const [bx, bz] = route.points[i + 1];
      const a = new THREE.Vector3(ax, 0.06, az);
      const b = new THREE.Vector3(bx, 0.06, bz);
      if (a.distanceTo(b) > 0.05) cp.add(new THREE.LineCurve3(a, b));
    }

    if (cp.curves.length > 0) {
      // Crisp Brand Blue outer casing underneath
      const outer = new THREE.Mesh(
        new THREE.TubeGeometry(cp, Math.max(48, cp.curves.length * 8), 0.16, 6, false),
        new THREE.MeshBasicMaterial({ color: 0x1854c8 })
      );
      outer.scale.y = 0.25;
      outer.position.y = 0.04;
      this.group.add(outer);

      // Action Blue (#80AAFF) top ribbon
      const inner = new THREE.Mesh(
        new THREE.TubeGeometry(cp, Math.max(48, cp.curves.length * 8), 0.105, 6, false),
        new THREE.MeshBasicMaterial({ color: 0x80aaff })
      );
      inner.scale.y = 0.3;
      inner.position.y = 0.062;
      this.group.add(inner);
    }

    // Minimalist monochrome/blue destination pin
    const [dx, dz] = route.points[route.points.length - 1];
    const pg = new THREE.Group();
    pg.position.set(dx, 0, dz);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 28),
      new THREE.MeshBasicMaterial({ color: 0x1854c8, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    this.pinRing = ring;

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 1.45, 8),
      new THREE.MeshBasicMaterial({ color: 0x0a0a0a })
    );
    stem.position.y = 0.725;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x1854c8 })
    );
    head.position.y = 1.56;

    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    dot.position.y = 1.56;

    pg.add(ring, stem, head, dot);
    this.pinGroup = pg;
    this.group.add(pg);
  }

  update(timeSec: number): void {
    if (this.pinRing) {
      const k = 1 + 0.14 * Math.sin(timeSec * 3.0);
      this.pinRing.scale.set(k, k, 1);
    }
    if (this.pinGroup) {
      const bob = Math.sin(timeSec * 2.5) * 0.08;
      this.pinGroup.children.forEach((ch, idx) => {
        if (idx === 2 || idx === 3) ch.position.y = 1.56 + bob;
      });
    }
  }
}
