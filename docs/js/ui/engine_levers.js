/**
 * EngineLeversRenderer — Dual-Lever Marine Engine Console (Gear + RPM)
 * Simulates authentic marine dual-lever controls:
 *  - Left Lever (Black-ish knob): Gear Selector (Forward / Neutral / Reverse detents)
 *  - Right Lever (Red-ish knob): Throttle / Governor (Idle to Max RPM, no zero)
 * Features direct tactile dragging, detent snapping, scale markings, and live readouts.
 */

export class EngineLeversRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onGearChange = options.onGearChange || (() => {});
    this.onRPMChange = options.onRPMChange || (() => {});

    this.gear = 'FORWARD'; // 'FORWARD', 'NEUTRAL', 'REVERSE'
    this.rpm = 800;
    this.idleRPM = 800;
    this.maxRPM = 3000;
    this.theme = 'night';

    this.isDragging = false;
    this.dragTarget = null; // 'gear' or 'rpm'

    this.initEvents();
  }

  setEngineState(gear, rpm, profile, theme) {
    if (gear !== undefined) this.gear = gear;
    if (rpm !== undefined) this.rpm = rpm;
    if (profile) {
      if (profile.idleRPM !== undefined) this.idleRPM = profile.idleRPM;
      if (profile.maxRPM !== undefined) this.maxRPM = profile.maxRPM;
    }
    if (theme !== undefined) this.theme = theme;
    this.render();
  }

  setGear(gear) {
    if (this.gear !== gear) {
      this.gear = gear;
      this.onGearChange(gear);
      this.render();
    }
  }

  setRPM(rpm) {
    const clamped = Math.round(Math.max(this.idleRPM, Math.min(this.maxRPM, rpm)));
    if (this.rpm !== clamped) {
      this.rpm = clamped;
      this.onRPMChange(clamped);
      this.render();
    }
  }

  getGeometry() {
    const w = this.canvas.clientWidth || 98;
    const h = this.canvas.clientHeight || 136;
    const gearX = Math.round(w * 0.28);
    const rpmX = Math.round(w * 0.62);

    const slotTopY = 28;
    const slotBottomY = h - 22;
    const slotHeight = slotBottomY - slotTopY;

    // Gear detent positions: F (top), N (center), R (bottom)
    const gearDetents = {
      FORWARD: slotTopY + 4,
      NEUTRAL: slotTopY + slotHeight / 2,
      REVERSE: slotBottomY - 4
    };

    return { w, h, gearX, rpmX, slotTopY, slotBottomY, slotHeight, gearDetents };
  }

  initEvents() {
    const c = this.canvas;

    c.addEventListener('pointerdown', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const geom = this.getGeometry();

      c.setPointerCapture(e.pointerId);
      this.isDragging = true;

      // Check if clicking gear column (left) or rpm column (right)
      if (x < geom.w * 0.52) {
        this.dragTarget = 'gear';
        this.handleGearPointer(y, geom);
      } else {
        this.dragTarget = 'rpm';
        this.handleRPMPointer(y, geom);
      }
      e.preventDefault();
    });

    c.addEventListener('pointermove', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const geom = this.getGeometry();

      if (!this.isDragging) {
        c.style.cursor = 'pointer';
        return;
      }

      if (this.dragTarget === 'gear') {
        this.handleGearPointer(y, geom);
      } else if (this.dragTarget === 'rpm') {
        this.handleRPMPointer(y, geom);
      }
    });

    const handlePointerEnd = () => {
      this.isDragging = false;
      this.dragTarget = null;
    };

    c.addEventListener('pointerup', handlePointerEnd);
    c.addEventListener('pointercancel', handlePointerEnd);

    // Mouse wheel adjustments
    c.addEventListener('wheel', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const geom = this.getGeometry();
      e.preventDefault();

      if (x >= geom.w * 0.52) {
        // Step RPM by ±50
        const step = e.deltaY > 0 ? -50 : 50;
        this.setRPM(this.rpm + step);
      } else {
        // Step gear
        if (e.deltaY > 0) {
          if (this.gear === 'FORWARD') this.setGear('NEUTRAL');
          else if (this.gear === 'NEUTRAL') this.setGear('REVERSE');
        } else {
          if (this.gear === 'REVERSE') this.setGear('NEUTRAL');
          else if (this.gear === 'NEUTRAL') this.setGear('FORWARD');
        }
      }
    }, { passive: false });
  }

  handleGearPointer(y, geom) {
    const { FORWARD, NEUTRAL, REVERSE } = geom.gearDetents;
    const dF = Math.abs(y - FORWARD);
    const dN = Math.abs(y - NEUTRAL);
    const dR = Math.abs(y - REVERSE);

    if (dF <= dN && dF <= dR) {
      this.setGear('FORWARD');
    } else if (dN <= dF && dN <= dR) {
      this.setGear('NEUTRAL');
    } else {
      this.setGear('REVERSE');
    }
  }

  handleRPMPointer(y, geom) {
    const { slotTopY, slotBottomY, slotHeight } = geom;
    const clampedY = Math.max(slotTopY, Math.min(slotBottomY, y));
    const frac = 1 - (clampedY - slotTopY) / slotHeight; // 0 at bottom, 1 at top
    const newRPM = this.idleRPM + frac * (this.maxRPM - this.idleRPM);
    this.setRPM(newRPM);
  }

  render() {
    const dpr = window.devicePixelRatio || 1;
    const geom = this.getGeometry();
    const { w, h, gearX, rpmX, slotTopY, slotBottomY, slotHeight, gearDetents } = geom;

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const isNight = this.theme !== 'day';
    const bgCol = isNight ? '#08121b' : '#e4edf5';
    const slotCol = isNight ? '#04090e' : '#cbd9e6';
    const borderCol = isNight ? 'rgba(0, 229, 255, 0.22)' : 'rgba(0, 100, 180, 0.25)';
    const textMuted = isNight ? '#6888a5' : '#456e94';

    // Panel background card
    ctx.fillStyle = bgCol;
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(1, 1, w - 2, h - 2, 6);
    ctx.fill();
    ctx.stroke();

    // Headers above levers (static GEAR and RPM text only)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 8.5px "Roboto Mono", monospace';
    ctx.fillStyle = textMuted;
    ctx.fillText('GEAR', gearX, 12);
    ctx.fillText('RPM', rpmX, 12);

    // 1. Left Lever Track: Gear Slot
    ctx.fillStyle = slotCol;
    ctx.beginPath();
    ctx.roundRect(gearX - 3.5, slotTopY - 2, 7, slotHeight + 4, 3.5);
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.stroke();

    // Detent notch letters on left side: F, N, R
    const neonColor = isNight ? '#00e5ff' : '#0077b6';
    const detentLabels = [
      { id: 'FORWARD', label: 'F', y: gearDetents.FORWARD, color: neonColor },
      { id: 'NEUTRAL', label: 'N', y: gearDetents.NEUTRAL, color: '#ffcc00' },
      { id: 'REVERSE', label: 'R', y: gearDetents.REVERSE, color: neonColor }
    ];

    detentLabels.forEach(d => {
      const active = this.gear === d.id;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = active ? 'bold 9px "Roboto Mono", monospace' : '7.5px "Roboto Mono", monospace';
      ctx.fillStyle = active ? d.color : (isNight ? 'rgba(0, 229, 255, 0.35)' : 'rgba(0, 119, 182, 0.4)');
      ctx.fillText(d.label, gearX - 11, d.y);

      // Detent tick notch
      ctx.beginPath();
      ctx.moveTo(gearX - 7, d.y);
      ctx.lineTo(gearX - 1, d.y);
      ctx.strokeStyle = active ? d.color : borderCol;
      ctx.lineWidth = active ? 1.5 : 1;
      ctx.stroke();
    });

    // 2. Right Lever Track: Throttle / RPM Slot
    ctx.fillStyle = slotCol;
    ctx.beginPath();
    ctx.roundRect(rpmX - 3, slotTopY - 2, 6, slotHeight + 4, 3);
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.stroke();

    // Scale ticks along throttle track: 3000, 2000, 1000, IDLE
    const tickSteps = [
      { frac: 1.0, label: '3000' },
      { frac: 0.67, label: '2000' },
      { frac: 0.33, label: '1000' },
      { frac: 0.0, label: 'IDLE' }
    ];

    tickSteps.forEach(t => {
      const ty = slotBottomY - t.frac * slotHeight;
      ctx.beginPath();
      ctx.moveTo(rpmX + 4, ty);
      ctx.lineTo(rpmX + 9, ty);
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1;
      ctx.stroke();

      if (t.label) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 7px "Roboto Mono", monospace';
        ctx.fillStyle = textMuted;
        ctx.fillText(t.label, rpmX + 12, ty);
      }
    });

    // Active RPM fill level inside throttle slot
    const rpmFrac = Math.max(0, Math.min(1, (this.rpm - this.idleRPM) / (this.maxRPM - this.idleRPM)));
    const currentRpmY = slotBottomY - rpmFrac * slotHeight;

    ctx.fillStyle = 'rgba(230, 57, 70, 0.35)';
    ctx.beginPath();
    ctx.roundRect(rpmX - 2.5, currentRpmY, 5, slotBottomY - currentRpmY, 2.5);
    ctx.fill();

    // 3. Render Knobs

    // Gear Knob (Black-ish nautical knob)
    const currentGearY = gearDetents[this.gear] || gearDetents.NEUTRAL;
    this.drawKnob(ctx, gearX, currentGearY, 'black');

    // RPM Throttle Knob (Red-ish nautical knob)
    this.drawKnob(ctx, rpmX, currentRpmY, 'red');
  }

  drawKnob(ctx, x, y, color) {
    const isRed = color === 'red';
    const radius = 8.5;

    // Subtle drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;

    // Chrome/silver outer bezel
    const bezelGrad = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
    bezelGrad.addColorStop(0, '#ccc');
    bezelGrad.addColorStop(0.5, '#777');
    bezelGrad.addColorStop(1, '#333');

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = bezelGrad;
    ctx.fill();
    ctx.restore();

    // Inner colored dome
    const innerRadius = radius - 1.8;
    const domeGrad = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, innerRadius);

    if (isRed) {
      domeGrad.addColorStop(0, '#ff6b6b');
      domeGrad.addColorStop(0.4, '#e63946');
      domeGrad.addColorStop(1, '#9b111e');
    } else {
      // Black graphite
      domeGrad.addColorStop(0, '#555');
      domeGrad.addColorStop(0.5, '#222');
      domeGrad.addColorStop(1, '#0a0a0a');
    }

    ctx.beginPath();
    ctx.arc(x, y, innerRadius, 0, Math.PI * 2);
    ctx.fillStyle = domeGrad;
    ctx.fill();

    // Grip notch across knob center
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x + 4, y);
    ctx.strokeStyle = isRed ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}
