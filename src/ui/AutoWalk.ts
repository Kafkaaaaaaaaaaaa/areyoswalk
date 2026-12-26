import * as THREE from "three";
import type { CameraRig } from "../scene/CameraRig";
import type { RouteResult } from "../types";

/**
 * Hands-free Auto walk controller with smooth cinematic camera angles for screen recording
 * (QR poster scan -> over-the-shoulder phone glance -> third-person junction walk -> top-down reveal -> arrival).
 */
export class AutoWalkController {
  public active = false;
  private route: RouteResult | null = null;
  private segIdx = 0;
  private elapsed = 0;
  private readonly speed = 2.2;

  start(route: RouteResult, startX?: number, startZ?: number): void {
    this.route = route;
    this.segIdx = 0;
    if (typeof startX === "number" && typeof startZ === "number" && route.points.length >= 2) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < route.points.length - 1; i++) {
        const d = Math.hypot(route.points[i][0] - startX, route.points[i][1] - startZ);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      this.segIdx = bestIdx;
    }
    this.elapsed = 0;
    this.active = true;
  }

  stop(cameraRig: CameraRig): void {
    this.active = false;
    this.route = null;
    cameraRig.setCinematic(null, null);
  }

  /**
   * Advances character smoothly along the A* polyline and drives cinematic camera angles.
   * Returns { x, z, yaw, speed, arrived }.
   */
  update(
    dt: number,
    charX: number,
    charZ: number,
    charYaw: number,
    phoneWorldPos: THREE.Vector3,
    cameraRig: CameraRig
  ): { x: number; z: number; yaw: number; speed: number; arrived: boolean } {
    if (!this.active || !this.route || this.route.points.length < 2) {
      return { x: charX, z: charZ, yaw: charYaw, speed: 0, arrived: false };
    }

    this.elapsed += dt;

    // Brief 1.6s opening glance at the phone before stepping off
    if (this.elapsed < 1.6) {
      cameraRig.setMode("shoulder");
      cameraRig.setCinematic(null, null);
      return { x: charX, z: charZ, yaw: charYaw, speed: 0, arrived: false };
    }

    // Move along route waypoints
    const target = this.route.points[Math.min(this.segIdx + 1, this.route.points.length - 1)];
    const dx = target[0] - charX;
    const dz = target[1] - charZ;
    const dist = Math.hypot(dx, dz);

    let nx = charX;
    let nz = charZ;
    let nyaw = charYaw;
    let arrived = false;

    if (dist < 0.25) {
      this.segIdx++;
      if (this.segIdx >= this.route.points.length - 1) {
        arrived = true;
        this.active = false;
        cameraRig.setCinematic(null, null);
        return { x: target[0], z: target[1], yaw: charYaw, speed: 0, arrived: true };
      }
    } else {
      const step = Math.min(dist, this.speed * dt);
      nx = charX + (dx / dist) * step;
      nz = charZ + (dz / dist) * step;
      const goalYaw = Math.atan2(dx, dz);
      // Shortest angular lerp
      let diff = goalYaw - charYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      nyaw = charYaw + diff * (1 - Math.exp(-dt * 5.5));
    }

    // Cinematic camera cycle (keeps screen recordings varied & crisp!)
    const walkT = this.elapsed - 1.6;
    const cycle = walkT % 13.0;
    if (cycle < 4.5) {
      cameraRig.setCinematic(null, null);
      cameraRig.setMode("follow");
    } else if (cycle < 7.8) {
      cameraRig.setCinematic(null, null);
      cameraRig.setMode("shoulder");
    } else if (cycle < 11.0) {
      cameraRig.setCinematic(null, null);
      cameraRig.setMode("topdown");
    } else {
      cameraRig.setCinematic(null, null);
      cameraRig.setMode("follow");
    }

    void phoneWorldPos;
    return { x: nx, z: nz, yaw: nyaw, speed: this.speed, arrived };
  }
}
