import * as THREE from "three";
import { ALL_DESTINATIONS, FLOOR_LAYOUTS, type SearchableDestination } from "./data/floors";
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
import type { CameraMode, FrameAspect, GamePhase, QrPosterDef, RoomDef, RouteResult } from "./types";
import "./styles.css";

const initialLayout = FLOOR_LAYOUTS[0];

class AreyosWalkApp {
  private frameEl!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;

  private currentFloorIdx = 0;
  private startFloorIdx = 0;
  private activeStartNodeId = initialLayout.meta.startNodeId;
  private activeStartLabel = "Main Entrance";
  private targetFloorIdx: number | null = null;
  private targetRoom: RoomDef | null = null;
  private pickingField: "from" | "to" = "to";
  private nearbyKiosk: QrPosterDef | null = null;
  private lastKioskId = "";
  private lastLiftPrompt = false;

  private navigator = new Navigator(initialLayout);
  private hospital = new HospitalBuilder();
  private phoneMap = new PhoneMapRenderer(initialLayout);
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
  private lastCamHighlight: CameraMode = "firstperson";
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
  private mapModal!: HTMLElement;
  private phoneTabMap!: HTMLElement;
  private phoneTabPlaces!: HTMLElement;
  private tabMapBtn!: HTMLButtonElement;
  private tabPlacesBtn!: HTMLButtonElement;
  private arrivedOverlay!: HTMLElement;
  private searchInput!: HTMLInputElement;
  private destList!: HTMLElement;
  private fromFieldBtn!: HTMLButtonElement;
  private toFieldBtn!: HTMLButtonElement;
  private fromFieldVal!: HTMLElement;
  private toFieldVal!: HTMLElement;
  private statusLabel!: HTMLElement;
  private statusText!: HTMLElement;
  private statusMeta!: HTMLElement;
  private miniMapCanvas!: HTMLCanvasElement;
  private enlargedMapCanvas!: HTMLCanvasElement;
  private toastEl!: HTMLElement;
  private autoWalkBtn!: HTMLButtonElement;
  private dockAutoBtn!: HTMLButtonElement;
  private dockActionBtn!: HTMLButtonElement;
  private dockActionMode: "none" | "scan" | "lift" = "none";
  private floorBtns: HTMLButtonElement[] = [];
  private camBtns: Record<CameraMode, HTMLButtonElement> = {} as Record<CameraMode, HTMLButtonElement>;
  private aspectBtns: Record<FrameAspect, HTMLButtonElement> = {} as Record<FrameAspect, HTMLButtonElement>;

  private get layout() {
    return FLOOR_LAYOUTS[this.currentFloorIdx];
  }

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
              <div class="controls-hint">WASD / Arrows to walk · H to hide UI</div>
            </div>

            <!-- Sleek corner phone bezel: map tap enlarges; all touchables live inside the phone! -->
            <div class="phone-dock" aria-label="Phone controls">
              <div class="phone-notch phone-notch-sm"></div>
              <div class="floor-strip floor-strip-sm" aria-label="Floors">
                <button class="floor-btn active" data-floor="0" type="button">G</button>
                <button class="floor-btn" data-floor="1" type="button">1</button>
                <button class="floor-btn" data-floor="2" type="button">2</button>
              </div>
              <button id="miniMapBtn" class="phone-map-tap" type="button" aria-label="Open phone menu">
                <canvas id="miniMapCanvas" class="phone-overlay-canvas" width="512" height="880"></canvas>
              </button>
              <button id="dockActionBtn" class="dock-action-btn hidden" type="button">Scan QR</button>
              <div class="phone-dock-bar">
                <button id="dockPlacesBtn" class="dock-btn" type="button">Places</button>
                <button id="dockAutoBtn" class="dock-btn" type="button">Auto</button>
                <button id="dockCamBtn" class="dock-btn dock-btn-cam" type="button">Cam</button>
              </div>
            </div>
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
            <p class="fine">areyos shows a fixed route from the scanned QR point with no live tracking pointer. Follow the door signs, framed paintings, and corridor landmarks.</p>
          </div>
        </div>

        <!-- Full Smartphone App Modal (ALL interactive controls live inside the phone bezel) -->
        <div id="mapModal" class="overlay overlay-clear hidden">
          <div class="phone-shell" role="dialog" aria-label="areyos phone app">
            <div class="phone-notch"></div>
            <div class="phone-head">
              <div class="phone-tabs">
                <button id="tabMapBtn" class="phone-tab active" type="button">Map</button>
                <button id="tabPlacesBtn" class="phone-tab" type="button">Places</button>
              </div>
              <button id="closeMapModalBtn" class="btn btn-sm" type="button">Close</button>
            </div>

            <div class="floor-strip" aria-label="Switch floor">
              <button class="floor-btn active" data-floor="0" type="button">Ground (G)</button>
              <button class="floor-btn" data-floor="1" type="button">First (1)</button>
              <button class="floor-btn" data-floor="2" type="button">Second (2)</button>
            </div>

            <div id="phoneTabMap" class="phone-body phone-body-map">
              <canvas id="enlargedMapCanvas" class="enlarged-map-canvas" width="512" height="880"></canvas>
            </div>

            <div id="phoneTabPlaces" class="phone-body phone-body-places hidden">
              <div class="route-planner" aria-label="Route planner">
                <div class="planner-fields">
                  <button id="fromFieldBtn" class="planner-field" type="button">
                    <span class="pf-tag">FROM</span>
                    <span id="fromFieldVal" class="pf-val">Main Entrance · G</span>
                  </button>
                  <button id="toFieldBtn" class="planner-field active" type="button">
                    <span class="pf-tag">TO</span>
                    <span id="toFieldVal" class="pf-val">Choose destination</span>
                  </button>
                </div>
                <button id="swapRouteBtn" class="swap-btn" type="button" title="Swap From and To" aria-label="Swap start and destination">↑↓</button>
              </div>
              <input id="searchInput" class="search-input" type="search" placeholder="Search reception, pharmacy, lab, OPD..." autocomplete="off" />
              <div id="destList" class="dest-list"></div>
            </div>

            <div class="phone-controls-dock">
              <div class="phone-row-2">
                <button class="btn btn-sm active" data-cam="firstperson" type="button">First person</button>
                <button class="btn btn-sm" data-cam="topdown" type="button">Overhead</button>
              </div>
              <div class="phone-row-3">
                <button id="autoWalkBtn" class="btn btn-sm" type="button">Auto walk</button>
                <button id="resetBtn" class="btn btn-sm" type="button">Reset</button>
                <button id="hideUiBtn" class="btn btn-sm" type="button">Hide UI</button>
              </div>
              <div class="phone-row-3 phone-row-aspect">
                <button class="btn btn-sm active" data-aspect="full" type="button">Full</button>
                <button class="btn btn-sm" data-aspect="16:9" type="button">16:9</button>
                <button class="btn btn-sm" data-aspect="9:16" type="button">9:16</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Phase 4: Arrival Summary (clean compact phone-sized card) -->
        <div id="arrivedOverlay" class="overlay hidden">
          <div class="card card-phone">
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
    this.mapModal = document.getElementById("mapModal")!;
    this.phoneTabMap = document.getElementById("phoneTabMap")!;
    this.phoneTabPlaces = document.getElementById("phoneTabPlaces")!;
    this.tabMapBtn = document.getElementById("tabMapBtn") as HTMLButtonElement;
    this.tabPlacesBtn = document.getElementById("tabPlacesBtn") as HTMLButtonElement;
    this.arrivedOverlay = document.getElementById("arrivedOverlay")!;
    this.searchInput = document.getElementById("searchInput") as HTMLInputElement;
    this.destList = document.getElementById("destList")!;
    this.fromFieldBtn = document.getElementById("fromFieldBtn") as HTMLButtonElement;
    this.toFieldBtn = document.getElementById("toFieldBtn") as HTMLButtonElement;
    this.fromFieldVal = document.getElementById("fromFieldVal")!;
    this.toFieldVal = document.getElementById("toFieldVal")!;
    this.statusLabel = document.getElementById("statusLabel")!;
    this.statusText = document.getElementById("statusText")!;
    this.statusMeta = document.getElementById("statusMeta")!;
    this.miniMapCanvas = document.getElementById("miniMapCanvas") as HTMLCanvasElement;
    this.enlargedMapCanvas = document.getElementById("enlargedMapCanvas") as HTMLCanvasElement;
    this.toastEl = document.getElementById("toast")!;
    this.autoWalkBtn = document.getElementById("autoWalkBtn") as HTMLButtonElement;
    this.dockAutoBtn = document.getElementById("dockAutoBtn") as HTMLButtonElement;
    this.dockActionBtn = document.getElementById("dockActionBtn") as HTMLButtonElement;
    this.floorBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-floor]"));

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

    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.08, 140);

    // Bright, even daylight hospital interior lighting (fast on mid-range Android)
    const hemi = new THREE.HemisphereLight(0xffffff, 0xe8ecf2, 1.7);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.05);
    sun.position.set(14, 34, 22);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xeef3ff, 0.7);
    fill.position.set(-22, 18, -16);
    this.scene.add(fill);

    this.hospital.build(this.layout);
    this.scene.add(this.hospital.group);
    this.living = new LivingWorld(this.hospital.liftDoors, this.hospital.qrPulseRing);
    this.scene.add(this.living.group);
    this.scene.add(this.routeVisual.group);
    this.scene.add(this.character.root);

    this.cameraRig = new CameraRig(this.camera, this.layout);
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

    document.getElementById("dockPlacesBtn")!.addEventListener("click", () => {
      if (this.phase === "intro") this.introOverlay.classList.add("hidden");
      this.openDestinationPicker();
    });

    document.getElementById("dockAutoBtn")!.addEventListener("click", () => {
      if (this.phase === "intro") this.introOverlay.classList.add("hidden");
      this.toggleAutoWalk();
    });

    document.getElementById("dockCamBtn")!.addEventListener("click", () => {
      const next: CameraMode = this.cameraRig.mode === "firstperson" ? "topdown" : "firstperson";
      this.setCameraMode(next);
    });

    this.tabMapBtn.addEventListener("click", () => this.showPhoneTab("map"));
    this.tabPlacesBtn.addEventListener("click", () => this.showPhoneTab("places"));

    this.searchInput.addEventListener("input", () => this.renderDestinationList());

    document.getElementById("miniMapBtn")!.addEventListener("click", () => {
      this.showPhoneTab("map");
      this.mapModal.classList.remove("hidden");
      this.copyPhoneCanvas();
    });
    document.getElementById("closeMapModalBtn")!.addEventListener("click", () => {
      this.closePhoneModal();
    });
    this.mapModal.addEventListener("click", (e) => {
      if (e.target === this.mapModal) this.closePhoneModal();
    });

    document.getElementById("playAgainBtn")!.addEventListener("click", () => {
      this.arrivedOverlay.classList.add("hidden");
      this.resetToEntrance();
    });
    document.getElementById("pickAnotherBtn")!.addEventListener("click", () => {
      this.arrivedOverlay.classList.add("hidden");
      this.openDestinationPicker();
    });

    document.getElementById("resetBtn")!.addEventListener("click", () => {
      this.closePhoneModal();
      this.resetToEntrance();
    });

    this.floorBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.floor);
        if (this.phase === "intro") this.introOverlay.classList.add("hidden");
        this.switchFloor(idx, idx !== this.currentFloorIdx, true);
      });
    });

    this.fromFieldBtn.addEventListener("click", () => this.setPickingField("from"));
    this.toFieldBtn.addEventListener("click", () => this.setPickingField("to"));
    document.getElementById("swapRouteBtn")!.addEventListener("click", () => this.swapRouteEndpoints());

    this.dockActionBtn.addEventListener("click", () => {
      if (this.dockActionMode === "lift" && this.targetFloorIdx !== null && this.targetFloorIdx !== this.currentFloorIdx) {
        this.switchFloor(this.targetFloorIdx, true, false);
      } else if (this.dockActionMode === "scan" && this.nearbyKiosk) {
        this.startFloorIdx = this.currentFloorIdx;
        this.activeStartNodeId = this.nearbyKiosk.standNodeId;
        this.activeStartLabel = this.nearbyKiosk.label || "QR banner";
        this.syncPlannerFields();
        this.showToast(`Scanned ${this.activeStartLabel}`);
        if (this.targetRoom && this.targetFloorIdx !== null) {
          this.routeToTarget(this.targetFloorIdx, this.targetRoom, false);
        } else {
          this.pickingField = "to";
          this.openDestinationPicker();
        }
      }
    });

    this.autoWalkBtn.addEventListener("click", () => {
      this.closePhoneModal();
      this.toggleAutoWalk();
    });

    Object.entries(this.camBtns).forEach(([mode, btn]) => {
      btn.addEventListener("click", () => this.setCameraMode(mode as CameraMode));
    });

    Object.entries(this.aspectBtns).forEach(([asp, btn]) => {
      btn.addEventListener("click", () => this.setAspect(asp as FrameAspect));
    });

    document.getElementById("hideUiBtn")!.addEventListener("click", () => {
      this.closePhoneModal();
      this.setUiHidden(true);
    });
    this.unhideBtn.addEventListener("click", () => this.setUiHidden(false));

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!this.mapModal.classList.contains("hidden")) this.closePhoneModal();
        return;
      }
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      if (e.key.toLowerCase() === "h") {
        this.setUiHidden(!this.uiHidden);
      }
    });
  }

  private showPhoneTab(tab: "map" | "places"): void {
    const isPlaces = tab === "places";
    this.phoneTabMap.classList.toggle("hidden", isPlaces);
    this.phoneTabPlaces.classList.toggle("hidden", !isPlaces);
    this.tabMapBtn.classList.toggle("active", !isPlaces);
    this.tabPlacesBtn.classList.toggle("active", isPlaces);
    if (isPlaces) {
      this.renderDestinationList();
      setTimeout(() => this.searchInput.focus(), 60);
    } else {
      this.copyPhoneCanvas();
    }
  }

  private closePhoneModal(): void {
    this.mapModal.classList.add("hidden");
    if (!this.currentRoute && this.phase === "pick") {
      this.phase = "walking";
    }
  }

  private syncAutoButtons(): void {
    this.autoWalkBtn.classList.toggle("active", this.autoWalk.active);
    this.dockAutoBtn.classList.toggle("active", this.autoWalk.active);
    this.autoWalkBtn.textContent = this.autoWalk.active ? "Stop auto" : "Auto walk";
  }

  private setCameraMode(mode: CameraMode): void {
    this.autoWalk.stop(this.cameraRig);
    this.syncAutoButtons();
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

  private syncPlannerFields(): void {
    const startFl = FLOOR_LAYOUTS[this.startFloorIdx];
    this.fromFieldVal.textContent = `${this.activeStartLabel} · ${startFl.meta.floorCode}`;
    if (this.targetRoom && this.targetFloorIdx !== null) {
      const targetFl = FLOOR_LAYOUTS[this.targetFloorIdx];
      this.toFieldVal.textContent = `${this.targetRoom.shortLabel} · ${targetFl.meta.floorCode}`;
    } else {
      this.toFieldVal.textContent = "Choose destination";
    }
    this.fromFieldBtn.classList.toggle("active", this.pickingField === "from");
    this.toFieldBtn.classList.toggle("active", this.pickingField === "to");
    this.searchInput.placeholder =
      this.pickingField === "from"
        ? "Search start room or QR..."
        : "Search room or dept...";
  }

  private setPickingField(field: "from" | "to"): void {
    this.pickingField = field;
    this.searchInput.value = "";
    this.syncPlannerFields();
    this.renderDestinationList();
    setTimeout(() => this.searchInput.focus(), 40);
  }

  private swapRouteEndpoints(): void {
    if (!this.targetRoom || this.targetFloorIdx === null) {
      this.showToast("Pick a destination first");
      return;
    }
    const oldStartFloor = this.startFloorIdx;
    const oldStartNode = this.activeStartNodeId;

    // Resolve room matching old start node (or fall back to first searchable room on that floor)
    const oldStartRoom =
      FLOOR_LAYOUTS[oldStartFloor].rooms.find(
        (r) => r.nodeId === oldStartNode || `c_${r.id}` === oldStartNode
      ) ||
      FLOOR_LAYOUTS[oldStartFloor].rooms.find((r) => r.searchable)!;

    this.startFloorIdx = this.targetFloorIdx;
    this.activeStartNodeId = this.targetRoom.nodeId;
    this.activeStartLabel = this.targetRoom.shortLabel;

    this.targetFloorIdx = oldStartFloor;
    this.targetRoom = oldStartRoom;
    this.syncPlannerFields();

    if (this.currentFloorIdx !== this.startFloorIdx) {
      this.switchFloor(this.startFloorIdx, false, true, true);
    }
    this.teleportToNodeOutside(this.activeStartNodeId);
    this.routeToTarget(this.targetFloorIdx, this.targetRoom, false);
    this.showToast("Route swapped");
  }

  private teleportToNodeOutside(nodeId: string): void {
    const fl = this.layout;
    // If starting from a room interior, place walker calmly in its corridor doorway node facing down the hall
    const roomMatch = fl.rooms.find((r) => r.nodeId === nodeId);
    const doorNode = roomMatch ? this.navigator.getNode(`c_${roomMatch.id}`) : undefined;
    const n = doorNode || this.navigator.getNode(nodeId) || this.navigator.getNode(fl.meta.startNodeId)!;
    this.charX = n.x;
    this.charZ = n.z;
    if (roomMatch) {
      this.charYaw = Math.atan2(roomMatch.door.nx, roomMatch.door.nz);
    }
  }

  private syncFloorButtons(): void {
    this.floorBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.floor) === this.currentFloorIdx));
  }

  private switchFloor(floorIdx: number, spawnAtLifts = true, keepIntroOff = true, deferRoute = false): void {
    if (floorIdx < 0 || floorIdx >= FLOOR_LAYOUTS.length) return;
    this.currentFloorIdx = floorIdx;
    this.autoWalk.stop(this.cameraRig);
    this.syncAutoButtons();
    this.syncFloorButtons();

    const fl = this.layout;
    this.navigator = new Navigator(fl);
    this.hospital.build(fl);
    this.living.setLiftDoors(this.hospital.liftDoors, this.hospital.qrPulseRing);
    this.phoneMap.setLayout(fl);

    if (!deferRoute) {
      const keepExistingCrossFloorStart =
        this.targetRoom !== null && this.targetFloorIdx !== null && this.startFloorIdx !== floorIdx;
      if (spawnAtLifts) {
        const liftNode = this.navigator.getNode("c_lifts")!;
        this.charX = liftNode.x;
        this.charZ = liftNode.z;
        this.charYaw = 0; // Face South out into Central corridor
        if (!keepExistingCrossFloorStart) {
          this.startFloorIdx = floorIdx;
          this.activeStartNodeId = "c_lifts";
          this.activeStartLabel = "Lifts";
        }
      } else {
        const sn = this.navigator.getNode(fl.meta.startNodeId)!;
        this.charX = sn.x;
        this.charZ = sn.z;
        this.charYaw = fl.meta.startYaw;
        if (!keepExistingCrossFloorStart) {
          this.startFloorIdx = floorIdx;
          this.activeStartNodeId = fl.meta.startNodeId;
          this.activeStartLabel = floorIdx === 0 ? "Main Entrance" : "Lifts";
        }
      }
      this.syncPlannerFields();
    }

    this.moveSpeed = 0;
    if (keepIntroOff && this.phase === "intro") {
      this.phase = "walking";
      this.introOverlay.classList.add("hidden");
      this.living.setIntroActive(false);
    }

    if (deferRoute) return;

    if (this.targetRoom && this.targetFloorIdx !== null) {
      this.routeToTarget(this.targetFloorIdx, this.targetRoom, false);
    } else {
      this.currentRoute = null;
      this.routeVisual.clear();
      this.lastInstruction = `On ${fl.meta.floorLabel} · Pick a destination.`;
      this.statusLabel.textContent = fl.meta.floorLabel;
      this.statusText.textContent = "Scan any QR kiosk or tap Places.";
      this.statusMeta.textContent = "12 QR banners on G · 11 on 1 & 2";
      const originId = this.currentFloorIdx === this.startFloorIdx ? this.activeStartNodeId : undefined;
      this.phoneMap.render(this.charX, this.charZ, this.charYaw, null, this.lastInstruction, true, performance.now(), originId);
      this.copyPhoneCanvas();
    }
    this.showToast(fl.meta.floorLabel);
  }

  private resetToEntrance(): void {
    this.autoWalk.stop(this.cameraRig);
    this.syncAutoButtons();
    this.toastEl.classList.add("hidden");
    this.currentFloorIdx = 0;
    this.startFloorIdx = 0;
    this.activeStartNodeId = initialLayout.meta.startNodeId;
    this.activeStartLabel = "Main Entrance";
    this.targetFloorIdx = null;
    this.targetRoom = null;
    this.pickingField = "to";
    this.nearbyKiosk = null;
    this.lastKioskId = "";
    this.lastLiftPrompt = false;
    this.dockActionMode = "none";
    this.dockActionBtn.classList.add("hidden");
    this.syncFloorButtons();
    this.syncPlannerFields();

    const fl = this.layout;
    this.navigator = new Navigator(fl);
    this.hospital.build(fl);
    this.living.setLiftDoors(this.hospital.liftDoors, this.hospital.qrPulseRing);
    this.phoneMap.setLayout(fl);

    const startNode = this.navigator.getNode(fl.meta.startNodeId)!;
    this.charX = startNode.x;
    this.charZ = startNode.z;
    this.charYaw = fl.meta.startYaw;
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
    this.arrivedOverlay.classList.add("hidden");
    this.mapModal.classList.add("hidden");
    this.toastEl.classList.add("hidden");

    const intro = this.cameraRig.getIntroTargets(this.charX, this.charZ);
    this.cameraRig.setCinematic(intro.pos, intro.look);
    this.cameraRig.snap(this.charX, this.charZ, this.charYaw, this.character.getPhoneWorldPosition(this.tmpPhonePos));

    this.statusLabel.textContent = "Main entrance · G";
    this.statusText.textContent = "Scan the QR poster to start.";
    this.statusMeta.textContent = "3 floors · 34 QR banners";
    this.phoneMap.render(this.charX, this.charZ, this.charYaw, null, this.lastInstruction, true);
    this.copyPhoneCanvas();
  }

  private openDestinationPicker(): void {
    this.phase = "pick";
    this.living.setIntroActive(false);
    this.autoWalk.stop(this.cameraRig);
    this.syncAutoButtons();
    this.searchInput.value = "";
    this.syncPlannerFields();
    this.mapModal.classList.remove("hidden");
    this.showPhoneTab("places");
  }

  private renderDestinationList(): void {
    const q = this.searchInput.value.trim().toLowerCase();
    this.destList.innerHTML = "";

    // When choosing FROM, include every QR banner AND every room across all 3 floors
    if (this.pickingField === "from") {
      const kioskHits: Array<{ floorIndex: number; floorCode: string; label: string; nodeId: string }> = [];
      FLOOR_LAYOUTS.forEach((fl, fi) => {
        const ks = fl.qrKiosks && fl.qrKiosks.length > 0 ? fl.qrKiosks : [fl.qrPoster];
        for (const k of ks) {
          const lbl = k.label || "QR banner";
          const hay = `${lbl} qr banner kiosk ${fl.meta.floorLabel} ${fl.meta.floorCode}`.toLowerCase();
          if (!q || hay.includes(q)) {
            kioskHits.push({ floorIndex: fi, floorCode: fl.meta.floorCode ?? String(fi), label: lbl, nodeId: k.standNodeId });
          }
        }
      });
      for (const kh of q ? kioskHits : kioskHits.slice(0, 12)) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dest-btn";
        b.innerHTML = `<span>${kh.label}</span><span class="cat">${kh.floorCode} · QR</span>`;
        b.addEventListener("click", () => this.selectOrigin(kh.floorIndex, kh.nodeId, kh.label));
        this.destList.appendChild(b);
      }
    }

    const list: SearchableDestination[] = ALL_DESTINATIONS.filter((item) => {
      if (!q) return true;
      const r = item.room;
      const hay = [r.name, r.shortLabel, item.floorLabel, item.floorCode, ...r.aliases].join(" ").toLowerCase();
      return hay.includes(q);
    });
    if (list.length === 0 && this.destList.children.length === 0) {
      this.destList.innerHTML = `<p class="fine" style="border:none;padding:4px 0;">No matching place found.</p>`;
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
    for (const item of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dest-btn";
      b.innerHTML = `<span>${item.room.name}</span><span class="cat">${item.floorCode} · ${catMap[item.room.category] || ""}</span>`;
      b.addEventListener("click", () => {
        if (this.pickingField === "from") {
          this.selectOrigin(item.floorIndex, item.room.nodeId, item.room.shortLabel);
        } else {
          this.selectDestination(item.room, item.floorIndex);
        }
      });
      this.destList.appendChild(b);
    }
  }

  private selectOrigin(floorIdx: number, nodeId: string, label: string): void {
    this.startFloorIdx = floorIdx;
    this.activeStartNodeId = nodeId;
    this.activeStartLabel = label;
    if (this.currentFloorIdx !== floorIdx) {
      this.switchFloor(floorIdx, false, true, true);
    }
    this.teleportToNodeOutside(nodeId);
    if (this.targetRoom && this.targetFloorIdx !== null) {
      this.routeToTarget(this.targetFloorIdx, this.targetRoom, true);
      this.showToast(`Route from ${label}`);
    } else {
      this.pickingField = "to";
      this.searchInput.value = "";
      this.syncPlannerFields();
      this.renderDestinationList();
      this.phoneMap.render(this.charX, this.charZ, this.charYaw, null, this.lastInstruction, true, performance.now(), nodeId);
      this.copyPhoneCanvas();
      setTimeout(() => this.searchInput.focus(), 40);
      this.showToast(`Start set: ${label}`);
    }
  }

  private selectDestination(room: RoomDef, destFloorIdx = this.currentFloorIdx): void {
    this.targetFloorIdx = destFloorIdx;
    this.targetRoom = room;
    this.pickingField = "to";
    this.syncPlannerFields();
    this.startTimeMs = performance.now();
    this.wrongTurns = 0;
    this.offRouteCooldown = 0;
    this.routeToTarget(destFloorIdx, room, true);
  }

  private routeToTarget(destFloorIdx: number, room: RoomDef, closeModal: boolean): void {
    const fl = this.layout;
    const isOnStartFloor = this.currentFloorIdx === this.startFloorIdx;
    const isOnDestFloor = this.currentFloorIdx === destFloorIdx;
    const legStartNode = isOnStartFloor ? this.activeStartNodeId : "c_lifts";
    const isCrossFloor = destFloorIdx !== this.currentFloorIdx;
    const legRoom = isCrossFloor ? fl.rooms.find((r) => r.id === "lifts")! : room;
    const route = this.navigator.computeRoute(legStartNode, legRoom);
    if (!route) {
      this.showToast("Could not find a route.");
      return;
    }
    this.currentRoute = route;
    this.routeVisual.setRoute(route);
    if (closeModal) this.mapModal.classList.add("hidden");
    this.introOverlay.classList.add("hidden");
    this.arrivedOverlay.classList.add("hidden");
    this.phase = "walking";
    this.living.setIntroActive(false);
    this.cameraRig.setCinematic(null, null);
    this.syncPlannerFields();

    const targetFl = FLOOR_LAYOUTS[destFloorIdx];
    this.lastInstruction = isCrossFloor
      ? `Go to Lifts · Then ${targetFl.meta.floorLabel}.`
      : !isOnDestFloor
      ? `On ${fl.meta.floorLabel} · Take Lifts.`
      : this.formatFixedRouteCue(route);
    this.statusLabel.textContent = isCrossFloor
      ? `To ${room.shortLabel} · FL ${targetFl.meta.floorCode}`
      : `To ${room.shortLabel} · ${fl.meta.floorCode}`;
    this.statusText.textContent = this.lastInstruction;
    this.statusMeta.textContent = `${route.distanceMeters} m · From ${this.activeStartLabel}`;
    this.phoneMap.render(this.charX, this.charZ, this.charYaw, route, this.lastInstruction, true);
    this.copyPhoneCanvas();
  }

  private formatFixedRouteCue(route: RouteResult): string {
    const turns = route.steps.filter((s) => s.turn === "left" || s.turn === "right");
    if (turns.length === 0) return `Straight ahead to ${route.destination.shortLabel}.`;
    return turns
      .slice(0, 2)
      .map((s) =>
        s.instruction
          .replace(/^Turn /, "")
          .replace(/\.$/, "")
          .replace(/^left/, "Left")
          .replace(/^right/, "Right")
          .replace("Junction", "Jct")
      )
      .join(" · ") + ".";
  }

  private toggleAutoWalk(): void {
    if (this.autoWalk.active) {
      this.autoWalk.stop(this.cameraRig);
      this.syncAutoButtons();
      this.showToast("Auto walk paused");
      return;
    }
    if (!this.currentRoute) {
      // Pick Radiology on Ground floor (or first searchable room on current floor)
      const defRoom = this.layout.rooms.find((r) => r.id === "radiology") || this.layout.rooms.find((r) => r.searchable)!;
      this.selectDestination(defRoom, this.currentFloorIdx);
    }
    if (this.currentRoute) {
      this.autoWalk.start(this.currentRoute, this.charX, this.charZ);
      this.syncAutoButtons();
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
    this.syncAutoButtons();
    this.toastEl.classList.add("hidden");
    this.elapsedSeconds = Math.max(1, Math.round((performance.now() - this.startTimeMs) / 1000));
    document.getElementById("arrivedTitle")!.textContent = `Reached ${this.currentRoute.destination.name}.`;
    document.getElementById("arrivedSub")!.textContent = `Journey complete on ${this.layout.meta.floorLabel}.`;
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
          if (this.targetFloorIdx !== null && this.targetFloorIdx !== this.currentFloorIdx) {
            this.switchFloor(this.targetFloorIdx, true, false);
          } else {
            this.handleArrival();
          }
        }
      } else {
        const axes = this.input.getAxes();
        const walkSpeed = 2.25; // calm indoor walking pace
        const turnRate = 1.85;  // smooth, predictable steering (~106 deg/s)

      // In first person, move steadily forward/back along heading and steer calmly left/right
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
              this.layout.meta.playerRadius
            );
            const resolved = resolvePlayerCollisions(
              pushed.x,
              pushed.z,
              this.layout.meta.playerRadius,
              this.layout.walls,
              this.layout.meta.bounds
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
              this.layout.meta.playerRadius
            );
            const resolved = resolvePlayerCollisions(
              pushed.x,
              pushed.z,
              this.layout.meta.playerRadius,
              this.layout.walls,
              this.layout.meta.bounds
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

      // Fixed route: track off-route steps calmly without moving/redrawing the QR route line
      if (this.currentRoute && !this.autoWalk.active) {
        const dRoute = this.navigator.distanceToRoute(this.charX, this.charZ, this.currentRoute);
        if (dRoute > 2.65 && this.offRouteCooldown <= 0) {
          this.wrongTurns++;
          this.offRouteCooldown = 3.5;
          this.showToast("Off route — follow the blue line");
        }

        // Check arrival inside destination radius (if cross-floor leg at Lifts, prompt lift transfer instead of ending!)
        const [gx, gz] = this.currentRoute.points[this.currentRoute.points.length - 1];
        const nearGoal = Math.hypot(gx - this.charX, gz - this.charZ) < 1.8;
        const isLiftLeg = this.targetFloorIdx !== null && this.targetFloorIdx !== this.currentFloorIdx;
        if (nearGoal) {
          if (isLiftLeg) {
            if (this.autoWalk.active) {
              this.switchFloor(this.targetFloorIdx!, true, false);
            }
          } else {
            this.handleArrival();
          }
        }
      }

      // Context action button INSIDE the corner phone bezel (Take lift OR Scan nearby QR kiosk)
      if (this.phase === "walking") {
        const isLiftLeg = this.targetFloorIdx !== null && this.targetFloorIdx !== this.currentFloorIdx;
        const liftRoom = this.layout.rooms.find((r) => r.id === "lifts");
        const liftNode = liftRoom ? this.navigator.getNode(liftRoom.nodeId) : undefined;
        const nearLift =
          isLiftLeg &&
          !!liftNode &&
          Math.hypot(liftNode.x - this.charX, liftNode.z - this.charZ) < 3.6;

        let foundKiosk: QrPosterDef | null = null;
        if (!nearLift) {
          const kiosks = this.layout.qrKiosks ?? [this.layout.qrPoster];
          for (const k of kiosks) {
            if (Math.hypot(k.x - this.charX, k.z - this.charZ) < 3.3) {
              foundKiosk = k;
              break;
            }
          }
        }
        this.nearbyKiosk = foundKiosk;
        const kid = foundKiosk?.id ?? "";
        if (nearLift !== this.lastLiftPrompt || kid !== this.lastKioskId) {
          this.lastLiftPrompt = nearLift;
          this.lastKioskId = kid;
          if (nearLift && this.targetFloorIdx !== null) {
            const targetFl = FLOOR_LAYOUTS[this.targetFloorIdx];
            this.dockActionMode = "lift";
            this.dockActionBtn.textContent = `Take lift → ${targetFl.meta.floorCode}`;
            this.dockActionBtn.classList.remove("hidden");
          } else if (foundKiosk) {
            this.dockActionMode = "scan";
            this.dockActionBtn.textContent = `Scan QR · ${foundKiosk.label || "Kiosk"}`;
            this.dockActionBtn.classList.remove("hidden");
          } else {
            this.dockActionMode = "none";
            this.dockActionBtn.classList.add("hidden");
          }
        }
      }

      // Fixed static map & written route cues (no live pointer/tracking updates while walking)
      if (this.currentRoute && this.phase === "walking") {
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

    this.character.root.visible = this.cameraRig.mode !== "firstperson";
    this.living.update(dt, nowMs / 1000);
    this.character.root.position.set(this.charX, 0, this.charZ);
    this.character.root.rotation.y = this.charYaw;
    this.character.update(dt, this.moveSpeed, turnGlance);
    this.routeVisual.update(nowMs / 1000);

    const phonePos = this.character.getPhoneWorldPosition(this.tmpPhonePos);
    this.cameraRig.update(dt, this.charX, this.charZ, this.charYaw, phonePos, this.moveSpeed);

    const originId = this.currentFloorIdx === this.startFloorIdx ? this.activeStartNodeId : undefined;
    const redrew = this.phoneMap.render(this.charX, this.charZ, this.charYaw, this.currentRoute, this.lastInstruction, false, nowMs, originId);
    if (redrew) this.copyPhoneCanvas();

    this.renderer.render(this.scene, this.camera);
  };

  private exposeDebugHook(): void {
    // Clean read/staging hook used for automated stage screenshots & QA verification
    (window as unknown as Record<string, unknown>).__areyosWalk = {
      setState: (opts: {
        floor?: number;
        destFloor?: number;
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
        if (typeof opts.floor === "number" && opts.floor !== this.currentFloorIdx) {
          this.switchFloor(opts.floor, true, true);
        }
        if (opts.aspect) this.setAspect(opts.aspect);
        if (typeof opts.hideUi === "boolean") this.setUiHidden(opts.hideUi);
        if (typeof opts.x === "number") this.charX = opts.x;
        if (typeof opts.z === "number") this.charZ = opts.z;
        if (typeof opts.yaw === "number") this.charYaw = opts.yaw;
        if (opts.destId) {
          const df = typeof opts.destFloor === "number" ? opts.destFloor : this.currentFloorIdx;
          const rm = FLOOR_LAYOUTS[df].rooms.find((r) => r.id === opts.destId);
          if (rm) this.selectDestination(rm, df);
        }
        if (typeof opts.wrongTurns === "number") this.wrongTurns = opts.wrongTurns;
        if (opts.phase) {
          this.phase = opts.phase;
          this.living.setIntroActive(opts.phase === "intro");
          this.introOverlay.classList.toggle("hidden", opts.phase !== "intro");
          if (opts.phase === "walking") {
            this.mapModal.classList.add("hidden");
            this.arrivedOverlay.classList.add("hidden");
          }
        }
        if (opts.cam) this.setCameraMode(opts.cam);
        if (opts.openPicker) this.openDestinationPicker();
        if (opts.openMapModal) {
          this.showPhoneTab("map");
          this.mapModal.classList.remove("hidden");
        }
        if (opts.startAutoWalk) this.toggleAutoWalk();
        if (opts.triggerArrive) this.handleArrival();

        this.character.root.visible = this.cameraRig.mode !== "firstperson";
        this.character.root.position.set(this.charX, 0, this.charZ);
        this.character.root.rotation.y = this.charYaw;
        this.character.update(0.016, opts.phase === "walking" ? 3.2 : 0);
        const pp = this.character.getPhoneWorldPosition(this.tmpPhonePos);
        this.cameraRig.snap(this.charX, this.charZ, this.charYaw, pp);
        const originId = this.currentFloorIdx === this.startFloorIdx ? this.activeStartNodeId : undefined;
        this.phoneMap.render(this.charX, this.charZ, this.charYaw, this.currentRoute, this.lastInstruction, true, performance.now(), originId);
        this.copyPhoneCanvas();
        this.renderer.render(this.scene, this.camera);
      },
      getStats: () => ({
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        floor: this.currentFloorIdx,
        floorCode: this.layout.meta.floorCode,
        startFloor: this.startFloorIdx,
        startNode: this.activeStartNodeId,
        startLabel: this.activeStartLabel,
        kioskCount: this.layout.qrKiosks?.length ?? 1,
        targetFloor: this.targetFloorIdx,
        targetId: this.targetRoom?.id ?? null,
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
