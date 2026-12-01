(() => {
"use strict";

// --- File: engine\geo.js ---
/**
 * Geo Module — Flat-Earth Nautical Coordinate Mathematics
 * 1 Nautical Mile (NM) = 1 minute of latitude (1/60th degree).
 * Longitude is scaled by cos(latitude).
 */

class Geo {
  /**
   * Distance in NM between two coordinates
   */
  static distanceNM(lat1, lon1, lat2, lon2) {
    const meanLatRad = (((lat1 + lat2) / 2) * Math.PI) / 180;
    const dy = (lat2 - lat1) * 60; // 1 deg lat = 60 NM
    const dx = (lon2 - lon1) * 60 * Math.cos(meanLatRad);
    return Math.hypot(dx, dy);
  }

  /**
   * True bearing in degrees (000.0° - 359.9°) from point 1 to point 2
   */
  static bearingDeg(lat1, lon1, lat2, lon2) {
    const meanLatRad = (((lat1 + lat2) / 2) * Math.PI) / 180;
    const dy = (lat2 - lat1) * 60;
    const dx = (lon2 - lon1) * 60 * Math.cos(meanLatRad);
    let brg = (Math.atan2(dx, dy) * 180) / Math.PI;
    if (brg < 0) brg += 360;
    return brg;
  }

  /**
   * Displace a position (lat, lon) by course (deg) and distance (NM)
   */
  static displace(lat, lon, courseDeg, distNM) {
    const courseRad = (courseDeg * Math.PI) / 180;
    const dy = distNM * Math.cos(courseRad);
    const dx = distNM * Math.sin(courseRad);

    const dLat = dy / 60;
    const meanLatRad = ((lat + dLat / 2) * Math.PI) / 180;
    const dLon = dx / (60 * Math.cos(meanLatRad));

    return {
      lat: lat + dLat,
      lon: lon + dLon
    };
  }

  /**
   * Step a position forward by speed (knots) for dt (seconds)
   */
  static stepPosition(lat, lon, courseDeg, speedKnots, dtSec) {
    const distNM = speedKnots * (dtSec / 3600);
    return Geo.displace(lat, lon, courseDeg, distNM);
  }

  /**
   * Format latitude and longitude to standard nautical string (e.g. 43°17.3' N, 015°54.7' E)
   */
  static formatCoord(lat, lon) {
    const latHemi = lat >= 0 ? 'N' : 'S';
    const absLat = Math.abs(lat);
    const latDeg = Math.floor(absLat);
    const latMin = ((absLat - latDeg) * 60).toFixed(1);

    const lonHemi = lon >= 0 ? 'E' : 'W';
    const absLon = Math.abs(lon);
    const lonDeg = Math.floor(absLon);
    const lonMin = ((absLon - lonDeg) * 60).toFixed(1);

    const latStr = `${String(latDeg).padStart(2, '0')}°${latMin.padStart(4, '0')}' ${latHemi}`;
    const lonStr = `${String(lonDeg).padStart(3, '0')}°${lonMin.padStart(4, '0')}' ${lonHemi}`;
    return { latStr, lonStr, full: `${latStr}, ${lonStr}` };
  }
}


// --- File: engine\kinematics.js ---
/**
 * Vessel Kinematics & Archetype Profiles
 * Simulates realistic steering rate of turn (ROT), throttle response lag,
 * speed loss during turns, and position integration.
 */



const PROFILES = {
  SAILING_YACHT: {
    name: 'Sailing Yacht',
    maxSpeed: 8.5,
    minSpeed: 0,
    idleRPM: 800,
    maxRPM: 3000,
    maxROT: 4.0,           // 4 deg/sec max turn rate
    throttleRate: 0.5,     // 0.5 kn/sec acceleration
    turnSpeedLossFactor: 0.15
  },
  CARGO_VESSEL: {
    name: 'Cargo Vessel',
    maxSpeed: 18.0,
    minSpeed: 0,
    idleRPM: 40,
    maxRPM: 120,
    maxROT: 0.8,           // 0.8 deg/sec slow turn rate
    throttleRate: 0.1,     // 0.1 kn/sec slow engine response
    turnSpeedLossFactor: 0.35
  },
  HIGH_SPEED_CRAFT: {
    name: 'High Speed Craft',
    maxSpeed: 35.0,
    minSpeed: 0,
    idleRPM: 750,
    maxRPM: 4500,
    maxROT: 3.0,
    throttleRate: 1.2,
    turnSpeedLossFactor: 0.20
  }
};

class Vessel {
  constructor(options = {}) {
    this.id = options.id || 'vessel-1';
    this.name = options.name || 'VESSEL';
    this.callsign = options.callsign || 'ABCD';
    this.mmsi = options.mmsi || '000000000';
    this.profile = options.profile || PROFILES.SAILING_YACHT;

    this.lat = options.lat || 0;
    this.lon = options.lon || 0;

    this.course = options.course ?? 0;
    this.speed = options.speed ?? 0;

    this.targetCourse = this.course;
    this.targetSpeed = this.speed;

    // Marine engine state (Gear & RPM)
    this.gear = options.gear || 'FORWARD'; // 'FORWARD', 'NEUTRAL', 'REVERSE'
    this.rpm = options.rpm || this.profile.idleRPM;
    this.targetRPM = this.rpm;

    this.hasAIS = options.hasAIS ?? true;
    this.hasRadarEcho = options.hasRadarEcho ?? true;
  }

  setHelm(course) {
    this.targetCourse = (course % 360 + 360) % 360;
  }

  setGear(gear) {
    if (gear === 'FORWARD' || gear === 'NEUTRAL' || gear === 'REVERSE') {
      this.gear = gear;
      this.recalculateTargetSpeed();
    }
  }

  setRPM(rpm) {
    const idle = this.profile.idleRPM || 800;
    const max = this.profile.maxRPM || 3000;
    this.rpm = Math.max(idle, Math.min(max, rpm));
    this.targetRPM = this.rpm;
    this.recalculateTargetSpeed();
  }

  recalculateTargetSpeed() {
    const idle = this.profile.idleRPM || 800;
    const max = this.profile.maxRPM || 3000;
    const frac = Math.max(0, Math.min(1, (this.rpm - idle) / (max - idle)));

    if (this.gear === 'NEUTRAL') {
      this.targetSpeed = 0;
    } else if (this.gear === 'FORWARD') {
      const idleSpd = Math.min(2.0, this.profile.maxSpeed * 0.25);
      this.targetSpeed = idleSpd + frac * (this.profile.maxSpeed - idleSpd);
    } else if (this.gear === 'REVERSE') {
      const maxRev = this.profile.maxSpeed * 0.4;
      this.targetSpeed = -(1.0 + frac * (maxRev - 1.0));
    }
    this.targetSpeed = Math.round(this.targetSpeed * 10) / 10;
  }

  setThrottle(speed) {
    if (speed <= 0) {
      this.gear = 'NEUTRAL';
      this.rpm = this.profile.idleRPM;
      this.targetSpeed = 0;
    } else {
      this.gear = 'FORWARD';
      const idle = this.profile.idleRPM || 800;
      const max = this.profile.maxRPM || 3000;
      const idleSpd = Math.min(2.0, this.profile.maxSpeed * 0.25);
      const frac = Math.max(0, Math.min(1, (speed - idleSpd) / (this.profile.maxSpeed - idleSpd)));
      this.rpm = Math.round(idle + frac * (max - idle));
      this.targetSpeed = Math.max(this.profile.minSpeed, Math.min(this.profile.maxSpeed, speed));
    }
  }

  /**
   * Advance vessel state by dt seconds
   */
  step(dt) {
    // 1. Steering & Rate of Turn
    let diff = this.targetCourse - this.course;
    while (diff < -180) diff += 360;
    while (diff > 180) diff -= 360;

    const maxTurn = this.profile.maxROT * dt;
    let actualROT = 0;
    if (Math.abs(diff) <= maxTurn) {
      this.course = this.targetCourse;
    } else {
      const turnDir = Math.sign(diff);
      this.course = (this.course + turnDir * maxTurn + 360) % 360;
      actualROT = this.profile.maxROT;
    }

    // 2. Throttle & Speed adjustment
    const speedDiff = this.targetSpeed - this.speed;
    const maxSpeedDelta = this.profile.throttleRate * dt;
    if (Math.abs(speedDiff) <= maxSpeedDelta) {
      this.speed = this.targetSpeed;
    } else {
      this.speed += Math.sign(speedDiff) * maxSpeedDelta;
    }

    // 3. Speed loss during turning
    const rotRatio = actualROT / this.profile.maxROT;
    const moveDir = this.speed >= 0 ? this.course : (this.course + 180) % 360;
    const effectiveSpeed = Math.max(0, Math.abs(this.speed) * (1 - this.profile.turnSpeedLossFactor * rotRatio));

    // 4. Integrate position (lat, lon)
    const nextPos = Geo.stepPosition(this.lat, this.lon, moveDir, effectiveSpeed, dt);
    this.lat = nextPos.lat;
    this.lon = nextPos.lon;
  }
}


// --- File: engine\cpa.js ---
/**
 * CPA Module — Analytical Closed-Form CPA and TCPA Calculation
 * Computes relative motion geometry, relative course/speed,
 * closest point of approach (CPA), and time to CPA (TCPA).
 */

class CPACalculator {
  /**
   * Calculate collision parameters between own ship and a target vessel
   * @param {Object} own - { lat, lon, course, speed }
   * @param {Object} tgt - { lat, lon, course, speed }
   * @returns {Object} { bearing, range, cpa, tcpa, relCourse, relSpeed }
   */
  static calculate(own, tgt) {
    // 1. Relative position displacement vector (in NM)
    const meanLatRad = (((own.lat + tgt.lat) / 2) * Math.PI) / 180;
    const dy = (tgt.lat - own.lat) * 60; // NM North
    const dx = (tgt.lon - own.lon) * 60 * Math.cos(meanLatRad); // NM East

    const range = Math.hypot(dx, dy);
    let bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
    if (bearing < 0) bearing += 360;

    // 2. Velocity vectors (knots = NM/hour)
    const ownRad = (own.course * Math.PI) / 180;
    const ownVx = own.speed * Math.sin(ownRad);
    const ownVy = own.speed * Math.cos(ownRad);

    const tgtRad = (tgt.course * Math.PI) / 180;
    const tgtVx = tgt.speed * Math.sin(tgtRad);
    const tgtVy = tgt.speed * Math.cos(tgtRad);

    // 3. Relative velocity vector: V_rel = V_tgt - V_own
    const relVx = tgtVx - ownVx;
    const relVy = tgtVy - ownVy;
    const relSpeed = Math.hypot(relVx, relVy);

    let relCourse = (Math.atan2(relVx, relVy) * 180) / Math.PI;
    if (relCourse < 0) relCourse += 360;

    // 4. CPA and TCPA (hours)
    let tcpaHours = 0;
    let cpa = range;

    const relSpeedSq = relVx * relVx + relVy * relVy;
    if (relSpeedSq > 0.0001) {
      // TCPA = - (P_rel • V_rel) / |V_rel|^2
      tcpaHours = -(dx * relVx + dy * relVy) / relSpeedSq;

      // CPA = |P_rel + V_rel * TCPA|
      const cpaX = dx + relVx * tcpaHours;
      const cpaY = dy + relVy * tcpaHours;
      cpa = Math.hypot(cpaX, cpaY);
    }

    const tcpaMinutes = tcpaHours * 60;

    return {
      bearing,
      range,
      cpa,
      tcpa: tcpaMinutes,
      relCourse,
      relSpeed,
      dx,
      dy
    };
  }
}


// --- File: engine\sensors.js ---
/**
 * Sensors Module — Radar Detection and AIS Telemetry Models
 * Models radar horizon, radar cross-section (RCS) echo return,
 * and AIS transmission update frequencies based on IMO/ITU standards.
 */

class SensorModel {
  /**
   * Calculate theoretical radar horizon in Nautical Miles
   * @param {number} antennaHeightM - Height of radar antenna above sea level in meters
   * @param {number} targetHeightM - Target height above sea level in meters
   */
  static getRadarHorizonNM(antennaHeightM = 8, targetHeightM = 15) {
    return 2.22 * (Math.sqrt(antennaHeightM) + Math.sqrt(targetHeightM));
  }

  /**
   * Determine if target is detectable on radar
   * @param {number} rangeNM - Distance in NM
   * @param {Object} targetProfile - Vessel profile archetype
   */
  static isRadarDetectable(rangeNM, targetProfile) {
    const horizon = SensorModel.getRadarHorizonNM(8, targetProfile.height || 16);
    return rangeNM <= Math.min(24, horizon);
  }

  /**
   * Calculate normalized echo strength (0.0 to 1.0)
   * Approximated from radar equation: Return power ~ RCS / Range^4
   */
  static getEchoStrength(rangeNM) {
    if (rangeNM <= 0.2) return 1.0;
    if (rangeNM > 16) return 0.2;
    // Normalized smooth logarithmic fade
    return Math.max(0.15, Math.min(1.0, 1.2 - (rangeNM / 16) * 0.85));
  }

  /**
   * Calculate standard AIS transmission update interval in seconds
   * Based on ITU-R M.1371 Class A/B specification
   * @param {number} speedKnots - Vessel speed in knots
   */
  static getAISIntervalSec(speedKnots) {
    if (speedKnots > 23) return 2;   // High speed
    if (speedKnots > 14) return 3.3; // Medium-high speed
    if (speedKnots > 3) return 6;    // Standard cruising
    return 10;                       // Slow / drifting
  }
}


// --- File: engine\scenarios.js ---
/**
 * Scenario Presets Library
 * Defines 4 pedagogically sound COLREG training scenarios.
 */




const SCENARIOS = {
  odysseus: {
    id: 'odysseus',
    title: 'S/Y Odysseus (Adriatic Encounter)',
    rule: 'Rule 15 (Crossing)',
    description: 'Two merchant vessels closing from south-southwest across your track.',
    ownShip: {
      id: 'own',
      name: 'S/Y ODYSSEUS',
      callsign: 'HGAD',
      mmsi: '243000010',
      profile: PROFILES.SAILING_YACHT,
      lat: 43 + 17.3 / 60,
      lon: 15 + 54.7 / 60,
      course: 248,
      speed: 2.0
    },
    targets: (ownLat, ownLon) => [
      {
        id: 'tgt-1',
        name: 'M/V AURA',
        callsign: 'VRX9',
        mmsi: '211340000',
        profile: PROFILES.CARGO_VESSEL,
        ...Geo.displace(ownLat, ownLon, 193.5, 3.59),
        course: 5,
        speed: 10.0,
        hasAIS: true,
        hasRadarEcho: true
      },
      {
        id: 'tgt-2',
        name: 'M/V KALLIOPE',
        callsign: 'ZDB3',
        mmsi: '211980000',
        profile: PROFILES.CARGO_VESSEL,
        ...Geo.displace(ownLat, ownLon, 190.0, 3.40),
        course: 10,
        speed: 8.0,
        hasAIS: true,
        hasRadarEcho: true
      }
    ]
  },

  head_on: {
    id: 'head_on',
    title: 'Rule 14: Head-On Encounter',
    rule: 'Rule 14 (Head-on situation)',
    description: 'Vessel meeting on reciprocal course dead ahead. Both must alter course to starboard.',
    ownShip: {
      id: 'own',
      name: 'S/Y ODYSSEUS',
      callsign: 'HGAD',
      mmsi: '243000010',
      profile: PROFILES.SAILING_YACHT,
      lat: 43.5,
      lon: 16.0,
      course: 0,
      speed: 8.0
    },
    targets: (ownLat, ownLon) => [
      {
        id: 'tgt-nordic',
        name: 'M/V NORDIC STAR',
        callsign: 'OXLA',
        mmsi: '219010000',
        profile: PROFILES.CARGO_VESSEL,
        ...Geo.displace(ownLat, ownLon, 0, 5.0), // 5 NM dead ahead
        course: 180,                             // Reciprocal course
        speed: 12.0,
        hasAIS: true,
        hasRadarEcho: true
      }
    ]
  },

  crossing_giveway: {
    id: 'crossing_giveway',
    title: 'Rule 15: Crossing (Give-Way Duty)',
    rule: 'Rule 15 (Crossing situation - Give-Way)',
    description: 'Container ship crossing from starboard on imminent collision course. Take early action.',
    ownShip: {
      id: 'own',
      name: 'S/Y ODYSSEUS',
      callsign: 'HGAD',
      mmsi: '243000010',
      profile: PROFILES.SAILING_YACHT,
      lat: 43.5,
      lon: 16.0,
      course: 0,
      speed: 7.0
    },
    targets: (ownLat, ownLon) => [
      {
        id: 'tgt-pacific',
        name: 'C/V PACIFIC TRADER',
        callsign: 'ELX2',
        mmsi: '636015000',
        profile: PROFILES.CARGO_VESSEL,
        ...Geo.displace(ownLat, ownLon, 48.0, 4.2), // Bearing 048° Starboard, 4.2 NM
        course: 270,                              // Heading West across our bow
        speed: 14.0,
        hasAIS: true,
        hasRadarEcho: true
      }
    ]
  },

  overtaking: {
    id: 'overtaking',
    title: 'Rule 13: Overtaking Fast Craft',
    rule: 'Rule 13 (Overtaking)',
    description: 'High-speed craft overtaking from abaft the port beam at 26 knots.',
    ownShip: {
      id: 'own',
      name: 'S/Y ODYSSEUS',
      callsign: 'HGAD',
      mmsi: '243000010',
      profile: PROFILES.SAILING_YACHT,
      lat: 43.5,
      lon: 16.0,
      course: 90,
      speed: 6.0
    },
    targets: (ownLat, ownLon) => [
      {
        id: 'tgt-aero',
        name: 'HSC AERO CLIPPER',
        callsign: '9HA4',
        mmsi: '229871000',
        profile: PROFILES.HIGH_SPEED_CRAFT,
        ...Geo.displace(ownLat, ownLon, 245.0, 4.8), // Abaft the beam (>22.5° abaft beam)
        course: 88,
        speed: 26.0,
        hasAIS: true,
        hasRadarEcho: true
      }
    ]
  }
};


// --- File: engine\scenario.js ---
/**
 * Scenario Engine — Decoupled Simulation Core
 * Manages own vessel and target vessels, steps physics forward by dt,
 * handles scenario switching, time scaling, and publishes state snapshots.
 */







// Simulated wall-clock at scenario start (19 Feb 2022, 12:32:03 UTC)
const SIM_EPOCH_MS = Date.UTC(2022, 1, 19, 12, 32, 3);

class ScenarioEngine {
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


// --- File: audio\alarm.js ---
/**
 * Web Audio Collision Proximity Alarm Synthesizer
 * Generates an authentic maritime alert beeping sequence when CPA drops below safe margin.
 */

class CollisionAlarm {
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


// --- File: ui\compass.js ---
/**
 * CompassRenderer — Dedicated Marine Horizontal Compass Tape
 * Displays live vessel heading, cardinal points (N, E, S, W), lubber line,
 * and commanded helm steer-to bug.
 */

class CompassRenderer {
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


// --- File: ui\helm_track.js ---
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

class HelmTrackSelector {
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


// --- File: ui\engine_levers.js ---
/**
 * EngineLeversRenderer — Dual-Lever Marine Engine Console (Gear + RPM)
 * Simulates authentic marine dual-lever controls:
 *  - Left Lever (Black-ish knob): Gear Selector (Forward / Neutral / Reverse detents)
 *  - Right Lever (Red-ish knob): Throttle / Governor (Idle to Max RPM, no zero)
 * Features direct tactile dragging, detent snapping, scale markings, and live readouts.
 */

class EngineLeversRenderer {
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


// --- File: ui\ppi.js ---
/**
 * Chartplotter & Navigation Canvas Renderer
 * Renders the modern nautical chart navigation area, lat/lon graticule,
 * own ship yacht hull, ahead line, motion trails, AIS target vessels,
 * concentric range rings, EBL, VRM, and Day/Night color palettes.
 */

class ChartplotterRenderer {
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
const PPIRenderer = ChartplotterRenderer;


// --- File: ui\controls.js ---
/**
 * UI Controls Coordinator
 * Manages buttons, sliders, corner HUD badges, layer toggles, and compass tape,
 * updating the active simulator state and commanding the engine.
 */





class UIControls {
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


// --- File: ui\arpa.js ---
/**
 * ARPA & Target Telemetry Panel Manager
 * Updates the ARPA data box for the selected target (the alarm banner is driven by app.js).
 */

class ARPAPanel {
  constructor() {
    this.elemId = document.getElementById('arpa-id');
    this.elemBrg = document.getElementById('arpa-brg');
    this.elemRng = document.getElementById('arpa-rng');
    this.elemCpa = document.getElementById('arpa-cpa');
    this.elemTcpa = document.getElementById('arpa-tcpa');
    this.elemCog = document.getElementById('arpa-cog');
    this.elemSog = document.getElementById('arpa-sog');
    this.elemAspect = document.getElementById('arpa-aspect');
  }

  updateTarget(target) {
    if (!target) return;

    if (this.elemId) this.elemId.textContent = `${target.id.toUpperCase()} (${target.name || 'VESSEL'})`;
    if (this.elemBrg) this.elemBrg.textContent = `${target.bearing.toFixed(1)}°`;
    if (this.elemRng) this.elemRng.textContent = `${target.range.toFixed(2)} NM`;
    if (this.elemCpa) this.elemCpa.textContent = `${target.cpa.toFixed(2)} NM`;
    if (this.elemTcpa) this.elemTcpa.textContent = `${target.tcpa >= 0 ? '+' : ''}${target.tcpa.toFixed(1)} min`;
    if (this.elemCog) this.elemCog.textContent = `${String(Math.round(target.course)).padStart(3, '0')}°`;
    if (this.elemSog) this.elemSog.textContent = `${target.speed.toFixed(1)} kn`;
    if (this.elemAspect && target.aspectStr) this.elemAspect.textContent = target.aspectStr;
  }
}


// --- File: app.js ---
/**
 * Application Entry Point & Loop Coordinator
 * Wires the decoupled ScenarioEngine, CollisionAlarm, Chartplotter canvas renderer,
 * and UI Controls together.
 */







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


})();
