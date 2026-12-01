/**
 * Geo Module — Flat-Earth Nautical Coordinate Mathematics
 * 1 Nautical Mile (NM) = 1 minute of latitude (1/60th degree).
 * Longitude is scaled by cos(latitude).
 */

export class Geo {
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
