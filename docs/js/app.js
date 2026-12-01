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
  alarmSilenced: false,
  targets: []
};

function initApp() {
  const canvas = document.getElementById('chart-canvas') || document.getElementById('ppi-canvas');
  if (!canvas) return;

  const renderer = new ChartplotterRenderer(canvas);
  const arpa = new ARPAPanel();
  const alarm = new CollisionAlarm();
  const engine = new ScenarioEngine();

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
      state.alarmSilenced = true;
      alarm.silence();
      const banner = document.getElementById('alarm-banner');
      if (banner) banner.classList.add('hidden');
    },
    onScenarioChange: (scenarioId) => {
      state.alarmSilenced = false;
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
      state.alarmSilenced = false;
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

    // 4. Collision Alarm Management
    if (snapshot.hasDanger && !state.alarmSilenced && !snapshot.isPaused) {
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

  // Real-time telemetry clock update
  const telTime = document.getElementById('tel-time');
  function updateClock() {
    if (telTime) {
      const now = new Date();
      telTime.textContent = now.toTimeString().split(' ')[0];
    }
  }
  setInterval(updateClock, 1000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
