/**
 * Application Entry Point & Loop Coordinator
 * Wires the decoupled ScenarioEngine, CollisionAlarm, Chartplotter canvas renderer,
 * and UI Controls together.
 */

import { ScenarioEngine } from './engine/scenario.js';
import { CollisionAlarm } from './audio/alarm.js';
import { ChartplotterRenderer } from './ui/ppi.js';
import { UIControls } from './ui/controls.js';
import { ARPAPanel } from './ui/arpa.js';

// Visual & instrument console state (UI layer)
const state = {
  rangeNM: 6,
  showRings: true,
  ringsInterval: 1,
  showAheadLine: true,
  showTrails: true,
  mode: 'N.UP', // 'N.UP' or 'H.UP'
  theme: 'night', // 'night' or 'day'
  ownHeading: 248,
  ownSpeed: 2.0,
  ownShip: null,
  showEBL: true,
  eblAngle: 193.5,
  showVRM: true,
  vrmDistance: 3.59,
  vectorMode: 'REL', // 'REL' or 'TRUE'
  showVectors: true,
  alarmMutedUntil: 0, // performance.now() timestamp until which the alarm is acknowledged (0 = armed)
  targets: []
};

const ALARM_MUTE_MS = 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function initApp() {
  const canvas = document.getElementById('chart-canvas') || document.getElementById('ppi-canvas');
  if (!canvas) return;

  const renderer = new ChartplotterRenderer(canvas);
  const arpa = new ARPAPanel();
  const alarm = new CollisionAlarm();
  const engine = new ScenarioEngine();
  const alarmBanner = document.getElementById('alarm-banner');
  const telDate = document.getElementById('tel-date');
  const telTime = document.getElementById('tel-time');

  // Handle target selection callback from canvas
  renderer.onTargetSelect = (tgt) => {
    arpa.updateTarget(tgt);
  };

  // Wire direct radar/chart scope dragging to controls
  renderer.onEBLChange = (angle) => {
    controls.setEBL(angle);
  };

  renderer.onVRMChange = (dist) => {
    controls.setVRM(dist);
  };

  renderer.onRangeZoom = (dir) => {
    controls.zoom(dir);
  };

  // Wire up interactive UI controls
  const controls = new UIControls(state, {
    onStateChange: () => {
      // Live sync
    },
    onHelmCommand: (course) => {
      alarm.ensureAudioContext();
      engine.ownShip.setHelm(course);
    },
    onGearCommand: (gear) => {
      alarm.ensureAudioContext();
      engine.ownShip.setGear(gear);
    },
    onRPMCommand: (rpm) => {
      alarm.ensureAudioContext();
      engine.ownShip.setRPM(rpm);
    },
    onThrottleCommand: (speed) => {
      alarm.ensureAudioContext();
      engine.ownShip.setThrottle(speed);
    },
    onSilenceAlarm: () => {
      // ACK & MUTE: hide the banner and silence the beeper for 60 s; re-arms if danger persists
      state.alarmMutedUntil = performance.now() + ALARM_MUTE_MS;
      alarm.silence();
      if (alarmBanner) alarmBanner.classList.add('hidden');
    },
    onScenarioChange: (scenarioId) => {
      state.alarmMutedUntil = 0;
      alarm.resetSilence();
      engine.loadScenario(scenarioId);
      // Reset trails when switching scenarios
      renderer.trailHistory = [];
      if (engine.targets.length > 0) {
        renderer.selectedTargetId = engine.targets[0].id;
      }
    },
    onTimeScaleChange: (scale) => {
      engine.setTimeScale(scale);
    },
    onTogglePause: () => {
      return engine.togglePause();
    },
    onResetScenario: () => {
      state.alarmMutedUntil = 0;
      alarm.resetSilence();
      engine.reset();
      renderer.trailHistory = [];
      renderer.recenter();
    },
    onRecenter: () => {
      renderer.recenter();
    }
  });

  // Subscribe UI observer to the decoupled simulation engine
  engine.subscribe((snapshot) => {
    state.ownShip = snapshot.ownShip;

    // 1. Update own ship telemetry in controls, compass, & corner HUDs
    controls.updateFromEngine(snapshot.ownShip);

    // 2. Update target list for Chartplotter rendering
    state.targets = snapshot.targets;

    // 3. Update ARPA target box for the currently selected target
    const activeTarget = snapshot.targets.find(t => t.id === renderer.selectedTargetId) || snapshot.targets[0];
    if (activeTarget) {
      arpa.updateTarget(activeTarget);
    }

    // 4. Simulated date/time telemetry (follows pause and the 1x/2x/5x time scale)
    const simDate = new Date(snapshot.simTimeMs);
    if (telDate) {
      telDate.textContent = `${pad2(simDate.getUTCDate())} ${MONTHS[simDate.getUTCMonth()]} ${simDate.getUTCFullYear()}`;
    }
    if (telTime) {
      telTime.textContent = `${pad2(simDate.getUTCHours())}:${pad2(simDate.getUTCMinutes())}:${pad2(simDate.getUTCSeconds())}`;
    }

    // 5. Collision Alarm Management (banner and beeper share one rule)
    if (state.alarmMutedUntil && performance.now() >= state.alarmMutedUntil) {
      state.alarmMutedUntil = 0;
      alarm.resetSilence();
    }
    const showAlarm = snapshot.hasDanger && !state.alarmMutedUntil;
    if (alarmBanner) alarmBanner.classList.toggle('hidden', !showAlarm);
    if (showAlarm && !snapshot.isPaused) {
      alarm.startBeeping();
    } else {
      alarm.stopBeeping();
    }
  });

  // Start decoupled simulation engine (10 Hz fixed delta-time clock)
  engine.start();

  // UI Render Loop (60 FPS smooth canvas rendering)
  function animLoop() {
    renderer.render(state);
    requestAnimationFrame(animLoop);
  }
  requestAnimationFrame(animLoop);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
