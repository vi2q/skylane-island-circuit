// The island of Skylane: one analytic height field shared by the renderer, the
// flight model and the minimap, so what the pilot sees is exactly what the
// wheels and the crash check feel. North is -z, east is +x, heights in metres.

export const WORLD = {
  seaLevel: 0,
  islandRadius: 2050,
  runway: { x: -780, z: 820, length: 560, width: 48, heading: 0 },
  town: { x: 980, z: 260 },
  lighthouse: { x: 420, z: 1500 },
};

// The eight gates of the island circuit, in flying order. `heading` is the
// direction of travel through the gate, so the ring faces the arriving pilot.
export const RINGS = [
  { x: -780, y: 185, z: 60, heading: 0.0, name: 'Pine Gate' },
  { x: -1250, y: 275, z: -620, heading: -0.7, name: 'Cliff Gate' },
  { x: -420, y: 408, z: -1180, heading: 1.35, name: 'Summit Gate' },
  { x: 620, y: 285, z: -1020, heading: 1.9, name: 'River Gate' },
  { x: 1280, y: 170, z: -260, heading: 3.0, name: 'Harbour Gate' },
  { x: 1050, y: 140, z: 760, heading: 3.55, name: 'Lighthouse Gate' },
  { x: 120, y: 190, z: 1280, heading: 4.5, name: 'South Gate' },
  { x: -620, y: 160, z: 1180, heading: 5.6, name: 'Final Gate' },
];
export const RING_RADIUS = 34;

const PEAKS = [
  { x: -620, z: -780, h: 255, r: 560 },
  { x: -1080, z: -420, h: 195, r: 470 },
  { x: -180, z: -1150, h: 235, r: 500 },
  { x: 420, z: -820, h: 150, r: 480 },
  { x: -1300, z: -80, h: 125, r: 430 },
  { x: 150, z: -260, h: 92, r: 600 },
  { x: 760, z: -560, h: 108, r: 460 },
];

// The river runs from the high valley down to the south-east bay.
const RIVER = [
  [-260, -980], [60, -640], [330, -330], [520, -40],
  [700, 300], [880, 620], [1080, 980], [1260, 1400],
];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  const ex = ax + dx * t - px, ez = az + dz * t - pz;
  return Math.hypot(ex, ez);
}
export function riverDistance(x, z) {
  let d = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    d = Math.min(d, distToSegment(x, z, RIVER[i][0], RIVER[i][1], RIVER[i + 1][0], RIVER[i + 1][1]));
  }
  return d;
}

// Deterministic value noise from layered sines: no tables, same island every load.
function rolling(x, z) {
  return Math.sin(x * 0.0041 + z * 0.0023) * 26
    + Math.sin(x * 0.011 - z * 0.0071) * 11
    + Math.sin((x + z) * 0.021) * 4.5
    + Math.sin(x * 0.043) * Math.sin(z * 0.037) * 2.2;
}

export function terrainHeight(x, z) {
  const d = Math.hypot(x, z * 1.08);
  const fall = smoothstep(2150, 1250, d); // 1 inland, 0 out at sea
  let h = -26 + fall * 50 + rolling(x, z) * fall;
  for (const p of PEAKS) {
    const pd = Math.hypot(x - p.x, z - p.z);
    h += p.h * Math.exp(-(pd * pd) / (p.r * p.r)) * (0.35 + 0.65 * fall);
  }
  // Carve the river valley, but never below the sea it runs into.
  const rd = riverDistance(x, z);
  if (rd < 130 && h > 2) h = Math.max(1.5, h - (1 - rd / 130) * Math.min(h - 1.5, 46));
  // Flatten the airfield plateau and the town shelf so buildings sit level.
  const rw = WORLD.runway;
  const airDist = Math.hypot((x - rw.x) / 430, (z - rw.z) / 520);
  h = h * smoothstep(0.55, 1.15, airDist) + 14 * (1 - smoothstep(0.55, 1.15, airDist));
  const townDist = Math.hypot((x - WORLD.town.x) / 460, (z - WORLD.town.z) / 560);
  h = h * smoothstep(0.5, 1.1, townDist) + 11 * (1 - smoothstep(0.5, 1.1, townDist));
  return h;
}

export function onRunway(x, z, margin = 0) {
  const rw = WORLD.runway;
  return Math.abs(x - rw.x) <= rw.width / 2 + margin
    && Math.abs(z - rw.z) <= rw.length / 2 + margin;
}
export const RUNWAY_HEIGHT = 14;

// A tiny seeded generator so trees, houses and boats are placed once, the same
// on every visit, without shipping a map file.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function scatter(count, seed, accept) {
  const rnd = seededRandom(seed);
  const out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const item = accept(rnd);
    if (item) out.push(item);
  }
  return out;
}

export const TREES = scatter(520, 1234567, (rnd) => {
  const x = (rnd() * 2 - 1) * 1900, z = (rnd() * 2 - 1) * 1900;
  const h = terrainHeight(x, z);
  if (h < 6 || h > 240 || onRunway(x, z, 90)) return null;
  if (Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 330) return null;
  if (riverDistance(x, z) < 55) return null;
  return { x, z, h, s: 0.75 + rnd() * 0.9, tone: rnd() };
});

const ROOFS = ['#b5533c', '#8c4a3a', '#c96f4a', '#7a5a48', '#a33f35', '#96604a'];
const WALLS = ['#f2e4c8', '#e8d9b8', '#f6efe0', '#e3cfae', '#efe0cc', '#dcc7a4'];
export const HOUSES = scatter(96, 987654, (rnd) => {
  const gx = Math.floor(rnd() * 9) - 4, gz = Math.floor(rnd() * 13) - 6;
  const x = WORLD.town.x + gx * 74 + (rnd() - 0.5) * 22;
  const z = WORLD.town.z + gz * 74 + (rnd() - 0.5) * 22;
  const h = terrainHeight(x, z);
  if (h < 4) return null;
  return {
    x, z, h, w: 26 + rnd() * 16, d: 24 + rnd() * 14, tall: 13 + rnd() * 20,
    roof: ROOFS[Math.floor(rnd() * ROOFS.length)],
    wall: WALLS[Math.floor(rnd() * WALLS.length)],
    lit: rnd(),
  };
});

export const BOATS = scatter(14, 424242, (rnd) => {
  const a = rnd() * Math.PI * 2, r = 2250 + rnd() * 900;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  return { x, z, heading: rnd() * Math.PI * 2, s: 0.8 + rnd() * 0.9, hue: rnd() };
});

export const TURBINES = [
  { x: -1010, z: -250 }, { x: -880, z: -430 }, { x: -730, z: -590 },
].map((t) => ({ ...t, h: terrainHeight(t.x, t.z) }));

export const CLOUDS = scatter(46, 777001, (rnd) => ({
  x: (rnd() * 2 - 1) * 3400, y: 560 + rnd() * 420, z: (rnd() * 2 - 1) * 3400,
  s: 130 + rnd() * 260, tone: rnd(),
}));
