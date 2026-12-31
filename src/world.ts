export type StationId = 'bed' | 'desk' | 'window';
export type Posture = 'quadruped' | 'biped';
export type PostureMode = 'auto' | Posture;
export type Point = readonly [x: number, z: number];

interface Station {
  /** Where Dick's root stands while on all fours. */
  spot: Point;
  /** Heading once arrived; 0 faces +Z (the camera). */
  heading: number;
  autoPosture: Posture;
}

export const BED = { center: [3, 1.1] as Point, radius: 1.2, height: 0.16 };
export const BED_HEADING = Math.atan2(-0.6, 0.8);
/** Open side of the bed, so Dick never cuts through the bolster. */
export const BED_ENTRY: Point = [1.2, 1.7];

export const STATIONS: Record<StationId, Station> = {
  bed: { spot: BED.center, heading: BED_HEADING, autoPosture: 'quadruped' },
  desk: { spot: [-2.4, -0.6], heading: -Math.PI / 2, autoPosture: 'biped' },
  window: { spot: [1, -2.5], heading: Math.PI, autoPosture: 'biped' },
};

export const STATION_IDS = Object.keys(STATIONS) as StationId[];

export function isStationId(value: string): value is StationId {
  return Object.prototype.hasOwnProperty.call(STATIONS, value);
}
