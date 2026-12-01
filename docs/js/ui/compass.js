/**
 * CompassRenderer — Dedicated Marine Horizontal Compass Tape
 * Displays live vessel heading, cardinal points (N, E, S, W), lubber line,
 * and commanded helm steer-to bug.
 */

export class CompassRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  render(headingDeg, targetCourseDeg, theme = 'night') {
    const ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 280;
    const h = this.canvas.clientHeight || 50;

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);

    const isNight = theme !== 'day';
    const bgColor = isNight ? '#070e17' : '#eaf1f7';
    const tickColor = isNight ? 'rgba(90, 130, 180, 0.5)' : 'rgba(60, 100, 150, 0.6)';
    const textColor = isNight ? '#9dbad8' : '#1c3957';
    const amberColor = isNight ? '#ffcc00' : '#b37400';
    const lubberColor = amberColor; // Amber like HDG readout
    const bugColor = isNight ? '#00d4ff' : '#0077b6';

    // Clear background
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);

    // Subtle gradient depth
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, isNight ? 'rgba(7, 14, 23, 0.95)' : 'rgba(234, 241, 247, 0.95)');
    grad.addColorStop(0.2, 'transparent');
    grad.addColorStop(0.8, 'transparent');
    grad.addColorStop(1, isNight ? 'rgba(7, 14, 23, 0.95)' : 'rgba(234, 241, 247, 0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Baseline horizontal line
    const baselineY = h - 13;
    ctx.strokeStyle = tickColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, baselineY);
    ctx.lineTo(w, baselineY);
    ctx.stroke();

    // Scale: pixels per degree (smaller unit gap = wider visible swath of 90 degrees)
    const pxPerDeg = w / 90;
    const centerX = w / 2;

    const cardinalLabels = {
      0: 'N',
      45: 'NE',
      90: 'E',
      135: 'SE',
      180: 'S',
      225: 'SW',
      270: 'W',
      315: 'NW'
    };

    // Draw ticks across visible range (heading ± 50°)
    const startDeg = Math.floor(headingDeg - 50);
    const endDeg = Math.ceil(headingDeg + 50);

    for (let deg = startDeg; deg <= endDeg; deg++) {
      const normalizedDeg = ((deg % 360) + 360) % 360;
      const x = centerX + (deg - headingDeg) * pxPerDeg;

      if (x < -15 || x > w + 15) continue;

      const isCardinal = normalizedDeg % 45 === 0;
      const isMajor = normalizedDeg % 10 === 0;
      const isMedium = normalizedDeg % 5 === 0;

      let tickLen = 3;
      if (isCardinal) {
        tickLen = 11;
      } else if (isMajor) {
        tickLen = 8;
      } else if (isMedium) {
        tickLen = 5;
      } else {
        tickLen = 3;
      }

      ctx.beginPath();
      ctx.moveTo(x, baselineY);
      ctx.lineTo(x, baselineY - tickLen);
      ctx.strokeStyle = isMajor || isCardinal ? tickColor : (isNight ? 'rgba(90, 130, 180, 0.25)' : 'rgba(60, 100, 150, 0.3)');
      ctx.lineWidth = isCardinal ? 1.5 : (isMajor ? 1.2 : 0.8);
      ctx.stroke();

      // Labels on compass rose itself: Preserved large fonts (W, 240, etc.)
      if (isCardinal) {
        const isPrincipal = normalizedDeg % 90 === 0;
        ctx.font = isPrincipal ? 'bold 15px monospace' : 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = normalizedDeg === 0 ? '#ff3b30' : (isPrincipal ? (isNight ? '#ffffff' : '#0d2238') : textColor);
        ctx.fillText(cardinalLabels[normalizedDeg], x, baselineY - tickLen - 3);
      } else if (isMajor && Math.abs(normalizedDeg - Math.round(normalizedDeg / 45) * 45) >= 10) {
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = textColor;
        ctx.fillText(String(normalizedDeg).padStart(3, '0'), x, baselineY - tickLen - 3);
      }
    }

    // Steer-To Helm Bug (Target Course)
    if (typeof targetCourseDeg === 'number') {
      let diff = targetCourseDeg - headingDeg;
      while (diff < -180) diff += 360;
      while (diff > 180) diff -= 360;

      const bugX = centerX + diff * pxPerDeg;
      if (bugX >= 4 && bugX <= w - 4) {
        // Small red rectangle behind the neon rectangle (as small as on the helm track)
        ctx.fillStyle = '#ff3b30';
        ctx.fillRect(bugX - 2, baselineY - 6, 4, 6);

        // Neon rectangle in front of the red rectangle
        ctx.fillStyle = bugColor;
        ctx.fillRect(bugX - 1.5, baselineY - 5, 3, 5);

        // Upward pointing steer-to bug cleanly below the baseline
        ctx.beginPath();
        ctx.moveTo(bugX, baselineY + 2);
        ctx.lineTo(bugX - 4, baselineY + 9);
        ctx.lineTo(bugX + 4, baselineY + 9);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Center Lubber Line (Current Heading)
    ctx.strokeStyle = lubberColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerX, 2);
    ctx.lineTo(centerX, baselineY + 2);
    ctx.stroke();

    // Top pointer triangle
    ctx.fillStyle = lubberColor;
    ctx.beginPath();
    ctx.moveTo(centerX, 0);
    ctx.lineTo(centerX - 4, 6);
    ctx.lineTo(centerX + 4, 6);
    ctx.closePath();
    ctx.fill();
  }
}
