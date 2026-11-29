// Tumbleworks world — owns the engine plus everything around it: scenery,
// particles, explosions, level set-up and goal checks. One job: the state of
// one playable scene and the rules that say when a level is won.

import { Engine, Body, Joint, makeBox, makeCircle, rand } from './physics.js';
import { MATERIALS, WORLD } from './config.js';

export class Particle {
  constructor(x, y, vx, vy, life, size, color, gravity = 900) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.life = life; this.maxLife = life;
    this.size = size; this.color = color; this.gravity = gravity;
  }
  step(dt) {
    this.vy += this.gravity * dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.life -= dt;
  }
}

export class World {
  constructor() {
    this.engine = new Engine();
    this.particles = [];
    this.targets = []; // {x, y, w, h, label} glowing goal zones
    this.levelId = 'sandbox';
    this.levelName = 'Sandbox';
    this.goalText = '';
    this.par = 0;
    this.partsUsed = 0;
    this.startedAt = 0;
    this.won = false;
    this.wonAt = 0;
    this.shake = 0;
    this.time = 0;
    this.rng = { s: 1234567 };
    this.payload = null; // body the goal watches (ball / payload)
    this.towerCrates = []; // level 2: crates that must leave the platform
    this.bombTimer = 0;
    this.onWin = null;
    this.onExplode = null;
    this.engine.onImpact = (strength, x, y) => {
      this.shake = Math.min(14, this.shake + strength / 900);
      this.spawnDust(x, y, Math.min(10, 2 + strength / 800));
    };
    this.engine.onJointBreak = () => {};
  }

  reset(levelId) {
    this.engine = new Engine();
    this.engine.onImpact = (strength, x, y) => {
      this.shake = Math.min(14, this.shake + strength / 900);
      this.spawnDust(x, y, Math.min(10, 2 + strength / 800));
    };
    this.particles = [];
    this.targets = [];
    this.levelId = levelId;
    this.won = false; this.wonAt = 0;
    this.partsUsed = 0;
    this.time = 0;
    this.payload = null;
    this.towerCrates = [];
    this.shake = 0;
    this.rng = { s: 987654321 };
    this.buildGround();
  }

  // --- scenery -------------------------------------------------------------
  buildGround() {
    // Floor and walls are static stone bodies, just outside the play area.
    const g = makeBox(WORLD.width / 2, WORLD.groundY + 40, WORLD.width + 200, 80, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.8, density: 1 });
    this.engine.addBody(g);
    const left = makeBox(-20, WORLD.height / 2, 40, WORLD.height * 2, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.5, density: 1 });
    const right = makeBox(WORLD.width + 20, WORLD.height / 2, 40, WORLD.height * 2, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.5, density: 1 });
    this.engine.addBody(left);
    this.engine.addBody(right);
  }

  addTargetZone(x, y, w, h, label) {
    this.targets.push({ x, y, w, h, label });
  }

  // --- spawning ------------------------------------------------------------
  spawnPart(kind, x, y, angle = 0, extra = {}) {
    const mat = MATERIALS[extra.material || 'wood'];
    const base = {
      material: extra.material || 'wood',
      density: mat.density, restitution: mat.restitution, friction: mat.friction,
      userPlaced: true, angle,
    };
    let body = null;
    if (kind === 'plank') {
      const len = extra.length || 100;
      body = makeBox(x, y, len, extra.height || 14, angle, base);
    } else if (kind === 'box') {
      body = makeBox(x, y, extra.w || 44, extra.h || 44, angle, base);
    } else if (kind === 'circle') {
      body = makeCircle(x, y, extra.r || 18, base);
    } else if (kind === 'bomb') {
      body = makeCircle(x, y, extra.r || 16, { ...base, material: 'bomb', explosive: true, fuse: 1.2 });
    }
    if (!body) return null;
    this.engine.addBody(body);
    this.partsUsed++;
    return body;
  }

  // Drop a bomb blast: radial impulse, joint snapping, particles and shake.
  explode(x, y, radius = 260, power = 1400) {
    this.shake = 18;
    this.spawnExplosion(x, y, radius);
    for (const b of this.engine.bodies) {
      if (b.isStatic || b.dead) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 1) continue;
      const fall = 1 - d / radius;
      const f = power * fall * (b.invMass > 0 ? Math.min(1, 40 / b.mass) : 0);
      b.vx += (dx / d) * f;
      b.vy += (dy / d) * f - 200 * fall;
      b.angVel += (rand(this.rng) - 0.5) * 12 * fall;
    }
    for (const j of this.engine.joints) {
      if (j.broken) continue;
      const pa = j.anchorA();
      if (Math.hypot(pa.x - x, pa.y - y) < radius * 0.8) {
        j.broken = true;
        if (this.engine.onJointBreak) this.engine.onJointBreak(j);
      }
    }
    if (this.onExplode) this.onExplode(x, y);
  }

  spawnDust(x, y, n) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= WORLD.maxParticles) return;
      const a = rand(this.rng) * Math.PI * 2, sp = 20 + rand(this.rng) * 90;
      this.particles.push(new Particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 30,
        0.4 + rand(this.rng) * 0.4, 2 + rand(this.rng) * 3, '#cbb89a', 300));
    }
  }

  spawnExplosion(x, y, radius) {
    for (let i = 0; i < 46; i++) {
      if (this.particles.length >= WORLD.maxParticles) return;
      const a = rand(this.rng) * Math.PI * 2, sp = 80 + rand(this.rng) * 520;
      const colors = ['#ffdd55', '#ff9933', '#ff5522', '#888888', '#555555'];
      this.particles.push(new Particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.5 + rand(this.rng) * 0.7, 3 + rand(this.rng) * 6,
        colors[Math.floor(rand(this.rng) * colors.length)], 500));
    }
  }

  spawnDebris(x, y, color, n = 8) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= WORLD.maxParticles) return;
      const a = rand(this.rng) * Math.PI * 2, sp = 60 + rand(this.rng) * 240;
      this.particles.push(new Particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 80,
        0.6 + rand(this.rng) * 0.6, 2 + rand(this.rng) * 3, color, 900));
    }
  }

  // --- levels --------------------------------------------------------------
  loadLevel(level) {
    this.reset(level.id);
    this.levelName = level.name;
    this.goalText = level.goalText;
    this.par = level.par;
    if (level.id === 'bridge') this.buildBridgeLevel();
    else if (level.id === 'topple') this.buildToppleLevel();
    else if (level.id === 'launch') this.buildLaunchLevel();
  }

  // Level 1: a pit in the floor. Ball on the left ledge, target on the right.
  buildBridgeLevel() {
    // Carve the pit by replacing the floor with two ledges and a deep pit floor.
    this.engine.bodies = this.engine.bodies.filter((b) => !b.isStatic);
    const left = makeBox(230, WORLD.groundY + 40, 460, 80, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.8, density: 1 });
    const right = makeBox(1050, WORLD.groundY + 40, 460, 80, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.8, density: 1 });
    const pitFloor = makeBox(640, WORLD.groundY + 130, 420, 40, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.8, density: 1 });
    this.engine.addBody(left); this.engine.addBody(right); this.engine.addBody(pitFloor);
    // Two stone piers rise out of the pit: a plank bridge rests on them.
    const pier1 = makeBox(580, WORLD.groundY + 55, 30, 110, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.8, density: 1 });
    const pier2 = makeBox(730, WORLD.groundY + 55, 30, 110, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.8, density: 1 });
    this.engine.addBody(pier1); this.engine.addBody(pier2);
    this.addTargetZone(1080, WORLD.groundY - 60, 150, 60, 'TARGET');
    const mat = MATERIALS.metal;
    const ball = makeCircle(120, WORLD.groundY - 40, 22,
      { material: 'metal', density: mat.density, restitution: 0.2, friction: 0.4, label: 'steel-ball' });
    this.engine.addBody(ball);
    this.payload = ball;
    // A nudge ramp so the ball rolls toward the pit once the bridge exists.
    const ramp = makeBox(210, WORLD.groundY - 14, 130, 14, -0.22,
      { isStatic: true, material: 'wood', restitution: 0.1, friction: 0.4, density: 1 });
    this.engine.addBody(ramp);
  }

  // Level 2: crate tower on a platform; a wrecking ball hangs from a crane.
  buildToppleLevel() {
    const plat = makeBox(880, WORLD.groundY - 60, 420, 24, 0,
      { isStatic: true, material: 'wood', restitution: 0.1, friction: 0.7, density: 1 });
    this.engine.addBody(plat);
    const leg1 = makeBox(700, WORLD.groundY - 20, 24, 100, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.7, density: 1 });
    const leg2 = makeBox(1060, WORLD.groundY - 20, 24, 100, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.7, density: 1 });
    this.engine.addBody(leg1); this.engine.addBody(leg2);
    // Tower: 3-2-1 crates.
    const mat = MATERIALS.stone;
    const base = { material: 'stone', density: mat.density, restitution: 0.05, friction: 0.45 };
    const rows = [[546, 3], [502, 2], [458, 1]]; // [centre-y, crate count]
    for (const [y, count] of rows) {
      for (let i = 0; i < count; i++) {
        const x = 880 + (i - (count - 1) / 2) * 48;
        const c = makeBox(x, y, 44, 44, 0, base);
        this.engine.addBody(c);
        this.towerCrates.push(c);
      }
    }
    // Crane arm + wrecking ball on a breakable rope, hanging above the tower.
    // The post stands left of the ball's swing path so it never blocks it.
    const arm = makeBox(680, 120, 400, 18, 0,
      { isStatic: true, material: 'metal', restitution: 0.1, friction: 0.4, density: 1 });
    this.engine.addBody(arm);
    const post = makeBox(480, 380, 22, 520, 0,
      { isStatic: true, material: 'metal', restitution: 0.1, friction: 0.4, density: 1 });
    this.engine.addBody(post);
    const ballMat = MATERIALS.metal;
    const wreck = makeCircle(620, 280, 34,
      { material: 'metal', density: ballMat.density * 2.2, restitution: 0.2, friction: 0.3, label: 'wrecking-ball' });
    this.engine.addBody(wreck);
    const anchor = new Body({ shape: 'circle', x: 880, y: 120, r: 2, isStatic: true });
    this.engine.addBody(anchor);
    const rope = new Joint(anchor, wreck, 0, 0, 0, 0, 'rope',
      { restLength: 340, stiffness: 0.95, breakable: true, breakForce: 9000 });
    this.engine.addJoint(rope);
    wreck.vx = 750; // a running start: the ball drops into a full swing through the tower
    this.payload = wreck;
  }

  // Level 3: payload on a ledge, target zone far right and up; springs and
  // explosives are the intended launchers.
  buildLaunchLevel() {
    const ledge = makeBox(180, WORLD.groundY - 90, 260, 22, 0,
      { isStatic: true, material: 'wood', restitution: 0.1, friction: 0.6, density: 1 });
    this.engine.addBody(ledge);
    const post = makeBox(60, WORLD.groundY - 40, 22, 120, 0,
      { isStatic: true, material: 'stone', restitution: 0.1, friction: 0.6, density: 1 });
    this.engine.addBody(post);
    this.addTargetZone(1120, WORLD.groundY - 40, 160, 40, 'TARGET');
    // A springboard pad the player can bounce the payload off.
    const pad = makeBox(560, WORLD.groundY - 8, 120, 16, -0.12,
      { isStatic: true, material: 'rubber', restitution: 0.85, friction: 0.3, density: 1 });
    this.engine.addBody(pad);
    const mat = MATERIALS.rubber;
    const payload = makeCircle(180, WORLD.groundY - 130, 20,
      { material: 'rubber', density: mat.density, restitution: 0.6, friction: 0.5, label: 'payload' });
    this.engine.addBody(payload);
    this.payload = payload;
  }

  // --- stepping ------------------------------------------------------------
  step(dt, running) {
    this.time += dt;
    if (running) {
      this.engine.step(dt);
      // Bombs blow on their fuse once the sim runs.
      for (const b of this.engine.bodies) {
        if (b.explosive && !b.dead) {
          b.fuse -= dt;
          if (b.fuse <= 0) {
            const { x, y } = b;
            this.engine.removeBody(b);
            this.explode(x, y);
            this.spawnDebris(x, y, '#c22e2e', 10);
          }
        }
      }
      // Joints that snapped get a little debris puff.
      for (const j of this.engine.joints) {
        if (j.broken && !j.announced) {
          j.announced = true;
          const pa = j.anchorA();
          this.spawnDebris(pa.x, pa.y, '#d8c08a', 6);
        }
      }
      this.checkWin();
    }
    for (const p of this.particles) p.step(dt);
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < WORLD.height + 40);
    this.shake *= Math.pow(0.02, dt);
    if (this.shake < 0.1) this.shake = 0;
  }

  checkWin() {
    if (this.won || !this.goalText) return;
    if (this.levelId === 'bridge' || this.levelId === 'launch') {
      const p = this.payload;
      if (!p) return;
      for (const t of this.targets) {
        if (p.x > t.x - t.w / 2 && p.x < t.x + t.w / 2 &&
            p.y > t.y - t.h / 2 && p.y < t.y + t.h / 2 &&
            Math.hypot(p.vx, p.vy) < 220) {
          this.win();
          return;
        }
      }
    } else if (this.levelId === 'topple') {
      // Win when the tower is flat: no crate is still stacked above the
      // platform's first row (a crate resting on the platform sits at y ~546).
      const stacked = this.towerCrates.filter((c) => !c.dead && c.y < 520);
      if (this.towerCrates.length > 0 && stacked.length === 0) this.win();
    }
  }

  win() {
    this.won = true;
    this.wonAt = this.time;
    if (this.onWin) this.onWin();
  }

  score() {
    if (!this.won) return 0;
    const timeBonus = Math.max(0, 600 - Math.floor(this.wonAt) * 5);
    const partBonus = this.par > 0 ? Math.max(0, (this.par - this.partsUsed) * 50) : 0;
    return 1000 + timeBonus + partBonus;
  }
}
