// A small software 3D renderer on Canvas 2D: every polygon of the island,
// the town and the aeroplane is projected here and painter-sorted by depth.
// No library, no assets — the whole scene is geometry the game builds itself.

export function makeCamera(pos, forward, rollAmount = 0) {
  const f = norm(forward);
  let r = norm({ x: -f.z, y: 0, z: f.x });
  if (Math.hypot(r.x, r.z) < 0.001) r = { x: 1, y: 0, z: 0 };
  let u = cross(r, f);
  if (rollAmount !== 0) {
    const c = Math.cos(rollAmount), s = Math.sin(rollAmount);
    const r2 = { x: r.x * c + u.x * s, y: r.y * c + u.y * s, z: r.z * c + u.z * s };
    const u2 = { x: u.x * c - r.x * s, y: u.y * c - r.y * s, z: u.z * c - r.z * s };
    r = r2; u = u2;
  }
  return { pos, f, r, u };
}

export function norm(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}
export function cross(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
export function add(a, b, k = 1) { return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k }; }

// Collects world-space polygons for one frame, then draws them far to near.
export class Scene {
  constructor(ctx, width, height, camera, fog) {
    this.ctx = ctx;
    this.w = width; this.h = height;
    this.cam = camera;
    this.focal = height * 1.55;
    this.fog = fog; // [r,g,b] the distance melts into
    this.polys = [];
    this.lines = [];
  }

  project(p) {
    const dx = p.x - this.cam.pos.x, dy = p.y - this.cam.pos.y, dz = p.z - this.cam.pos.z;
    const { f, r, u } = this.cam;
    const depth = dx * f.x + dy * f.y + dz * f.z;
    if (depth < 2.2) return null;
    const x = dx * r.x + dy * r.y + dz * r.z;
    const y = dx * u.x + dy * u.y + dz * u.z;
    return {
      x: this.w / 2 + (x / depth) * this.focal,
      y: this.h / 2 - (y / depth) * this.focal,
      depth,
    };
  }

  // points: [{x,y,z}...], colour: [r,g,b], shade: 0..1.25 light multiplier.
  poly(points, colour, shade = 1, alpha = 1) {
    const projected = [];
    let depth = 0;
    for (const p of points) {
      const q = this.project(p);
      if (!q) return;
      projected.push(q);
      depth += q.depth;
    }
    depth /= points.length;
    if (depth > 6500) return;
    this.polys.push({ projected, colour, shade, alpha, depth });
  }

  // A thick world-space line (ring rims, runway edges, masts) drawn after the
  // polygons at its own depth, width shrinking with distance like everything else.
  line(a, b, colour, widthMetres = 1, alpha = 1) {
    const pa = this.project(a), pb = this.project(b);
    if (!pa || !pb) return;
    const depth = (pa.depth + pb.depth) / 2;
    if (depth > 6500) return;
    this.lines.push({ pa, pb, colour, width: Math.max(1, widthMetres * this.focal / depth), alpha, depth });
  }

  draw() {
    const { ctx } = this;
    const items = [];
    for (const p of this.polys) items.push({ depth: p.depth, poly: p });
    for (const l of this.lines) items.push({ depth: l.depth, line: l });
    items.sort((a, b) => b.depth - a.depth);
    for (const item of items) {
      if (item.poly) this.drawPoly(item.poly);
      else this.drawLine(item.line);
    }
  }

  fogged(colour, shade, depth) {
    const t = Math.min(1, Math.max(0, (depth - 900) / 4200));
    const fogMix = t * t * 0.82;
    const r = colour[0] * shade, g = colour[1] * shade, b = colour[2] * shade;
    return [
      Math.round(r + (this.fog[0] - r) * fogMix),
      Math.round(g + (this.fog[1] - g) * fogMix),
      Math.round(b + (this.fog[2] - b) * fogMix),
    ];
  }

  drawPoly(p) {
    const { ctx } = this;
    const [r, g, b] = this.fogged(p.colour, p.shade, p.depth);
    ctx.beginPath();
    ctx.moveTo(p.projected[0].x, p.projected[0].y);
    for (let i = 1; i < p.projected.length; i++) ctx.lineTo(p.projected[i].x, p.projected[i].y);
    ctx.closePath();
    ctx.fillStyle = `rgba(${r},${g},${b},${p.alpha})`;
    ctx.fill();
    // A hairline of the same colour seals the seams between terrain facets.
    ctx.strokeStyle = `rgba(${r},${g},${b},${p.alpha})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawLine(l) {
    const { ctx } = this;
    const [r, g, b] = this.fogged(l.colour, 1, l.depth);
    ctx.beginPath();
    ctx.moveTo(l.pa.x, l.pa.y);
    ctx.lineTo(l.pb.x, l.pb.y);
    ctx.strokeStyle = `rgba(${r},${g},${b},${l.alpha})`;
    ctx.lineWidth = l.width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

// Flat-shading light: how much a face with this normal catches the sun.
export function sunShade(normal, sunDir) {
  const d = normal.x * sunDir.x + normal.y * sunDir.y + normal.z * sunDir.z;
  return 0.62 + Math.max(0, d) * 0.55;
}
export function faceNormal(a, b, c) {
  return norm(cross(
    { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z },
    { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z },
  ));
}
export function hex(rgb) {
  const n = parseInt(rgb.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
