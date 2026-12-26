import * as THREE from "three";
import { Character } from "./Character";
import type { LiftDoorRig } from "./HospitalBuilder";

interface PatrolWalker {
  char: Character;
  waypoints: Array<[number, number]>;
  segIdx: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  pauseTimer: number;
  pauseDuration: number;
  radius: number;
}

/**
 * Adds calm, lightweight life to the fictional hospital floor while staying strictly
 * inside the areyos monochrome + subtle blue palette:
 * - 5 ambient low-poly visitors & staff walking smooth corridor loops (soft bump collision)
 * - 3 standing counter staff (Reception, Pharmacy, Billing) + 2 seated visitors (Waiting, Cafeteria)
 * - Gently cycling lift doors + indicator pulse
 * - Subtle scan pulse ring on the entrance QR poster while in intro phase
 */
export class LivingWorld {
  public readonly group = new THREE.Group();
  private walkers: PatrolWalker[] = [];
  private staff: Array<{ char: Character; phase: number }> = [];
  private liftDoors: LiftDoorRig[];
  private qrPulseRing: THREE.Mesh | null;
  private isIntro = true;

  constructor(liftDoors: LiftDoorRig[], qrPulseRing: THREE.Mesh | null) {
    this.liftDoors = liftDoors;
    this.qrPulseRing = qrPulseRing;
    this.spawnPatrols();
    this.spawnInhabitants();
  }

  setLiftDoors(liftDoors: LiftDoorRig[], qrPulseRing: THREE.Mesh | null): void {
    this.liftDoors = liftDoors;
    this.qrPulseRing = qrPulseRing;
    if (this.qrPulseRing) this.qrPulseRing.visible = this.isIntro;
  }

  setIntroActive(active: boolean): void {
    this.isIntro = active;
    if (this.qrPulseRing) this.qrPulseRing.visible = active;
  }

  private spawnPatrols(): void {
    // Carefully offset lanes (x ± 0.9 / z ± 0.9) so ambient walkers glide calmly without crowding
    const specs: Array<{
      waypoints: Array<[number, number]>;
      speed: number;
      pauseDuration: number;
      jacket: number;
      trouser: number;
      hair: number;
      accent: number;
    }> = [
      {
        // West-Central-North loop visitor (slate cardigan)
        waypoints: [
          [-15.1, -11.2],
          [-0.9, -11.2],
          [-0.9, -0.9],
          [-15.1, -0.9],
        ],
        speed: 1.45,
        pauseDuration: 1.4,
        jacket: 0xdce1e8,
        trouser: 0x4a4a4a,
        hair: 0x333333,
        accent: 0x9a9a9a,
      },
      {
        // East corridor staff (white coat, dark slate badge)
        waypoints: [
          [16.85, -11.0],
          [16.85, 11.0],
          [15.15, 11.0],
          [15.15, -11.0],
        ],
        speed: 1.75,
        pauseDuration: 0.9,
        jacket: 0xffffff,
        trouser: 0x6b7280,
        hair: 0x262626,
        accent: 0x1854c8,
      },
      {
        // South corridor visitor pausing near Pharmacy & Reception
        waypoints: [
          [-11.5, 13.0],
          [11.5, 13.0],
          [11.5, 11.1],
          [-11.5, 11.1],
        ],
        speed: 1.3,
        pauseDuration: 2.0,
        jacket: 0xe6e9ee,
        trouser: 0x3a3d42,
        hair: 0x404040,
        accent: 0x9a9a9a,
      },
      {
        // Central East visitor heading between Lifts & Cafeteria
        waypoints: [
          [1.0, 0.95],
          [14.8, 0.95],
          [14.8, -0.95],
          [1.0, -0.95],
        ],
        speed: 1.5,
        pauseDuration: 1.6,
        jacket: 0xcbd2dd,
        trouser: 0x4a4a4a,
        hair: 0x262626,
        accent: 0x4a4a4a,
      },
      {
        // North corridor nurse/staff loop
        waypoints: [
          [-14.5, -12.9],
          [14.5, -12.9],
          [14.5, -11.1],
          [-14.5, -11.1],
        ],
        speed: 1.65,
        pauseDuration: 1.2,
        jacket: 0xf4f6f9,
        trouser: 0x4a4a4a,
        hair: 0x1f1f1f,
        accent: 0x1854c8,
      },
    ];

    for (const s of specs) {
      const char = new Character(null, {
        jacketColor: s.jacket,
        trouserColor: s.trouser,
        hairColor: s.hair,
        accentColor: s.accent,
        hasBackpack: false,
        hasPhone: false,
      });
      const [sx, sz] = s.waypoints[0];
      const [nx, nz] = s.waypoints[1];
      const yaw = Math.atan2(nx - sx, nz - sz);
      char.root.position.set(sx, 0, sz);
      char.root.rotation.y = yaw;
      this.group.add(char.root);
      this.walkers.push({
        char,
        waypoints: s.waypoints,
        segIdx: 0,
        x: sx,
        z: sz,
        yaw,
        speed: s.speed,
        pauseTimer: 0,
        pauseDuration: s.pauseDuration,
        radius: 0.42,
      });
    }
  }

  private spawnInhabitants(): void {
    // Subtle stationary staff behind counters (Reception, Pharmacy, Billing) so rooms feel inhabited
    const counterStaff: Array<{ x: number; z: number; yaw: number; phase: number; accent: number }> = [
      { x: -8.0, z: 20.6, yaw: Math.PI, phase: 0.0, accent: 0x1854c8 },  // Receptionist
      { x: 8.0, z: 20.6, yaw: Math.PI, phase: 1.7, accent: 0x1854c8 },   // Pharmacist
      { x: 24.0, z: 8.0, yaw: -Math.PI / 2, phase: 3.1, accent: 0x4a4a4a }, // Billing clerk
    ];
    for (const st of counterStaff) {
      const c = new Character(null, {
        jacketColor: 0xffffff,
        trouserColor: 0x4a4a4a,
        hairColor: 0x262626,
        accentColor: st.accent,
        hasBackpack: false,
        hasPhone: false,
      });
      c.root.position.set(st.x, 0, st.z);
      c.root.rotation.y = st.yaw;
      c.update(0, 0);
      this.group.add(c.root);
      this.staff.push({ char: c, phase: st.phase });
    }

    // Two seated visitors on benches (Waiting Area & Cafeteria)
    const seated: Array<{ x: number; z: number; yaw: number; jacket: number; phase: number }> = [
      { x: -24.1, z: 6.4, yaw: 0.0, jacket: 0xdce1e8, phase: 0.8 },     // Waiting Area bench
      { x: 6.8, z: 7.6, yaw: Math.PI, jacket: 0xcbd2dd, phase: 2.3 },   // Cafeteria bench
    ];
    for (const se of seated) {
      const c = new Character(null, {
        jacketColor: se.jacket,
        trouserColor: 0x3a3d42,
        hairColor: 0x2f2f2f,
        accentColor: 0x9a9a9a,
        hasBackpack: false,
        hasPhone: false,
      });
      c.root.position.set(se.x, -0.34, se.z);
      c.root.rotation.y = se.yaw;
      c.thighL.rotation.x = -1.45;
      c.thighR.rotation.x = -1.45;
      c.shinL.rotation.x = 1.45;
      c.shinR.rotation.x = 1.45;
      c.upperArmL.rotation.set(-0.35, 0, 0.08);
      c.upperArmR.rotation.set(-0.35, 0, -0.08);
      c.forearmL.rotation.set(-0.65, 0, 0);
      c.forearmR.rotation.set(-0.65, 0, 0);
      this.group.add(c.root);
      this.staff.push({ char: c, phase: se.phase });
    }
  }

  /**
   * Soft personal-space push-out so player glides past ambient corridor walkers instead of ghosting through.
   */
  resolvePlayerPush(playerX: number, playerZ: number, playerRadius: number): { x: number; z: number } {
    let px = playerX;
    let pz = playerZ;
    for (const w of this.walkers) {
      const minDist = playerRadius + w.radius;
      const dx = px - w.x;
      const dz = pz - w.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minDist) {
        const push = minDist - d;
        px += (dx / d) * push;
        pz += (dz / d) * push;
      }
    }
    return { x: px, z: pz };
  }

  update(dt: number, timeSec: number): void {
    // 1. Ambient patrol walkers
    for (const w of this.walkers) {
      if (w.pauseTimer > 0) {
        w.pauseTimer -= dt;
        w.char.update(dt, 0);
        continue;
      }
      const nextIdx = (w.segIdx + 1) % w.waypoints.length;
      const [tx, tz] = w.waypoints[nextIdx];
      const dx = tx - w.x;
      const dz = tz - w.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.2) {
        w.segIdx = nextIdx;
        w.pauseTimer = w.pauseDuration;
        w.char.update(dt, 0);
      } else {
        const step = Math.min(dist, w.speed * dt);
        w.x += (dx / dist) * step;
        w.z += (dz / dist) * step;
        const goalYaw = Math.atan2(dx, dz);
        let diff = goalYaw - w.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        w.yaw += diff * (1 - Math.exp(-dt * 6));
        w.char.root.position.set(w.x, 0, w.z);
        w.char.root.rotation.y = w.yaw;
        w.char.update(dt, w.speed);
      }
    }

    // 2. Gentle breathing / head gaze for stationary staff & seated visitors
    for (const s of this.staff) {
      const sway = Math.sin(timeSec * 0.9 + s.phase);
      s.char.chest.rotation.x = sway * 0.015;
      s.char.head.rotation.y = Math.sin(timeSec * 0.45 + s.phase * 1.4) * 0.22;
    }

    // 3. Smoothly animated elevator doors + indicator light
    for (const lift of this.liftDoors) {
      const cycle = (timeSec * 0.14 + lift.phase) % 1;
      // Closed most of the time, opens smoothly, holds briefly, closes gently
      let open = 0;
      if (cycle > 0.45 && cycle < 0.57) open = (cycle - 0.45) / 0.12;
      else if (cycle >= 0.57 && cycle < 0.72) open = 1;
      else if (cycle >= 0.72 && cycle < 0.84) open = 1 - (cycle - 0.72) / 0.12;
      const scaleX = 1 - open * 0.72;
      const halfW = 0.94 * scaleX * 0.5;
      lift.left.scale.x = scaleX;
      lift.right.scale.x = scaleX;
      lift.left.position.x = -0.95 + halfW;
      lift.right.position.x = 0.95 - halfW;
      const mat = lift.light.material as THREE.MeshBasicMaterial;
      mat.color.setHex(open > 0.15 ? 0x80aaff : 0x1854c8);
    }

    // 4. Subtle scan pulse ring on entrance QR poster during intro
    if (this.qrPulseRing && this.isIntro) {
      const t = (timeSec * 0.65) % 1;
      const s = 0.88 + t * 0.52;
      this.qrPulseRing.scale.set(s, s, 1);
      (this.qrPulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.55;
    }
  }
}
