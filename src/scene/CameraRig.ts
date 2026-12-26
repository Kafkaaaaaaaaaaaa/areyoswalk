import * as THREE from "three";
import { raycastWalls } from "../core/collision";
import type { CameraMode, FloorLayout, WallAABB } from "../types";

/**
 * Multi-mode wall-safe camera rig:
 * - "follow": crisp third-person follow behind & above the walker
 * - "shoulder": over-the-shoulder view looking directly at the live 3D phone in right hand
 * - "topdown": clean architectural overhead view of the hospital corridors
 *
 * Every frame, casts a segment check against all walls[] AABBs so the camera NEVER clips through a wall.
 */
export class CameraRig {
  public mode: CameraMode = "follow";
  private camera: THREE.PerspectiveCamera;
  private walls: WallAABB[];
  private qrPoster: FloorLayout["qrPoster"];
  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private initialized = false;
  private cinematicOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  constructor(camera: THREE.PerspectiveCamera, layout: FloorLayout) {
    this.camera = camera;
    this.walls = layout.walls;
    this.qrPoster = layout.qrPoster;
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    this.cinematicOverride = null;
  }

  setCinematic(pos: THREE.Vector3 | null, look: THREE.Vector3 | null): void {
    if (pos && look) {
      this.cinematicOverride = { pos, look };
    } else {
      this.cinematicOverride = null;
    }
  }

  /**
   * Computes an inviting intro framing behind the character facing the entrance QR poster.
   */
  getIntroTargets(charX: number, charZ: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    return {
      pos: new THREE.Vector3(charX - 1.55, 1.98, charZ + 2.55),
      look: new THREE.Vector3(this.qrPoster.x * 0.62, 1.38, this.qrPoster.z),
    };
  }

  snap(charX: number, charZ: number, charYaw: number, phoneWorldPos: THREE.Vector3): void {
    const { pos, look } = this.computeDesired(charX, charZ, charYaw, phoneWorldPos);
    this.currentPos.copy(pos);
    this.currentLook.copy(look);
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.initialized = true;
  }

  private computeDesired(
    charX: number,
    charZ: number,
    charYaw: number,
    phoneWorldPos: THREE.Vector3
  ): { pos: THREE.Vector3; look: THREE.Vector3 } {
    if (this.cinematicOverride) {
      return {
        pos: this.cinematicOverride.pos.clone(),
        look: this.cinematicOverride.look.clone(),
      };
    }

    const fwdX = Math.sin(charYaw);
    const fwdZ = Math.cos(charYaw);
    // In Y-up right-handed coords, character right = fwd × up = (-fwdZ, 0, fwdX)
    const rightX = -Math.cos(charYaw);
    const rightZ = Math.sin(charYaw);
    const isPortrait = this.camera.aspect < 0.85;

    if (this.mode === "topdown") {
      return {
        pos: new THREE.Vector3(charX, 22.0, charZ + 4.5),
        look: new THREE.Vector3(charX, 0.2, charZ),
      };
    }

    if (this.mode === "shoulder") {
      // Close over the RIGHT shoulder aimed squarely at the live smartphone screen in the right hand
      const anchor = new THREE.Vector3(charX, 1.52, charZ);
      const desired = new THREE.Vector3(
        charX - fwdX * 0.56 + rightX * 0.48,
        1.68,
        charZ - fwdZ * 0.56 + rightZ * 0.48
      );
      const t = raycastWalls(anchor.x, anchor.y, anchor.z, desired.x, desired.y, desired.z, this.walls, 0.22);
      const clamped = new THREE.Vector3().lerpVectors(anchor, desired, Math.max(0.25, t - 0.05));
      return {
        pos: clamped,
        look: new THREE.Vector3(
          phoneWorldPos.x * 0.88 + (charX + fwdX * 1.4) * 0.12,
          phoneWorldPos.y * 0.92 + 1.18 * 0.08,
          phoneWorldPos.z * 0.88 + (charZ + fwdZ * 1.4) * 0.12
        ),
      };
    }

    // Default: crisp third-person follow (keeps corridor & door signs legible with less sky gap)
    const backDist = isPortrait ? 4.4 : 3.85;
    const camY = isPortrait ? 2.95 : 2.68;
    const anchor = new THREE.Vector3(charX, 1.72, charZ);
    const desired = new THREE.Vector3(
      charX - fwdX * backDist,
      camY,
      charZ - fwdZ * backDist
    );
    const t = raycastWalls(anchor.x, anchor.y, anchor.z, desired.x, desired.y, desired.z, this.walls, 0.32);
    const safePos = new THREE.Vector3().lerpVectors(anchor, desired, Math.max(0.22, t - 0.06));
    const look = new THREE.Vector3(charX + fwdX * 3.0, 1.44, charZ + fwdZ * 3.0);
    return { pos: safePos, look };
  }

  update(
    dt: number,
    charX: number,
    charZ: number,
    charYaw: number,
    phoneWorldPos: THREE.Vector3
  ): void {
    const { pos, look } = this.computeDesired(charX, charZ, charYaw, phoneWorldPos);
    if (!this.initialized) {
      this.currentPos.copy(pos);
      this.currentLook.copy(look);
      this.initialized = true;
    } else {
      // Matched damping on position & look target eliminates rubber-banding / overshoot drift
      const rate = this.mode === "shoulder" ? 13 : this.mode === "topdown" ? 9 : 11;
      const k = Math.min(1, 1 - Math.exp(-dt * rate));
      this.currentPos.lerp(pos, k);
      this.currentLook.lerp(look, k);
    }

    // Secondary hard safety clamp on interpolated position so transitions never briefly clip walls
    if (this.mode !== "topdown") {
      const ax = charX;
      const ay = 1.65;
      const az = charZ;
      const t = raycastWalls(ax, ay, az, this.currentPos.x, this.currentPos.y, this.currentPos.z, this.walls, 0.28);
      if (t < 0.99) {
        const s = Math.max(0.18, t - 0.04);
        this.currentPos.set(
          ax + (this.currentPos.x - ax) * s,
          ay + (this.currentPos.y - ay) * s,
          az + (this.currentPos.z - az) * s
        );
      }
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
