import * as THREE from "three";
import type { CameraMode, FloorLayout } from "../types";

/**
 * Overhead-only architectural camera rig:
 * Clean top-down view framing the miniature walker, corridor landmarks, and rooms
 * in direct alignment with the static phone map (zero wall clipping, zero camera toggle).
 */
export class CameraRig {
  public mode: CameraMode = "topdown";
  private camera: THREE.PerspectiveCamera;
  private qrPoster: FloorLayout["qrPoster"];
  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private initialized = false;
  private cinematicOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  constructor(camera: THREE.PerspectiveCamera, layout: FloorLayout) {
    this.camera = camera;
    this.qrPoster = layout.qrPoster;
  }

  setMode(_mode: CameraMode): void {
    this.mode = "topdown";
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
   * Clean overhead intro framing centered on the Main Entrance foyer and QR pedestal.
   */
  getIntroTargets(charX: number, charZ: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    return {
      pos: new THREE.Vector3(charX - 0.6, 13.5, charZ + 5.2),
      look: new THREE.Vector3((charX + this.qrPoster.x) * 0.45, 0.3, (charZ + this.qrPoster.z) * 0.5),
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
    _charYaw: number,
    _phoneWorldPos: THREE.Vector3
  ): { pos: THREE.Vector3; look: THREE.Vector3 } {
    if (this.cinematicOverride) {
      return {
        pos: this.cinematicOverride.pos.clone(),
        look: this.cinematicOverride.look.clone(),
      };
    }

    return {
      pos: new THREE.Vector3(charX, 30.0, charZ + 5.5),
      look: new THREE.Vector3(charX, 0.2, charZ),
    };
  }

  update(
    dt: number,
    charX: number,
    charZ: number,
    charYaw: number,
    phoneWorldPos: THREE.Vector3,
    _moveSpeed = 0
  ): void {
    const { pos, look } = this.computeDesired(charX, charZ, charYaw, phoneWorldPos);
    if (!this.initialized) {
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
