// The lit instrument panel and every overlay: compass tape, airspeed and
// altitude boxes, a six-dial gauge cluster with glowing needles, throttle and
// fuel bars, the island minimap, mission banner, warnings and the title,
// complete and crashed screens.
import { PHASE, altitudeAboveGround, feet, headingDegrees, knots, missionText } from './flight.js';
import { RINGS, WORLD, terrainHeight } from './world.js';

const INK = '#eaf6ff';
const AMBER = '#ffc448';
const PANEL = 'rgba(10,22,38,0.72)';
const PANEL_EDGE = 'rgba(140,210,255,0.55)';

export function drawHud(ctx, w, h, s) {
  if (s.phase !== PHASE.TITLE) drawCompassTape(ctx, w, s);
  drawMissionBanner(ctx, w, s);
  drawScoreBox(ctx, w, s);
  drawFlightBoxes(ctx, w, h, s);
  drawGaugeCluster(ctx, w, h, s);
  drawMinimap(ctx, w, h, s);
  drawGatePointer(ctx, w, h, s);
  drawWarnings(ctx, w, h, s);
  if (s.message && s.time < s.messageUntil && s.phase === PHASE.FLYING) {
    banner(ctx, w, h * 0.25, s.message, AMBER, Math.min(26, w * 0.022));
  }
  if (s.paused && s.phase === PHASE.FLYING) banner(ctx, w, h * 0.42, 'PAUSED — P TO RESUME', INK, 34);
  if (s.phase === PHASE.TITLE) drawTitle(ctx, w, h, s);
  if (s.phase === PHASE.DONE) drawEndScreen(ctx, w, h, s, true);
  if (s.phase === PHASE.CRASHED) drawEndScreen(ctx, w, h, s, false);
}

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}
function banner(ctx, w, y, str, colour, size) {
  ctx.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
  const tw = ctx.measureText(str).width;
  panel(ctx, w / 2 - tw / 2 - 22, y - size * 0.85, tw + 44, size * 1.7, 14);
  text(ctx, str, w / 2, y + 1, size, colour, 'center', 800);
}

function drawCompassTape(ctx, w, s) {
  const cw = Math.min(400, w * 0.36), x = w / 2 - cw / 2, y = 14;
  panel(ctx, x, y, cw, 44, 10);
  const hdg = headingDegrees(s);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, cw - 8, 36, 8);
  ctx.clip();
  for (let d = -75; d <= 75; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const px = w / 2 + (deg - hdg + (deg - hdg > 180 ? -360 : deg - hdg < -180 ? 360 : 0)) * (cw / 150);
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(200,230,255,0.7)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(px, y + 8);
    ctx.lineTo(px, y + (major ? 22 : 16));
    ctx.stroke();
    if (px > x + cw - 72) continue;
    if (major) text(ctx, names[deg], px, y + 33, 15, AMBER, 'center', 800);
    else if (deg % 30 === 0) text(ctx, String(deg / 10).padStart(2, '0'), px, y + 33, 12, INK, 'center', 600);
  }
  ctx.restore();
  ctx.fillStyle = '#ff5a4a';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 2); ctx.lineTo(w / 2 + 8, y + 2); ctx.lineTo(w / 2, y + 14);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, w / 2 + cw / 2 - 34, y + 22, 17, INK, 'center', 800);
}

function drawMissionBanner(ctx, w, s) {
  if (s.phase !== PHASE.FLYING) return;
  const label = missionText(s);
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  panel(ctx, 16, 14, tw + 34, 42, 10);
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(36, 35, 7, 0, Math.PI * 2); ctx.fill();
  text(ctx, label, 52, 36, 15, INK);
}

function drawScoreBox(ctx, w, s) {
  if (s.phase === PHASE.TITLE) return;
  const bw = 196, x = w - bw - 16, y = 14;
  panel(ctx, x, y, bw, 66, 10);
  text(ctx, 'SCORE', x + 16, y + 20, 13, '#9fd0f2', 'left', 700);
  text(ctx, String(s.score).padStart(6, '0'), x + bw - 16, y + 22, 26, AMBER, 'right', 800);
  const mins = Math.floor(s.time / 60), secs = Math.floor(s.time % 60);
  text(ctx, `TIME ${mins}:${String(secs).padStart(2, '0')}`, x + 16, y + 48, 14, INK);
  text(ctx, `GATES ${s.ringsDone}/${RINGS.length}`, x + bw - 16, y + 48, 14, INK, 'right');
}

function drawFlightBoxes(ctx, w, h, s) {
  if (s.phase === PHASE.TITLE) return;
  if (s.camera === 'cockpit') { drawVsWind(ctx, w, s); return; }
  const bw = 148, bh = 50, x = w - bw - 16;
  let y = 92;
  const rows = [
    ['ALTITUDE', `${Math.round(feet(Math.max(s.pos.y, 0))).toLocaleString('en-US')} FT`],
    ['AIRSPEED', `${Math.round(knots(s.speed))} KT`],
    ['HEADING', `${String(Math.round(headingDegrees(s))).padStart(3, '0')}°`],
  ];
  for (const [label, value] of rows) {
    panel(ctx, x, y, bw, bh, 10);
    text(ctx, label, x + 14, y + 15, 11, '#9fd0f2');
    text(ctx, value, x + bw - 14, y + 35, 21, INK, 'right', 800);
    y += bh + 8;
  }
  drawVsWind(ctx, w, s);
}

function dial(ctx, cx, cy, r, label, value, min, max, unit, dangerFrom = null) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,18,32,0.92)'; ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2; ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + (a1 - a0) * i / 10;
    const danger = dangerFrom !== null && min + (max - min) * i / 10 >= dangerFrom;
    ctx.strokeStyle = danger ? '#ff6a55' : 'rgba(190,225,255,0.85)';
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const na = a0 + (a1 - a0) * t;
  ctx.save();
  ctx.shadowColor = AMBER; ctx.shadowBlur = 9;
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  ctx.lineTo(cx + Math.cos(na) * r * 0.8, cy + Math.sin(na) * r * 0.8);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#dfeefc'; ctx.fill();
  text(ctx, label, cx, cy + r * 0.52, Math.max(10, r * 0.24), '#9fd0f2', 'center', 700);
  text(ctx, unit, cx, cy - r * 0.42, Math.max(11, r * 0.3), INK, 'center', 800);
}

function drawVsWind(ctx, w, s) {
  // Vertical speed and wind ride under the compass tape.
  const label = `VS ${s.verticalSpeed >= 0 ? '+' : ''}${Math.round(feet(s.verticalSpeed) * 60)} FPM   ·   WIND ${s.wind >= 0 ? '→' : '←'} ${Math.abs(Math.round(knots(Math.abs(s.wind))))} KT`;
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  panel(ctx, w / 2 - tw / 2 - 14, 64, tw + 28, 28, 9);
  text(ctx, label, w / 2, 79, 13, '#cfe8ff', 'center', 700);
}

function drawGaugeCluster(ctx, w, h, s) {
  if (s.phase === PHASE.TITLE) return;
  const cockpit = s.camera === 'cockpit';
  const r = cockpit ? Math.min(60, h * 0.125) : Math.min(46, h * 0.096);
  const baseY = h - r - 18;
  const startX = cockpit ? w / 2 - r * 3.3 : 16 + r;
  if (cockpit) {
    // The full dashboard the pilot flies by.
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.8);
    ctx.quadraticCurveTo(w / 2, h * 0.68, w, h * 0.8);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16,22,30,0.96)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,72,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    panel(ctx, 10, baseY - r - 12, r * 6.55 + 226, r * 2 + 24, 16);
  }
  const xs = [0, 1, 2].map((i) => startX + i * r * 2.18);
  dial(ctx, xs[0], baseY, r, 'AIRSPEED', knots(s.speed), 0, 180, `${Math.round(knots(s.speed))} KT`, 150);
  drawArtificialHorizon(ctx, xs[1], baseY, r, s);
  dial(ctx, xs[2], baseY, r, 'ALTITUDE', feet(Math.max(s.pos.y, 0)), 0, 4000, `${Math.round(feet(Math.max(s.pos.y, 0)))} FT`);
  // Throttle, fuel and damage bars beside the dials.
  const bx = startX + r * 6.55, bw = cockpit ? 190 : 128;
  const bars = [
    ['THROTTLE', s.throttle, AMBER],
    ['FUEL', s.fuel / 100, s.fuel < 22 ? '#ff6a55' : '#6fe08a'],
    ['DAMAGE', s.damage / 100, s.damage > 55 ? '#ff6a55' : '#ffb04a'],
  ];
  bars.forEach(([label, value, colour], i) => {
    const by = baseY - r + 8 + i * (r * 0.72);
    text(ctx, label, bx, by + 7, 12, '#9fd0f2');
    ctx.beginPath(); ctx.roundRect(bx, by + 16, bw, 13, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(bx, by + 16, value <= 0 ? 0.1 : Math.max(8, bw * Math.min(1, value)), 13, 6);
    ctx.fillStyle = colour; ctx.fill();
    text(ctx, `${Math.round(value * 100)}%`, bx + bw + 10, by + 23, 14, INK, 'left', 800);
  });
}

function drawArtificialHorizon(ctx, cx, cy, r, s) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-s.roll);
  const pitchPx = s.pitch * r * 1.5;
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const off of [-0.45, 0.45]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, pitchPx + off * r);
    ctx.lineTo(r * 0.32, pitchPx + off * r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2; ctx.stroke();
  // Fixed aeroplane symbol.
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.16, cy); ctx.lineTo(cx, cy + r * 0.14);
  ctx.lineTo(cx + r * 0.16, cy); ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  text(ctx, 'ATTITUDE', cx, cy + r * 0.62, Math.max(10, r * 0.22), '#dff2ff', 'center', 700);
}

function drawMinimap(ctx, w, h, s) {
  if (s.phase === PHASE.TITLE || s.camera === 'cockpit') return;
  const size = Math.min(164, h * 0.34);
  const x = w - size - 16, y = h - size - 16;
  panel(ctx, x, y, size, size, 14);
  const toMap = (wx, wz) => [x + size / 2 + wx / 2500 * size / 2, y + size / 2 + wz / 2500 * size / 2];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 5, y + 5, size - 10, size - 10, 10); ctx.clip();
  ctx.fillStyle = '#1d6fb4';
  ctx.fillRect(x, y, size, size);
  // Island silhouette sampled from the same height field.
  const cell = size / 34;
  for (let i = 0; i < 34; i++) {
    for (let j = 0; j < 34; j++) {
      const wx = (i / 33 * 2 - 1) * 2500, wz = (j / 33 * 2 - 1) * 2500;
      const height = terrainHeight(wx, wz);
      if (height <= 1) continue;
      ctx.fillStyle = height > 385 ? '#eef3f6' : height > 240 ? '#9aa48c' : height > 110 ? '#6f9a5e' : '#58a85e';
      ctx.fillRect(x + i * cell, y + j * cell, cell + 1, cell + 1);
    }
  }
  // Runway, gates and the aeroplane.
  const [rx, ry] = toMap(WORLD.runway.x, WORLD.runway.z);
  ctx.fillStyle = '#2c2f36';
  ctx.fillRect(rx - 3, ry - 16, 6, 32);
  RINGS.forEach((ring, i) => {
    if (i < s.ring) return;
    const [gx, gy] = toMap(ring.x, ring.z);
    ctx.beginPath(); ctx.arc(gx, gy, i === s.ring ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = i === s.ring ? AMBER : 'rgba(190,225,255,0.85)';
    ctx.fill();
    if (i === s.ring) { ctx.strokeStyle = '#fff3cf'; ctx.lineWidth = 2; ctx.stroke(); }
  });
  const [px, py] = toMap(s.pos.x, s.pos.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#c4342c'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y + 15, 14, '#ffffff', 'center', 800);
}

function drawGatePointer(ctx, w, h, s) {
  if (s.phase !== PHASE.FLYING || !s.tookOff) return;
  const target = s.ring < RINGS.length ? RINGS[s.ring] : { x: WORLD.runway.x, y: 60, z: WORLD.runway.z };
  const dx = target.x - s.pos.x, dz = target.z - s.pos.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  let rel = bearing - s.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const cx = w / 2, cy = h * 0.46;
  // Centre reticle.
  ctx.strokeStyle = 'rgba(234,246,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 20, cy);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 30, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 20);
  ctx.stroke();
  // Arrow on the reticle ring pointing toward the gate, with its range.
  const ax = cx + Math.sin(rel) * 46, ay = cy - Math.cos(rel) * 46;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -13); ctx.lineTo(8, 8); ctx.lineTo(0, 3); ctx.lineTo(-8, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  const label = s.ring < RINGS.length ? `${RINGS[s.ring].name} · ${(dist / 1000).toFixed(1)} km` : `RUNWAY · ${(dist / 1000).toFixed(1)} km`;
  text(ctx, label, cx, cy + 74, 16, '#fff3cf', 'center', 800);
}

function drawWarnings(ctx, w, h, s) {
  if (s.phase !== PHASE.FLYING) return;
  const warnings = [];
  if (s.airborne && s.speed < 25) warnings.push('STALL');
  if (s.airborne && altitudeAboveGround(s) < 26 && s.verticalSpeed < -4) warnings.push('PULL UP');
  if (s.fuel < 18 && s.fuel > 0) warnings.push('LOW FUEL');
  if (s.damage > 55) warnings.push('AIRFRAME DAMAGE');
  warnings.forEach((warning, i) => {
    const blink = Math.sin(s.time * 7) > -0.25;
    if (!blink) return;
    const y = h * 0.34 + i * 40;
    ctx.font = '800 21px "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(warning).width;
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2 - 18, y - 19, tw + 36, 38, 9);
    ctx.fillStyle = 'rgba(150,24,18,0.85)'; ctx.fill();
    ctx.strokeStyle = '#ffb0a0'; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, warning, w / 2, y + 1, 21, '#ffffff', 'center', 800);
  });
}

function drawTitle(ctx, w, h, s) {
  const pw = Math.min(560, w * 0.52), ph = Math.min(430, h * 0.92);
  const x = w * 0.045, y = h / 2 - ph / 2;
  panel(ctx, x, y, pw, ph, 20);
  text(ctx, 'SKYLANE', x + 34, y + 52, Math.min(62, pw * 0.12), '#ffffff', 'left', 900);
  text(ctx, 'ISLAND CIRCUIT', x + 36, y + 98, 24, AMBER, 'left', 800);
  const lines = [
    'Take off from the south field, thread the eight',
    'golden gates around the island — cliffs, summit,',
    'river, harbour and lighthouse — then land home',
    'before the fuel runs dry.',
  ];
  lines.forEach((line, i) => text(ctx, line, x + 36, y + 140 + i * 25, 17, '#d8ecfa', 'left', 500));
  const controls = [
    ['W / S or wheel', 'throttle'],
    ['← → or A / D, mouse', 'bank and turn'],
    ['↑ ↓', 'climb and descend'],
    ['SPACE', 'wheel brakes'],
    ['C', 'chase / cockpit / tower camera'],
    ['P pause · M sound · R restart', ''],
  ];
  controls.forEach(([key, what], i) => {
    text(ctx, key, x + 36, y + 250 + i * 22, 15, AMBER, 'left', 800);
    text(ctx, what, x + 252, y + 250 + i * 22, 15, '#d8ecfa', 'left', 500);
  });
  const pulse = 0.75 + Math.sin(performance.now() / 380) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS ENTER OR CLICK TO FLY', x + pw / 2, y + ph - 30, 21, '#8fe3a0', 'center', 900);
  ctx.restore();
}

function drawEndScreen(ctx, w, h, s, won) {
  const pw = Math.min(540, w * 0.6), ph = 330;
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
  panel(ctx, x, y, pw, ph, 20);
  text(ctx, won ? 'SORTIE COMPLETE' : 'AEROPLANE DOWN', w / 2, y + 52, 40, won ? '#8fe3a0' : '#ff8a76', 'center', 900);
  text(ctx, s.message, w / 2, y + 98, 16, '#d8ecfa', 'center', 500);
  const mins = Math.floor(s.time / 60), secs = Math.floor(s.time % 60);
  const rows = [
    ['FINAL SCORE', String(s.score)],
    ['GATES CLEARED', `${s.ringsDone} / ${RINGS.length}`],
    ['FLIGHT TIME', `${mins}:${String(secs).padStart(2, '0')}`],
    ['FUEL REMAINING', `${Math.round(s.fuel)}%`],
    ['DAMAGE', `${Math.round(s.damage)}%`],
  ];
  rows.forEach(([label, value], i) => {
    text(ctx, label, x + 52, y + 142 + i * 30, 16, '#9fd0f2');
    text(ctx, value, x + pw - 52, y + 142 + i * 30, 19, INK, 'right', 800);
  });
  text(ctx, 'PRESS R OR CLICK TO FLY AGAIN', w / 2, y + ph - 28, 19, AMBER, 'center', 900);
}
