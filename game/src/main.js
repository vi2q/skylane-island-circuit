// Skylane: Island Circuit — boot, the frame loop, and the staged screenshot
// scenes (?shot=cover|cockpit|landing|golden|title) that pose the real game
// mid-sortie so its screenshots are honest renders of play.
import { PHASE, newSortie, stepFlight } from './flight.js';
import { drawWorld } from './scene.js';
import { drawHud } from './hud.js';
import { Controls } from './input.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const audio = new FlightAudio();
let state = newSortie();
let width = 1280, height = 720;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function startSortie() {
  const camera = state.camera;
  state = newSortie();
  state.camera = camera;
  state.phase = PHASE.FLYING;
  status.textContent = 'Sortie started. Throttle up with W, rotate at 60 knots.';
}

const controls = new Controls(canvas, (action) => {
  audio.start();
  if (action === 'start' || action === 'pointer') {
    if (state.phase === PHASE.TITLE) startSortie();
    else if (state.phase === PHASE.DONE || state.phase === PHASE.CRASHED) startSortie();
  } else if (action === 'restart') {
    startSortie();
  } else if (action === 'pause') {
    if (state.phase === PHASE.FLYING) state.paused = !state.paused;
  } else if (action === 'mute') {
    status.textContent = audio.toggleMute() ? 'Sound off.' : 'Sound on.';
  } else if (action.startsWith('camera')) {
    const order = ['chase', 'cockpit', 'tower'];
    state.camera = action === 'camera'
      ? order[(order.indexOf(state.camera) + 1) % order.length]
      : action.slice('camera-'.length);
    status.textContent = `${state.camera} camera.`;
  }
});

// Posed mid-sortie states for screenshots: the same renderer, HUD and flight
// state a player would have at that moment, frozen for the camera.
function stageShot(name) {
  state = newSortie();
  state.phase = PHASE.FLYING;
  state.tookOff = true;
  state.airborne = true;
  state.throttle = 0.82;
  if (name === 'cockpit') {
    // Short final from the cockpit: runway ahead, snow peaks beyond, dials lit.
    Object.assign(state, {
      camera: 'cockpit', ring: 8, ringsDone: 8, score: 14980, time: 492, fuel: 33,
      heading: 0.02, pitch: -0.05, roll: 0.05, speed: 34, verticalSpeed: -2.2,
    });
    state.throttle = 0.36;
    state.pos = { x: -786, y: 80, z: 1345 };
    state.message = 'FINAL GATE CLEAR  +1620 — LAND AT SKYLANE FIELD';
    state.messageUntil = 9999;
  } else if (name === 'landing') {
    // Short final over the threshold, gear down, town and hills beyond.
    Object.assign(state, {
      camera: 'chase', ring: 8, ringsDone: 8, score: 14980, time: 486, fuel: 34,
      heading: 0.03, pitch: 0.055, roll: -0.06, speed: 33, verticalSpeed: -2.1,
    });
    state.throttle = 0.34;
    state.pos = { x: -790, y: 58, z: 1310 };
    state.message = 'FINAL GATE CLEAR  +1620 — LAND AT SKYLANE FIELD';
    state.messageUntil = 9999;
  } else if (name === 'golden') {
    // Golden hour over the harbour, lighthouse beam sweeping, gate ahead.
    Object.assign(state, {
      camera: 'chase', ring: 5, ringsDone: 5, score: 9610, time: 318, fuel: 55,
      heading: 3.42, pitch: 0.02, roll: -0.38, speed: 61, verticalSpeed: 1.6, sun: 0.5,
    });
    state.pos = { x: 1210, y: 185, z: 430 };
    state.message = 'HARBOUR GATE CLEAR  +1510';
    state.messageUntil = 9999;
  } else if (name === 'title') {
    state = newSortie();
    state.camera = 'chase';
    state.pos = { x: -780, y: 15.6, z: 1055 };
    state.heading = 0;
    state.time = 12;
  } else {
    // Cover: banking over the east coast toward the harbour gate, town and
    // sea to starboard, snow peaks ahead, every instrument alive.
    Object.assign(state, {
      camera: 'chase', ring: 4, ringsDone: 4, score: 7240, time: 226, fuel: 68,
      heading: 3.0, pitch: 0.015, roll: -0.3, speed: 62, verticalSpeed: 2.2,
    });
    state.pos = { x: 1243, y: 192, z: -545 };
    state.message = 'RIVER GATE CLEAR  +1480';
    state.messageUntil = 9999;
  }
  state.propAngle = 0.7;
  state.wind = 2.4;
  return state;
}

const shot = new URLSearchParams(location.search).get('shot');
const frozen = shot !== null;
if (frozen) stageShot(shot);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!frozen) {
    if (state.phase === PHASE.TITLE) {
      // The title scene idles on the strip, prop ticking over.
      state.time += dt;
      state.propAngle += dt * 9;
    } else {
      const events = [];
      stepFlight(state, controls.sample(width, height), dt, events);
      for (const event of events) {
        audio.event(event);
        if (state.message) status.textContent = state.message;
      }
      audio.update(state);
    }
  }
  drawWorld(ctx, width, height, state);
  drawHud(ctx, width, height, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
