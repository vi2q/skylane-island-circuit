// The flight model and the sortie: take off from Skylane field, thread the
// eight island gates in order, then bring the aeroplane home and stop on the
// runway. Arcade-honest physics: throttle, drag, gravity on the nose, stall,
// banked turns, fuel and damage all trade against each other.
import { RINGS, RING_RADIUS, RUNWAY_HEIGHT, WORLD, onRunway, terrainHeight } from './world.js';

export const PHASE = { TITLE: 'title', FLYING: 'flying', DONE: 'done', CRASHED: 'crashed' };

export function newSortie() {
  return {
    phase: PHASE.TITLE,
    paused: false,
    time: 0, // seconds since the sortie started
    pos: { x: WORLD.runway.x, y: RUNWAY_HEIGHT + 1.6, z: WORLD.runway.z + 235 },
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, verticalSpeed: 0,
    airborne: false, tookOff: false, landed: false,
    ring: 0, ringsDone: 0,
    score: 0, fuel: 100, damage: 0,
    wind: 0, message: '', messageUntil: 0,
    lastEvent: '', touchdownQuality: '',
    camera: 'chase', // chase | cockpit | tower
    sun: 0.82, // 1 = midday, lower = golden hour
    propAngle: 0,
  };
}

export function forwardVector(s) {
  const cp = Math.cos(s.pitch);
  return { x: Math.sin(s.heading) * cp, y: Math.sin(s.pitch), z: -Math.cos(s.heading) * cp };
}
export function headingDegrees(s) {
  return ((s.heading * 180 / Math.PI) % 360 + 360) % 360;
}
export function altitudeAboveGround(s) {
  return s.pos.y - Math.max(terrainHeight(s.pos.x, s.pos.z), 0);
}

function say(s, text, seconds = 3.2) {
  s.message = text;
  s.messageUntil = s.time + seconds;
  s.lastEvent = text;
}

// input: { pitch: -1..1 (1 = nose up), roll: -1..1 (1 = bank right),
//          throttleDelta, brake, steer }
export function stepFlight(s, input, dt, events) {
  if (s.phase !== PHASE.FLYING || s.paused) return;
  s.time += dt;
  s.propAngle += dt * (6 + s.throttle * 55 + s.speed * 0.12);
  s.wind = Math.sin(s.time * 0.23) * 3.2 + Math.sin(s.time * 0.071) * 2.0;

  s.throttle = clamp(s.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (s.fuel <= 0) s.throttle = 0;
  s.fuel = Math.max(0, s.fuel - dt * (0.07 + s.throttle * 0.21));

  const authority = clamp(s.speed / 34, 0.25, 1.15);
  if (s.airborne) {
    s.roll += (input.roll * 1.05 - s.roll) * Math.min(1, dt * 3.4);
    s.pitch += input.pitch * dt * 0.46 * authority;
    // A trimmed aeroplane gently seeks level flight; a stalled one drops its nose.
    s.pitch += (0 - s.pitch) * dt * 0.22;
    if (s.speed < 24) s.pitch -= dt * 0.55 * (24 - s.speed) / 24;
    s.pitch = clamp(s.pitch, -0.66, 0.5);
    if (s.speed > 8) s.heading += (9.81 * Math.tan(clamp(s.roll, -1.1, 1.1)) / Math.max(s.speed, 18)) * dt;
  } else {
    s.roll *= Math.max(0, 1 - dt * 6);
    s.pitch = clamp(s.pitch + input.pitch * dt * 0.5, 0, 0.3);
    if (s.speed > 4) s.heading += input.steer * dt * clamp(s.speed / 22, 0, 1) * 0.5;
    if (s.speed < 26) s.pitch = Math.min(s.pitch, 0.04);
  }

  // Longitudinal: engine thrust against drag, gravity along the flight path,
  // wheel brakes and rolling friction on the ground.
  const thrust = s.throttle * 15.5;
  const drag = 0.0042 * s.speed * s.speed + (input.brake && !s.airborne ? 9 : 0);
  const gravity = s.airborne ? 9.81 * Math.sin(s.pitch) * 0.72 : 0;
  s.speed = Math.max(0, s.speed + (thrust - drag - gravity) * dt);
  if (!s.airborne && s.throttle < 0.05) s.speed = Math.max(0, s.speed - dt * 2.2);

  const f = forwardVector(s);
  const liftSink = s.airborne && s.speed < 26 ? (26 - s.speed) * 0.34 : 0;
  const prevY = s.pos.y;
  s.pos.x += (f.x * s.speed + s.wind * 0.35) * dt;
  s.pos.z += f.z * s.speed * dt;
  s.pos.y += (f.y * s.speed - liftSink) * dt;
  s.verticalSpeed = dt > 0 ? (s.pos.y - prevY) / dt : 0;
  s.pos.y = Math.min(s.pos.y, 1250);

  checkGround(s, dt, events);
  if (s.phase === PHASE.FLYING) checkRing(s, events);
  if (s.fuel <= 0 && s.airborne && s.lastEvent !== 'fuel') {
    s.lastEvent = 'fuel';
    say(s, 'FUEL EMPTY — GLIDE FOR THE FIELD', 5);
    events.push('warning');
  }
}

function checkGround(s, dt, events) {
  const ground = Math.max(terrainHeight(s.pos.x, s.pos.z), 0);
  const floorY = ground + 1.6;
  if (!s.airborne) {
    s.pos.y = floorY;
    if (s.speed > 31 && s.pitch > 0.055) {
      s.airborne = true;
      if (!s.tookOff) {
        s.tookOff = true;
        s.score += 500;
        say(s, 'AIRBORNE  +500 — FOLLOW THE GOLDEN GATES');
        events.push('takeoff');
      } else {
        say(s, 'AIRBORNE AGAIN');
      }
    } else if (!onRunway(s.pos.x, s.pos.z, 26) && ground < 3 && s.speed > 6) {
      crash(s, events, 'You rolled into the sea.');
    }
    return;
  }
  if (s.pos.y > floorY) return;

  // Touchdown: judge it the way a landing reads — sink rate, bank, surface.
  const sink = -s.verticalSpeed;
  const onStrip = onRunway(s.pos.x, s.pos.z, 4);
  const gentle = sink < 3.4 && Math.abs(s.roll) < 0.34 && s.pitch > -0.12;
  if (ground <= 0.5) return crash(s, events, 'Ditched in the sea. The boats will fish you out.');
  if (!gentle || sink > 7.5) {
    s.damage += sink > 7.5 ? 100 : 46;
    if (s.damage >= 100) return crash(s, events, 'The airframe gave up on that arrival.');
    s.pos.y = floorY + 2;
    s.pitch = Math.abs(s.pitch) * 0.4;
    s.speed *= 0.72;
    say(s, `HARD ARRIVAL — DAMAGE ${Math.round(s.damage)}%`, 4);
    events.push('thud');
    return;
  }
  s.airborne = false;
  s.pos.y = floorY;
  s.pitch = 0;
  s.roll = 0;
  if (!onStrip) {
    s.damage += 18;
    say(s, 'ROUGH FIELD LANDING — TAXI OR TAKE OFF AGAIN', 4);
    events.push('thud');
    return;
  }
  s.touchdownQuality = sink < 1.4 ? 'greased' : sink < 2.4 ? 'smooth' : 'firm';
  events.push('touchdown');
  if (s.ringsDone >= RINGS.length && !s.landed) {
    s.landed = true;
    const bonus = s.touchdownQuality === 'greased' ? 900 : s.touchdownQuality === 'smooth' ? 600 : 350;
    s.score += 1200 + bonus;
    say(s, `HOME — ${s.touchdownQuality.toUpperCase()} LANDING  +${1200 + bonus}`, 6);
  } else {
    say(s, `${s.touchdownQuality.toUpperCase()} TOUCHDOWN — ${RINGS.length - s.ringsDone} GATES STILL WAITING`, 4);
  }
}

function checkRing(s, events) {
  if (s.ring >= RINGS.length) {
    if (s.landed && s.speed < 1.5 && !s.airborne) finish(s, events);
    return;
  }
  const ring = RINGS[s.ring];
  const dx = s.pos.x - ring.x, dy = s.pos.y - ring.y, dz = s.pos.z - ring.z;
  const along = dx * Math.sin(ring.heading) - dz * Math.cos(ring.heading);
  const lateral = dx * Math.cos(ring.heading) + dz * Math.sin(ring.heading);
  const offset = Math.hypot(lateral, dy);
  if (Math.abs(along) < Math.max(9, s.speed * 0.06) && offset < RING_RADIUS) {
    const centreBonus = Math.round(500 * (1 - offset / RING_RADIUS));
    s.score += 1000 + centreBonus;
    s.ringsDone += 1;
    s.ring += 1;
    events.push('ring');
    if (s.ring >= RINGS.length) say(s, `LAST GATE CLEAR  +${1000 + centreBonus} — LAND AT SKYLANE FIELD`, 5);
    else say(s, `${ring.name.toUpperCase()} CLEAR  +${1000 + centreBonus}`, 3.4);
  }
}

function finish(s, events) {
  const timeBonus = Math.max(0, Math.round(2400 - s.time * 4));
  const fuelBonus = Math.round(s.fuel * 8);
  s.score += timeBonus + fuelBonus;
  s.phase = PHASE.DONE;
  s.message = `SORTIE COMPLETE — TIME BONUS ${timeBonus}, FUEL BONUS ${fuelBonus}`;
  events.push('complete');
}

function crash(s, events, why) {
  s.phase = PHASE.CRASHED;
  s.message = why;
  s.speed = 0;
  events.push('crash');
}

export function missionText(s) {
  if (s.phase === PHASE.TITLE) return 'SKYLANE ISLAND CIRCUIT';
  if (!s.tookOff) return 'MISSION 1 · TAKE OFF AT 60 KT';
  if (s.ring < RINGS.length) return `MISSION 2 · ${RINGS[s.ring].name.toUpperCase()} ${s.ring + 1}/${RINGS.length}`;
  if (!s.landed) return 'MISSION 3 · LAND AND STOP';
  return 'MISSION COMPLETE — SHUT DOWN ON THE STRIP';
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function knots(speed) { return speed * 1.944; }
export function feet(metres) { return metres * 3.281; }
