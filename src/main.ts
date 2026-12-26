import * as THREE from "three";
import hospitalJson from "./data/hospital.json";
import { resolvePlayerCollisions } from "./core/collision";
import { Navigator } from "./core/pathfinding";
import { PhoneMapRenderer } from "./map/PhoneMapRenderer";
import { CameraRig } from "./scene/CameraRig";
import { Character } from "./scene/Character";
import { HospitalBuilder } from "./scene/HospitalBuilder";
import { LivingWorld } from "./scene/LivingWorld";
import { RouteVisual } from "./scene/RouteVisual";
import { AutoWalkController } from "./ui/AutoWalk";
import { InputController } from "./ui/Input";
import type { CameraMode, FloorLayout, FrameAspect, GamePhase, RoomDef, RouteResult } from "./types";
import "./styles.css";

const layout = hospitalJson as unknown as FloorLayout;

class AreyosWalkApp {
  private frameEl!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;

  private navigator = new Navigator(layout);
  private hospital = new HospitalBuilder();
  private phoneMap = new PhoneMapRenderer(layout);
  private character = new Character(this.phoneMap.texture);
  private routeVisual = new RouteVisual();
  private living!: LivingWorld;
  private cameraRig!: CameraRig;
  private input = new InputController();
  private autoWalk = new AutoWalkController();

  // Game state
  private phase: GamePhase = "intro";
  private aspect: FrameAspect = "full";
  private uiHidden = false;
  private charX = 0;
  private charZ = 19.3;
  private charYaw = Math.PI;
  private moveSpeed = 0;
  private lastCamHighlight: CameraMode = "follow";
  private currentRoute: RouteResult | null = null;
  private startTimeMs = 0;
  private elapsedSeconds = 0;
  private wrongTurns = 0;
  private offRouteCooldown = 0;
  private lastInstruction = "Scan QR to choose a place";
  private toastTimer: number | null = null;

  // UI refs
  private hudLayer!: HTMLElement;
  private unhideBtn!: HTMLButtonElement;
  private introOverlay!: HTMLElement;
  private pickOverlay!: HTMLElement;
  private mapModal!: HTMLElement;
  private arrivedOverlay!: HTMLElement;
  private searchInput!: HTMLInputElement;
  private destList!: HTMLElement;
  private statusLabel!: HTMLElement;
  private statusText!: HTMLElement;
  private statusMeta!: HTMLElement;
  private miniMapCanvas!: HTMLCanvasElement;
  private enlargedMapCanvas!: HTMLCanvasElement;
  private toastEl!: HTMLElement;
  private autoWalkBtn!: HTMLButtonElement;
  private camBtns: Record<CameraMode, HTMLButtonElement> = {} as Record<CameraMode, HTMLButtonElement>;
  private aspectBtns: Record<FrameAspect, HTMLButtonElement> = {} as Record<FrameAspect, HTMLButtonElement>;

  private lastFrameMs = performance.now();
  private isTouch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  private tmpPhonePos = new THREE.Vector3();

  constructor() {
    this.buildDom();
    this.initScene();
    this.bindEvents();
    this.resetToEntrance();
    this.exposeDebugHook();
    this.lastFrameMs = performance.now();
    requestAnimationFrame(this.tick);
  }

  private buildDom(): void {
    const root = document.getElementById("root")!;
    root.innerHTML = `
      <div id="viewportFrame" class="viewport-frame">
        <canvas id="gameCanvas"></canvas>

        <button id="unhideBtn" class="btn btn-sm unhide-btn hidden" type="button">Show UI</button>

        <div id="hudLayer" class="hud-layer">
          <div class="hud-top hud-chrome">
            <div class="brand-pill">
              <img src="./areyos-icon.svg" alt="areyos" />
              <span>areyos</span>
              <span class="sub">walk</span>
            </div>
            <div class="hud-controls">
              <button class="btn btn-sm active" data-cam="follow" type="button">Follow</button>
              <button class="btn btn-sm" data-cam="shoulder" type="button">Phone</button>
              <button class="btn btn-sm" data-cam="topdown" type="button">Top</button>
              <button id="openPickerBtn" class="btn btn-sm" type="button">Destinations</button>
              <button id="autoWalkBtn" class="btn btn-sm" type="button">Auto walk</button>
              <button class="btn btn-sm active" data-aspect="full" type="button">Full</button>
              <button class="btn btn-sm" data-aspect="16:9" type="button">16:9</button>
              <button class="btn btn-sm" data-aspect="9:16" type="button">9:16</button>
              <button id="hideUiBtn" class="btn btn-sm" type="button">Hide UI</button>
            </div>
          </div>

          <div class="hud-bottom hud-chrome">
            <div class="left-cluster">
              <div id="joystickBase" class="joystick-base" aria-label="Movement joystick">
                <div id="joystickKnob" class="joystick-knob"></div>
              </div>
              <div class="status-card">
                <span id="statusLabel" class="status-label">Main entrance</span>
                <span id="statusText" class="status-text">Scan the QR poster to start.</span>
                <span id="statusMeta" class="status-meta">No app. No sign-up.</span>
              </div>
              <div class="controls-hint">WASD / Arrow keys to walk · H to hide UI</div>
            </div>

            <button id="miniMapBtn" class="phone-overlay-btn" type="button" aria-label="Enlarge phone map">
              <canvas id="miniMapCanvas" class="phone-overlay-canvas" width="512" height="880"></canvas>
            </button>
          </div>
        </div>

        <div id="toast" class="toast hidden"></div>

        <!-- Phase 1: QR Poster Intro -->
        <div id="introOverlay" class="overlay">
          <div class="card">
            <div class="card-head">
              <div class="card-brand">
                <img src="./areyos-icon.svg" alt="areyos" />
                <span>areyos walk</span>
              </div>
              <span class="status-label">Ground floor</span>
            </div>
            <h1>Scan the entrance QR to begin.</h1>
            <p>Walk through a fictional hospital floor by reading the live map on your phone. Follow the blue line in your hand, not on the floor.</p>
            <button id="scanQrBtn" class="btn btn-action" type="button">Scan QR poster</button>
            <p class="fine">Game simulation: the walker dot and route recalculation illustrate the walk inside this demo. In a real building, areyos delivers fixed written steps from a static QR code.</p>
          </div>
        </div>

        <!-- Phase 2: Searchable Destination Picker -->
        <div id="pickOverlay" class="overlay hidden">
          <div class="card">
            <div class="card-head">
              <h2>Where are you going?</h2>
              <button id="closePickBtn" class="btn btn-sm" type="button">Close</button>
            </div>
            <input id="searchInput" class="search-input" type="search" placeholder="Search reception, pharmacy, lab, OPD..." autocomplete="off" />
            <div id="destList" class="dest-list"></div>
          </div>
        </div>

        <!-- Enlarged Phone Map Modal -->
        <div id="mapModal" class="overlay overlay-clear hidden">
          <div class="card enlarged-map-card">
            <div class="card-head" style="width:100%;">
              <h2>Phone map</h2>
              <button id="closeMapModalBtn" class="btn btn-sm" type="button">Close</button>
            </div>
            <canvas id="enlargedMapCanvas" class="enlarged-map-canvas" width="512" height="880"></canvas>
          </div>
        </div>

        <!-- Phase 4: Arrival Summary -->
        <div id="arrivedOverlay" class="overlay hidden">
          <div class="card">
            <div class="card-head">
              <div class="card-brand">
                <img src="./areyos-icon.svg" alt="areyos" />
                <span>areyos walk</span>
              </div>
              <span class="status-label">Arrived</span>
            </div>
            <h2 id="arrivedTitle">Destination reached.</h2>
            <p id="arrivedSub">You followed the route from the entrance QR.</p>
            <div class="stats-grid">
              <div class="stat-box">
                <div class="stat-label">Time taken</div>
                <div id="statTime" class="stat-value">0s</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">Wrong turns</div>
                <div id="statWrong" class="stat-value">0</div>
              </div>
            </div>
            <div class="row-btns">
              <button id="playAgainBtn" class="btn btn-action" type="button">Play again</button>
              <button id="pickAnotherBtn" class="btn" type="button">New destination</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.frameEl = document.getElementById("viewportFrame")!;
    this.canvas = document.getElementById("gameCanvas") as HTMLCanvasElement;
    this.hudLayer = document.getElementById("hudLayer")!;
    this.unhideBtn = document.getElementById("unhideBtn") as HTMLButtonElement;
    this.introOverlay = document.getElementById("introOverlay")!;
    this.pickOverlay = document.getElementById("pickOverlay")!;
    this.mapModal = document.getElementById("mapModal")!;
    this.arrivedOverlay = document.getElementById("arrivedOverlay")!;
    this.searchInput = document.getElementById("searchInput") as HTMLInputElement;
    this.destList = document.getElementById("destList")!;
    this.statusLabel = document.getElementById("statusLabel")!;
    this.statusText = document.getElementById("statusText")!;
    this.statusMeta = document.getElementById("statusMeta")!;
    this.miniMapCanvas = document.getElementById("miniMapCanvas") as HTMLCanvasElement;
    this.enlargedMapCanvas = document.getElementById("enlargedMapCanvas") as HTMLCanvasElement;
    this.toastEl = document.getElementById("toast")!;
    this.autoWalkBtn = document.getElementById("autoWalkBtn") as HTMLButtonElement;

    document.querySelectorAll<HTMLButtonElement>("[data-cam]").forEach((b) => {
      this.camBtns[b.dataset.cam as CameraMode] = b;
    });
    document.querySelectorAll<HTMLButtonElement>("[data-aspect]").forEach((b) => {
      this.aspectBtns[b.dataset.aspect as FrameAspect] = b;
    });

    this.input.bindJoystick(
      document.getElementById("joystickBase")!,
      document.getElementById("joystickKnob")!
    );
  }

  private initScene(): void {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isTouch ? 1.5 : 2));
    this.renderer.setClearColor(0xf7f8fa, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xf7f8fa, 42, 92);

    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 140);

    // Bright, even daylight hospital interior lighting (fast on mid-range Android)
    const hemi = new THREE.HemisphereLight(0xffffff, 0xe8ecf2, 1.7);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.05);
    sun.position.set(14, 34, 22);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xeef3ff, 0.7);
    fill.position.set(-22, 18, -16);
    this.scene.add(fill);

    this.hospital.build(layout);
    this.scene.add(this.hospital.group);
    this.living = new LivingWorld(this.hospital.liftDoors, this.hospital.qrPulseRing);
    this.scene.add(this.living.group);
    this.scene.add(this.routeVisual.group);
    this.scene.add(this.character.root);

    this.cameraRig = new CameraRig(this.camera, layout);
    this.handleResize();
    window.addEventListener("resize", () => this.handleResize());
  }

  private handleResize(): void {
    const w = Math.max(100, this.frameEl.clientWidth || window.innerWidth);
    const h = Math.max(100, this.frameEl.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private bindEvents(): void {
    document.getElementById("scanQrBtn")!.addEventListener("click", () => {
      this.introOverlay.classList.add("hidden");
      this.openDestinationPicker();
    });

    document.getElementById("openPickerBtn")!.addEventListener("click", () => {
      if (this.phase === "intro") this.introOverlay.classList.add("hidden");
      this.openDestinationPicker();
    });

    document.getElementById("closePickBtn")!.addEventListener("click", () => {
      this.pickOverlay.classList.add("hidden");
      if (!this.currentRoute && this.phase === "pick") {
        this.phase = "walking";
      }
    });

    this.searchInput.addEventListener("input", () => this.renderDestinationList());

    document.getElementById("miniMapBtn")!.addEventListener("click", () => {
      this.mapModal.classList.remove("hidden");
      this.copyPhoneCanvas();
    });
    document.getElementById("closeMapModalBtn")!.addEventListener("click", () => {
      this.mapModal.classList.add("hidden");
    });
    this.mapModal.addEventListener("click", (e) => {
      if (e.target === this.mapModal) this.mapModal.classList.add("hidden");
    });

    document.getElementById("playAgainBtn")!.addEventListener("click", () => {
      this.arrivedOverlay.classList.add("hidden");
      this.resetToEntrance();
    });
    document.getElementById("pickAnotherBtn")!.addEventListener("click", () => {
      this.arrivedOverlay.classList.add("hidden");
      this.openDestinationPicker();
    });

    this.autoWalkBtn.addEventListener("click", () => this.toggleAutoWalk());

    Object.entries(this.camBtns).forEach(([mode, btn]) => {
      btn.addEventListener("click", () => this.setCameraMode(mode as CameraMode));
    });

    Object.entries(this.aspectBtns).forEach(([asp, btn]) => {
      btn.addEventListener("click", () => this.setAspect(asp as FrameAspect));
    });

    document.getElementById("hideUiBtn")!.addEventListener("click", () => this.setUiHidden(true));
    this.unhideBtn.addEventListener("click", () => this.setUiHidden(false));

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!this.mapModal.classList.contains("hidden")) this.mapModal.classList.add("hidden");
        else if (!this.pickOverlay.classList.contains("hidden")) {
          this.pickOverlay.classList.add("hidden");
          if (!this.currentRoute && this.phase === "pick") this.phase = "walking";
        }
        return;
      }
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      if (e.key.toLowerCase() === "h") {
        this.setUiHidden(!this.uiHidden);
      }
    });
  }

  private setCameraMode(mode: CameraMode): void {
    this.autoWalk.stop(this.cameraRig);
    this.autoWalkBtn.classList.remove("active");
    this.cameraRig.setMode(mode);
    this.lastCamHighlight = mode;
    Object.entries(this.camBtns).forEach(([m, b]) => b.classList.toggle("active", m === mode));
  }

  private setAspect(asp: FrameAspect): void {
    this.aspect = asp;
    this.frameEl.classList.toggle("aspect-16x9", asp === "16:9");
    this.frameEl.classList.toggle("aspect-9x16", asp === "9:16");
    Object.entries(this.aspectBtns).forEach(([a, b]) => b.classList.toggle("active", a === asp));
    this.handleResize();
  }

  private setUiHidden(hide: boolean): void {
    this.uiHidden = hide;
    this.hudLayer.classList.toggle("hud-hidden", hide);
    this.unhideBtn.classList.toggle("hidden", !hide);
  }

  private resetToEntrance(): void {
    this.autoWalk.stop(this.cameraRig);
    this.autoWalkBtn.classList.remove("active");
    this.toastEl.classList.add("hidden");
    const startNode = this.navigator.getNode(layout.meta.startNodeId)!;
    this.charX = startNode.x;
    this.charZ = startNode.z;
    this.charYaw = layout.meta.startYaw;
    this.moveSpeed = 0;
    this.currentRoute = null;
    this.wrongTurns = 0;
    this.elapsedSeconds = 0;
    this.startTimeMs = 0;
    this.offRouteCooldown = 0;
    this.lastInstruction = "Scan QR to choose a place";
    this.routeVisual.clear();
    this.character.root.position.set(this.charX, 0, this.charZ);
    this.character.root.rotation.y = this.charYaw;
    this.character.update(0, 0);

    this.phase = "intro";
    this.living.setIntroActive(true);
    this.introOverlay.classList.remove("hidden");
    this.pickOverlay.classList.add("hidden");
    this.arrivedOverlay.classList.add("hidden");
    this.mapModal.classList.add("hidden");
    this.toastEl.classList.add("hidden");

    const intro = this.cameraRig.getIntroTargets(this.charX, this.charZ);
    this.cameraRig.setCinematic(intro.pos, intro.look);
    this.cameraRig.snap(this.charX, this.charZ, this.charYaw, this.character.getPhoneWorldPosition(this.tmpPhonePos));

    this.statusLabel.textContent = "Main entrance";
    this.statusText.textContent = "Scan the QR poster to start.";
    this.statusMeta.textContent = "No app. No sign-up.";
    this.phoneMap.render(this.charX, this.charZ, this.charYaw, null, this.lastInstruction, true);
    this.copyPhoneCanvas();
  }

  private openDestinationPicker(): void {
    this.phase = "pick";
    this.living.setIntroActive(false);
    this.autoWalk.stop(this.cameraRig);
    this.autoWalkBtn.classList.remove("active");
    this.searchInput.value = "";
    this.pickOverlay.classList.remove("hidden");
    this.renderDestinationList();
    setTimeout(() => this.searchInput.focus(), 60);
  }

  private renderDestinationList(): void {
    const q = this.searchInput.value.trim().toLowerCase();
    const list = layout.rooms.filter((r) => {
      if (!r.searchable) return false;
      if (!q) return true;
      const hay = [r.name, r.shortLabel, ...r.aliases].join(" ").toLowerCase();
      return hay.includes(q);
    });
    this.destList.innerHTML = "";
    if (list.length === 0) {
      this.destList.innerHTML = `<p class="fine" style="border:none;padding:4px 0;">No matching room found.</p>`;
      return;
    }
    const catMap: Record<string, string> = {
      front: "Desk",
      care: "Care",
      diagnostic: "Diagnostics",
      utility: "Utility",
      dining: "Dining",
      entrance: "Entrance",
    };
    for (const r of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dest-btn";
      b.innerHTML = `<span>${r.name}</span><span class="cat">${catMap[r.category] || ""}</span>`;
      b.addEventListener("click", () => this.selectDestination(r));
      this.destList.appendChild(b);
    }
  }

  private selectDestination(room: RoomDef): void {
    const near = this.navigator.findNearestNode(this.charX, this.charZ);
    const route = this.navigator.computeRoute(near.id, room);
    if (!route) {
      this.showToast("Could not find a route.");
      return;
    }
    this.currentRoute = route;
    this.routeVisual.setRoute(route);
    this.pickOverlay.classList.add("hidden");
    this.introOverlay.classList.add("hidden");
    this.arrivedOverlay.classList.add("hidden");
    this.phase = "walking";
    this.living.setIntroActive(false);
    this.startTimeMs = performance.now();
    this.wrongTurns = 0;
    this.offRouteCooldown = 0;
    this.cameraRig.setCinematic(null, null);
    this.lastInstruction = this.navigator.getNextInstruction(this.charX, this.charZ, route);
    this.statusLabel.textContent = `To ${room.shortLabel}`;
    this.statusText.textContent = this.lastInstruction;
    this.statusMeta.textContent = `${route.distanceMeters} m · Wrong turns: ${this.wrongTurns}`;
    this.phoneMap.render(this.charX, this.charZ, this.charYaw, route, this.lastInstruction, true);
    this.copyPhoneCanvas();
  }

  private toggleAutoWalk(): void {
    if (this.autoWalk.active) {
      this.autoWalk.stop(this.cameraRig);
      this.autoWalkBtn.classList.remove("active");
      this.showToast("Auto walk paused");
      return;
    }
    if (!this.currentRoute) {
      // Pick Radiology (multi-turn route across hospital!) if no destination chosen yet
      const defRoom = layout.rooms.find((r) => r.id === "radiology") || layout.rooms.find((r) => r.searchable)!;
      this.selectDestination(defRoom);
    }
    if (this.currentRoute) {
      this.autoWalk.start(this.currentRoute);
      this.autoWalkBtn.classList.add("active");
      this.showToast("Auto walk started");
    }
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove("hidden");
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.add("hidden"), 2400);
  }

  private copyPhoneCanvas(): void {
    const miniCtx = this.miniMapCanvas.getContext("2d");
    if (miniCtx) {
      miniCtx.clearRect(0, 0, this.miniMapCanvas.width, this.miniMapCanvas.height);
      miniCtx.drawImage(this.phoneMap.canvas, 0, 0);
    }
    if (!this.mapModal.classList.contains("hidden")) {
      const bigCtx = this.enlargedMapCanvas.getContext("2d");
      if (bigCtx) {
        bigCtx.clearRect(0, 0, this.enlargedMapCanvas.width, this.enlargedMapCanvas.height);
        bigCtx.drawImage(this.phoneMap.canvas, 0, 0);
      }
    }
  }

  private handleArrival(): void {
    if (!this.currentRoute) return;
    this.phase = "arrived";
    this.living.setIntroActive(false);
    this.autoWalk.stop(this.cameraRig);
    this.autoWalkBtn.classList.remove("active");
    this.toastEl.classList.add("hidden");
    this.elapsedSeconds = Math.max(1, Math.round((performance.now() - this.startTimeMs) / 1000));
    document.getElementById("arrivedTitle")!.textContent = `Reached ${this.currentRoute.destination.name}.`;
    document.getElementById("arrivedSub")!.textContent = `Journey complete from Main Entrance.`;
    document.getElementById("statTime")!.textContent = `${this.elapsedSeconds}s`;
    document.getElementById("statWrong")!.textContent = `${this.wrongTurns}`;
    this.arrivedOverlay.classList.remove("hidden");
    this.statusLabel.textContent = "Arrived";
    this.statusText.textContent = this.currentRoute.destination.name;
    const turnWord = this.wrongTurns === 1 ? "turn" : "turns";
    this.statusMeta.textContent = `${this.elapsedSeconds}s · ${this.wrongTurns} wrong ${turnWord}`;
  }

  private tick = (nowMs: number): void => {
    requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;

    if (this.phase === "walking") {
      if (this.offRouteCooldown > 0) this.offRouteCooldown -= dt;

      if (this.autoWalk.active) {
        const res = this.autoWalk.update(
          dt,
          this.charX,
          this.charZ,
          this.charYaw,
          this.character.getPhoneWorldPosition(this.tmpPhonePos),
          this.cameraRig
        );
        this.charX = res.x;
        this.charZ = res.z;
        this.charYaw = res.yaw;
        this.moveSpeed = res.speed;
        // Only toggle DOM class when AutoWalk actually transitions camera mode
        if (this.cameraRig.mode !== this.lastCamHighlight) {
          this.lastCamHighlight = this.cameraRig.mode;
          Object.entries(this.camBtns).forEach(([m, b]) => b.classList.toggle("active", m === this.cameraRig.mode));
        }
        if (res.arrived) {
          this.handleArrival();
        }
      } else {
        const axes = this.input.getAxes();
        const walkSpeed = 2.25; // calm indoor walking pace
        const turnRate = 1.85;  // smooth, predictable steering (~106 deg/s)

        if (this.cameraRig.mode === "topdown") {
          // Overhead map view: direct screen-aligned world axes (W=North, S=South, A=West, D=East)
          const mag = Math.hypot(axes.x, axes.y);
          if (mag > 0.04) {
            const scale = Math.min(1, mag);
            const vx = (axes.x / mag) * walkSpeed * scale;
            const vz = (axes.y / mag) * walkSpeed * scale;
            const pushed = this.living.resolvePlayerPush(
              this.charX + vx * dt,
              this.charZ + vz * dt,
              layout.meta.playerRadius
            );
            const resolved = resolvePlayerCollisions(
              pushed.x,
              pushed.z,
              layout.meta.playerRadius,
              layout.walls,
              layout.meta.bounds
            );
            const actualDist = Math.hypot(resolved.x - this.charX, resolved.z - this.charZ);
            this.charX = resolved.x;
            this.charZ = resolved.z;
            const targetSpeed = dt > 0 ? actualDist / dt : 0;
            this.moveSpeed += (targetSpeed - this.moveSpeed) * (1 - Math.exp(-dt * 18));

            const goalYaw = Math.atan2(vx, vz);
            let diff = goalYaw - this.charYaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            this.charYaw += diff * (1 - Math.exp(-dt * 7));
          } else {
            this.moveSpeed *= Math.exp(-dt * 24);
            if (this.moveSpeed < 0.04) this.moveSpeed = 0;
          }
        } else {
          // Follow / Phone view: stable heading control (eliminates camera-feedback drift & swerving)
          if (Math.abs(axes.x) > 0.04) {
            this.charYaw -= axes.x * turnRate * dt;
          }
          const fwdInput = -axes.y;
          if (Math.abs(fwdInput) > 0.04) {
            const speedFactor = fwdInput < 0 ? 0.65 : 1.0; // gentle reverse step without spinning 180 deg
            const fwdX = Math.sin(this.charYaw);
            const fwdZ = Math.cos(this.charYaw);
            const vx = fwdX * fwdInput * walkSpeed * speedFactor;
            const vz = fwdZ * fwdInput * walkSpeed * speedFactor;

            const pushed = this.living.resolvePlayerPush(
              this.charX + vx * dt,
              this.charZ + vz * dt,
              layout.meta.playerRadius
            );
            const resolved = resolvePlayerCollisions(
              pushed.x,
              pushed.z,
              layout.meta.playerRadius,
              layout.walls,
              layout.meta.bounds
            );
            const actualDist = Math.hypot(resolved.x - this.charX, resolved.z - this.charZ);
            this.charX = resolved.x;
            this.charZ = resolved.z;
            const targetSpeed = dt > 0 ? actualDist / dt : 0;
            this.moveSpeed += (targetSpeed - this.moveSpeed) * (1 - Math.exp(-dt * 18));
          } else {
            // Crisp stop with zero coasting drift
            this.moveSpeed *= Math.exp(-dt * 24);
            if (this.moveSpeed < 0.04) this.moveSpeed = 0;
          }
        }
      }

      // Check wrong turn -> recalculate A* route from current position!
      if (this.currentRoute && !this.autoWalk.active) {
        const dRoute = this.navigator.distanceToRoute(this.charX, this.charZ, this.currentRoute);
        if (dRoute > 2.65 && this.offRouteCooldown <= 0) {
          const nearest = this.navigator.findNearestNode(this.charX, this.charZ);
          const recalculated = this.navigator.computeRoute(nearest.id, this.currentRoute.destination);
          if (recalculated) {
            this.wrongTurns++;
            this.currentRoute = recalculated;
            this.routeVisual.setRoute(recalculated);
            this.offRouteCooldown = 3.0;
            this.showToast("Route updated");
          }
        }

        // Check arrival inside destination radius
        const [gx, gz] = this.currentRoute.points[this.currentRoute.points.length - 1];
        if (Math.hypot(gx - this.charX, gz - this.charZ) < 1.55) {
          this.handleArrival();
        }
      }

      // Update live instructions & phone map
        if (this.currentRoute && this.phase === "walking") {
          this.lastInstruction = this.navigator.getNextInstruction(this.charX, this.charZ, this.currentRoute);
        this.statusText.textContent = this.lastInstruction;
        const sec = Math.max(0, Math.round((nowMs - this.startTimeMs) / 1000));
        this.statusMeta.textContent = `${this.currentRoute.distanceMeters} m · ${sec}s · Wrong turns: ${this.wrongTurns}`;
      }
    } else {
      this.moveSpeed = 0;
    }

    let turnGlance = 0;
    if (this.currentRoute && this.phase === "walking") {
      if (this.lastInstruction.includes("Turn left")) turnGlance = 1;
      else if (this.lastInstruction.includes("Turn right")) turnGlance = -1;
    }

    this.living.update(dt, nowMs / 1000);
    this.character.root.position.set(this.charX, 0, this.charZ);
    this.character.root.rotation.y = this.charYaw;
    this.character.update(dt, this.moveSpeed, turnGlance);
    this.routeVisual.update(nowMs / 1000);

    const phonePos = this.character.getPhoneWorldPosition(this.tmpPhonePos);
    this.cameraRig.update(dt, this.charX, this.charZ, this.charYaw, phonePos);

    const redrew = this.phoneMap.render(this.charX, this.charZ, this.charYaw, this.currentRoute, this.lastInstruction, false, nowMs);
    if (redrew) this.copyPhoneCanvas();

    this.renderer.render(this.scene, this.camera);
  };

  private exposeDebugHook(): void {
    // Clean read/staging hook used for automated stage screenshots & QA verification
    (window as unknown as Record<string, unknown>).__areyosWalk = {
      setState: (opts: {
        phase?: GamePhase;
        destId?: string;
        cam?: CameraMode;
        x?: number;
        z?: number;
        yaw?: number;
        aspect?: FrameAspect;
        hideUi?: boolean;
        openMapModal?: boolean;
        openPicker?: boolean;
        startAutoWalk?: boolean;
        triggerArrive?: boolean;
        wrongTurns?: number;
      }) => {
        if (opts.aspect) this.setAspect(opts.aspect);
        if (typeof opts.hideUi === "boolean") this.setUiHidden(opts.hideUi);
        if (typeof opts.x === "number") this.charX = opts.x;
        if (typeof opts.z === "number") this.charZ = opts.z;
        if (typeof opts.yaw === "number") this.charYaw = opts.yaw;
        if (opts.destId) {
          const rm = layout.rooms.find((r) => r.id === opts.destId);
          if (rm) this.selectDestination(rm);
        }
        if (typeof opts.wrongTurns === "number") this.wrongTurns = opts.wrongTurns;
        if (opts.phase) {
          this.phase = opts.phase;
          this.living.setIntroActive(opts.phase === "intro");
          this.introOverlay.classList.toggle("hidden", opts.phase !== "intro");
          if (opts.phase === "walking") {
            this.pickOverlay.classList.add("hidden");
            this.arrivedOverlay.classList.add("hidden");
          }
        }
        if (opts.cam) this.setCameraMode(opts.cam);
        if (opts.openPicker) this.openDestinationPicker();
        if (opts.openMapModal) this.mapModal.classList.remove("hidden");
        if (opts.startAutoWalk) this.toggleAutoWalk();
        if (opts.triggerArrive) this.handleArrival();

        this.character.root.position.set(this.charX, 0, this.charZ);
        this.character.root.rotation.y = this.charYaw;
        this.character.update(0.016, opts.phase === "walking" ? 3.2 : 0);
        const pp = this.character.getPhoneWorldPosition(this.tmpPhonePos);
        this.cameraRig.snap(this.charX, this.charZ, this.charYaw, pp);
        this.phoneMap.render(this.charX, this.charZ, this.charYaw, this.currentRoute, this.lastInstruction, true);
        this.copyPhoneCanvas();
        this.renderer.render(this.scene, this.camera);
      },
      getStats: () => ({
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        aspect: this.aspect,
        phase: this.phase,
        wrongTurns: this.wrongTurns,
        routeNodes: this.currentRoute?.nodeIds ?? [],
        yaw: Number(this.charYaw.toFixed(4)),
        speed: Number(this.moveSpeed.toFixed(3)),
        pos: [Number(this.charX.toFixed(2)), Number(this.charZ.toFixed(2))],
        camPos: [
          Number(this.camera.position.x.toFixed(2)),
          Number(this.camera.position.y.toFixed(2)),
          Number(this.camera.position.z.toFixed(2)),
        ],
      }),
    };
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new AreyosWalkApp();
});
