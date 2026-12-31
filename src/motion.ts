import { MathUtils } from 'three';
import {
  BED,
  BED_ENTRY,
  STATIONS,
  type Point,
  type Posture,
  type PostureMode,
  type StationId,
} from './world';

const TROT_SPEED = 1.5;
const WADDLE_SPEED = 0.85;
const TURN_SPEED = 3.6;
const POSTURE_SECONDS = 0.9;
/** Rearing up steps the hips forward so his paws reach whatever he was nosing at. */
const REAR_UP_STEP = 0.6;
const STAND_UP_DISTANCE = 1.3;
const ARRIVE_DISTANCE = 0.12;
const RESUME_DISTANCE = 0.5;
const WAYPOINT_DISTANCE = 0.35;

export interface Motion {
  x: number;
  z: number;
  heading: number;
  station: StationId | null;
  waypoints: Point[];
  arrived: boolean;
  posture: Posture;
  /** Linear posture progress: 0 on all fours, 1 upright. */
  postureProgress: number;
  /** Eased `postureProgress`, used for posing. */
  upright: number;
  gaitPhase: number;
  /** 0 standing still, 1 full stride. */
  stride: number;
}

export function createMotion(): Motion {
  return {
    x: -0.8,
    z: 0.7,
    heading: 0.9,
    station: null,
    waypoints: [],
    arrived: true,
    posture: 'quadruped',
    postureProgress: 0,
    upright: 0,
    gaitPhase: 0,
    stride: 0,
  };
}

const distanceTo = (m: Motion, [x, z]: Point) => Math.hypot(x - m.x, z - m.z);

export function placeAt(m: Motion, station: StationId, posture: Posture) {
  const { spot, heading } = STATIONS[station];
  const upright = posture === 'biped' ? 1 : 0;
  const reach = REAR_UP_STEP * upright;
  m.x = spot[0] + Math.sin(heading) * reach;
  m.z = spot[1] + Math.cos(heading) * reach;
  m.heading = heading;
  m.station = station;
  m.waypoints = [];
  m.arrived = true;
  m.posture = posture;
  m.postureProgress = upright;
  m.upright = upright;
  m.stride = 0;
}

export function sendTo(m: Motion, station: StationId) {
  const inBed = distanceTo(m, BED.center) < BED.radius;
  const crossesBedEdge = inBed !== (station === 'bed');
  m.station = station;
  m.waypoints = crossesBedEdge ? [BED_ENTRY] : [];
  m.arrived = false;
}

export function groundHeight(x: number, z: number) {
  const distance = Math.hypot(x - BED.center[0], z - BED.center[1]);
  return BED.height * (1 - MathUtils.smoothstep(distance, BED.radius - 0.3, BED.radius + 0.1));
}

function turnToward(m: Motion, heading: number, dt: number) {
  const error = Math.atan2(Math.sin(heading - m.heading), Math.cos(heading - m.heading));
  const turn = MathUtils.clamp(error, -TURN_SPEED * dt, TURN_SPEED * dt);
  m.heading += turn;
  return { turned: Math.abs(turn), remaining: error - turn };
}

export function stepMotion(m: Motion, mode: PostureMode, dt: number) {
  let travelled = 0;
  let turned = 0;
  let nearStation = false;

  if (m.station) {
    const { spot, heading } = STATIONS[m.station];
    const reach = REAR_UP_STEP * m.upright;
    const goal: Point = [
      spot[0] + Math.sin(heading) * reach,
      spot[1] + Math.cos(heading) * reach,
    ];

    if (m.waypoints.length && distanceTo(m, m.waypoints[0]) < WAYPOINT_DISTANCE) {
      m.waypoints.shift();
    }
    const next = m.waypoints[0] ?? goal;
    const distance = distanceTo(m, next);
    if (!m.waypoints.length) {
      nearStation = distance < STAND_UP_DISTANCE;
      if (distance < ARRIVE_DISTANCE) m.arrived = true;
      else if (distance > RESUME_DISTANCE) m.arrived = false;
    }

    if (m.arrived) {
      turned = turnToward(m, heading, dt).turned;
      const ease = 1 - Math.exp(-6 * dt);
      m.x += (goal[0] - m.x) * ease;
      m.z += (goal[1] - m.z) * ease;
    } else {
      const turn = turnToward(m, Math.atan2(next[0] - m.x, next[1] - m.z), dt);
      turned = turn.turned;
      const speed = MathUtils.lerp(TROT_SPEED, WADDLE_SPEED, m.upright);
      travelled = Math.min(speed * Math.max(0, Math.cos(turn.remaining)) * dt, distance);
      m.x += Math.sin(m.heading) * travelled;
      m.z += Math.cos(m.heading) * travelled;
    }
  }

  const autoPosture = m.station && nearStation ? STATIONS[m.station].autoPosture : 'quadruped';
  m.posture = mode === 'auto' ? autoPosture : mode;

  const previousUpright = m.upright;
  m.postureProgress = MathUtils.clamp(
    m.postureProgress + (m.posture === 'biped' ? dt : -dt) / POSTURE_SECONDS,
    0,
    1,
  );
  m.upright = MathUtils.smootherstep(m.postureProgress, 0, 1);
  const step = (m.upright - previousUpright) * REAR_UP_STEP;
  m.x += Math.sin(m.heading) * step;
  m.z += Math.cos(m.heading) * step;

  const footwork = travelled + turned * 0.3 + Math.abs(step);
  m.gaitPhase += footwork * MathUtils.lerp(7.1, 8.6, m.upright);
  const targetStride = dt > 0 ? Math.min(1, footwork / dt / WADDLE_SPEED) : 0;
  m.stride = MathUtils.damp(m.stride, targetStride, 10, dt);
}
