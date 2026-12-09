// Turns keyboard, touch and gamepad input into relative steering commands.
// Commands: left | right | up | down  (and "pause" through onPause).

const KEYMAP = {
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
};

export class Input {
  /**
   * @param {object} h handlers: onTurn(cmd), onPause(), onToggleCamera(), onToggleMinimap(), isPlaying()
   */
  constructor(canvas, h, getSettings) {
    this.h = h;
    this.getSettings = getSettings;
    this.padState = { left: false, right: false, up: false, down: false, start: false };

    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (h.isPlaying() || h.isPaused()) {
          h.onPause();
          e.preventDefault();
        }
        return;
      }
      if (!h.isPlaying()) return;
      if (e.code === "KeyC") return h.onToggleCamera();
      if (e.code === "KeyM") return h.onToggleMinimap();
      const cmd = KEYMAP[e.code];
      if (cmd) {
        e.preventDefault();
        this.emit(cmd);
      }
    });

    // Swipe gestures on the canvas.
    let t0 = null;
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      t0 = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!t0 || e.pointerId !== t0.id) return;
      const dx = e.clientX - t0.x;
      const dy = e.clientY - t0.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 28) return;
      if (Math.abs(dx) > Math.abs(dy)) this.emit(dx < 0 ? "left" : "right");
      else this.emit(dy < 0 ? "up" : "down");
      t0 = { x: e.clientX, y: e.clientY, id: e.pointerId }; // allow chained swipes
    });
    const end = () => { t0 = null; };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.style.touchAction = "none";
  }

  /** Emits a steering command (applies the invert-pitch setting). */
  emit(cmd) {
    if (!this.h.isPlaying()) return;
    if (this.getSettings().invertPitch) {
      if (cmd === "up") cmd = "down";
      else if (cmd === "down") cmd = "up";
    }
    this.h.onTurn(cmd);
  }

  /** Call once per frame to read gamepad edges. */
  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && [...pads].find(Boolean);
    if (!pad) return;
    const ax = pad.axes[0] || 0;
    const ay = pad.axes[1] || 0;
    const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const now = {
      left: ax < -0.6 || b(14),
      right: ax > 0.6 || b(15),
      up: ay < -0.6 || b(12),
      down: ay > 0.6 || b(13),
      start: b(9),
    };
    for (const k of ["left", "right", "up", "down"]) {
      if (now[k] && !this.padState[k]) this.emit(k);
    }
    if (now.start && !this.padState.start && (this.h.isPlaying() || this.h.isPaused())) this.h.onPause();
    this.padState = now;
  }
}
