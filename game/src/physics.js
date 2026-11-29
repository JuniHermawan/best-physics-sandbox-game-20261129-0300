// Tumbleworks physics engine — written from scratch for this game.
// One job: step rigid bodies (circles and convex polygons) under gravity,
// resolve their collisions, and satisfy joints (ropes, springs, rods).
// No external library: every vector, shape test and impulse is below.

import { WORLD } from './config.js';

export function vec(x = 0, y = 0) { return { x, y }; }
export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function rand(seedRef) {
  // Tiny deterministic PRNG (mulberry32) so scripted demos replay identically.
  seedRef.s = (seedRef.s + 0x6d2b79f5) | 0;
  let t = Math.imul(seedRef.s ^ (seedRef.s >>> 15), 1 | seedRef.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let nextBodyId = 1;

// A rigid body: either a circle (shape 'circle', r) or a convex polygon
// (shape 'poly', local vertices in `verts`, world vertices cached in `worldVerts`).
export class Body {
  constructor(opts) {
    this.id = nextBodyId++;
    this.shape = opts.shape; // 'circle' | 'poly'
    this.x = opts.x; this.y = opts.y;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0;
    this.angle = opts.angle || 0;
    this.angVel = opts.angVel || 0;
    this.material = opts.material || 'wood';
    this.restitution = opts.restitution ?? 0.2;
    this.friction = opts.friction ?? 0.5;
    this.isStatic = !!opts.isStatic;
    this.label = opts.label || '';
    this.userPlaced = !!opts.userPlaced;
    this.explosive = !!opts.explosive;
    this.fuse = opts.fuse ?? 0; // seconds until a bomb blows once the sim runs
    this.dead = false;
    if (this.shape === 'circle') {
      this.r = opts.r;
      this.area = Math.PI * this.r * this.r;
    } else {
      this.verts = opts.verts; // [{x,y}] local, counter-clockwise
      this.worldVerts = this.verts.map(() => ({ x: 0, y: 0 }));
      this.r = Math.max(...this.verts.map((v) => Math.hypot(v.x, v.y)));
      // Polygon area via the shoelace formula.
      let a = 0;
      for (let i = 0; i < this.verts.length; i++) {
        const p = this.verts[i], q = this.verts[(i + 1) % this.verts.length];
        a += p.x * q.y - q.x * p.y;
      }
      this.area = Math.abs(a) / 2;
    }
    const density = opts.density ?? 0.002;
    this.mass = this.isStatic ? Infinity : Math.max(0.05, this.area * density);
    this.invMass = this.isStatic ? 0 : 1 / this.mass;
    // Moment of inertia: circle 1/2 m r^2; polygon approximated by its
    // bounding radius, good enough for a sandbox.
    const inertia = this.shape === 'circle'
      ? 0.5 * this.mass * this.r * this.r
      : this.mass * this.r * this.r * 0.5;
    this.invInertia = this.isStatic ? 0 : 1 / inertia;
    this.updateWorldVerts();
  }

  updateWorldVerts() {
    if (this.shape !== 'poly') return;
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    for (let i = 0; i < this.verts.length; i++) {
      const v = this.verts[i];
      this.worldVerts[i].x = this.x + v.x * c - v.y * s;
      this.worldVerts[i].y = this.y + v.x * s + v.y * c;
    }
  }

  // Velocity of the body at a world point (used for contact impulses).
  pointVelocity(px, py) {
    const rx = px - this.x, ry = py - this.y;
    return { x: this.vx - this.angVel * ry, y: this.vy + this.angVel * rx };
  }

  applyImpulse(ix, iy, px, py) {
    if (this.invMass === 0) return;
    this.vx += ix * this.invMass;
    this.vy += iy * this.invMass;
    const rx = px - this.x, ry = py - this.y;
    this.angVel += this.invInertia * (rx * iy - ry * ix);
  }
}

export function makeBox(x, y, w, h, angle, opts = {}) {
  const hw = w / 2, hh = h / 2;
  return new Body({
    ...opts, shape: 'poly', x, y, angle,
    verts: [{ x: -hw, y: -hh }, { x: hw, y: -hh }, { x: hw, y: hh }, { x: -hw, y: hh }],
  });
}

export function makeCircle(x, y, r, opts = {}) {
  return new Body({ ...opts, shape: 'circle', x, y, r });
}

// A joint links two bodies (or one body to a fixed world point when b is null).
// type: 'rope' pulls only when stretched, 'spring' pulls and pushes softly,
// 'rod' holds a fixed distance both ways. `breakForce` snaps it under load.
export class Joint {
  constructor(a, b, ax, ay, bx, by, type, opts = {}) {
    this.a = a; this.b = b; // b null = world anchor
    this.ax = ax; this.ay = ay; // local anchor on a (world coords if a is static anchor? local)
    this.bx = bx; this.by = by; // local anchor on b
    this.type = type;
    this.restLength = opts.restLength ?? 0;
    this.stiffness = opts.stiffness ?? 0.9;
    this.breakForce = opts.breakForce ?? Infinity;
    this.broken = false;
    this.breakable = !!opts.breakable;
    this.maxStretch = 0;
  }
  anchorA() {
    const c = Math.cos(this.a.angle), s = Math.sin(this.a.angle);
    return { x: this.a.x + this.ax * c - this.ay * s, y: this.a.y + this.ax * s + this.ay * c };
  }
  anchorB() {
    if (!this.b) return { x: this.bx, y: this.by };
    const c = Math.cos(this.b.angle), s = Math.sin(this.b.angle);
    return { x: this.b.x + this.bx * c - this.by * s, y: this.b.y + this.bx * s + this.by * c };
  }
}

// One contact between two bodies, resolved as an impulse each solver pass.
class Contact {
  constructor(a, b, px, py, nx, ny, penetration) {
    this.a = a; this.b = b;
    this.px = px; this.py = py;
    this.nx = nx; this.ny = ny; // from a to b
    this.penetration = penetration;
    this.restitution = Math.max(a.restitution, b.restitution);
  }
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy), min = a.r + b.r;
  if (dist >= min || dist === 0) return null;
  const nx = dx / dist, ny = dy / dist;
  return new Contact(a, b, a.x + nx * a.r, a.y + ny * a.r, nx, ny, min - dist);
}

function closestPointOnSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax, aby = by - ay;
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby || 1), 0, 1);
  return { x: ax + abx * t, y: ay + aby * t };
}

function collideCirclePoly(circle, poly) {
  // Closest point on the polygon to the circle centre.
  let best = null, bestD = Infinity;
  const vs = poly.worldVerts;
  for (let i = 0; i < vs.length; i++) {
    const p = vs[i], q = vs[(i + 1) % vs.length];
    const c = closestPointOnSegment(circle.x, circle.y, p.x, p.y, q.x, q.y);
    const d = Math.hypot(circle.x - c.x, circle.y - c.y);
    if (d < bestD) { bestD = d; best = c; }
  }
  if (bestD >= circle.r) return null;
  // Normal points from polygon to circle; if the centre is inside the
  // polygon the closest point is degenerate, so push along the smallest axis.
  let nx = circle.x - best.x, ny = circle.y - best.y;
  if (bestD < 0.001) { nx = 0; ny = -1; bestD = 0; }
  else { nx /= bestD; ny /= bestD; }
  return new Contact(poly, circle, best.x, best.y, nx, ny, circle.r - bestD);
}

function projectPoly(poly, ax, ay) {
  let lo = Infinity, hi = -Infinity;
  for (const v of poly.worldVerts) {
    const d = v.x * ax + v.y * ay;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return { lo, hi };
}

function collidePolyPoly(a, b) {
  // Separating axis test over both polygons' edge normals.
  let minOverlap = Infinity, bestAxis = null;
  const polys = [a, b];
  for (const p of polys) {
    const vs = p.worldVerts;
    for (let i = 0; i < vs.length; i++) {
      const p1 = vs[i], p2 = vs[(i + 1) % vs.length];
      const ex = p2.x - p1.x, ey = p2.y - p1.y;
      let ax = -ey, ay = ex;
      const len = Math.hypot(ax, ay) || 1;
      ax /= len; ay /= len;
      const pa = projectPoly(a, ax, ay), pb = projectPoly(b, ax, ay);
      const overlap = Math.min(pa.hi, pb.hi) - Math.max(pa.lo, pb.lo);
      if (overlap <= 0) return [];
      if (overlap < minOverlap) { minOverlap = overlap; bestAxis = { x: ax, y: ay }; }
    }
  }
  // Face the axis from a toward b.
  const dx = b.x - a.x, dy = b.y - a.y;
  if (bestAxis.x * dx + bestAxis.y * dy < 0) { bestAxis.x *= -1; bestAxis.y *= -1; }
  // Two contact points, one on each body's deepest vertex along the axis:
  // a single centroid point lets long thin bodies pivot around it, but a
  // pair of points on the contact faces holds a plank level on its piers.
  const deepestB = b.worldVerts.reduce((m, v) =>
    (v.x * bestAxis.x + v.y * bestAxis.y) < (m.x * bestAxis.x + m.y * bestAxis.y) ? v : m);
  const deepestA = a.worldVerts.reduce((m, v) =>
    (v.x * bestAxis.x + v.y * bestAxis.y) > (m.x * bestAxis.x + m.y * bestAxis.y) ? v : m);
  const contacts = [new Contact(a, b, deepestB.x, deepestB.y, bestAxis.x, bestAxis.y, minOverlap)];
  if (Math.hypot(deepestA.x - deepestB.x, deepestA.y - deepestB.y) > 4) {
    contacts.push(new Contact(a, b, deepestA.x, deepestA.y, bestAxis.x, bestAxis.y, minOverlap));
  }
  return contacts;
}

function findContact(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') {
    const c = collideCircleCircle(a, b);
    return c ? [c] : [];
  }
  if (a.shape === 'circle' && b.shape === 'poly') {
    const c = collideCirclePoly(a, b);
    if (!c) return [];
    // collideCirclePoly returns (poly, circle); flip so a stays first.
    return [new Contact(a, b, c.px, c.py, -c.nx, -c.ny, c.penetration)];
  }
  if (a.shape === 'poly' && b.shape === 'circle') {
    const c = collideCirclePoly(b, a);
    return c ? [c] : [];
  }
  return collidePolyPoly(a, b);
}

function resolveContact(c, dt) {
  const { a, b } = c;
  if (a.invMass === 0 && b.invMass === 0) return 0;
  const va = a.pointVelocity(c.px, c.py);
  const vb = b.pointVelocity(c.px, c.py);
  const rvx = vb.x - va.x, rvy = vb.y - va.y;
  const vn = rvx * c.nx + rvy * c.ny;
  let impact = 0;
  if (vn < 0) {
    const e = vn < -120 ? c.restitution : 0; // rest only bounces on real hits
    const rax = c.px - a.x, ray = c.py - a.y;
    const rbx = c.px - b.x, rby = c.py - b.y;
    const rnA = rax * c.ny - ray * c.nx, rnB = rbx * c.ny - rby * c.nx;
    const kn = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
    let j = -(1 + e) * vn / kn;
    const jx = j * c.nx, jy = j * c.ny;
    a.applyImpulse(-jx, -jy, c.px, c.py);
    b.applyImpulse(jx, jy, c.px, c.py);
    impact = Math.abs(j);
    // Friction along the tangent.
    const tx = -c.ny, ty = c.nx;
    const vt = rvx * tx + rvy * ty;
    const mu = Math.sqrt(a.friction * b.friction);
    const kt = a.invMass + b.invMass + a.invInertia * (rax * ty - ray * tx) ** 2 + b.invInertia * (rbx * ty - rby * tx) ** 2;
    let jt = -vt / kt;
    jt = clamp(jt, -mu * j, mu * j);
    a.applyImpulse(-jt * tx, -jt * ty, c.px, c.py);
    b.applyImpulse(jt * tx, jt * ty, c.px, c.py);
  }
  // Positional correction (Baumgarte) so stacks do not sink.
  const percent = 0.8, slop = 0.5;
  const corr = Math.max(c.penetration - slop, 0) / (a.invMass + b.invMass) * percent;
  a.x -= c.nx * corr * a.invMass; a.y -= c.ny * corr * a.invMass;
  b.x += c.nx * corr * b.invMass; b.y += c.ny * corr * b.invMass;
  a.updateWorldVerts(); b.updateWorldVerts();
  return impact;
}

function solveJoint(j) {
  if (j.broken) return 0;
  const pa = j.anchorA(), pb = j.anchorB();
  let dx = pb.x - pa.x, dy = pb.y - pa.y;
  let dist = Math.hypot(dx, dy);
  if (dist === 0) return 0;
  const nx = dx / dist, ny = dy / dist;
  const stretch = dist - j.restLength;
  if (j.type === 'rope' && stretch <= 0) return 0; // ropes only pull
  j.maxStretch = Math.max(j.maxStretch, Math.abs(stretch));
  // Soft spring: partial correction each pass; rod/rope: near-full.
  const k = j.type === 'spring' ? j.stiffness * 0.25 : j.stiffness;
  const invA = j.a.invMass, invB = j.b ? j.b.invMass : 0;
  const total = invA + invB;
  if (total === 0) return 0;
  const corr = stretch * k;
  const impulse = corr / total;
  // Breakable check: force estimate from the correction asked of the joint,
  // using the lighter body's mass (a static anchor's mass is infinite).
  const movingMass = Math.min(j.a.mass, j.b ? j.b.mass : j.a.mass);
  if (j.breakable && Math.abs(impulse) * movingMass > j.breakForce) {
    j.broken = true;
    return impulse;
  }
  j.a.x += nx * impulse * invA; j.a.y += ny * impulse * invA;
  if (j.b) { j.b.x -= nx * impulse * invB; j.b.y -= ny * impulse * invB; }
  j.a.updateWorldVerts();
  if (j.b) j.b.updateWorldVerts();

  // Velocity constraint: a positional fix alone lets a body keep gaining
  // speed along the joint (it hangs in mid-air, accelerating forever, until
  // the rope snaps). Cancel the relative velocity along the joint axis so a
  // rope behaves like a pendulum string: gravity's radial part is removed
  // and only the tangential swing survives.
  const va = j.a.pointVelocity(pa.x, pa.y);
  const vb = j.b ? j.b.pointVelocity(pb.x, pb.y) : { x: 0, y: 0 };
  const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  const taut = stretch > -2; // within a couple of px of its rest length
  let damp = 0;
  if (j.type === 'rod') damp = 1;
  else if (j.type === 'rope') damp = taut && vn > 0 ? 1 : 0;
  else if (j.type === 'spring') damp = 0.3;
  if (damp > 0 && total > 0) {
    const lambda = (-vn * damp) / total;
    j.a.applyImpulse(-lambda * nx, -lambda * ny, pa.x, pa.y);
    if (j.b) j.b.applyImpulse(lambda * nx, lambda * ny, pb.x, pb.y);
  }
  return impulse;
}

// The engine: owns bodies and joints, steps the world one fixed dt.
export class Engine {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.gravityX = 0;
    this.gravityY = WORLD.gravity;
    this.wind = 0; // px/s^2 horizontal, decays to 0
    this.onImpact = null; // (strength, x, y) — renderer/audio hook
    this.onJointBreak = null; // (joint)
  }

  addBody(body) { this.bodies.push(body); return body; }
  addJoint(joint) { this.joints.push(joint); return joint; }
  removeBody(body) {
    body.dead = true;
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
  }

  // Broad phase + narrow phase: every overlapping pair, once.
  findContacts() {
    const contacts = [];
    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i];
      if (a.dead) continue;
      for (let k = i + 1; k < bs.length; k++) {
        const b = bs[k];
        if (b.dead || (a.isStatic && b.isStatic)) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const rr = a.r + b.r;
        if (dx * dx + dy * dy > rr * rr) continue;
        contacts.push(...findContact(a, b));
      }
    }
    return contacts;
  }

  step(dt) {
    const g = this.gravityY, gx = this.gravityX;
    const wind = this.wind;
    this.wind *= Math.pow(0.2, dt); // gusts fade fast
    for (const b of this.bodies) {
      if (b.isStatic || b.dead) continue;
      b.vy += g * dt;
      b.vx += (gx + wind) * dt;
      // Mild air drag keeps runaway speeds in check.
      b.vx *= Math.max(0, 1 - WORLD.airDrag * dt);
      b.vy *= Math.max(0, 1 - WORLD.airDrag * dt * 0.4);
      b.angVel *= Math.max(0, 1 - WORLD.angularDrag * dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
      b.updateWorldVerts();
    }
    // Sequential impulses: contacts are re-found every pass, so the
    // positional correction always works on the current penetration and
    // converges instead of shoving bodies apart ten times over.
    let loudest = 0, lx = 0, ly = 0;
    for (let it = 0; it < WORLD.solverIterations; it++) {
      const contacts = this.findContacts();
      for (const c of contacts) {
        const imp = resolveContact(c, dt);
        if (imp > loudest) { loudest = imp; lx = c.px; ly = c.py; }
      }
      for (const j of this.joints) solveJoint(j);
    }
    if (loudest > 900 && this.onImpact) this.onImpact(loudest, lx, ly);
    // Sweep dead bodies out.
    if (this.bodies.some((b) => b.dead)) {
      this.bodies = this.bodies.filter((b) => !b.dead);
    }
  }
}
