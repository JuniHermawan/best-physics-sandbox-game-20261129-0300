// Tumbleworks input — one job: turn mouse and keyboard into game actions.
// Build mode: click a part, click or drag on the canvas to place it, R rotates
// the ghost, right-click deletes. Play mode: drag bodies around, Space pauses.

import { PARTS } from './config.js';

export class Input {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game; // main.js Game object
    this.mouse = { x: 0, y: 0, down: false };
    this.dragStart = null; // {x, y} where a drag-placement began
    this.draggingBody = null;
    this.ghostAngle = 0;
    this.ropeAnchor = null; // body the rope/spring started on
    canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
    window.addEventListener('mouseup', (e) => this.onMouseUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
  }

  canvasPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  }

  onMouseDown(e) {
    const p = this.canvasPos(e);
    this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.down = true;
    const game = this.game;
    if (e.button === 2) { // right-click deletes the body under the cursor
      const b = game.bodyAt(p.x, p.y);
      if (b && !b.isStatic) { game.deleteBody(b); }
      return;
    }
    if (game.mode === 'play') {
      // Grab a body and fling it.
      const b = game.bodyAt(p.x, p.y);
      if (b && !b.isStatic) {
        this.draggingBody = b;
        this.dragStart = p;
        this.lastDrag = p;
      }
      return;
    }
    // Build mode.
    const part = PARTS[game.selectedPart];
    if (!part) return;
    this.dragStart = p;
    if (part.kind === 'rope' || part.kind === 'spring') {
      const b = game.bodyAt(p.x, p.y);
      this.ropeAnchor = b || null;
      this.ropeAnchorPoint = b ? { x: p.x, y: p.y } : { x: p.x, y: p.y };
    }
  }

  onMouseMove(e) {
    const p = this.canvasPos(e);
    this.mouse.x = p.x; this.mouse.y = p.y;
    const game = this.game;
    if (this.draggingBody && game.mode === 'play') {
      // Fling: velocity follows the pointer.
      const b = this.draggingBody;
      const k = 14;
      b.vx = (p.x - this.lastDrag.x) * k;
      b.vy = (p.y - this.lastDrag.y) * k;
      b.x = p.x; b.y = p.y;
      this.lastDrag = p;
      return;
    }
    game.updateGhost(p, this.dragStart, this.ghostAngle, this.ropeAnchorPoint);
  }

  onMouseUp(e) {
    const p = this.canvasPos(e);
    this.mouse.down = false;
    const game = this.game;
    if (this.draggingBody) {
      this.draggingBody = null;
      this.dragStart = null;
      return;
    }
    if (game.mode !== 'build' || !this.dragStart) return;
    const part = PARTS[game.selectedPart];
    if (!part) return;
    const start = this.dragStart;
    const dist = Math.hypot(p.x - start.x, p.y - start.y);
    if (part.kind === 'plank') {
      if (dist > 24) {
        const ang = Math.atan2(p.y - start.y, p.x - start.x);
        game.placePlank(start, p, ang, part);
      } else {
        game.placePlank({ x: start.x - part.w / 2, y: start.y },
          { x: start.x + part.w / 2, y: start.y }, 0, part);
      }
    } else if (part.kind === 'circle') {
      game.placeCircle(start, part);
    } else if (part.kind === 'box') {
      game.placeBox(start, part);
    } else if (part.kind === 'bomb') {
      game.placeBomb(start);
    } else if (part.kind === 'rope' || part.kind === 'spring') {
      if (dist > 30) game.placeLink(start, p, part);
    }
    this.dragStart = null;
    this.ropeAnchor = null;
    game.updateGhost(p, null, this.ghostAngle, null);
  }

  onKeyDown(e) {
    const game = this.game;
    if (e.key === ' ' && e.target === document.body) {
      e.preventDefault();
      game.toggleRun();
    } else if (e.key === 'r' || e.key === 'R') {
      this.ghostAngle += Math.PI / 12; // rotate the ghost 15 degrees
    } else if (e.key === 'b' || e.key === 'B') {
      game.setMode(game.mode === 'build' ? 'play' : 'build');
    } else if (e.key === 'g' || e.key === 'G') {
      game.flipGravity();
    } else if (e.key === 'w' || e.key === 'W') {
      game.windGust();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      const b = game.bodyAt(this.mouse.x, this.mouse.y);
      if (b && !b.isStatic) game.deleteBody(b);
    } else if (e.key >= '1' && e.key <= '8') {
      const names = Object.keys(PARTS);
      const name = names[Number(e.key) - 1];
      if (name) game.selectPart(name);
    } else if (e.key === 'Escape') {
      game.setMode('build');
    }
  }
}
