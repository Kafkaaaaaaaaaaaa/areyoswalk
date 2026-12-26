import * as THREE from "three";

/**
 * Procedural low-poly rigged humanoid using real THREE.Bone hierarchy:
 *   root -> hips -> spine -> chest -> neck -> head
 *                         -> shoulderL -> upperArmL -> forearmL -> handL
 *                         -> shoulderR -> upperArmR -> forearmR -> handR (+ smartphone!)
 *          -> thighL -> shinL -> footL
 *          -> thighR -> shinR -> footR
 *
 * Layered animation:
 *   1. Base procedural idle breathing or walk stride cycle.
 *   2. Additive upper-body pose blended ON TOP every frame: right arm raised, elbow bent,
 *      wrist angled so the phone faces the walker, and head tilted down looking at the screen.
 *
 * Palette strictly inside areyos brand (zero extra accents, no gold/yellow):
 *   #FFFFFF jacket, #4A4A4A trousers/hair, #9A9A9A accents, #D6DAE2 cool neutral hands/head,
 *   #1854C8 lanyard badge & shoes, #0A0A0A smartphone body.
 * Local forward = +Z.
 */
export interface CharacterStyle {
  jacketColor?: number;
  trouserColor?: number;
  hairColor?: number;
  skinColor?: number;
  accentColor?: number;
  packColor?: number;
  hasBackpack?: boolean;
  hasPhone?: boolean;
}

export class Character {
  public readonly root = new THREE.Group();
  public readonly hips = new THREE.Bone();
  public readonly spine = new THREE.Bone();
  public readonly chest = new THREE.Bone();
  public readonly neck = new THREE.Bone();
  public readonly head = new THREE.Bone();

  public readonly upperArmL = new THREE.Bone();
  public readonly forearmL = new THREE.Bone();
  public readonly handL = new THREE.Bone();

  public readonly upperArmR = new THREE.Bone();
  public readonly forearmR = new THREE.Bone();
  public readonly handR = new THREE.Bone();

  public readonly thighL = new THREE.Bone();
  public readonly shinL = new THREE.Bone();
  public readonly footL = new THREE.Bone();

  public readonly thighR = new THREE.Bone();
  public readonly shinR = new THREE.Bone();
  public readonly footR = new THREE.Bone();

  public readonly phoneGroup = new THREE.Group();
  public readonly phoneScreenMesh: THREE.Mesh | null = null;

  private walkPhase = 0;
  private speedBlend = 0; // 0 = idle, 1 = walking
  private idleTime = 0;
  private lookAtPhoneWeight = 1.0; // smoothly raised when holding phone
  private currentGlance = 0;
  private tmpPhonePos = new THREE.Vector3();

  constructor(phoneTexture: THREE.CanvasTexture | null, style: CharacterStyle = {}) {
    const jacketMat = new THREE.MeshLambertMaterial({ color: style.jacketColor ?? 0x1854c8 });
    const trouserMat = new THREE.MeshLambertMaterial({ color: style.trouserColor ?? 0x384152 });
    const skinMat = new THREE.MeshLambertMaterial({ color: style.skinColor ?? 0xe8c4a4 });
    const hairMat = new THREE.MeshLambertMaterial({ color: style.hairColor ?? 0x2c221d });
    const brandMat = new THREE.MeshLambertMaterial({ color: style.accentColor ?? 0xffffff });
    const shoeMat = new THREE.MeshLambertMaterial({ color: 0x1f242d });
    const packMat = new THREE.MeshLambertMaterial({ color: style.packColor ?? 0xf4f6fa });
    const hasBackpack = style.hasBackpack ?? true;
    const hasPhone = (style.hasPhone ?? true) && phoneTexture !== null;
    this.lookAtPhoneWeight = hasPhone ? 1.0 : 0.0;

    // Two-layer flat contact shadow underneath character (soft look, zero z-fighting, zero gradients)
    const shadowOuter = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 20),
      new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.07, depthWrite: false })
    );
    shadowOuter.rotation.x = -Math.PI / 2;
    shadowOuter.position.y = 0.022;
    const shadowInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 20),
      new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.12, depthWrite: false })
    );
    shadowInner.rotation.x = -Math.PI / 2;
    shadowInner.position.y = 0.024;
    this.root.add(shadowOuter, shadowInner);

    // Bone hierarchy setup (humanoid ~1.72 m tall)
    this.hips.position.set(0, 0.92, 0);
    this.root.add(this.hips);

    this.spine.position.set(0, 0.12, 0);
    this.hips.add(this.spine);

    this.chest.position.set(0, 0.24, 0);
    this.spine.add(this.chest);

    this.neck.position.set(0, 0.22, 0);
    this.chest.add(this.neck);

    this.head.position.set(0, 0.08, 0);
    this.neck.add(this.head);

    // Arms parented to chest
    this.upperArmL.position.set(0.24, 0.16, 0);
    this.chest.add(this.upperArmL);
    this.forearmL.position.set(0, -0.27, 0);
    this.upperArmL.add(this.forearmL);
    this.handL.position.set(0, -0.25, 0);
    this.forearmL.add(this.handL);

    this.upperArmR.position.set(-0.24, 0.16, 0);
    this.chest.add(this.upperArmR);
    this.forearmR.position.set(0, -0.27, 0);
    this.upperArmR.add(this.forearmR);
    this.handR.position.set(0, -0.25, 0);
    this.forearmR.add(this.handR);

    // Legs parented to hips
    this.thighL.position.set(0.11, -0.02, 0);
    this.hips.add(this.thighL);
    this.shinL.position.set(0, -0.43, 0);
    this.thighL.add(this.shinL);
    this.footL.position.set(0, -0.41, 0);
    this.shinL.add(this.footL);

    this.thighR.position.set(-0.11, -0.02, 0);
    this.hips.add(this.thighR);
    this.shinR.position.set(0, -0.43, 0);
    this.thighR.add(this.shinR);
    this.footR.position.set(0, -0.41, 0);
    this.shinR.add(this.footR);

    // Attach crisp low-poly body meshes directly to bones
    const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.2), trouserMat);
    this.hips.add(pelvisMesh);

    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.34, 0.22), jacketMat);
    torsoMesh.position.set(0, 0.1, 0);
    this.spine.add(torsoMesh);

    const chestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.22, 0.23), jacketMat);
    chestMesh.position.set(0, 0.08, 0);
    this.chest.add(chestMesh);

    // Subtle brand blue collar/lanyard stripe on front & back so avatar reads cleanly in 3rd person
    const stripeFront = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.015), brandMat);
    stripeFront.position.set(0, 0.06, 0.12);
    this.chest.add(stripeFront);
    const backBadge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.015), brandMat);
    backBadge.position.set(0, 0.11, -0.12);
    this.chest.add(backBadge);

    // Backpack (crisp light-grey detail that reads cleanly from 3rd-person follow on player)
    if (hasBackpack) {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.12), packMat);
      pack.position.set(0, 0.04, -0.17);
      this.chest.add(pack);
      const packTab = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.02), brandMat);
      packTab.position.set(0, 0.14, -0.235);
      this.chest.add(packTab);
    }

    // Head + clean hair cap
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8), skinMat);
    neckMesh.position.y = 0.04;
    this.neck.add(neckMesh);

    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.22), skinMat);
    headMesh.position.y = 0.12;
    this.head.add(headMesh);

    const hairCap = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.1, 0.235), hairMat);
    hairCap.position.set(0, 0.22, -0.01);
    this.head.add(hairCap);
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.16, 0.08), hairMat);
    hairBack.position.set(0, 0.15, -0.09);
    this.head.add(hairBack);

    // Minimalist eye marks on +Z face
    const eyeGeo = new THREE.BoxGeometry(0.028, 0.024, 0.012);
    const eyeL = new THREE.Mesh(eyeGeo, shoeMat);
    eyeL.position.set(0.052, 0.13, 0.112);
    const eyeR = new THREE.Mesh(eyeGeo, shoeMat);
    eyeR.position.set(-0.052, 0.13, 0.112);
    this.head.add(eyeL, eyeR);

    // Limbs helper
    const addArm = (ua: THREE.Bone, fa: THREE.Bone, ha: THREE.Bone) => {
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.27, 0.11), jacketMat);
      m1.position.y = -0.135;
      ua.add(m1);
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.25, 0.095), jacketMat);
      m2.position.y = -0.125;
      fa.add(m2);
      const m3 = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.085), skinMat);
      m3.position.y = -0.04;
      ha.add(m3);
    };
    addArm(this.upperArmL, this.forearmL, this.handL);
    addArm(this.upperArmR, this.forearmR, this.handR);

    const addLeg = (th: THREE.Bone, sh: THREE.Bone, ft: THREE.Bone) => {
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.43, 0.15), trouserMat);
      m1.position.y = -0.215;
      th.add(m1);
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.41, 0.13), trouserMat);
      m2.position.y = -0.205;
      sh.add(m2);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.25), shoeMat);
      shoe.position.set(0, -0.045, 0.055);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.025, 0.256), brandMat);
      sole.position.set(0, -0.08, 0.055);
      ft.add(shoe, sole);
    };
    addLeg(this.thighL, this.shinL, this.footL);
    addLeg(this.thighR, this.shinR, this.footR);

    // Smartphone attached directly to rightHand bone (only for hero walker / phone carriers)
    if (hasPhone && phoneTexture) {
      const phoneBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.17, 0.02, 0.30),
        new THREE.MeshLambertMaterial({ color: 0x0a0a0a })
      );
      this.phoneScreenMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.152, 0.278),
        new THREE.MeshBasicMaterial({ map: phoneTexture })
      );
      // Screen faces UP (+Y) toward walker's eyes and slightly back toward shoulder camera
      this.phoneScreenMesh.rotation.x = -Math.PI / 2;
      this.phoneScreenMesh.position.y = 0.0115;

      this.phoneGroup.add(phoneBody, this.phoneScreenMesh);
      // Position on palm of rightHand bone slightly out to the right so phone is unobstructed over the right shoulder
      this.phoneGroup.position.set(-0.04, -0.04, 0.15);
      this.phoneGroup.rotation.set(0.55, Math.PI, 0.0); // angled cleanly toward walker & over-the-shoulder camera
      this.handR.add(this.phoneGroup);
    }

    // Start in clean idle pose immediately
    this.update(0, 0);
  }

  getPhoneWorldPosition(out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? this.tmpPhonePos;
    this.root.updateMatrixWorld(true);
    if (this.phoneScreenMesh) return this.phoneScreenMesh.getWorldPosition(target);
    return this.handR.getWorldPosition(target);
  }

  setPhonePoseWeight(w: number): void {
    this.lookAtPhoneWeight = Math.max(0, Math.min(1, w));
  }

  /**
   * Advances idle / walk skeletal cycle, then applies additive phone-holding
   * arm-raise + head-tilt layer cleanly on top every frame.
   */
  update(dt: number, moveSpeed: number, turnGlance = 0): void {
    this.idleTime += dt;
    const targetBlend = Math.min(1, moveSpeed / 2.2);
    this.speedBlend += (targetBlend - this.speedBlend) * (1 - Math.exp(-dt * 10));
    this.currentGlance += (turnGlance - this.currentGlance) * (1 - Math.exp(-dt * 5));

    if (this.speedBlend > 0.01) {
      this.walkPhase += dt * (4.2 + moveSpeed * 1.45);
    }

    const s = Math.sin(this.walkPhase);
    const c = Math.cos(this.walkPhase);
    const w = this.speedBlend;
    const breath = Math.sin(this.idleTime * 2.1);

    // Base hips bob & subtle sway
    this.hips.position.y = 0.92 + Math.abs(s) * 0.045 * w + breath * 0.008 * (1 - w);
    this.hips.rotation.y = s * 0.06 * w;
    this.spine.rotation.x = 0.04 * w + breath * 0.012;
    this.chest.rotation.y = -s * 0.07 * w;

    // Legs (walk stride cycle)
    this.thighL.rotation.x = -s * 0.56 * w;
    this.shinL.rotation.x = Math.max(0, s * 0.62) * w;
    this.footL.rotation.x = Math.max(0, -c * 0.2) * w;

    this.thighR.rotation.x = s * 0.56 * w;
    this.shinR.rotation.x = Math.max(0, -s * 0.62) * w;
    this.footR.rotation.x = Math.max(0, c * 0.2) * w;

    // Left arm swings naturally opposite right leg
    this.upperArmL.rotation.set(s * 0.48 * w + breath * 0.02, 0, 0.08);
    this.forearmL.rotation.set(-0.22 * w - 0.08, 0, 0);

    // Base right arm idle/swing before additive phone pose layer
    const baseRUpperX = -s * 0.45 * w;
    const baseRForeX = -0.2 * w;

    // ---------- ADDITIVE POSE LAYER: Right arm raised holding phone + head tilted down ----------
    const pw = this.lookAtPhoneWeight;
    const bob = s * 0.035 * w + breath * 0.01;

    // Raise right shoulder forward (-X pitches forward on +Z-facing bone) & slightly clear of torso
    this.upperArmR.rotation.set(
      THREE.MathUtils.lerp(baseRUpperX, -0.84 + bob * 0.6, pw),
      THREE.MathUtils.lerp(0, 0.08, pw),
      THREE.MathUtils.lerp(-0.08, -0.28, pw)
    );
    // Bend right elbow upward so phone hovers comfortably in view on right side
    this.forearmR.rotation.set(
      THREE.MathUtils.lerp(baseRForeX, -0.86 - bob * 0.5, pw),
      THREE.MathUtils.lerp(0, 0.1, pw),
      0
    );
    // Level hand slightly so screen faces the walker & right-shoulder camera cleanly
    this.handR.rotation.set(
      THREE.MathUtils.lerp(0, 0.42, pw),
      THREE.MathUtils.lerp(0, -0.08, pw),
      THREE.MathUtils.lerp(0, 0.1, pw)
    );

    // Tilt head & neck gently downward toward the smartphone, with subtle glance toward upcoming turns
    this.neck.rotation.x = THREE.MathUtils.lerp(0, 0.14, pw);
    this.head.rotation.x = THREE.MathUtils.lerp(0, 0.25 + breath * 0.015, pw);
    this.head.rotation.y = THREE.MathUtils.lerp(0, -0.18, pw) + this.currentGlance * 0.14;
  }
}
