// Building the visible island each frame: sky and sun, the faceted terrain
// with its river and beaches, the sea, Skylane field, the harbour town, pines,
// lighthouse, wind turbines, boats, the golden gates and the aeroplane itself.
import { BOATS, CLOUDS, HOUSES, RINGS, RING_RADIUS, RUNWAY_HEIGHT, TREES, TURBINES, WORLD, onRunway, riverDistance, terrainHeight } from './world.js';
import { Scene, add, faceNormal, hex, makeCamera, norm, sunShade } from './render3d.js';
import { forwardVector } from './flight.js';

export function palette(sun) {
  // sun: 1 midday -> 0.45 golden hour. One lerp drives sky, fog and light.
  const t = Math.max(0, Math.min(1, (sun - 0.45) / 0.55));
  const mix = (a, b) => a.map((v, i) => Math.round(b[i] + (v - b[i]) * t));
  return {
    skyTop: mix([43, 108, 196], [62, 74, 148]),
    skyMid: mix([116, 178, 232], [238, 154, 92]),
    skyLow: mix([206, 233, 248], [252, 205, 140]),
    fog: mix([188, 220, 240], [244, 190, 138]),
    sunDir: norm({ x: -0.55 + t * 0.2, y: 0.35 + t * 0.75, z: -0.45 }),
    warm: 1 - t,
  };
}

export function cameraFor(s) {
  const f = forwardVector(s);
  const up = planeUp(s, f);
  if (s.camera === 'cockpit') {
    const pos = add(add(s.pos, up, 1.35), f, 0.4);
    return makeCamera(pos, f, -s.roll * 0.92);
  }
  if (s.camera === 'tower') {
    const pos = { x: WORLD.runway.x + 150, y: RUNWAY_HEIGHT + 64, z: WORLD.runway.z + 330 };
    const look = { x: s.pos.x - pos.x, y: s.pos.y + 4 - pos.y, z: s.pos.z - pos.z };
    return makeCamera(pos, look, 0);
  }
  // Chase: behind and above, looking past the aeroplane so the next gate,
  // the runway and the terrain ahead share the frame with it.
  const back = { x: -Math.sin(s.heading), y: 0, z: Math.cos(s.heading) };
  const pos = {
    x: s.pos.x + back.x * 25,
    y: s.pos.y + 8.5 - Math.sin(s.pitch) * 10,
    z: s.pos.z + back.z * 25,
  };
  const look = {
    x: s.pos.x + f.x * 45 - pos.x,
    y: s.pos.y + f.y * 45 - 7.5 - pos.y,
    z: s.pos.z + f.z * 45 - pos.z,
  };
  return makeCamera(pos, look, -s.roll * 0.38);
}

function planeBasis(s) {
  const f = forwardVector(s);
  let r = norm({ x: -f.z, y: 0, z: f.x });
  let u = norm({ x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x });
  const c = Math.cos(s.roll), sn = Math.sin(s.roll);
  const r2 = { x: r.x * c - u.x * sn, y: r.y * c - u.y * sn, z: r.z * c - u.z * sn };
  const u2 = { x: u.x * c + r.x * sn, y: u.y * c + r.y * sn, z: u.z * c + r.z * sn };
  return { f, r: r2, u: u2 };
}
function planeUp(s, f) {
  const b = planeBasis(s);
  return b.u;
}

export function drawWorld(ctx, w, h, s) {
  const pal = palette(s.sun);
  drawSky(ctx, w, h, s, pal);
  const scene = new Scene(ctx, w, h, cameraFor(s), pal.fog);
  drawSea(scene, s, pal);
  drawTerrain(scene, pal);
  drawRunway(scene, s);
  drawTown(scene, pal);
  drawTrees(scene, s, pal);
  drawLighthouse(scene, s, pal);
  drawTurbines(scene, s, pal);
  drawBoats(scene, s);
  drawRings(scene, s);
  drawClouds(scene, s);
  if (s.camera !== 'cockpit') drawAircraft(scene, s, pal);
  scene.draw();
  if (s.camera === 'cockpit') drawCockpitNose(ctx, w, h, s, pal);
  return pal;
}

function drawSky(ctx, w, h, s, pal) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  g.addColorStop(0, css(pal.skyTop));
  g.addColorStop(0.55, css(pal.skyMid));
  g.addColorStop(0.82, css(pal.skyLow));
  g.addColorStop(1, css(pal.fog));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun disc with a halo, placed by projecting the sun direction.
  const cam = cameraFor(s);
  const probe = new Scene(ctx, w, h, cam, pal.fog);
  const sunPoint = add(cam.pos, pal.sunDir, 4000);
  const p = probe.project(sunPoint);
  if (p) {
    const halo = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 190);
    halo.addColorStop(0, 'rgba(255,250,220,0.95)');
    halo.addColorStop(0.18, `rgba(255,236,180,${0.55 + pal.warm * 0.3})`);
    halo.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(p.x - 200, p.y - 200, 400, 400);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
    ctx.fillStyle = '#fffbe8';
    ctx.fill();
  }
}

function terrainColour(x, z, height, slope) {
  if (height < 1.2) return [196, 178, 128]; // wet sand under the shallows
  if (height < 5) return [232, 214, 158]; // beach
  if (riverDistance(x, z) < 34 && height < 60) return [52, 128, 178]; // the river
  if (height > 272) return [246, 249, 252]; // snow
  if (height > 198 || slope > 0.62) return [128, 122, 116]; // bare rock
  if (height > 150) return [96, 128, 82]; // high pasture
  const patch = Math.sin(x * 0.013) * Math.sin(z * 0.017) > 0.25;
  if (patch) return [104, 166, 74]; // meadow
  return [74, 148, 66]; // grass
}

function drawTerrain(scene, pal) {
  const step = 92, extent = 2208;
  for (let gx = -extent; gx < extent; gx += step) {
    for (let gz = -extent; gz < extent; gz += step) {
      const corners = [
        { x: gx, z: gz }, { x: gx + step, z: gz },
        { x: gx + step, z: gz + step }, { x: gx, z: gz + step },
      ].map((c) => ({ ...c, y: terrainHeight(c.x, c.z) }));
      const midH = corners.reduce((a, c) => a + c.y, 0) / 4;
      if (midH < -14) continue; // open sea floor, the sea plane covers it
      const tris = [[0, 1, 2], [0, 2, 3]];
      for (const tri of tris) {
        const [a, b, c] = tri.map((i) => corners[i]);
        const n = faceNormal(a, b, c);
        const slope = 1 - Math.abs(n.y);
        const colour = terrainColour((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3, (a.y + b.y + c.y) / 3, slope);
        scene.poly([a, b, c], colour, sunShade(n.y < 0 ? { x: -n.x, y: -n.y, z: -n.z } : n, pal.sunDir));
      }
    }
  }
}

function drawSea(scene, s, pal) {
  const step = 460, extent = 4600;
  for (let gx = -extent; gx < extent; gx += step) {
    for (let gz = -extent; gz < extent; gz += step) {
      const wave = Math.sin((gx + gz) * 0.004 + s.time * 0.7) * 0.5 + 0.5;
      const deep = Math.hypot(gx, gz) > 2600;
      const colour = deep
        ? [30 + wave * 5, 100 + wave * 7, 170]
        : [40 + wave * 7, 140 + wave * 8, 198];
      const warm = pal.warm;
      scene.poly([
        { x: gx, y: 0, z: gz }, { x: gx + step, y: 0, z: gz },
        { x: gx + step, y: 0, z: gz + step }, { x: gx, y: 0, z: gz + step },
      ], [colour[0] + warm * 60, colour[1] - warm * 18, colour[2] - warm * 62], 1);
    }
  }
}

function drawRunway(scene, s) {
  const rw = WORLD.runway, y = RUNWAY_HEIGHT + 0.25;
  const x0 = rw.x - rw.width / 2, x1 = rw.x + rw.width / 2;
  const z0 = rw.z - rw.length / 2, z1 = rw.z + rw.length / 2;
  // Apron and strip.
  scene.poly([{ x: x0 - 46, y: y - 0.1, z: z0 - 30 }, { x: x1 + 70, y: y - 0.1, z: z0 - 30 },
    { x: x1 + 70, y: y - 0.1, z: z1 + 30 }, { x: x0 - 46, y: y - 0.1, z: z1 + 30 }], [150, 148, 140], 0.95);
  scene.poly([{ x: x0, y, z: z0 }, { x: x1, y, z: z0 }, { x: x1, y, z: z1 }, { x: x0, y, z: z1 }], [58, 60, 66], 1);
  // Threshold bars, centreline dashes and edge lights that glow at golden hour.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const bx = rw.x + i * 6;
    scene.poly([{ x: bx - 1.6, y: y + 0.06, z: z0 + 8 }, { x: bx + 1.6, y: y + 0.06, z: z0 + 8 },
      { x: bx + 1.6, y: y + 0.06, z: z0 + 34 }, { x: bx - 1.6, y: y + 0.06, z: z0 + 34 }], [245, 245, 240], 1);
    scene.poly([{ x: bx - 1.6, y: y + 0.06, z: z1 - 34 }, { x: bx + 1.6, y: y + 0.06, z: z1 - 34 },
      { x: bx + 1.6, y: y + 0.06, z: z1 - 8 }, { x: bx - 1.6, y: y + 0.06, z: z1 - 8 }], [245, 245, 240], 1);
  }
  for (let z = z0 + 52; z < z1 - 40; z += 46) {
    scene.poly([{ x: rw.x - 1.1, y: y + 0.06, z }, { x: rw.x + 1.1, y: y + 0.06, z },
      { x: rw.x + 1.1, y: y + 0.06, z: z + 24 }, { x: rw.x - 1.1, y: y + 0.06, z: z + 24 }], [250, 250, 246], 1);
  }
  scene.line({ x: x0 + 1, y: y + 0.1, z: z0 }, { x: x0 + 1, y: y + 0.1, z: z1 }, [250, 250, 246], 0.7);
  scene.line({ x: x1 - 1, y: y + 0.1, z: z0 }, { x: x1 - 1, y: y + 0.1, z: z1 }, [250, 250, 246], 0.7);
  for (let z = z0; z <= z1; z += 56) {
    const glow = 0.55 + 0.45 * Math.sin(s.time * 2.4 + z * 0.05);
    scene.line({ x: x0 - 3, y: y + 1.2, z }, { x: x0 - 3, y: y + 1.3, z }, [255, 214, 110], 1.5 * glow + 0.6);
    scene.line({ x: x1 + 3, y: y + 1.2, z }, { x: x1 + 3, y: y + 1.3, z }, [255, 214, 110], 1.5 * glow + 0.6);
  }
  // Hangar, tower and windsock beside the strip.
  box(scene, rw.x + 118, RUNWAY_HEIGHT, rw.z + 30, 46, 16, 38, [232, 222, 200], [64, 84, 108]);
  box(scene, rw.x + 84, RUNWAY_HEIGHT, rw.z - 40, 18, 34, 18, [238, 232, 218], [70, 90, 110]);
  const sock = { x: rw.x - 58, y: RUNWAY_HEIGHT, z: rw.z + 60 };
  scene.line(sock, { x: sock.x, y: sock.y + 15, z: sock.z }, [240, 240, 240], 0.5);
  scene.line({ x: sock.x, y: sock.y + 15, z: sock.z },
    { x: sock.x + 7 + s.wind, y: sock.y + 14.2, z: sock.z + 2 }, [244, 120, 40], 1.5);
}

// An axis-aligned building: four walls and a prism roof, flat shaded.
function box(scene, cx, baseY, cz, w, tall, d, wall, roof) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = baseY + tall;
  const faces = [
    [{ x: x0, y: baseY, z: z0 }, { x: x1, y: baseY, z: z0 }, { x: x1, y: y1, z: z0 }, { x: x0, y: y1, z: z0 }],
    [{ x: x1, y: baseY, z: z1 }, { x: x0, y: baseY, z: z1 }, { x: x0, y: y1, z: z1 }, { x: x1, y: y1, z: z1 }],
    [{ x: x0, y: baseY, z: z1 }, { x: x0, y: baseY, z: z0 }, { x: x0, y: y1, z: z0 }, { x: x0, y: y1, z: z1 }],
    [{ x: x1, y: baseY, z: z0 }, { x: x1, y: baseY, z: z1 }, { x: x1, y: y1, z: z1 }, { x: x1, y: y1, z: z0 }],
  ];
  const shades = [0.86, 1.02, 0.74, 0.95];
  faces.forEach((face, i) => scene.poly(face, wall, shades[i]));
  const ridge = y1 + Math.min(w, d) * 0.34;
  scene.poly([{ x: x0 - 1.5, y: y1, z: z0 - 1.5 }, { x: x1 + 1.5, y: y1, z: z0 - 1.5 },
    { x: x1 + 1.5, y: ridge, z: cz }, { x: x0 - 1.5, y: ridge, z: cz }], roof, 1.05);
  scene.poly([{ x: x1 + 1.5, y: y1, z: z1 + 1.5 }, { x: x0 - 1.5, y: y1, z: z1 + 1.5 },
    { x: x0 - 1.5, y: ridge, z: cz }, { x: x1 + 1.5, y: ridge, z: cz }], roof, 0.8);
}

function drawTown(scene, pal) {
  for (const house of HOUSES) {
    box(scene, house.x, house.h - 1, house.z, house.w, house.tall, house.d, hex(house.wall), hex(house.roof));
    if (pal.warm > 0.35 && house.lit > 0.4) {
      // Lit windows at golden hour: two warm panes on the sea-facing wall.
      const y = house.h + house.tall * 0.55;
      scene.poly([
        { x: house.x + house.w / 2 + 0.2, y: y - 2, z: house.z - 4 },
        { x: house.x + house.w / 2 + 0.2, y: y - 2, z: house.z + 4 },
        { x: house.x + house.w / 2 + 0.2, y: y + 2.4, z: house.z + 4 },
        { x: house.x + house.w / 2 + 0.2, y: y + 2.4, z: house.z - 4 },
      ], [255, 206, 110], 1.15);
    }
  }
  // Harbour pier reaching into the bay east of town.
  const px = WORLD.town.x + 330, pz = WORLD.town.z + 60;
  scene.poly([{ x: px - 16, y: 3, z: pz - 130 }, { x: px + 16, y: 3, z: pz - 130 },
    { x: px + 16, y: 3, z: pz + 130 }, { x: px - 16, y: 3, z: pz + 130 }], [122, 96, 72], 0.95);
}

function drawTrees(scene, s, pal) {
  for (const tree of TREES) {
    const dist = Math.hypot(tree.x - s.pos.x, tree.z - s.pos.z);
    if (dist > 1900) continue;
    const hgt = 17 * tree.s, rad = 6.5 * tree.s;
    const green = tree.tone > 0.5 ? [38, 102, 52] : [52, 122, 58];
    const apex = { x: tree.x, y: tree.h + hgt, z: tree.z };
    for (let i = 0; i < 4; i++) {
      const a1 = i * Math.PI / 2 + tree.tone * 3, a2 = (i + 1) * Math.PI / 2 + tree.tone * 3;
      scene.poly([
        { x: tree.x + Math.cos(a1) * rad, y: tree.h + 2, z: tree.z + Math.sin(a1) * rad },
        { x: tree.x + Math.cos(a2) * rad, y: tree.h + 2, z: tree.z + Math.sin(a2) * rad },
        apex,
      ], green, 0.72 + i * 0.13);
    }
    scene.line({ x: tree.x, y: tree.h, z: tree.z }, { x: tree.x, y: tree.h + 4, z: tree.z }, [92, 64, 42], 0.9);
  }
}

function drawLighthouse(scene, s, pal) {
  const { x, z } = WORLD.lighthouse;
  const base = Math.max(terrainHeight(x, z), 2);
  for (let i = 0; i < 5; i++) {
    const y0 = base + i * 11, y1 = y0 + 11;
    const r0 = 9 - i * 0.9, r1 = 9 - (i + 1) * 0.9;
    const colour = i % 2 ? [244, 240, 232] : [204, 62, 52];
    for (let k = 0; k < 6; k++) {
      const a1 = k * Math.PI / 3, a2 = (k + 1) * Math.PI / 3;
      scene.poly([
        { x: x + Math.cos(a1) * r0, y: y0, z: z + Math.sin(a1) * r0 },
        { x: x + Math.cos(a2) * r0, y: y0, z: z + Math.sin(a2) * r0 },
        { x: x + Math.cos(a2) * r1, y: y1, z: z + Math.sin(a2) * r1 },
        { x: x + Math.cos(a1) * r1, y: y1, z: z + Math.sin(a1) * r1 },
      ], colour, 0.78 + k * 0.07);
    }
  }
  const lampY = base + 58;
  scene.poly([{ x: x - 5, y: lampY, z: z - 5 }, { x: x + 5, y: lampY, z: z - 5 },
    { x: x + 5, y: lampY + 8, z: z - 5 }, { x: x - 5, y: lampY + 8, z: z - 5 }], [255, 224, 130], 1.2);
  const beamA = s.time * 0.5;
  scene.line({ x, y: lampY + 4, z },
    { x: x + Math.cos(beamA) * 420, y: lampY - 26, z: z + Math.sin(beamA) * 420 },
    [255, 240, 180], 7, 0.16 + pal.warm * 0.2);
}

function drawTurbines(scene, s, pal) {
  for (const t of TURBINES) {
    const top = { x: t.x, y: t.h + 62, z: t.z };
    scene.line({ x: t.x, y: t.h, z: t.z }, top, [236, 240, 244], 2.2);
    for (let i = 0; i < 3; i++) {
      const a = s.time * 1.7 + i * Math.PI * 2 / 3 + t.x;
      scene.line(top, { x: top.x + Math.cos(a) * 30, y: top.y + Math.sin(a) * 30, z: top.z + 3 },
        [246, 248, 250], 1.7);
    }
  }
}

function drawBoats(scene, s) {
  for (const boat of BOATS) {
    const bob = Math.sin(s.time * 0.9 + boat.x) * 0.7;
    const fx = Math.sin(boat.heading), fz = -Math.cos(boat.heading);
    const rx = Math.cos(boat.heading), rz = Math.sin(boat.heading);
    const at = (along, side, y) => ({
      x: boat.x + fx * along * boat.s + rx * side * boat.s,
      y: y + bob,
      z: boat.z + fz * along * boat.s + rz * side * boat.s,
    });
    const hull = boat.hue > 0.5 ? [214, 84, 60] : [64, 110, 168];
    scene.poly([at(16, 0, 2), at(-12, -5, 2), at(-12, 5, 2)], hull, 0.95);
    scene.poly([at(2, 0, 3), at(2, 0, 26), at(-11, 0, 3)], [250, 248, 240], 1.05);
    scene.line(at(2, 0, 2), at(2, 0, 27), [120, 90, 60], 0.7);
  }
}

function drawRings(scene, s) {
  RINGS.forEach((ring, index) => {
    if (index < s.ring) return; // cleared gates retire
    const active = index === s.ring && s.tookOff;
    const fx = Math.sin(ring.heading), fz = -Math.cos(ring.heading);
    const rx = Math.cos(ring.heading), rz = Math.sin(ring.heading);
    const pulse = active ? 1 + Math.sin(s.time * 3.2) * 0.05 : 1;
    const colour = active ? [255, 196, 48] : [150, 200, 230];
    const alpha = active ? 1 : 0.4;
    const segments = 28;
    let prev = null;
    for (let i = 0; i <= segments; i++) {
      const a = i / segments * Math.PI * 2;
      const point = {
        x: ring.x + rx * Math.cos(a) * RING_RADIUS * pulse,
        y: ring.y + Math.sin(a) * RING_RADIUS * pulse,
        z: ring.z + rz * Math.cos(a) * RING_RADIUS * pulse,
      };
      if (prev) scene.line(prev, point, colour, active ? 2.6 : 1.4, alpha);
      // Chevron ticks point the way through the active gate.
      if (active && i % 7 === 0) {
        scene.line(point, { x: point.x + fx * 13, y: point.y, z: point.z + fz * 13 }, [255, 150, 40], 1.6, 0.9);
      }
      prev = point;
    }
    if (active) {
      // A soft pillar of light so the next gate reads from across the island.
      scene.line({ x: ring.x, y: Math.max(terrainHeight(ring.x, ring.z), 0), z: ring.z },
        { x: ring.x, y: ring.y + RING_RADIUS, z: ring.z }, [255, 210, 90], 3.2, 0.22);
    }
  });
}

function drawClouds(scene, s) {
  for (const cloud of CLOUDS) {
    const drift = (s.time * 6 + cloud.x) % 7200 - 3600;
    const shade = 0.94 + cloud.tone * 0.1;
    // Puffs are thick round-capped strokes along the camera's right axis, so
    // they read as soft billows from any heading and sort by depth honestly.
    for (const [ox, oy, r] of [[0, 0, 1], [-0.5, -0.1, 0.62], [0.5, -0.08, 0.68], [0.08, 0.18, 0.55]]) {
      const centre = { x: drift + ox * cloud.s, y: cloud.y + oy * cloud.s * 0.4, z: cloud.z };
      const half = cloud.s * r * 0.62;
      const right = scene.cam.r;
      scene.line(
        { x: centre.x - right.x * half, y: centre.y - right.y * half, z: centre.z - right.z * half },
        { x: centre.x + right.x * half, y: centre.y + right.y * half, z: centre.z + right.z * half },
        [252 * shade, 253 * shade, 255], cloud.s * r * 0.42, 0.5,
      );
    }
  }
}

// The aeroplane: a built low-wing tourer — tapered fuselage, striped wings,
// glass canopy, spinning propeller, fixed gear with spats.
export function drawAircraft(scene, s, pal) {
  const { f, r, u } = planeBasis(s);
  const at = (x, y, z) => ({
    x: s.pos.x + r.x * x + u.x * y - f.x * z,
    y: s.pos.y + r.y * x + u.y * y - f.y * z,
    z: s.pos.z + r.z * x + u.z * y - f.z * z,
  });
  const cream = [246, 238, 220], red = [196, 52, 44], navy = [34, 62, 104], glass = [120, 200, 235];
  // Fuselage as an eight-sided tapered tube, nose at z=-4.4, tail at z=4.6.
  const stations = [
    { z: -4.4, w: 0.52, h: 0.62, y: 0.05 }, { z: -3.2, w: 0.78, h: 0.86, y: 0.1 },
    { z: -1.2, w: 0.86, h: 0.95, y: 0.16 }, { z: 0.8, w: 0.8, h: 0.9, y: 0.2 },
    { z: 2.6, w: 0.55, h: 0.66, y: 0.3 }, { z: 4.6, w: 0.2, h: 0.34, y: 0.46 },
  ];
  const ringPoint = (st, k) => {
    const a = k / 8 * Math.PI * 2 + Math.PI / 8;
    return at(Math.cos(a) * st.w, st.y + Math.sin(a) * st.h, st.z);
  };
  for (let i = 0; i < stations.length - 1; i++) {
    for (let k = 0; k < 8; k++) {
      const stripe = k === 2 || k === 6;
      scene.poly([
        ringPoint(stations[i], k), ringPoint(stations[i], k + 1),
        ringPoint(stations[i + 1], k + 1), ringPoint(stations[i + 1], k),
      ], stripe ? red : cream, 0.68 + (k % 4) * 0.14);
    }
  }
  // Canopy glass.
  scene.poly([at(-0.62, 0.78, -1.7), at(0.62, 0.78, -1.7), at(0.5, 1.28, -0.2), at(-0.5, 1.28, -0.2)], glass, 1.12);
  scene.poly([at(-0.5, 1.28, -0.2), at(0.5, 1.28, -0.2), at(0.42, 0.86, 1.1), at(-0.42, 0.86, 1.1)], glass, 0.95);
  scene.poly([at(-0.62, 0.78, -1.7), at(-0.5, 1.28, -0.2), at(-0.42, 0.86, 1.1), at(-0.7, 0.62, 0.6)], glass, 0.8);
  scene.poly([at(0.5, 1.28, -0.2), at(0.62, 0.78, -1.7), at(0.7, 0.62, 0.6), at(0.42, 0.86, 1.1)], glass, 1.0);
  // Main wing with red tips and navy stripe, slight dihedral.
  const wing = (side) => {
    const root = 0.7 * side, tip = 6.4 * side;
    scene.poly([at(root, -0.28, -1.5), at(tip, 0.28, -1.15), at(tip, 0.28, 0.35), at(root, -0.28, 0.7)], cream, 1.06);
    scene.poly([at(root, -0.4, -1.5), at(root, -0.4, 0.7), at(tip, 0.16, 0.35), at(tip, 0.16, -1.15)], navy, 0.55);
    scene.poly([at(5.1 * side, 0.16, -1.22), at(tip, 0.29, -1.15), at(tip, 0.29, 0.35), at(5.1 * side, 0.16, 0.42)], red, 1.08);
    // Navigation light: red to port, green to starboard.
    scene.line(at(tip, 0.3, -0.4), at(tip, 0.34, -0.4), side < 0 ? [255, 70, 60] : [70, 255, 130], 0.55);
  };
  wing(-1); wing(1);
  // Tailplane and fin with a sun-roundel.
  scene.poly([at(-2.3, 0.52, 3.9), at(2.3, 0.52, 3.9), at(2.1, 0.52, 4.75), at(-2.1, 0.52, 4.75)], cream, 1.02);
  scene.poly([at(0, 0.55, 3.3), at(0, 2.15, 4.15), at(0, 2.05, 4.8), at(0, 0.55, 4.8)], red, 0.92);
  scene.poly([at(0.06, 1.15, 4.05), at(0.06, 1.75, 4.35), at(0.06, 1.7, 4.72), at(0.06, 1.1, 4.72)], [255, 205, 70], 1.1);
  scene.poly([at(-0.06, 1.15, 4.05), at(-0.06, 1.1, 4.72), at(-0.06, 1.7, 4.72), at(-0.06, 1.75, 4.35)], [255, 205, 70], 0.85);
  // Fixed gear with wheel spats.
  for (const side of [-1, 1]) {
    scene.line(at(1.5 * side, -0.5, -0.7), at(1.85 * side, -1.55, -0.55), navy, 0.3);
    scene.poly([at(1.62 * side, -1.95, -1.25), at(2.08 * side, -1.95, -1.25),
      at(2.08 * side, -1.15, 0.15), at(1.62 * side, -1.15, 0.15)], red, 0.9);
  }
  scene.line(at(0, -0.4, 4.3), at(0, -1.05, 4.55), navy, 0.26);
  // Propeller: two blades plus a translucent disc once it is turning fast.
  const hub = at(0, 0.08, -4.65);
  if (s.throttle > 0.12 || s.speed > 12) {
    const disc = [];
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2;
      disc.push(at(Math.cos(a) * 1.85, 0.08 + Math.sin(a) * 1.85, -4.62));
    }
    scene.poly(disc, [40, 40, 46], 1, 0.2);
  }
  for (const flip of [0, Math.PI]) {
    const a = s.propAngle + flip;
    scene.line(hub, at(Math.cos(a) * 1.8, 0.08 + Math.sin(a) * 1.8, -4.68), [52, 44, 40], 0.42);
  }
  scene.line(hub, at(0, 0.08, -5.05), red, 0.6);
}

// From the cockpit: the cowling, the prop arc and the glareshield frame the view.
function drawCockpitNose(ctx, w, h, s, pal) {
  const horizonY = h * 0.56;
  ctx.fillStyle = 'rgb(196,52,44)';
  ctx.beginPath();
  ctx.moveTo(w * 0.405, h);
  ctx.quadraticCurveTo(w * 0.44, horizonY + h * 0.16, w * 0.5, horizonY + h * 0.13);
  ctx.quadraticCurveTo(w * 0.56, horizonY + h * 0.16, w * 0.595, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(w * 0.475, horizonY + h * 0.2, w * 0.02, h * 0.035, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Propeller blur.
  ctx.save();
  ctx.translate(w / 2, horizonY + h * 0.12);
  ctx.rotate(s.propAngle);
  ctx.fillStyle = 'rgba(30,28,30,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.17, 4.5, h * 0.17, 0, 0, Math.PI * 2);
  ctx.ellipse(0, h * 0.17, 4.5, h * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(w / 2, horizonY + h * 0.12, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#8c2b24';
  ctx.fill();
}
