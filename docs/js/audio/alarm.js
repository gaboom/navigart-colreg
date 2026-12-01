/**
 * Web Audio Collision Proximity Alarm Synthesizer
 * Generates an authentic maritime alert beeping sequence when CPA drops below safe margin.
 */

export class CollisionAlarm {
  constructor() {
    this.ctx = null;
    this.osc = null;
    this.gain = null;
    this.isBeeping = false;
    this.isSilenced = false;
    this.intervalId = null;
  }

  ensureAudioContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  startBeeping() {
    if (this.isBeeping || this.isSilenced) return;
    this.ensureAudioContext();
    if (!this.ctx) return;

    this.isBeeping = true;
    this.playTonePulse();
    this.intervalId = setInterval(() => {
      this.playTonePulse();
    }, 1200); // 1.2s repetition period
  }

  playTonePulse() {
    if (!this.ctx || this.isSilenced) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(960, this.ctx.currentTime);
      osc.frequency.setValueAtTime(1200, this.ctx.currentTime + 0.1);

      gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.25);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start();
      osc.stop(this.ctx.currentTime + 0.25);
    } catch {
      // Audio context might be restricted before user gesture
    }
  }

  stopBeeping() {
    this.isBeeping = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  silence() {
    this.isSilenced = true;
    this.stopBeeping();
  }

  resetSilence() {
    this.isSilenced = false;
  }
}
