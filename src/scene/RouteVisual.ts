import * as THREE from "three";
import type { RouteResult } from "../types";

/**
 * Shows ONLY the destination marker (floating pin + subtle expanding floor ring)
 * once the walker actually enters the target room's bounds. The blue route line
 * lives strictly on the phone map — never drawn along the 3D hospital floor.
 *
 * Reuses a single pin group across route changes and reroutes (zero GPU allocations / leaks).
 */
export class RouteVisual {
  public readonly group = new THREE.Group();
  private readonly pinGroup = new THREE.Group();
  private readonly pinRing: THREE.Mesh;
  private readonly pinPulse: THREE.Mesh;
  private readonly pinHead: THREE.Mesh;
  private readonly pinDot: THREE.Mesh;

  constructor() {
    this.pinRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 32),
      new THREE.MeshBasicMaterial({
        color: 0x1854c8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    this.pinRing.rotation.x = -Math.PI / 2;
    this.pinRing.position.y = 0.035;

    this.pinPulse = new THREE.Mesh(
      new THREE.RingGeometry(0.58, 0.68, 32),
      new THREE.MeshBasicMaterial({
        color: 0x80aaff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    this.pinPulse.rotation.x = -Math.PI / 2;
    this.pinPulse.position.y = 0.032;

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 1.48, 8),
      new THREE.MeshBasicMaterial({ color: 0x0a0a0a })
    );
    stem.position.y = 0.74;

    this.pinHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x1854c8 })
    );
    this.pinHead.position.y = 1.6;

    this.pinDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    this.pinDot.position.y = 1.6;

    this.pinGroup.add(this.pinRing, this.pinPulse, stem, this.pinHead, this.pinDot);
    this.pinGroup.visible = false;
    this.group.add(this.pinGroup);
  }

  public get visible(): boolean {
    return this.pinGroup.visible;
  }

  clear(): void {
    this.pinGroup.visible = false;
  }

  setRevealed(revealed: boolean): void {
    this.pinGroup.visible = revealed;
  }

  setRoute(route: RouteResult | null): void {
    if (!route || route.points.length < 2) {
      this.pinGroup.visible = false;
      return;
    }
    const [dx, dz] = route.points[route.points.length - 1];
    this.pinGroup.position.set(dx, 0, dz);
    this.pinGroup.visible = false;
  }

  update(timeSec: number): void {
    if (!this.pinGroup.visible) return;
    const k = 1 + 0.09 * Math.sin(timeSec * 3.0);
    this.pinRing.scale.set(k, k, 1);

    const pulseT = (timeSec * 0.75) % 1;
    const ps = 0.85 + pulseT * 1.15;
    this.pinPulse.scale.set(ps, ps, 1);
    (this.pinPulse.material as THREE.MeshBasicMaterial).opacity = (1 - pulseT) * 0.48;

    const bob = Math.sin(timeSec * 2.5) * 0.08;
    this.pinHead.position.y = 1.6 + bob;
    this.pinDot.position.y = 1.6 + bob;
  }

  dispose(): void {
    this.pinGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
