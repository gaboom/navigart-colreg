/**
 * UI Controls Coordinator
 * Manages buttons, sliders, corner HUD badges, layer toggles, and compass tape,
 * updating the active simulator state and commanding the engine.
 */

import { CompassRenderer } from './compass.js';
import { HelmTrackSelector } from './helm_track.js';
import { EngineLeversRenderer } from './engine_levers.js';

export class UIControls {
  constructor(state, callbacks = {}) {
    this.state = state;
    this.onStateChange = callbacks.onStateChange || (() => {});
    this.onHelmCommand = callbacks.onHelmCommand || (() => {});
    this.onGearCommand = callbacks.onGearCommand || (() => {});
    this.onRPMCommand = callbacks.onRPMCommand || (() => {});
    this.onThrottleCommand = callbacks.onThrottleCommand || (() => {});
    this.onSilenceAlarm = callbacks.onSilenceAlarm || (() => {});
    this.onScenarioChange = callbacks.onScenarioChange || (() => {});
    this.onTimeScaleChange = callbacks.onTimeScaleChange || (() => {});
    this.onTogglePause = callbacks.onTogglePause || (() => {});
    this.onResetScenario = callbacks.onResetScenario || (() => {});
    this.onRecenter = callbacks.onRecenter || (() => {});

    this.ranges = [0.75, 1.5, 3.0, 6.0, 12.0, 24.0];

    // Compass Tape Renderer
    const compassCanvas = document.getElementById('compass-canvas');
    this.compass = compassCanvas ? new CompassRenderer(compassCanvas) : null;

    // 360° Racetrack Course Selector
    const trackCanvas = document.getElementById('helm-track-canvas');
    this.helmTrack = trackCanvas ? new HelmTrackSelector(trackCanvas, {
      onCourseChange: (course) => {
        this.onHelmCommand(course);
      }
    }) : null;

    // Dual-Lever Marine Engine Console (Gear F/N/R + RPM Governor)
    const engineCanvas = document.getElementById('helm-engine-canvas');
    this.engineLevers = engineCanvas ? new EngineLeversRenderer(engineCanvas, {
      onGearChange: (gear) => this.onGearCommand(gear),
      onRPMChange: (rpm) => {
        const dispRpmReadout = document.getElementById('disp-rpm-readout') || document.getElementById('disp-speed-readout');
        if (dispRpmReadout) {
          dispRpmReadout.textContent = `${Math.round(rpm)} RPM`;
        }
        this.onRPMCommand(rpm);
      }
    }) : null;

    this.bindEvents();
    this.syncUI();
  }

  bindEvents() {
    // 0. Scenario Selector
    const selectScenario = document.getElementById('select-scenario');
    if (selectScenario) {
      selectScenario.addEventListener('change', (e) => {
        this.onScenarioChange(e.target.value);
      });
    }

    // 1. Corner HUD Controls
    // Zoom In (+)
    const btnZoomIn = document.getElementById('btn-zoom-in');
    if (btnZoomIn) {
      btnZoomIn.addEventListener('click', () => {
        this.zoom(-1);
      });
    }

    // Zoom Out (-)
    const btnZoomOut = document.getElementById('btn-zoom-out');
    if (btnZoomOut) {
      btnZoomOut.addEventListener('click', () => {
        this.zoom(1);
      });
    }

    // Orientation Toggle (North-Up / Head-Up)
    const btnHudOrient = document.getElementById('btn-hud-orient');
    if (btnHudOrient) {
      btnHudOrient.addEventListener('click', () => {
        this.state.mode = this.state.mode === 'N.UP' ? 'H.UP' : 'N.UP';
        this.syncUI();
        this.onStateChange();
      });
    }

    // Day / Night Theme Toggle
    const btnHudTheme = document.getElementById('btn-hud-theme');
    if (btnHudTheme) {
      btnHudTheme.addEventListener('click', () => {
        this.state.theme = this.state.theme === 'day' ? 'night' : 'day';
        document.body.className = `theme-${this.state.theme}`;
        this.syncUI();
        this.onStateChange();
      });
    }

    // 2. Display Layers Toggles
    // Range Rings
    const btnRings = document.getElementById('btn-toggle-rings');
    if (btnRings) {
      btnRings.addEventListener('click', () => {
        this.state.showRings = !this.state.showRings;
        this.syncUI();
        this.onStateChange();
      });
    }

    // Ahead Line
    const btnAhead = document.getElementById('btn-toggle-ahead');
    if (btnAhead) {
      btnAhead.addEventListener('click', () => {
        this.state.showAheadLine = !this.state.showAheadLine;
        this.syncUI();
        this.onStateChange();
      });
    }

    // Motion Trails
    const btnTrails = document.getElementById('btn-toggle-trails');
    if (btnTrails) {
      btnTrails.addEventListener('click', () => {
        this.state.showTrails = !this.state.showTrails;
        this.syncUI();
        this.onStateChange();
      });
    }

    // Velocity Vectors (Relative vs True)
    const btnTr = document.getElementById('btn-tr');
    if (btnTr) {
      btnTr.addEventListener('click', () => {
        this.state.vectorMode = this.state.vectorMode === 'REL' ? 'TRUE' : 'REL';
        this.syncUI();
        this.onStateChange();
      });
    }

    // VRM Toggle & Slider
    const btnVrm = document.getElementById('btn-toggle-vrm');
    const sliderVrm = document.getElementById('slider-vrm');
    if (btnVrm) {
      btnVrm.addEventListener('click', () => {
        this.state.showVRM = !this.state.showVRM;
        this.syncUI();
        this.onStateChange();
      });
    }
    if (sliderVrm) {
      sliderVrm.addEventListener('input', (e) => {
        this.state.vrmDistance = parseFloat(e.target.value);
        this.syncUI();
        this.onStateChange();
      });
    }

    // EBL Toggle & Slider
    const btnEbl = document.getElementById('btn-toggle-ebl');
    const sliderEbl = document.getElementById('slider-ebl');
    if (btnEbl) {
      btnEbl.addEventListener('click', () => {
        this.state.showEBL = !this.state.showEBL;
        this.syncUI();
        this.onStateChange();
      });
    }
    if (sliderEbl) {
      sliderEbl.addEventListener('input', (e) => {
        this.state.eblAngle = parseFloat(e.target.value);
        this.syncUI();
        this.onStateChange();
      });
    }

    // 3. Time Pacing Controls
    const btnPause = document.getElementById('btn-pause');
    const ledPause = document.getElementById('led-pause');
    if (btnPause) {
      btnPause.addEventListener('click', () => {
        const isPaused = this.onTogglePause();
        if (ledPause) ledPause.className = `led ${isPaused ? 'on' : ''}`;
      });
    }

    const speedBtns = [
      { id: 'btn-speed-1x', scale: 1 },
      { id: 'btn-speed-2x', scale: 2 },
      { id: 'btn-speed-5x', scale: 5 }
    ];
    speedBtns.forEach(({ id, scale }) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', () => {
          speedBtns.forEach(b => {
            const el = document.getElementById(b.id);
            if (el) el.classList.remove('active');
          });
          btn.classList.add('active');
          this.onTimeScaleChange(scale);
        });
      }
    });

    const btnReset = document.getElementById('btn-reset');
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        this.onResetScenario();
      });
    }

    // 4. Ship Steering & Throttle Sliders
    const sliderCourse = document.getElementById('slider-course');
    const sliderSpeed = document.getElementById('slider-speed');
    if (sliderCourse) {
      sliderCourse.addEventListener('input', (e) => {
        const course = parseInt(e.target.value, 10);
        this.onHelmCommand(course);
      });
    }
    if (sliderSpeed) {
      sliderSpeed.addEventListener('input', (e) => {
        const speed = parseFloat(e.target.value);
        this.onThrottleCommand(speed);
      });
    }

    // 4b. Quick Rudder Alteration Steppers (Port / Starboard 2x2 Grid)
    const btnPort10 = document.getElementById('btn-helm-port-10');
    const btnStbd10 = document.getElementById('btn-helm-stbd-10');
    const btnPort1 = document.getElementById('btn-helm-port-1');
    const btnStbd1 = document.getElementById('btn-helm-stbd-1');

    if (btnPort10) btnPort10.addEventListener('click', () => this.alterCourse(-10));
    if (btnStbd10) btnStbd10.addEventListener('click', () => this.alterCourse(10));
    if (btnPort1) btnPort1.addEventListener('click', () => this.alterCourse(-1));
    if (btnStbd1) btnStbd1.addEventListener('click', () => this.alterCourse(1));

    // 5. Alarm Silence Button
    const btnSilence = document.getElementById('btn-silence-alarm');
    if (btnSilence) {
      btnSilence.addEventListener('click', () => {
        this.onSilenceAlarm();
      });
    }

    // 6. Sidebar Toggle Button
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    const sidebarPanel = document.getElementById('sidebar-panel');
    const sidebarToggleArrow = document.getElementById('sidebar-toggle-arrow');
    if (btnToggleSidebar && sidebarPanel) {
      btnToggleSidebar.addEventListener('click', () => {
        sidebarPanel.classList.toggle('collapsed');
        const isCollapsed = sidebarPanel.classList.contains('collapsed');
        if (sidebarToggleArrow) sidebarToggleArrow.textContent = isCollapsed ? '▶' : '◀';
      });
    }

    // 7. Re-center Own Ship Floating Button
    const btnRecenter = document.getElementById('btn-recenter');
    if (btnRecenter) {
      btnRecenter.addEventListener('click', () => {
        if (this.onRecenter) this.onRecenter();
      });
    }

    // 8. Dismiss Rotate Prompt
    const btnDismissRotate = document.getElementById('btn-dismiss-rotate');
    const rotatePrompt = document.getElementById('rotate-prompt');
    if (btnDismissRotate && rotatePrompt) {
      btnDismissRotate.addEventListener('click', () => {
        rotatePrompt.classList.add('dismissed');
      });
    }
  }

  alterCourse(delta) {
    const curCourse = this.state.ownShip ? this.state.ownShip.targetCourse : 0;
    let newCourse = (curCourse + delta) % 360;
    if (newCourse < 0) newCourse += 360;
    this.onHelmCommand(newCourse);
    if (this.helmTrack) this.helmTrack.setCommandCourse(newCourse);
  }

  alterSpeed(delta) {
    const sliderSpeed = document.getElementById('slider-speed');
    const curSpeed = this.state.ownShip ? this.state.ownShip.targetSpeed : (sliderSpeed ? parseFloat(sliderSpeed.value) : 0);
    const maxSpeed = (this.state.ownShip && this.state.ownShip.profile) ? this.state.ownShip.profile.maxSpeed : 25;
    const newSpeed = Math.max(0, Math.min(maxSpeed, Math.round((curSpeed + delta) * 10) / 10));
    if (sliderSpeed) sliderSpeed.value = newSpeed;
    this.onThrottleCommand(newSpeed);
  }

  setSpeed(targetSpeed) {
    const sliderSpeed = document.getElementById('slider-speed');
    const maxSpeed = (this.state.ownShip && this.state.ownShip.profile) ? this.state.ownShip.profile.maxSpeed : 25;
    const newSpeed = Math.max(0, Math.min(maxSpeed, targetSpeed));
    if (sliderSpeed) sliderSpeed.value = newSpeed;
    this.onThrottleCommand(newSpeed);
  }

  zoom(dir) {
    let curIdx = this.ranges.indexOf(this.state.rangeNM);
    if (curIdx === -1) {
      // Find closest
      let closest = 0;
      let minDiff = Infinity;
      this.ranges.forEach((r, i) => {
        const diff = Math.abs(r - this.state.rangeNM);
        if (diff < minDiff) { minDiff = diff; closest = i; }
      });
      curIdx = closest;
    }

    const nextIdx = Math.max(0, Math.min(this.ranges.length - 1, curIdx + dir));
    if (nextIdx !== curIdx) {
      this.state.rangeNM = this.ranges[nextIdx];
      this.syncUI();
      this.onStateChange();
    }
  }

  setEBL(angle) {
    this.state.eblAngle = angle;
    const dispEbl = document.getElementById('disp-ebl');
    const sliderEbl = document.getElementById('slider-ebl');
    if (dispEbl) dispEbl.textContent = `${angle.toFixed(1)}°`;
    if (sliderEbl) sliderEbl.value = angle;
  }

  setVRM(dist) {
    this.state.vrmDistance = dist;
    const dispVrm = document.getElementById('disp-vrm');
    const sliderVrm = document.getElementById('slider-vrm');
    if (dispVrm) dispVrm.textContent = `${dist.toFixed(2)} NM`;
    if (sliderVrm) sliderVrm.value = dist;
  }

  updateFromEngine(ownShip) {
    this.state.ownHeading = ownShip.course;
    this.state.ownSpeed = ownShip.speed;
    this.state.ownShip = ownShip;

    // Corner HUD readouts
    const hudCog = document.getElementById('hud-cog');
    const hudSog = document.getElementById('hud-sog');
    if (hudCog) hudCog.textContent = `${Math.round(ownShip.course)}°`;
    if (hudSog) hudSog.textContent = `${ownShip.speed.toFixed(1)} kn`;

    // Helm Header Readouts
    const dispCourseReadout = document.getElementById('disp-course-readout');
    const dispRpmReadout = document.getElementById('disp-rpm-readout') || document.getElementById('disp-speed-readout');
    if (dispCourseReadout) {
      const cmdCrs = String(Math.round(ownShip.targetCourse)).padStart(3, '0');
      dispCourseReadout.textContent = `${cmdCrs}° CMD`;
    }
    if (dispRpmReadout) {
      const curRPM = Math.round(ownShip.rpm !== undefined ? ownShip.rpm : (ownShip.profile?.idleRPM || 800));
      dispRpmReadout.textContent = `${curRPM} RPM`;
    }

    // Compass Tape update & Turn Deviation Badge
    const dispCompassHeading = document.getElementById('disp-compass-heading');
    const dispCompassTurn = document.getElementById('disp-compass-turn');
    if (dispCompassHeading) {
      dispCompassHeading.textContent = `${String(Math.round(ownShip.course)).padStart(3, '0')}° HDG`;
    }
    if (dispCompassTurn) {
      let turnDiff = ownShip.targetCourse - Math.round(ownShip.course);
      while (turnDiff < -180) turnDiff += 360;
      while (turnDiff > 180) turnDiff -= 360;
      if (Math.abs(turnDiff) >= 1) {
        const diffStr = String(Math.abs(turnDiff)).padStart(3, '0');
        const badgeLabel = document.getElementById('turn-badge-label');
        const badgeVal = document.getElementById('turn-badge-val');
        if (turnDiff > 0) {
          dispCompassTurn.className = 'compass-turn stbd';
          if (badgeLabel) badgeLabel.textContent = 'STBD';
        } else {
          dispCompassTurn.className = 'compass-turn port';
          if (badgeLabel) badgeLabel.textContent = 'PORT';
        }
        if (badgeVal) badgeVal.textContent = diffStr;
      } else {
        dispCompassTurn.className = 'compass-turn';
      }
    }
    if (this.compass) {
      this.compass.render(ownShip.course, ownShip.targetCourse, this.state.theme);
    }
    if (this.helmTrack) {
      this.helmTrack.render(ownShip.course, ownShip.targetCourse, this.state.theme);
    }
    if (this.engineLevers) {
      this.engineLevers.setEngineState(ownShip.gear, ownShip.rpm, ownShip.profile, this.state.theme);
    }

    // Telemetry section coordinates
    const telLat = document.getElementById('tel-lat');
    const telLon = document.getElementById('tel-lon');
    if (ownShip.coordFormatted) {
      if (telLat) telLat.textContent = ownShip.coordFormatted.latStr;
      if (telLon) telLon.textContent = ownShip.coordFormatted.lonStr;
    }
  }

  syncUI() {
    // Corner HUD Elements
    const hudRange = document.getElementById('hud-range');
    const hudOrient = document.getElementById('hud-orient');
    const hudThemeIcon = document.getElementById('hud-theme-icon');
    const hudThemeText = document.getElementById('hud-theme-text');

    if (hudRange) hudRange.textContent = `${this.state.rangeNM.toFixed(1)} NM`;
    if (hudOrient) hudOrient.textContent = this.state.mode;
    if (hudThemeIcon) hudThemeIcon.textContent = this.state.theme === 'day' ? '☀️' : '🌙';
    if (hudThemeText) hudThemeText.textContent = this.state.theme === 'day' ? 'DAY' : 'NIGHT';

    if (this.helmTrack) {
      this.helmTrack.setTheme(this.state.theme);
    }
    if (this.engineLevers) {
      this.engineLevers.setEngineState(undefined, undefined, undefined, this.state.theme);
    }

    // LEDs for Display Layer Toggles
    const ledRings = document.getElementById('led-rings');
    const ledAhead = document.getElementById('led-ahead');
    const ledTrails = document.getElementById('led-trails');
    const ledTr = document.getElementById('led-tr');
    const ledVrm = document.getElementById('led-vrm');
    const ledEbl = document.getElementById('led-ebl');

    if (ledRings) ledRings.className = `led ${this.state.showRings ? 'on' : ''}`;
    if (ledAhead) ledAhead.className = `led ${this.state.showAheadLine ? 'on' : ''}`;
    if (ledTrails) ledTrails.className = `led ${this.state.showTrails ? 'on' : ''}`;
    if (ledTr) ledTr.className = `led ${this.state.vectorMode === 'REL' ? 'on' : ''}`;
    if (ledVrm) ledVrm.className = `led ${this.state.showVRM ? 'on' : ''}`;
    if (ledEbl) ledEbl.className = `led ${this.state.showEBL ? 'on' : ''}`;

    // Show/hide inline VRM / EBL slider rows
    const rowVrm = document.getElementById('row-vrm');
    const rowEbl = document.getElementById('row-ebl');
    if (rowVrm) rowVrm.style.opacity = this.state.showVRM ? '1' : '0.4';
    if (rowEbl) rowEbl.style.opacity = this.state.showEBL ? '1' : '0.4';

    // VRM & EBL text readouts
    const dispVrm = document.getElementById('disp-vrm');
    const sliderVrm = document.getElementById('slider-vrm');
    if (dispVrm) dispVrm.textContent = `${this.state.vrmDistance.toFixed(2)} NM`;
    if (sliderVrm) sliderVrm.value = this.state.vrmDistance;

    const dispEbl = document.getElementById('disp-ebl');
    const sliderEbl = document.getElementById('slider-ebl');
    if (dispEbl) dispEbl.textContent = `${this.state.eblAngle.toFixed(1)}°`;
    if (sliderEbl) sliderEbl.value = this.state.eblAngle;
  }
}
