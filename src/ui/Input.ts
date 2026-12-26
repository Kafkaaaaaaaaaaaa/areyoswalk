/**
 * Unified keyboard (WASD / Arrow keys) + mobile virtual joystick input handler.
 * Outputs normalized camera-relative or world-relative movement vector (x, z).
 */
export class InputController {
  private keys = new Set<string>();
  private joyVec = { x: 0, y: 0 };
  private joyBase: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;
  private joyPointerId: number | null = null;
  private joyCenter = { x: 0, y: 0 };
  private joyRadius = 46;

  constructor() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  bindJoystick(base: HTMLElement, knob: HTMLElement): void {
    this.joyBase = base;
    this.joyKnob = knob;

    base.addEventListener("pointerdown", (e) => {
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      const r = base.getBoundingClientRect();
      this.joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this.joyRadius = r.width * 0.36;
      try { base.setPointerCapture(e.pointerId); } catch (_) {}
      this.updateJoy(e.clientX, e.clientY);
      e.preventDefault();
    });

    base.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.updateJoy(e.clientX, e.clientY);
      e.preventDefault();
    });

    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyVec = { x: 0, y: 0 };
      if (this.joyKnob) this.joyKnob.style.transform = "translate(0px, 0px)";
    };
    base.addEventListener("pointerup", endJoy);
    base.addEventListener("pointercancel", endJoy);
  }

  private updateJoy(cx: number, cy: number): void {
    const dx = cx - this.joyCenter.x;
    const dy = cy - this.joyCenter.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(this.joyRadius, dist);
    const ang = Math.atan2(dy, dx);
    const ox = Math.cos(ang) * clamped;
    const oy = Math.sin(ang) * clamped;
    if (this.joyKnob) {
      this.joyKnob.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
    }
    // Larger radial deadzone (18%) prevents resting-thumb drift; power curve softens sensitivity
    const raw = clamped / Math.max(1, this.joyRadius);
    const deadzone = 0.18;
    if (raw <= deadzone) {
      this.joyVec = { x: 0, y: 0 };
      return;
    }
    const rescaled = (raw - deadzone) / (1 - deadzone);
    const eased = Math.pow(rescaled, 1.65);
    this.joyVec = {
      x: Math.cos(ang) * eased,
      y: Math.sin(ang) * eased,
    };
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
      e.preventDefault();
    }
    this.keys.add(e.key.toLowerCase());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.joyVec = { x: 0, y: 0 };
    if (this.joyKnob) this.joyKnob.style.transform = "translate(0px, 0px)";
  };

  /**
   * Returns input axes: x in [-1, 1] (right +), y in [-1, 1] (forward/up -).
   */
  getAxes(): { x: number; y: number } {
    let x = this.joyVec.x;
    let y = this.joyVec.y;
    if (this.keys.has("w") || this.keys.has("arrowup")) y -= 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) y += 1;
    if (this.keys.has("a") || this.keys.has("arrowleft")) x -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) x += 1;

    x = Math.max(-1, Math.min(1, x));
    y = Math.max(-1, Math.min(1, y));
    return { x, y };
  }

  hasKeyboardOrJoy(): boolean {
    const a = this.getAxes();
    return Math.hypot(a.x, a.y) > 0.08;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    void this.joyBase;
  }
}
