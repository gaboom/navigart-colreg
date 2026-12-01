/**
 * Sensors Module — Radar Detection and AIS Telemetry Models
 * Models radar horizon, radar cross-section (RCS) echo return,
 * and AIS transmission update frequencies based on IMO/ITU standards.
 */

export class SensorModel {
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
