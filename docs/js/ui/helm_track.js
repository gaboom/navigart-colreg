/**
 * HelmTrackSelector — 360° Continuous Racetrack (Stadium) Course Selector
 * Encloses the helm rudder stepper buttons in a continuous closed-loop track.
 * Supports:
 *  - Adjusting target bug directly by dragging or clicking
 *  - Moving the track scale itself by dragging, adjusting commanded course
 *  - Nuanced marine compass scale with cardinal points, 10° ticks, and 5° pips
 *  - Commanded course bug (yellow) and live Own Ship actual heading marker
 *  - Tactile mouse wheel micro-stepping (±1°) and double-click N.UP reset
 */

export class HelmTrackSelector {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onCourseChange = options.onCourseChange || (() => {});

    this.headingDeg = 248;
    this.targetCourseDeg = 248;
    this.theme = 'night';
    this.trackAngleOffset = 0; // 0 means 000° (North) at top center

    // Geometry cache (pure continuous circular dial)
    this.geom = {
      W: 136,
      H: 136,
      centerX: 68,
      centerY: 68,
      Rout: 66,
      Rin: 45,
      Rmid: 55.5,
      T: 21,
      L: 0,
      P: 2 * Math.PI * 55.5
    };

    // Interaction state
    this.isDragging = false;
    this.dragMode = null; // 'target' or 'track'
    this.lastPointerS = 0;
    this.startPos = { x: 0, y: 0 };
    this.hasMoved = false;

    this.initEvents();
  }

  updateGeometry() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 136;
    const h = this.canvas.clientHeight || 136;

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    const H = h;
    const W = w;
    const centerX = W / 2;
    const centerY = H / 2;
    const Rout = Math.round(Math.min(W, H) / 2 - 2);
    const T = 21; // Track thickness
    const Rin = Rout - T;
    const Rmid = (Rout + Rin) / 2;
    const L = 0; // Pure continuous circle with zero flat sides
    const P = 2 * Math.PI * Rmid;

    this.geom = { W, H, centerX, centerY, Rout, Rin, Rmid, T, L, P, dpr };
  }

  /**
   * Maps arc distance s in [0, P) to 2D coordinates (x, y) and outward unit normal (nx, ny).
   * s = 0 is at top center (000° North), progressing clockwise.
   */
  sToPoint(s) {
    const { centerX, centerY, Rmid, P } = this.geom;
    s = ((s % P) + P) % P;
    const angle = (s / P) * 2 * Math.PI;
    const nx = Math.sin(angle);
    const ny = -Math.cos(angle);
    return {
      x: centerX + Rmid * nx,
      y: centerY + Rmid * ny,
      nx,
      ny,
      tangent: angle
    };
  }

  /**
   * Projects (x, y) to closest distance along the track centerline s in [0, P) and dist from centerline.
   */
  pointToS(x, y) {
    const { centerX, centerY, Rmid, P } = this.geom;
    const dx = x - centerX;
    const dy = y - centerY;
    const r = Math.hypot(dx, dy);
    const dist = Math.abs(r - Rmid);
    let angle = Math.atan2(dx, -dy);
    if (angle < 0) angle += 2 * Math.PI;
    const s = (angle / (2 * Math.PI)) * P;
    return { s: ((s % P) + P) % P, dist };
  }

  degToS(deg) {
    const { P } = this.geom;
    const relDeg = ((deg - this.trackAngleOffset) % 360 + 360) % 360;
    return (relDeg / 360) * P;
  }

  sToDeg(s) {
    const { P } = this.geom;
    const frac = ((s % P) + P) % P / P;
    return ((frac * 360 + this.trackAngleOffset) % 360 + 360) % 360;
  }

  setHeading(headingDeg) {
    this.headingDeg = ((headingDeg % 360) + 360) % 360;
  }

  setCommandCourse(targetCourseDeg) {
    this.targetCourseDeg = ((targetCourseDeg % 360) + 360) % 360;
    this.render();
  }

  setTheme(theme) {
    this.theme = theme;
    this.render();
  }

  updateCourse(newDeg) {
    this.targetCourseDeg = Math.round(((newDeg % 360) + 360) % 360);
    this.onCourseChange(this.targetCourseDeg);
    this.render();
  }

  initEvents() {
    const c = this.canvas;

    c.addEventListener('pointerdown', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const { s, dist } = this.pointToS(x, y);
      if (dist > this.geom.T / 2 + 10) return; // Outside track

      c.setPointerCapture(e.pointerId);
      this.isDragging = true;
      this.hasMoved = false;
      this.startPos = { x, y };

      // Check distance to target bug
      const bugPt = this.sToPoint(this.degToS(this.targetCourseDeg));
      const distToBug = Math.hypot(x - bugPt.x, y - bugPt.y);

      if (distToBug <= 16) {
        this.dragMode = 'target';
      } else {
        this.dragMode = 'track';
        this.lastPointerS = s;
      }
      c.classList.add('dragging');
      e.preventDefault();
    });

    c.addEventListener('pointermove', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (!this.isDragging) {
        const { dist } = this.pointToS(x, y);
        if (dist <= this.geom.T / 2 + 8) {
          const bugPt = this.sToPoint(this.degToS(this.targetCourseDeg));
          const distToBug = Math.hypot(x - bugPt.x, y - bugPt.y);
          c.style.cursor = distToBug <= 14 ? 'grab' : 'crosshair';
        } else {
          c.style.cursor = 'default';
        }
        return;
      }

      if (Math.hypot(x - this.startPos.x, y - this.startPos.y) > 3) {
        this.hasMoved = true;
      }

      const { s } = this.pointToS(x, y);

      if (this.dragMode === 'target') {
        const newDeg = this.sToDeg(s);
        this.updateCourse(newDeg);
      } else if (this.dragMode === 'track') {
        let ds = s - this.lastPointerS;
        const P = this.geom.P;
        if (ds > P / 2) ds -= P;
        if (ds < -P / 2) ds += P;

        const deltaDeg = (ds / P) * 360;
        this.trackAngleOffset = ((this.trackAngleOffset - deltaDeg) % 360 + 360) % 360;
        const newCmd = ((this.targetCourseDeg - deltaDeg) % 360 + 360) % 360;
        this.updateCourse(newCmd);
        this.lastPointerS = s;
      }
    });

    const handlePointerEnd = (e) => {
      if (!this.isDragging) return;
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (!this.hasMoved) {
        // Direct click on track snaps target bug
        const { s, dist } = this.pointToS(x, y);
        if (dist <= this.geom.T / 2 + 8) {
          const clickedDeg = this.sToDeg(s);
          this.updateCourse(clickedDeg);
        }
      }

      this.isDragging = false;
      this.dragMode = null;
      c.classList.remove('dragging');
      this.render();
    };

    c.addEventListener('pointerup', handlePointerEnd);
    c.addEventListener('pointercancel', handlePointerEnd);

    // Mouse wheel micro-stepping (±1°)
    c.addEventListener('wheel', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const { dist } = this.pointToS(x, y);
      if (dist <= this.geom.T / 2 + 10) {
        e.preventDefault();
        const step = e.deltaY > 0 ? 1 : -1;
        this.updateCourse(this.targetCourseDeg + step);
      }
    }, { passive: false });

    // Double-click resets track orientation to North-Up
    c.addEventListener('dblclick', (e) => {
      this.trackAngleOffset = 0;
      this.render();
    });
  }

  render(headingDeg, targetCourseDeg, theme) {
    if (headingDeg !== undefined) this.headingDeg = headingDeg;
    if (targetCourseDeg !== undefined) this.targetCourseDeg = targetCourseDeg;
    if (theme !== undefined) this.theme = theme;

    this.updateGeometry();
    const ctx = this.ctx;
    const { W, H, centerX, centerY, Rout, Rin, Rmid, T, dpr } = this.geom;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const isNight = this.theme !== 'day';
    const trackBg = isNight ? '#08121b' : '#e4edf5';
    const cavityBg = isNight ? '#0b141d' : '#dbe7f2';
    const borderCol = isNight ? 'rgba(0, 229, 255, 0.22)' : 'rgba(0, 100, 180, 0.25)';
    const majorTickCol = isNight ? 'rgba(0, 229, 255, 0.75)' : 'rgba(0, 110, 190, 0.8)';
    const medTickCol = isNight ? 'rgba(160, 200, 230, 0.45)' : 'rgba(60, 100, 140, 0.5)';
    const minorTickCol = isNight ? 'rgba(160, 200, 230, 0.22)' : 'rgba(60, 100, 140, 0.25)';
    const textNumCol = isNight ? '#98b8d6' : '#234b73';
    const cardinalCol = isNight ? '#ffffff' : '#0d2238';

    // 1. Draw outer circle filled with track background
    ctx.beginPath();
    ctx.arc(centerX, centerY, Rout, 0, Math.PI * 2);
    ctx.fillStyle = trackBg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = borderCol;
    ctx.stroke();

    // 2. Draw inner circle cutout for buttons
    ctx.beginPath();
    ctx.arc(centerX, centerY, Rin, 0, Math.PI * 2);
    ctx.fillStyle = cavityBg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = borderCol;
    ctx.stroke();

    // 3. Draw Compass Rose Scale along track
    // Ticks every 5°, medium every 10°, major every 30°
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let deg = 0; deg < 360; deg += 5) {
      const s = this.degToS(deg);
      const pt = this.sToPoint(s);
      const is30 = deg % 30 === 0;
      const is10 = deg % 10 === 0;

      let tickLen = is30 ? 6 : is10 ? 4 : 2.5;
      let tickCol = is30 ? majorTickCol : is10 ? medTickCol : minorTickCol;
      let tickWidth = is30 ? 1.2 : 1;

      // Draw tick line extending inward from outer edge
      const outerX = pt.x + pt.nx * (T / 2);
      const outerY = pt.y + pt.ny * (T / 2);
      const innerX = pt.x + pt.nx * (T / 2 - tickLen);
      const innerY = pt.y + pt.ny * (T / 2 - tickLen);

      if (deg === 0) {
        // Red triangle attached to N on outer edge pointing inward towards N (moves with N)
        const tipX = pt.x + pt.nx * (T / 2 - 5.5);
        const tipY = pt.y + pt.ny * (T / 2 - 5.5);
        const tx = -pt.ny;
        const ty = pt.nx;
        const baseWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(outerX + tx * baseWidth, outerY + ty * baseWidth);
        ctx.lineTo(outerX - tx * baseWidth, outerY - ty * baseWidth);
        ctx.closePath();
        ctx.fillStyle = '#ff3b30';
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(outerX, outerY);
        ctx.lineTo(innerX, innerY);
        ctx.strokeStyle = tickCol;
        ctx.lineWidth = tickWidth;
        ctx.stroke();
      }

      // Major labels every 30°
      if (is30) {
        let label = '';
        let isCardinal = false;
        if (deg === 0) { label = 'N'; isCardinal = true; }
        else if (deg === 90) { label = 'E'; isCardinal = true; }
        else if (deg === 180) { label = 'S'; isCardinal = true; }
        else if (deg === 270) { label = 'W'; isCardinal = true; }
        else { label = String(deg).padStart(3, '0'); }

        const textX = pt.x - pt.nx * 2;
        const textY = pt.y - pt.ny * 2;

        if (isCardinal) {
          ctx.font = 'bold 9px "Roboto Mono", monospace';
          ctx.fillStyle = deg === 0 ? '#ff3b30' : cardinalCol;
        } else {
          ctx.font = 'bold 8px "Roboto Mono", monospace';
          ctx.fillStyle = textNumCol;
        }
        ctx.fillText(label, textX, textY);
      }
    }

    // 4. Live Actual Heading Indicator (where ship is pointing right now)
    const hdgS = this.degToS(this.headingDeg);
    const hdgPt = this.sToPoint(hdgS);
    const hdgOuterX = hdgPt.x + hdgPt.nx * (T / 2);
    const hdgOuterY = hdgPt.y + hdgPt.ny * (T / 2);
    const hdgInnerX = hdgPt.x - hdgPt.nx * (T / 2);
    const hdgInnerY = hdgPt.y - hdgPt.ny * (T / 2);

    ctx.beginPath();
    ctx.moveTo(hdgOuterX, hdgOuterY);
    ctx.lineTo(hdgInnerX, hdgInnerY);
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Small heading pip on outer edge
    ctx.beginPath();
    ctx.arc(hdgOuterX, hdgOuterY, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#00e5ff';
    ctx.fill();

    // 5. Commanded Course Bug (Yellow target marker)
    const bugS = this.degToS(this.targetCourseDeg);
    const bugPt = this.sToPoint(bugS);

    ctx.save();
    ctx.translate(bugPt.x, bugPt.y);
    const bugAngle = Math.atan2(bugPt.ny, bugPt.nx);
    ctx.rotate(bugAngle);

    // Glow effect
    ctx.shadowColor = 'rgba(255, 204, 0, 0.7)';
    ctx.shadowBlur = this.isDragging ? 8 : 4;

    // Inward-pointing target chevron
    ctx.beginPath();
    ctx.moveTo(T / 2, -5);
    ctx.lineTo(T / 2 - 8, 0);
    ctx.lineTo(T / 2, 5);
    ctx.closePath();
    ctx.fillStyle = '#ffcc00';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#222';
    ctx.stroke();

    // Small yellow bead
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffcc00';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#111';
    ctx.stroke();

    ctx.restore();
  }
}
