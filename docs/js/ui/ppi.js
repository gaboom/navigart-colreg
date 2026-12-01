/**
 * Chartplotter & Navigation Canvas Renderer
 * Renders the modern nautical chart navigation area, lat/lon graticule,
 * own ship yacht hull, ahead line, motion trails, AIS target vessels,
 * concentric range rings, EBL, VRM, and Day/Night color palettes.
 */

export class ChartplotterRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.selectedTargetId = 'tgt-1';

    this.onTargetSelect = null;
    this.onEBLChange = null;
    this.onVRMChange = null;
    this.onRangeZoom = null;

    this.dragMode = null; // 'pan', 'ebl', 'vrm', 'pinch', or null
    this.panX = 0;
    this.panY = 0;
    this.panStartX = 0;
    this.panStartY = 0;
    this.startPanX = 0;
    this.startPanY = 0;
    this.lastTouchDist = 0;

    this.lastTargets = [];
    this.lastState = null;

    // Motion trail history storage (own ship + targets)
    this.trailHistory = []; // Array of { time, own: {x, y}, targets: [{id, x, y}] }
    this.lastTrailRecordTime = 0;

    this.bindInteractionEvents();
  }

  recenter() {
    this.panX = 0;
    this.panY = 0;
    this.updateRecenterBadge();
  }

  updateRecenterBadge() {
    const btnRecenter = document.getElementById('btn-recenter');
    if (btnRecenter) {
      if (Math.hypot(this.panX, this.panY) > 8) {
        btnRecenter.classList.remove('hidden');
      } else {
        btnRecenter.classList.add('hidden');
      }
    }
  }

  bindInteractionEvents() {
    const getPos = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return {
        x: clientX - rect.left,
        y: clientY - rect.top
      };
    };

    const handleDown = (e) => {
      if (!this.lastState) return;

      if (e.touches && e.touches.length === 2) {
        // Multi-touch pinch start
        this.lastTouchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        this.dragMode = 'pinch';
        return;
      }

      const pos = getPos(e);
      const dpr = window.devicePixelRatio || 1;
      const width = this.canvas.width / dpr;
      const height = this.canvas.height / dpr;
      const cx = (width / 2) + this.panX;
      const cy = (height / 2) + this.panY;
      const viewDim = Math.min(width / 2, height / 2);
      const nmToPx = (viewDim * 0.82) / (this.lastState.rangeNM || 6);

      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const distPx = Math.hypot(dx, dy);

      // 1. Check if clicking on an AIS target contact (within 24px)
      for (const tgt of this.lastTargets) {
        if (Math.hypot(tgt.screenX - pos.x, tgt.screenY - pos.y) <= 24) {
          this.selectedTargetId = tgt.id;
          if (this.onTargetSelect) this.onTargetSelect(tgt);
          return;
        }
      }

      // 2. Check if clicking near VRM ring (within 14px)
      if (this.lastState.showVRM) {
        const vrmPx = this.lastState.vrmDistance * nmToPx;
        if (Math.abs(distPx - vrmPx) <= 14) {
          this.dragMode = 'vrm';
          e.preventDefault();
          return;
        }
      }

      // 3. Check if clicking near EBL bearing line (within 6 degrees angular)
      if (this.lastState.showEBL && distPx >= 20) {
        let cursorDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
        if (cursorDeg < 0) cursorDeg += 360;
        let eblDispDeg = this.lastState.eblAngle;
        if (this.lastState.mode === 'H.UP') {
          eblDispDeg = (eblDispDeg - this.lastState.ownHeading + 360) % 360;
        }
        let angleDiff = Math.abs((cursorDeg - eblDispDeg + 360) % 360);
        if (angleDiff > 180) angleDiff = 360 - angleDiff;

        if (angleDiff <= 6) {
          this.dragMode = 'ebl';
          this.updateEBLFromPos(dx, dy);
          e.preventDefault();
          return;
        }
      }

      // 4. Default: Pan & Drag the chart!
      this.dragMode = 'pan';
      this.panStartX = pos.x;
      this.panStartY = pos.y;
      this.startPanX = this.panX;
      this.startPanY = this.panY;
      this.canvas.style.cursor = 'grabbing';
    };

    const handleMove = (e) => {
      if (!this.dragMode || !this.lastState) return;

      if (this.dragMode === 'pinch' && e.touches && e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const delta = dist - this.lastTouchDist;
        if (Math.abs(delta) > 35) {
          if (this.onRangeZoom) this.onRangeZoom(delta > 0 ? -1 : 1);
          this.lastTouchDist = dist;
        }
        e.preventDefault();
        return;
      }

      const pos = getPos(e);
      const dpr = window.devicePixelRatio || 1;
      const width = this.canvas.width / dpr;
      const height = this.canvas.height / dpr;
      const cx = (width / 2) + this.panX;
      const cy = (height / 2) + this.panY;
      const viewDim = Math.min(width / 2, height / 2);
      const nmToPx = (viewDim * 0.82) / (this.lastState.rangeNM || 6);

      const dx = pos.x - cx;
      const dy = pos.y - cy;

      if (this.dragMode === 'pan') {
        this.panX = this.startPanX + (pos.x - this.panStartX);
        this.panY = this.startPanY + (pos.y - this.panStartY);
        this.updateRecenterBadge();
        e.preventDefault();
      } else if (this.dragMode === 'vrm') {
        const newVrm = Math.max(0.1, Math.min(this.lastState.rangeNM * 1.5, Math.hypot(dx, dy) / nmToPx));
        if (this.onVRMChange) this.onVRMChange(parseFloat(newVrm.toFixed(2)));
        e.preventDefault();
      } else if (this.dragMode === 'ebl') {
        this.updateEBLFromPos(dx, dy);
        e.preventDefault();
      }
    };

    const handleUp = () => {
      this.dragMode = null;
      this.canvas.style.cursor = 'crosshair';
    };

    this.canvas.addEventListener('mousedown', handleDown);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);

    this.canvas.addEventListener('touchstart', handleDown, { passive: false });
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleUp);

    // Double-click to re-center
    this.canvas.addEventListener('dblclick', () => this.recenter());

    // Mouse wheel zoom
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.onRangeZoom) {
        this.onRangeZoom(e.deltaY > 0 ? 1 : -1);
      }
    }, { passive: false });
  }

  updateEBLFromPos(dx, dy) {
    let angleDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (angleDeg < 0) angleDeg += 360;

    let ebl = angleDeg;
    if (this.lastState.mode === 'H.UP') {
      ebl = (angleDeg + this.lastState.ownHeading) % 360;
    }
    if (this.onEBLChange) this.onEBLChange(parseFloat(ebl.toFixed(1)));
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w > 20 && h > 20) {
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
      }
    }
  }

  recordTrails(nowSec, ownShip, targets) {
    if (!ownShip) return;
    if (nowSec - this.lastTrailRecordTime < 2.0) return; // Record every 2 seconds
    this.lastTrailRecordTime = nowSec;

    this.trailHistory.push({
      time: nowSec,
      ownLat: ownShip.lat,
      ownLon: ownShip.lon,
      targets: targets.map(t => ({ id: t.id, lat: t.lat, lon: t.lon }))
    });

    // Retain up to 6 minutes of trails (180 entries)
    if (this.trailHistory.length > 180) {
      this.trailHistory.shift();
    }
  }

  render(state) {
    this.lastState = state;
    this.resize();

    const {
      rangeNM = 6,
      showRings = true,
      ringsInterval = 1,
      showAheadLine = true,
      showTrails = true,
      mode = 'N.UP', // 'N.UP' or 'H.UP'
      theme = 'night', // 'night' or 'day'
      ownHeading = 248,
      ownSpeed = 2.0,
      ownShip = null,
      showEBL = true,
      eblAngle = 193.5,
      showVRM = true,
      vrmDistance = 3.59,
      vectorMode = 'REL', // 'REL' or 'TRUE'
      showVectors = true,
      targets = []
    } = state;

    // Record trail history
    const nowSec = performance.now() / 1000;
    this.recordTrails(nowSec, ownShip, targets);

    const dpr = window.devicePixelRatio || 1;
    const ctx = this.ctx;
    const width = this.canvas.width / dpr;
    const height = this.canvas.height / dpr;
    const centerX = (width / 2) + this.panX;
    const centerY = (height / 2) + this.panY;

    const isNight = theme !== 'day';

    // Palette
    const colors = {
      water: isNight ? '#071322' : '#d8eaf7',
      graticule: isNight ? 'rgba(50, 100, 160, 0.22)' : 'rgba(70, 120, 175, 0.32)',
      coordText: isNight ? '#5b7899' : '#1c426b',
      rings: isNight ? 'rgba(60, 120, 190, 0.40)' : 'rgba(50, 100, 160, 0.50)',
      ringsText: isNight ? 'rgba(120, 170, 225, 0.75)' : 'rgba(30, 70, 120, 0.85)',
      vrm: isNight ? '#00d4ff' : '#0077b6',
      ebl: isNight ? '#ffd700' : '#b37400',
      aheadLine: isNight ? '#39d353' : '#0a8740',
      ownHull: isNight ? '#ffd700' : '#0c2033',
      ownHullFill: isNight ? 'rgba(255, 215, 0, 0.25)' : 'rgba(12, 32, 51, 0.15)',
      targetSafe: isNight ? '#00d4ff' : '#006699',
      targetDanger: isNight ? '#ff3344' : '#d90429',
      trailOwn: isNight ? 'rgba(255, 215, 0, 0.45)' : 'rgba(12, 32, 51, 0.45)',
      trailTarget: isNight ? 'rgba(0, 212, 255, 0.45)' : 'rgba(0, 102, 153, 0.45)',
      compassRose: isNight ? 'rgba(80, 130, 190, 0.4)' : 'rgba(50, 95, 145, 0.45)'
    };

    // Reset transform & scale for Retina
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);

    // 1. Water Background
    ctx.fillStyle = colors.water;
    ctx.fillRect(0, 0, width, height);

    const viewDim = Math.min(width / 2, height / 2);
    const nmToPx = (viewDim * 0.82) / rangeNM;

    const angleToCanvasRad = (deg) => {
      let displayDeg = deg;
      if (mode === 'H.UP') {
        displayDeg = (deg - ownHeading + 360) % 360;
      }
      return (displayDeg - 90) * (Math.PI / 180);
    };

    // 2. Lat/Lon Graticule (Nautical Grid)
    this.drawGraticule(width, height, centerX, centerY, nmToPx, ownShip, mode, ownHeading, colors);

    // 3. Concentric Range Rings
    if (showRings) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors.rings;
      ctx.setLineDash([4, 4]);

      const maxR = Math.hypot(width, height) / 2;
      const maxRings = Math.ceil(maxR / (ringsInterval * nmToPx));

      for (let i = 1; i <= maxRings; i++) {
        const rPx = i * ringsInterval * nmToPx;
        ctx.beginPath();
        ctx.arc(centerX, centerY, rPx, 0, Math.PI * 2);
        ctx.stroke();

        // Distance label along 045° bearing
        const lblRad = (-45 * Math.PI) / 180;
        const lx = centerX + rPx * Math.cos(lblRad);
        const ly = centerY + rPx * Math.sin(lblRad);
        ctx.font = '9px monospace';
        ctx.fillStyle = colors.ringsText;
        ctx.textAlign = 'left';
        ctx.fillText(`${i * ringsInterval} NM`, lx + 3, ly - 3);
      }
      ctx.setLineDash([]);
    }

    // 4. VRM (Variable Range Marker)
    if (showVRM) {
      const vrmPx = vrmDistance * nmToPx;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = colors.vrm;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(centerX, centerY, vrmPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // VRM Tag along 135°
      const vRad = (45 * Math.PI) / 180;
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = colors.vrm;
      ctx.textAlign = 'left';
      ctx.fillText(`VRM ${vrmDistance.toFixed(2)} NM`, centerX + vrmPx * Math.cos(vRad) + 4, centerY + vrmPx * Math.sin(vRad) + 4);
    }

    // 5. EBL (Electronic Bearing Line)
    if (showEBL) {
      const eblRad = angleToCanvasRad(eblAngle);
      const eblLen = Math.hypot(width, height);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = colors.ebl;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      const ex = centerX + eblLen * Math.cos(eblRad);
      const ey = centerY + eblLen * Math.sin(eblRad);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // EBL Angle Tag
      const tagDist = Math.min(centerX, centerY) * 0.9;
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = colors.ebl;
      ctx.textAlign = 'center';
      ctx.fillText(`EBL ${eblAngle.toFixed(1)}°`, centerX + tagDist * Math.cos(eblRad), centerY + tagDist * Math.sin(eblRad));
    }

    // 6. Ahead Line / Heading Vector (with 1 NM cross-ticks)
    if (showAheadLine) {
      const hdgRad = angleToCanvasRad(ownHeading);
      const aheadLenPx = 10 * nmToPx; // 10 NM ahead
      ctx.strokeStyle = colors.aheadLine;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(centerX + aheadLenPx * Math.cos(hdgRad), centerY + aheadLenPx * Math.sin(hdgRad));
      ctx.stroke();

      // Cross ticks every 1 NM along ahead line
      for (let n = 1; n <= 10; n++) {
        const tDist = n * nmToPx;
        const tx = centerX + tDist * Math.cos(hdgRad);
        const ty = centerY + tDist * Math.sin(hdgRad);
        const perpRad = hdgRad + Math.PI / 2;
        const tickSize = n % 5 === 0 ? 6 : 3;

        ctx.beginPath();
        ctx.moveTo(tx - tickSize * Math.cos(perpRad), ty - tickSize * Math.sin(perpRad));
        ctx.lineTo(tx + tickSize * Math.cos(perpRad), ty + tickSize * Math.sin(perpRad));
        ctx.stroke();
      }
    }

    // 7. Motion Trails / History Breadcrumbs
    if (showTrails && ownShip) {
      this.drawTrails(centerX, centerY, nmToPx, ownShip, mode, ownHeading, colors);
    }

    // 8. AIS Target Vessels
    this.lastTargets = [];
    targets.forEach((tgt) => {
      const tgtAngleRad = angleToCanvasRad(tgt.bearing);
      const tgtDistPx = tgt.range * nmToPx;

      const sx = centerX + tgtDistPx * Math.cos(tgtAngleRad);
      const sy = centerY + tgtDistPx * Math.sin(tgtAngleRad);
      tgt.screenX = sx;
      tgt.screenY = sy;
      this.lastTargets.push(tgt);

      const isDanger = tgt.cpa < 1.0 && tgt.tcpa > 0;
      const targetColor = isDanger ? colors.targetDanger : colors.targetSafe;

      // AIS Vessel Symbol: distinguish large merchant cargo ships vs smaller craft
      const isCargo = tgt.name && (tgt.name.includes('M/V') || tgt.name.includes('AURA') || tgt.name.includes('KALLIOPE'));
      const aisRad = angleToCanvasRad(tgt.course);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(aisRad + Math.PI / 2); // Rotate along heading

      ctx.strokeStyle = targetColor;
      ctx.fillStyle = isDanger ? 'rgba(255, 51, 68, 0.28)' : (isNight ? 'rgba(0, 212, 255, 0.18)' : 'rgba(0, 102, 153, 0.18)');
      ctx.lineWidth = isDanger ? 2 : 1.5;

      if (isCargo) {
        // Merchant Cargo Ship hull outline
        const cLen = 22;
        const cWidth = 9;
        ctx.beginPath();
        ctx.moveTo(0, -cLen);
        ctx.lineTo(cWidth * 0.7, -cLen * 0.7);
        ctx.lineTo(cWidth, cLen * 0.5);
        ctx.lineTo(cWidth * 0.8, cLen);
        ctx.lineTo(-cWidth * 0.8, cLen);
        ctx.lineTo(-cWidth, cLen * 0.5);
        ctx.lineTo(-cWidth * 0.7, -cLen * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Deckhouse / Bridge block at stern
        ctx.fillStyle = targetColor;
        ctx.fillRect(-cWidth * 0.5, cLen * 0.4, cWidth, cLen * 0.35);

        // True heading indicator tick extending from bow
        ctx.beginPath();
        ctx.moveTo(0, -cLen);
        ctx.lineTo(0, -cLen - 10);
        ctx.stroke();
      } else {
        // Standard IMO AIS Triangle
        const tLen = 14;
        const tWidth = 8;
        ctx.beginPath();
        ctx.moveTo(0, -tLen);
        ctx.lineTo(tWidth, tLen * 0.5);
        ctx.lineTo(0, tLen * 0.25);
        ctx.lineTo(-tWidth, tLen * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // True heading indicator tick
        ctx.beginPath();
        ctx.moveTo(0, -tLen);
        ctx.lineTo(0, -tLen - 8);
        ctx.stroke();
      }

      ctx.restore();

      // Pulsing Danger Ring for collision hazards
      if (isDanger) {
        const pulseRad = 18 + Math.sin(nowSec * 6) * 3;
        ctx.strokeStyle = colors.targetDanger;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, pulseRad, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Velocity Vector (True vs Relative)
      if (showVectors) {
        const vecAngle = vectorMode === 'REL' ? tgt.relCourse : tgt.course;
        const vecSpeed = vectorMode === 'REL' ? tgt.relSpeed : tgt.speed;
        const vecTimeHours = 6 / 60; // 6-minute vector scale
        const vecLengthPx = vecSpeed * vecTimeHours * nmToPx;

        const vecRad = angleToCanvasRad(vecAngle);
        const vx = sx + vecLengthPx * Math.cos(vecRad);
        const vy = sy + vecLengthPx * Math.sin(vecRad);

        const vectorColor = vectorMode === 'REL' ? (isNight ? '#39d353' : '#0a8740') : (isNight ? '#ffd700' : '#b37400');
        ctx.strokeStyle = vectorColor;
        ctx.lineWidth = 1.5;

        // Vector stem line
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(vx, vy);
        ctx.stroke();

        // Cross-ticks at 2-minute and 4-minute marks
        const perpRad = vecRad + Math.PI / 2;
        [2 / 6, 4 / 6].forEach(frac => {
          const tx = sx + vecLengthPx * frac * Math.cos(vecRad);
          const ty = sy + vecLengthPx * frac * Math.sin(vecRad);
          ctx.beginPath();
          ctx.moveTo(tx - 3 * Math.cos(perpRad), ty - 3 * Math.sin(perpRad));
          ctx.lineTo(tx + 3 * Math.cos(perpRad), ty - 3 * Math.sin(perpRad));
          ctx.stroke();
        });

        // Sharp Arrowhead at tip
        const arrowLen = 7;
        const arrowAngle = 0.4;
        ctx.fillStyle = vectorColor;
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        ctx.lineTo(vx - arrowLen * Math.cos(vecRad - arrowAngle), vy - arrowLen * Math.sin(vecRad - arrowAngle));
        ctx.lineTo(vx - arrowLen * Math.cos(vecRad + arrowAngle), vy - arrowLen * Math.sin(vecRad + arrowAngle));
        ctx.closePath();
        ctx.fill();

        // In REL vector mode: project dashed line of relative motion indicating CPA pass
        if (vectorMode === 'REL' && tgt.relSpeed > 0.5) {
          ctx.strokeStyle = isNight ? 'rgba(57, 211, 83, 0.40)' : 'rgba(10, 135, 64, 0.45)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 4]);
          const extDistPx = 15 * nmToPx;
          ctx.beginPath();
          ctx.moveTo(vx, vy);
          ctx.lineTo(sx + extDistPx * Math.cos(vecRad), sy + extDistPx * Math.sin(vecRad));
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Target Label
      ctx.font = '10px monospace';
      ctx.fillStyle = targetColor;
      ctx.textAlign = 'left';
      ctx.fillText(`${tgt.name || tgt.id.toUpperCase()}`, sx + 14, sy - 5);
      ctx.fillStyle = colors.ringsText;
      ctx.fillText(`${tgt.speed.toFixed(1)}kn / ${String(Math.round(tgt.course)).padStart(3, '0')}°`, sx + 14, sy + 7);

      // Selected Target Marker: 4 Corner Brackets (ECDIS Standard)
      if (tgt.id === this.selectedTargetId) {
        ctx.strokeStyle = '#ff3344';
        ctx.lineWidth = 2;
        const bSize = 14;
        const bLen = 5;

        // Top-Left bracket
        ctx.beginPath();
        ctx.moveTo(sx - bSize, sy - bSize + bLen);
        ctx.lineTo(sx - bSize, sy - bSize);
        ctx.lineTo(sx - bSize + bLen, sy - bSize);
        ctx.stroke();

        // Top-Right bracket
        ctx.beginPath();
        ctx.moveTo(sx + bSize - bLen, sy - bSize);
        ctx.lineTo(sx + bSize, sy - bSize);
        ctx.lineTo(sx + bSize, sy - bSize + bLen);
        ctx.stroke();

        // Bottom-Right bracket
        ctx.beginPath();
        ctx.moveTo(sx + bSize, sy + bSize - bLen);
        ctx.lineTo(sx + bSize, sy + bSize);
        ctx.lineTo(sx + bSize - bLen, sy + bSize);
        ctx.stroke();

        // Bottom-Left bracket
        ctx.beginPath();
        ctx.moveTo(sx - bSize + bLen, sy + bSize);
        ctx.lineTo(sx - bSize, sy + bSize);
        ctx.lineTo(sx - bSize, sy + bSize - bLen);
        ctx.stroke();
      }
    });

    // 9. Own Ship Yacht Hull Glyph
    this.drawOwnYacht(centerX, centerY, angleToCanvasRad(ownHeading), colors);

    // 10. Own Ship Velocity Vector
    if (showVectors) {
      const ownVecRad = angleToCanvasRad(ownHeading);
      const ownVecLenPx = ownSpeed * (6 / 60) * nmToPx;
      const ownVecColor = isNight ? '#ffd700' : '#b37400';
      ctx.strokeStyle = ownVecColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      const ovx = centerX + ownVecLenPx * Math.cos(ownVecRad);
      const ovy = centerY + ownVecLenPx * Math.sin(ownVecRad);
      ctx.lineTo(ovx, ovy);
      ctx.stroke();

      // Own vector arrowhead
      const arrowLen = 7;
      const arrowAngle = 0.4;
      ctx.fillStyle = ownVecColor;
      ctx.beginPath();
      ctx.moveTo(ovx, ovy);
      ctx.lineTo(ovx - arrowLen * Math.cos(ownVecRad - arrowAngle), ovy - arrowLen * Math.sin(ownVecRad - arrowAngle));
      ctx.lineTo(ovx - arrowLen * Math.cos(ownVecRad + arrowAngle), ovy - arrowLen * Math.sin(ownVecRad + arrowAngle));
      ctx.closePath();
      ctx.fill();
    }
  }

  drawOwnYacht(cx, cy, headingRad, colors) {
    const ctx = this.ctx;
    const len = 18;
    const width = 9;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(headingRad + Math.PI / 2);

    ctx.strokeStyle = colors.ownHull;
    ctx.fillStyle = colors.ownHullFill;
    ctx.lineWidth = 2;

    ctx.beginPath();
    // Bow pulpit
    ctx.moveTo(0, -len * 1.15);
    ctx.lineTo(0, -len);
    // Starboard gunwale curve
    ctx.bezierCurveTo(width, -len * 0.4, width, len * 0.5, width * 0.85, len);
    // Transom stern
    ctx.lineTo(-width * 0.85, len);
    // Port gunwale curve
    ctx.bezierCurveTo(-width, len * 0.5, -width, -len * 0.4, 0, -len);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Mast cross-spreaders
    ctx.beginPath();
    ctx.moveTo(-width * 0.65, -len * 0.15);
    ctx.lineTo(width * 0.65, -len * 0.15);
    ctx.stroke();

    // Mast step
    ctx.beginPath();
    ctx.arc(0, -len * 0.15, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = colors.ownHull;
    ctx.fill();

    // Cockpit well
    ctx.strokeRect(-width * 0.4, len * 0.25, width * 0.8, len * 0.5);

    ctx.restore();
  }

  drawGraticule(w, h, cx, cy, nmToPx, ownShip, mode, ownHeading, colors) {
    if (!ownShip) return;
    const ctx = this.ctx;
    ctx.strokeStyle = colors.graticule;
    ctx.fillStyle = colors.coordText;
    ctx.font = '9px monospace';
    ctx.lineWidth = 1;

    const cosLat = Math.cos((ownShip.lat * Math.PI) / 180);
    const pxPerMinLat = nmToPx; // 1 min lat = 1 NM
    const pxPerMinLon = nmToPx * cosLat; // 1 min lon = cos(lat) NM

    if (pxPerMinLat < 2 || pxPerMinLon < 2) return;

    // Only draw parallel/meridian lines in North-Up mode for clean chart alignment
    if (mode === 'N.UP') {
      const ownMinLat = ownShip.lat * 60;
      const ownMinLon = ownShip.lon * 60;

      // Dynamic graticule step in minutes based on scale
      const rangeNM = (w / (nmToPx * 2));
      let stepMin = 1.0;
      if (rangeNM <= 2) stepMin = 0.5;
      else if (rangeNM <= 6) stepMin = 1.0;
      else if (rangeNM <= 12) stepMin = 2.0;
      else stepMin = 5.0;

      // Calculate the latitude range currently visible across canvas height
      const maxLatMin = ownMinLat + (cy / pxPerMinLat) + stepMin;
      const minLatMin = ownMinLat - ((h - cy) / pxPerMinLat) - stepMin;
      const startLatMin = Math.floor(minLatMin / stepMin) * stepMin;
      const endLatMin = Math.ceil(maxLatMin / stepMin) * stepMin;

      // Parallels (Latitude lines)
      for (let curMinLat = startLatMin; curMinLat <= endLatMin; curMinLat += stepMin) {
        const dy = (ownMinLat - curMinLat) * pxPerMinLat;
        const y = cy + dy;
        if (y >= 0 && y <= h) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();

          // Latitude label at left edge (avoid top and bottom HUD pills)
          if (y > 60 && y < h - 50) {
            const deg = Math.floor(curMinLat / 60);
            const min = (curMinLat % 60).toFixed(1);
            ctx.textAlign = 'left';
            ctx.fillText(`${deg}°${min}'N`, 8, y - 3);
          }
        }
      }

      // Calculate the longitude range currently visible across canvas width
      const minLonMin = ownMinLon - (cx / pxPerMinLon) - stepMin;
      const maxLonMin = ownMinLon + ((w - cx) / pxPerMinLon) + stepMin;
      const startLonMin = Math.floor(minLonMin / stepMin) * stepMin;
      const endLonMin = Math.ceil(maxLonMin / stepMin) * stepMin;

      // Meridians (Longitude lines)
      for (let curMinLon = startLonMin; curMinLon <= endLonMin; curMinLon += stepMin) {
        const dx = (curMinLon - ownMinLon) * pxPerMinLon;
        const x = cx + dx;
        if (x >= 0 && x <= w) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();

          // Longitude label at bottom edge (avoid bottom-left HUD pill)
          if (x > 110 && x < w - 75) {
            const deg = Math.floor(curMinLon / 60);
            const min = (curMinLon % 60).toFixed(1);
            ctx.textAlign = 'center';
            ctx.fillText(`0${deg}°${min}'E`, x, h - 8);
          }
        }
      }
    }
  }

  drawTrails(cx, cy, nmToPx, ownShip, mode, ownHeading, colors) {
    const ctx = this.ctx;
    const cosLat = Math.cos((ownShip.lat * Math.PI) / 180);

    const historyCount = this.trailHistory.length;
    if (historyCount < 2) return;

    this.trailHistory.forEach((snap, idx) => {
      const alpha = 0.15 + (idx / historyCount) * 0.65;

      // Displace relative to current ownShip
      const dLatMin = (snap.ownLat - ownShip.lat) * 60;
      const dLonMin = (snap.ownLon - ownShip.lon) * 60;

      let dx = dLonMin * cosLat * nmToPx;
      let dy = -dLatMin * nmToPx;

      if (mode === 'H.UP') {
        const rad = -(ownHeading * Math.PI) / 180;
        const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
        dx = rx;
        dy = ry;
      }

      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 1.5, 0, Math.PI * 2);
      ctx.fillStyle = colors.trailOwn.replace(/[\d\.]+\)$/, `${alpha})`);
      ctx.fill();

      // Target trails
      snap.targets.forEach(tgtSnap => {
        const tDLatMin = (tgtSnap.lat - ownShip.lat) * 60;
        const tDLonMin = (tgtSnap.lon - ownShip.lon) * 60;

        let tdx = tDLonMin * cosLat * nmToPx;
        let tdy = -tDLatMin * nmToPx;

        if (mode === 'H.UP') {
          const rad = -(ownHeading * Math.PI) / 180;
          const rx = tdx * Math.cos(rad) - tdy * Math.sin(rad);
          const ry = tdx * Math.sin(rad) + tdy * Math.cos(rad);
          tdx = rx;
          tdy = ry;
        }

        ctx.beginPath();
        ctx.arc(cx + tdx, cy + tdy, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = colors.trailTarget.replace(/[\d\.]+\)$/, `${alpha})`);
        ctx.fill();
      });
    });
  }
}

// Export both names for backwards compatibility
export const PPIRenderer = ChartplotterRenderer;
