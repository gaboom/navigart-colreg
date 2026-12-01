/**
 * CPA Module — Analytical Closed-Form CPA and TCPA Calculation
 * Computes relative motion geometry, relative course/speed,
 * closest point of approach (CPA), and time to CPA (TCPA).
 */

export class CPACalculator {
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
