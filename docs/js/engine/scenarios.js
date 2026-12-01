/**
 * Scenario Presets Library
 * Defines 4 pedagogically sound COLREG training scenarios.
 */

import { Geo } from './geo.js';
import { PROFILES } from './kinematics.js';

export const SCENARIOS = {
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
