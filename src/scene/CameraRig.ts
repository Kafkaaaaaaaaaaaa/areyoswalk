import * as THREE from "three";
import type { CameraMode, FloorLayout } from "../types";

/**
 * First-person wall-safe camera rig:
 * - "firstperson" (default): eye-level POV walking directly through the hospital corridors
 * - "topdown": clean overhead architectural view
 */
export class CameraRig {
  public mode: CameraMode = "firstperson";
  private camera: THREE.PerspectiveCamera;
  private qrPoster: FloorLayout["qrPoster"];
  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private initialized = false;
  private cinematicOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private bobPhase = 0;

  constructor(camera: THREE.PerspectiveCamera, layout: FloorLayout) {
    this.camera = camera;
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
   * First-person intro eye-level framing right at Main Entrance looking toward the QR poster.
   */
  getIntroTargets(charX: number, charZ: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    return {
      pos: new THREE.Vector3(charX - 0.35, 1.62, charZ + 0.5),
      look: new THREE.Vector3(this.qrPoster.x * 0.58, 1.44, this.qrPoster.z),
    };
  }

  snap(charX: number, charZ: number, charYaw: number, phoneWorldPos: THREE.Vector3): void {
    const { pos, look } = this.computeDesired(charX, charZ, charYaw, phoneWorldPos, 0);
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
    _phoneWorldPos: THREE.Vector3,
    headBob: number
  ): { pos: THREE.Vector3; look: THREE.Vector3 } {
    if (this.cinematicOverride) {
      return {
        pos: this.cinematicOverride.pos.clone(),
        look: this.cinematicOverride.look.clone(),
      };
    }

    const fwdX = Math.sin(charYaw);
    const fwdZ = Math.cos(charYaw);

    if (this.mode === "topdown") {
      return {
        pos: new THREE.Vector3(charX, 22.0, charZ + 4.5),
        look: new THREE.Vector3(charX, 0.2, charZ),
      };
    }

    // True first-person eye-height POV (zero third-person, zero lag, zero wall clipping)
    const eyeY = 1.62 + headBob;
    return {
      pos: new THREE.Vector3(charX, eyeY, charZ),
      look: new THREE.Vector3(charX + fwdX * 6.0, 1.56 + headBob * 0.5, charZ + fwdZ * 6.0),
    };
  }

  update(
    dt: number,
    charX: number,
    charZ: number,
    charYaw: number,
    phoneWorldPos: THREE.Vector3,
    moveSpeed = 0
  ): void {
    if (moveSpeed > 0.15) {
      this.bobPhase += dt * (5.2 + moveSpeed * 1.4);
    }
    const bobAmp = Math.min(1, moveSpeed / 2.2) * 0.022;
    const headBob = Math.sin(this.bobPhase) * bobAmp;

    const { pos, look } = this.computeDesired(charX, charZ, charYaw, phoneWorldPos, headBob);
    if (!this.initialized || this.mode === "firstperson") {
      // Direct lock in first person = zero drift, zero rubber-band lag
      this.currentPos.copy(pos);
      this.currentLook.copy(look);
      this.initialized = true;
    } else {
      const k = Math.min(1, 1 - Math.exp(-dt * 9));
      this.currentPos.lerp(pos, k);
      this.currentLook.lerp(look, k);
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
