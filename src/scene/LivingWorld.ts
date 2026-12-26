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
 * Adds lively, colorful life to the expanded single-floor hospital (88 m x 68 m):
 * - 10 ambient low-poly visitors & staff walking smooth corridor loops (soft bump collision)
 * - 6 standing counter staff in department-matched outfits (ER, Reception, Pharmacy, Billing, Insurance, Records)
 * - 5 seated visitors across Waiting Lounge, Cafeteria, and ICU Lobby
 * - Gently cycling lift doors + indicator pulse
 * - Subtle scan pulse ring on the entrance QR pedestal while in intro phase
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
    const specs: Array<{
      waypoints: Array<[number, number]>;
      speed: number;
      pauseDuration: number;
      jacket: number;
      trouser: number;
      hair: number;
      skin: number;
      accent: number;
    }> = [
      {
        // Central North-West loop — warm terracotta sweater
        waypoints: [[-15.1, -8.9], [-0.9, -8.9], [-0.9, 7.1], [-15.1, 7.1]],
        speed: 1.45, pauseDuration: 1.4,
        jacket: 0xc96f53, trouser: 0x3b4252, hair: 0x2c221d, skin: 0xe6be9a, accent: 0xffffff,
      },
      {
        // Central East spine — doctor white coat, cobalt lanyard
        waypoints: [[16.85, -23.0], [16.85, 23.0], [15.15, 23.0], [15.15, -23.0]],
        speed: 1.75, pauseDuration: 1.0,
        jacket: 0xffffff, trouser: 0x334155, hair: 0x1e1b18, skin: 0xc6936f, accent: 0x1854c8,
      },
      {
        // South Lobby — sage cardigan visitor
        waypoints: [[-29.0, 24.9], [29.0, 24.9], [29.0, 23.1], [-29.0, 23.1]],
        speed: 1.35, pauseDuration: 1.8,
        jacket: 0x5c946e, trouser: 0x3a3d42, hair: 0x3d2a1f, skin: 0xf0d2b6, accent: 0xeaf5ee,
      },
      {
        // Mid-South East — teal scrubs nurse
        waypoints: [[0.9, 8.9], [31.0, 8.9], [31.0, 7.1], [0.9, 7.1]],
        speed: 1.5, pauseDuration: 1.5,
        jacket: 0x2e8b99, trouser: 0x246d78, hair: 0x26201d, skin: 0xb9825c, accent: 0xffffff,
      },
      {
        // North Wing Hall — soft coral-rose jacket
        waypoints: [[-29.0, -24.9], [29.0, -24.9], [29.0, -23.1], [-29.0, -23.1]],
        speed: 1.65, pauseDuration: 1.2,
        jacket: 0xd96b64, trouser: 0x384152, hair: 0x1f1916, skin: 0xe8c4a4, accent: 0xfbe9e7,
      },
      {
        // Far West Hall — doctor white coat, teal lanyard
        waypoints: [[-32.9, -22.0], [-32.9, 22.0], [-31.1, 22.0], [-31.1, -22.0]],
        speed: 1.4, pauseDuration: 1.6,
        jacket: 0xfcfbf8, trouser: 0x475569, hair: 0x4a3324, skin: 0xdfa982, accent: 0x2e8b99,
      },
      {
        // Far East Hall — dusty plum vest visitor
        waypoints: [[32.9, 22.0], [32.9, -22.0], [31.1, -22.0], [31.1, 22.0]],
        speed: 1.55, pauseDuration: 1.3,
        jacket: 0x7c6089, trouser: 0x333945, hair: 0x231b17, skin: 0xf0cfb3, accent: 0xeae5f0,
      },
      {
        // Mid-North West-East — sky-blue shirt visitor
        waypoints: [[-30.5, -7.1], [15.0, -7.1], [15.0, -8.9], [-30.5, -8.9]],
        speed: 1.3, pauseDuration: 2.0,
        jacket: 0x5c91cc, trouser: 0x3b4252, hair: 0x2b221e, skin: 0xcf9b74, accent: 0xeaf1fd,
      },
      {
        // West Spine — mint nurse scrubs
        waypoints: [[-16.85, 22.0], [-16.85, -22.0], [-15.15, -22.0], [-15.15, 22.0]],
        speed: 1.6, pauseDuration: 1.1,
        jacket: 0x459474, trouser: 0x34755a, hair: 0x1d1917, skin: 0xab7754, accent: 0xffffff,
      },
      {
        // Central Spine stroll — navy coat visitor
        waypoints: [[0.85, 23.0], [0.85, -23.0], [-0.85, -23.0], [-0.85, 23.0]],
        speed: 1.5, pauseDuration: 1.4,
        jacket: 0x3c527a, trouser: 0x2d3340, hair: 0x3b2c22, skin: 0xecc9ac, accent: 0x80aaff,
      },
    ];

    for (const s of specs) {
      const char = new Character(null, {
        jacketColor: s.jacket,
        trouserColor: s.trouser,
        hairColor: s.hair,
        skinColor: s.skin,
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
    // Stationary staff behind room counters (color-coded to each department)
    const counterStaff: Array<{
      x: number; z: number; yaw: number; phase: number;
      jacket: number; trouser: number; skin: number; hair: number; accent: number;
    }> = [
      { x: -24.0, z: 32.7, yaw: Math.PI, phase: 0.4, jacket: 0xd65a50, trouser: 0x384152, skin: 0xe6be9a, hair: 0x231b17, accent: 0xffffff }, // Emergency
      { x: -8.0, z: 32.7, yaw: Math.PI, phase: 0.0, jacket: 0xffffff, trouser: 0x334155, skin: 0xd6a17a, hair: 0x1e1815, accent: 0x1854c8 },  // Reception
      { x: 8.0, z: 32.7, yaw: Math.PI, phase: 1.7, jacket: 0x3b8c66, trouser: 0x2f6f51, skin: 0xf0cfb3, hair: 0x3a2a20, accent: 0xffffff },   // Pharmacy
      { x: 24.0, z: 32.7, yaw: Math.PI, phase: 2.5, jacket: 0x3b588c, trouser: 0x2f3542, skin: 0xbe8862, hair: 0x221b18, accent: 0xeaf1fd },  // Billing
      { x: 24.0, z: 11.2, yaw: 0.0, phase: 3.1, jacket: 0x2e8b99, trouser: 0x256973, skin: 0xe8c4a4, hair: 0x2e231d, accent: 0xffffff },      // Insurance
      { x: 41.4, z: 16.0, yaw: -Math.PI / 2, phase: 1.2, jacket: 0x7c6089, trouser: 0x363b47, skin: 0xcf9b74, hair: 0x1e1a18, accent: 0xffffff }, // Records
    ];
    for (const st of counterStaff) {
      const c = new Character(null, {
        jacketColor: st.jacket,
        trouserColor: st.trouser,
        hairColor: st.hair,
        skinColor: st.skin,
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

    // Five seated visitors on benches in colorful everyday outfits
    const seated: Array<{
      x: number; z: number; yaw: number; jacket: number; trouser: number; skin: number; hair: number; phase: number;
    }> = [
      { x: -25.8, z: 14.0, yaw: 0.0, jacket: 0xc97457, trouser: 0x3b4252, skin: 0xe6be9a, hair: 0x2a201b, phase: 0.8 },      // Waiting Lounge
      { x: -22.2, z: 14.0, yaw: 0.0, jacket: 0x5c91cc, trouser: 0x334155, skin: 0xbe8862, hair: 0x1d1816, phase: 1.9 },      // Waiting Lounge
      { x: 6.2, z: 18.0, yaw: Math.PI, jacket: 0x5c946e, trouser: 0x3a3d42, skin: 0xf0cfb3, hair: 0x3d2a1f, phase: 2.3 },    // Cafeteria
      { x: 9.8, z: 18.0, yaw: Math.PI, jacket: 0xd96b64, trouser: 0x333945, skin: 0xcf9b74, hair: 0x221b18, phase: 0.3 },    // Cafeteria
      { x: 6.2, z: -18.0, yaw: 0.0, jacket: 0x7c6089, trouser: 0x384152, skin: 0xe8c4a4, hair: 0x2b211c, phase: 1.4 },       // ICU Lobby
    ];
    for (const se of seated) {
      const c = new Character(null, {
        jacketColor: se.jacket,
        trouserColor: se.trouser,
        hairColor: se.hair,
        skinColor: se.skin,
        accentColor: 0xffffff,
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

    for (const s of this.staff) {
      const sway = Math.sin(timeSec * 0.9 + s.phase);
      s.char.chest.rotation.x = sway * 0.015;
      s.char.head.rotation.y = Math.sin(timeSec * 0.45 + s.phase * 1.4) * 0.22;
    }

    for (const lift of this.liftDoors) {
      const cycle = (timeSec * 0.14 + lift.phase) % 1;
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

    if (this.qrPulseRing && this.isIntro) {
      const t = (timeSec * 0.65) % 1;
      const s = 0.88 + t * 0.52;
      this.qrPulseRing.scale.set(s, s, 1);
      (this.qrPulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.55;
    }
  }
}
