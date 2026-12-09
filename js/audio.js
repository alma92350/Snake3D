// Tiny synthesized sound effects (WebAudio). No audio files, no network.
// The AudioContext is only created after the first user gesture (autoplay rules).

export class Sound {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.ctx = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch {
        return;
      }
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }

  tone(freq, dur, { type = "sine", gain = 0.5, slideTo = null, delay = 0 } = {}) {
    const s = this.getSettings();
    if (!this.ctx || s.muted || s.volume <= 0) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const peak = gain * (s.volume / 100) * 0.4;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  play(name) {
    switch (name) {
      case "turn": return this.tone(300, 0.05, { type: "square", gain: 0.15 });
      case "eat": return this.tone(520, 0.12, { type: "triangle", slideTo: 980 });
      case "bonus":
        this.tone(660, 0.1, { type: "triangle" });
        return this.tone(990, 0.16, { type: "triangle", delay: 0.09 });
      case "die": return this.tone(220, 0.5, { type: "sawtooth", slideTo: 40, gain: 0.7 });
      case "win":
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, { type: "triangle", delay: i * 0.1 }));
        return;
      case "click": return this.tone(440, 0.05, { type: "square", gain: 0.2 });
      default:
    }
  }
}
