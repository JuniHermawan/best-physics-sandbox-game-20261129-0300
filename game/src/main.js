// Tumbleworks main — one job: own the game loop and wire the world, the
// renderer, the input and the page UI (toolbar, level bar, results panel)
// together. The physics lives in physics.js, the scene in world.js.

import { World } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Joint, makeCircle } from './physics.js';
import { LEVELS, PARTS, WORLD } from './config.js';
import { runShot } from './shots.js';

const STEP = 1 / WORLD.stepHz;

export class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.world = new World();
    this.renderer = new Renderer(this.canvas);
    this.audio = new AudioEngine();
    this.input = new Input(this.canvas, this);
    this.mode = 'build'; // 'build' | 'play'
    this.running = false;
    this.slowMo = false;
    this.gravityFlipped = false;
    this.selectedPart = 'beam';
    this.levelIndex = 0;
    this.accumulator = 0;
    this.lastTime = 0;
    this.fps = 60;
    this.world.onWin = () => this.onWin();
    this.world.onExplode = () => {
      this.audio.boom();
      this.renderer.flash = 1;
    };
    this.world.engine.onJointBreak = () => this.audio.snap();
    this.buildToolbar();
    this.buildLevelBar();
    this.wireButtons();
    this.loadLevel(0);
    this.updateModeUI();
  }

  // --- UI construction ------------------------------------------------------
  buildToolbar() {
    const bar = document.getElementById('toolbar');
    bar.innerHTML = '';
    Object.entries(PARTS).forEach(([key, part], i) => {
      const btn = document.createElement('button');
      btn.className = 'tool-btn';
      btn.dataset.part = key;
      btn.title = `${part.label} — ${part.hint} (key ${i + 1})`;
      btn.innerHTML = `<span class="tool-icon">${toolIcon(key)}</span><span>${part.label}</span><span class="tool-cost">${part.cost} pts</span>`;
      btn.addEventListener('click', () => this.selectPart(key));
      bar.appendChild(btn);
    });
  }

  buildLevelBar() {
    const bar = document.getElementById('level-bar');
    bar.innerHTML = '';
    LEVELS.forEach((level, i) => {
      const btn = document.createElement('button');
      btn.className = 'level-btn';
      btn.dataset.level = i;
      btn.textContent = level.name;
      btn.addEventListener('click', () => this.loadLevel(i));
      bar.appendChild(btn);
    });
  }

  wireButtons() {
    const $ = (id) => document.getElementById(id);
    $('btn-run').addEventListener('click', () => this.toggleRun());
    $('btn-mode').addEventListener('click', () => this.setMode(this.mode === 'build' ? 'play' : 'build'));
    $('btn-gravity').addEventListener('click', () => this.flipGravity());
    $('btn-wind').addEventListener('click', () => this.windGust());
    $('btn-slowmo').addEventListener('click', () => this.toggleSlowMo());
    $('btn-clear').addEventListener('click', () => this.clearUserParts());
    $('btn-reset').addEventListener('click', () => this.loadLevel(this.levelIndex));
    $('btn-sound').addEventListener('click', () => {
      this.audio.muted = !this.audio.muted;
      $('btn-sound').textContent = this.audio.muted ? '🔇 Sound off' : '🔊 Sound on';
    });
    $('btn-help').addEventListener('click', () => {
      document.getElementById('help-panel').classList.toggle('hidden');
    });
    $('btn-close-results').addEventListener('click', () => {
      document.getElementById('results-panel').classList.add('hidden');
    });
    $('btn-keep-building').addEventListener('click', () => {
      document.getElementById('results-panel').classList.add('hidden');
    });
    $('btn-next-level').addEventListener('click', () => {
      document.getElementById('results-panel').classList.add('hidden');
      this.loadLevel((this.levelIndex + 1) % (LEVELS.length - 1));
    });
  }

  // --- level & mode ---------------------------------------------------------
  loadLevel(i) {
    this.levelIndex = i;
    const level = LEVELS[i];
    this.world.loadLevel(level);
    this.world.onWin = () => this.onWin();
    this.world.onExplode = () => { this.audio.boom(); this.renderer.flash = 1; };
    this.running = false;
    this.setMode('build');
    this.gravityFlipped = false;
    this.world.engine.gravityY = WORLD.gravity;
    document.getElementById('level-title').textContent = level.name;
    document.getElementById('level-blurb').textContent = level.blurb;
    document.getElementById('results-panel').classList.add('hidden');
    document.querySelectorAll('.level-btn').forEach((b, k) => {
      b.classList.toggle('active', k === i);
    });
    this.updateStats();
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'play') this.running = true;
    this.updateModeUI();
  }

  toggleRun() {
    if (this.mode === 'build') this.setMode('play');
    else this.running = !this.running;
    this.updateModeUI();
  }

  updateModeUI() {
    document.getElementById('btn-run').textContent =
      this.running ? '⏸ Pause (Space)' : '▶ Run (Space)';
    document.getElementById('btn-mode').textContent =
      this.mode === 'build' ? '🔨 Build mode — click to Play' : '▶ Play mode — click to Build';
    document.getElementById('mode-badge').textContent = this.mode === 'build' ? 'BUILD' : 'PLAY';
    document.getElementById('mode-badge').className =
      `mode-badge ${this.mode === 'build' ? 'build' : 'play'}`;
    document.getElementById('toolbar').classList.toggle('dimmed', this.mode !== 'build');
  }

  flipGravity() {
    this.gravityFlipped = !this.gravityFlipped;
    this.world.engine.gravityY = this.gravityFlipped ? -WORLD.gravity : WORLD.gravity;
    document.getElementById('btn-gravity').textContent =
      this.gravityFlipped ? '⬆ Gravity: UP' : '⬇ Gravity: DOWN';
    this.audio.click();
  }

  windGust() {
    this.world.engine.wind = (Math.random() > 0.5 ? 1 : -1) * 900;
    this.audio.click();
    this.flashHint('💨 Wind gust!');
  }

  toggleSlowMo() {
    this.slowMo = !this.slowMo;
    document.getElementById('btn-slowmo').classList.toggle('active', this.slowMo);
  }

  selectPart(key) {
    this.selectedPart = key;
    document.querySelectorAll('.tool-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.part === key);
    });
    document.getElementById('hint').textContent = PARTS[key].hint;
    this.audio.click();
  }

  // --- placement (called by input.js) ---------------------------------------
  placePlank(a, b, angle, part) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const body = this.world.spawnPart('plank', cx, cy, angle,
      { length: Math.min(320, Math.max(30, len)), material: part.material });
    if (body) { this.audio.click(); this.updateStats(); }
    return body;
  }

  placeCircle(p, part) {
    const body = this.world.spawnPart('circle', p.x, p.y, 0,
      { r: part.r, material: part.material });
    if (body) { this.audio.click(); this.updateStats(); }
    return body;
  }

  placeBox(p, part) {
    const body = this.world.spawnPart('box', p.x, p.y, this.input.ghostAngle,
      { w: part.w, h: part.h, material: part.material });
    if (body) { this.audio.click(); this.updateStats(); }
    return body;
  }

  placeBomb(p) {
    const body = this.world.spawnPart('bomb', p.x, p.y, 0, { r: 16 });
    if (body) { this.audio.click(); this.updateStats(); }
    return body;
  }

  placeLink(a, b, part) {
    const bodyA = this.bodyAt(a.x, a.y);
    const bodyB = this.bodyAt(b.x, b.y);
    const rest = Math.hypot(b.x - a.x, b.y - a.y);
    if (!bodyA && !bodyB) return null;
    const anchor = bodyA || this.makeAnchor(a.x, a.y);
    const target = bodyB || this.makeAnchor(b.x, b.y);
    const opts = part.kind === 'rope'
      ? { restLength: rest, stiffness: 0.95, breakable: true, breakForce: 6000 }
      : { restLength: rest * 0.8, stiffness: 0.55 };
    const joint = new Joint(anchor, target,
      a.x - anchor.x, a.y - anchor.y, b.x - target.x, b.y - target.y,
      part.kind, opts);
    joint.userPlaced = true;
    this.world.engine.addJoint(joint);
    this.world.partsUsed++;
    this.audio.click();
    this.updateStats();
    return joint;
  }

  // A tiny invisible static anchor so ropes/springs can tie to empty air.
  makeAnchor(x, y) {
    const anchor = makeCircle(x, y, 2, { isStatic: true, density: 1 });
    anchor.userPlaced = true;
    this.world.engine.addBody(anchor);
    return anchor;
  }

  deleteBody(b) {
    this.world.engine.removeBody(b);
    this.world.spawnDebris(b.x, b.y, '#aaaaaa', 6);
    this.audio.snap();
    this.updateStats();
  }

  clearUserParts() {
    for (const b of [...this.world.engine.bodies]) {
      if (b.userPlaced) this.world.engine.removeBody(b);
    }
    this.world.engine.joints = this.world.engine.joints.filter((j) => !j.userPlaced);
    this.world.partsUsed = 0;
    this.updateStats();
  }

  bodyAt(x, y) {
    let best = null, bestD = Infinity;
    for (const b of this.world.engine.bodies) {
      if (b.isStatic && b.label === '') {
        // Static scenery counts for anchoring only near its surface.
      }
      const d = Math.hypot(b.x - x, b.y - y);
      const reach = b.r + 12;
      if (d < reach && d < bestD) { best = b; bestD = d; }
    }
    return best;
  }

  // --- ghost preview ---------------------------------------------------------
  updateGhost(p, dragStart, angle, anchorPoint) {
    const part = PARTS[this.selectedPart];
    if (!part || this.mode !== 'build') { this.renderer.ghost = null; return; }
    if (part.kind === 'plank') {
      if (dragStart) {
        this.renderer.ghost = { kind: 'plank', x: dragStart.x, y: dragStart.y, x2: p.x, y2: p.y, valid: true };
      } else {
        this.renderer.ghost = { kind: 'plank', x: p.x - part.w / 2, y: p.y, x2: p.x + part.w / 2, y2: p.y, valid: true };
      }
    } else if (part.kind === 'circle' || part.kind === 'bomb') {
      this.renderer.ghost = { kind: part.kind, x: p.x, y: p.y, r: part.r, valid: true };
    } else if (part.kind === 'box') {
      this.renderer.ghost = { kind: 'box', x: p.x, y: p.y, w: part.w, h: part.h, angle, valid: true };
    } else if (part.kind === 'rope' || part.kind === 'spring') {
      const from = anchorPoint || dragStart || p;
      this.renderer.ghost = { kind: part.kind, x: from.x, y: from.y, x2: p.x, y2: p.y, valid: true };
    }
  }

  // --- win / stats ------------------------------------------------------------
  onWin() {
    this.audio.winChime();
    const panel = document.getElementById('results-panel');
    document.getElementById('results-title').textContent = '🎉 Goal reached!';
    document.getElementById('results-body').innerHTML =
      `<p><strong>${escapeHtml(this.world.levelName)}</strong> complete.</p>` +
      `<p>Parts used: <strong>${this.world.partsUsed}</strong> (par ${this.world.par || '—'})</p>` +
      `<p>Time: <strong>${this.world.wonAt.toFixed(1)}s</strong></p>` +
      `<p>Score: <strong>${this.world.score()}</strong></p>`;
    panel.classList.remove('hidden');
    this.updateStats();
  }

  updateStats() {
    document.getElementById('stat-parts').textContent = `Parts: ${this.world.partsUsed}`;
    document.getElementById('stat-bodies').textContent = `Bodies: ${this.world.engine.bodies.length}`;
    document.getElementById('stat-fps').textContent = `FPS: ${Math.round(this.fps)}`;
    document.getElementById('goal-line').textContent =
      this.world.goalText ? `🎯 ${this.world.goalText}` : 'Free play — build anything.';
  }

  flashHint(text) {
    const el = document.getElementById('hint');
    el.textContent = text;
    setTimeout(() => { el.textContent = PARTS[this.selectedPart].hint; }, 1600);
  }

  // --- main loop --------------------------------------------------------------
  start() {
    const loop = (t) => {
      requestAnimationFrame(loop);
      const now = t / 1000;
      let frame = now - this.lastTime;
      this.lastTime = now;
      if (frame > 0.25) frame = 0.25;
      this.fps = this.fps * 0.95 + (1 / Math.max(frame, 0.001)) * 0.05;
      const scale = this.slowMo ? 0.35 : 1;
      this.accumulator += frame * scale;
      let steps = 0;
      while (this.accumulator >= STEP && steps < 12) {
        this.world.step(STEP, this.running);
        this.accumulator -= STEP;
        steps++;
      }
      if (steps === 12) this.accumulator = 0;
      this.renderer.draw(this.world, this.mode, this.selectedPart);
      this.updateStatsThrottled(t);
    };
    requestAnimationFrame(loop);
  }

  updateStatsThrottled(t) {
    if (!this.lastStats || t - this.lastStats > 500) {
      this.lastStats = t;
      this.updateStats();
    }
  }
}

function toolIcon(key) {
  const icons = {
    beam: '▬', plank: '━', wheel: '◉', ball: '●',
    crate: '▣', rope: '〰', spring: '∿', bomb: '💣',
  };
  return icons[key] || '•';
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// Boot the game, then let shots.js take over if a ?shot= is present.
const game = new Game();
window.__tumbleworks = game; // debug/play-test handle: the live game instance
game.selectPart('beam');
game.start();
runShot(game);
