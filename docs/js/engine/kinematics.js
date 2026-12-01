/**
 * Vessel Kinematics & Archetype Profiles
 * Simulates realistic steering rate of turn (ROT), throttle response lag,
 * speed loss during turns, and position integration.
 */

import { Geo } from './geo.js';

export const PROFILES = {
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

export class Vessel {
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
