/**
 * Scenario Engine — Decoupled Simulation Core
 * Manages own vessel and target vessels, steps physics forward by dt,
 * handles scenario switching, time scaling, and publishes state snapshots.
 */

import { Geo } from './geo.js';
import { Vessel } from './kinematics.js';
import { CPACalculator } from './cpa.js';
import { SCENARIOS } from './scenarios.js';
import { SensorModel } from './sensors.js';

// Simulated wall-clock at scenario start (19 Feb 2022, 12:32:03 UTC)
const SIM_EPOCH_MS = Date.UTC(2022, 1, 19, 12, 32, 3);

export class ScenarioEngine {
  constructor() {
    this.ownShip = null;
    this.targets = [];
    this.currentScenarioId = 'odysseus';
    this.currentScenarioInfo = null;

    this.isRunning = false;
    this.isPaused = false;
    this.timeScale = 1.0; // 1x, 2x, 5x

    this.listeners = [];
    this.lastTimestamp = null;
    this.timerId = null;

    this.loadScenario('odysseus');
  }

  loadScenario(scenarioId) {
    const scenarioDef = SCENARIOS[scenarioId] || SCENARIOS.odysseus;
    this.currentScenarioId = scenarioDef.id;
    this.currentScenarioInfo = {
      id: scenarioDef.id,
      title: scenarioDef.title,
      rule: scenarioDef.rule,
      description: scenarioDef.description
    };

    // Instantiate own ship
    this.ownShip = new Vessel(scenarioDef.ownShip);

    // Instantiate targets
    const targetConfigs = scenarioDef.targets(this.ownShip.lat, this.ownShip.lon);
    this.targets = targetConfigs.map(cfg => new Vessel(cfg));

    // Restart the simulated clock, then emit initial snapshot
    this.simElapsedSec = 0;
    this.step(0.001);
    this.simElapsedSec = 0;
  }

  reset() {
    this.loadScenario(this.currentScenarioId);
  }

  setTimeScale(scale) {
    this.timeScale = Math.max(1.0, Math.min(10.0, scale));
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    return this.isPaused;
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTimestamp = performance.now();

    // Run simulation tick at a fixed 10 Hz clock decoupled from UI render frames
    this.timerId = setInterval(() => {
      const now = performance.now();
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;

      if (!this.isPaused) {
        this.step(Math.min(1.0, rawDt));
      }
    }, 100);
  }

  stop() {
    this.isRunning = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  /**
   * Advance simulation by dt seconds
   */
  step(dt) {
    if (dt <= 0) return;
    const effectiveDt = dt * this.timeScale;
    this.simElapsedSec += effectiveDt;

    // 1. Advance own vessel
    this.ownShip.step(effectiveDt);

    // 2. Advance target vessels (steady course & speed)
    for (const tgt of this.targets) {
      tgt.step(effectiveDt);
    }

    // 3. Compute relative motion, CPA metrics, and sensor models
    const targetSnapshots = this.targets.map(tgt => {
      const cpaData = CPACalculator.calculate(this.ownShip, tgt);
      const isRadarDetectable = SensorModel.isRadarDetectable(cpaData.range, tgt.profile);
      const echoStrength = SensorModel.getEchoStrength(cpaData.range);
      const aisIntervalSec = SensorModel.getAISIntervalSec(tgt.speed);

      // Target aspect: angle of own ship as seen from the target (Port or Starboard)
      let aspectAngle = (cpaData.bearing + 180 - tgt.course + 360) % 360;
      const aspectSide = aspectAngle <= 180 ? 'GREEN (STBD)' : 'RED (PORT)';
      const aspectDeg = aspectAngle <= 180 ? aspectAngle : 360 - aspectAngle;

      return {
        id: tgt.id,
        name: tgt.name,
        mmsi: tgt.mmsi,
        callsign: tgt.callsign,
        lat: tgt.lat,
        lon: tgt.lon,
        course: tgt.course,
        speed: tgt.speed,
        bearing: cpaData.bearing,
        range: cpaData.range,
        cpa: cpaData.cpa,
        tcpa: cpaData.tcpa,
        relCourse: cpaData.relCourse,
        relSpeed: cpaData.relSpeed,
        aspectStr: `${aspectSide} ${Math.round(aspectDeg)}°`,
        hasAIS: tgt.hasAIS,
        hasRadarEcho: tgt.hasRadarEcho && isRadarDetectable,
        echoStrength,
        aisIntervalSec
      };
    });

    // 4. Proximity alarm check
    const hasDanger = targetSnapshots.some(t => t.cpa < 1.0 && t.tcpa > 0);

    const snapshot = {
      scenario: this.currentScenarioInfo,
      timeScale: this.timeScale,
      isPaused: this.isPaused,
      simElapsedSec: this.simElapsedSec,
      simTimeMs: SIM_EPOCH_MS + this.simElapsedSec * 1000,
      ownShip: {
        id: this.ownShip.id,
        name: this.ownShip.name,
        profile: this.ownShip.profile,
        lat: this.ownShip.lat,
        lon: this.ownShip.lon,
        course: this.ownShip.course,
        speed: this.ownShip.speed,
        targetCourse: this.ownShip.targetCourse,
        targetSpeed: this.ownShip.targetSpeed,
        gear: this.ownShip.gear,
        rpm: this.ownShip.rpm,
        coordFormatted: Geo.formatCoord(this.ownShip.lat, this.ownShip.lon)
      },
      targets: targetSnapshots,
      hasDanger
    };

    // Notify UI observers
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  subscribe(listener) {
    this.listeners.push(listener);
    this.step(0.001);
  }

  hasCollisionDanger() {
    return this.targets.some(tgt => {
      const cpaData = CPACalculator.calculate(this.ownShip, tgt);
      return cpaData.cpa < 1.0 && cpaData.tcpa > 0;
    });
  }
}
