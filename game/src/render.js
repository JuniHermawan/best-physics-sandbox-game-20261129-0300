// Tumbleworks renderer — one job: draw the world on a canvas with materials
// that look built, not dumped: wood grain, metal bolts, stone speckle, plus
// particles, target zones, ghost placement previews and screen shake.

import { WORLD } from './config.js';

const SKY_TOP = '#1b2a4a';
const SKY_BOTTOM = '#3d5a80';
const GROUND_FILL = '#4a3b2c';
const GROUND_TOP = '#6b543a';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ghost = null; // {kind, x, y, x2, y2, angle, valid}
    this.flash = 0; // white flash on explosion, 0..1
    this.time = 0;
  }

  draw(world, mode, selectedPart) {
    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    this.time += 1 / 60;
    ctx.save();
    // Screen shake: translate by a decaying random offset.
    if (world.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    this.drawSky(ctx, w, h);
    this.drawTargetZones(ctx, world);
    this.drawJoints(ctx, world);
    for (const b of world.engine.bodies) this.drawBody(ctx, b);
    this.drawParticles(ctx, world);
    if (this.ghost && mode === 'build') this.drawGhost(ctx, this.ghost);
    ctx.restore();
    if (this.flash > 0.01) {
      ctx.fillStyle = `rgba(255,240,200,${this.flash * 0.55})`;
      ctx.fillRect(0, 0, w, h);
      this.flash *= 0.85;
    }
    this.drawVignette(ctx, w, h);
  }

  drawSky(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, SKY_TOP);
    g.addColorStop(1, SKY_BOTTOM);
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, w + 40, h + 40);
    // Distant hills and a moon, drawn in code so the scene needs no assets.
    ctx.fillStyle = 'rgba(20,32,58,0.55)';
    ctx.beginPath();
    ctx.moveTo(-20, 640);
    ctx.quadraticCurveTo(300, 520, 640, 620);
    ctx.quadraticCurveTo(980, 700, 1300, 560);
    ctx.lineTo(1300, 740); ctx.lineTo(-20, 740);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4ead2';
    ctx.beginPath(); ctx.arc(1120, 90, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(27,42,74,0.9)';
    ctx.beginPath(); ctx.arc(1108, 80, 8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1132, 100, 5, 0, Math.PI * 2); ctx.fill();
    // Stars.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 40; i++) {
      const sx = (i * 173) % 1280, sy = (i * 97) % 260;
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  drawTargetZones(ctx, world) {
    for (const t of world.targets) {
      const pulse = 0.5 + 0.3 * Math.sin(this.time * 3);
      ctx.save();
      ctx.strokeStyle = `rgba(120,255,140,${0.5 + pulse * 0.4})`;
      ctx.fillStyle = `rgba(80,255,120,${0.10 + pulse * 0.08})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.fillRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h);
      ctx.strokeRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#8aff9e';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t.label, t.x, t.y - t.h / 2 - 10);
      ctx.restore();
    }
  }

  drawJoints(ctx, world) {
    for (const j of world.engine.joints) {
      if (j.broken) continue;
      const a = j.anchorA(), b = j.anchorB();
      ctx.save();
      if (j.type === 'rope') {
        ctx.strokeStyle = '#d8c08a';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(a.x, a.y);
        // Sag a little so ropes read as rope, not wire.
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 + Math.hypot(b.x - a.x, b.y - a.y) * 0.04;
        ctx.quadraticCurveTo(mx, my, b.x, b.y);
        ctx.stroke();
      } else if (j.type === 'spring') {
        ctx.strokeStyle = '#c3cedb';
        ctx.lineWidth = 3;
        const segs = 8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        for (let i = 1; i < segs; i++) {
          const t = i / segs;
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t + (i % 2 === 0 ? -9 : 9);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#8d99a8';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      // Anchor bolts.
      ctx.fillStyle = '#5d6878';
      ctx.beginPath(); ctx.arc(a.x, a.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  drawBody(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.shape === 'circle') this.drawCircleBody(ctx, b);
    else this.drawPolyBody(ctx, b);
    ctx.restore();
  }

  drawCircleBody(ctx, b) {
    const r = b.r;
    if (b.material === 'bomb') {
      // Round bomb with a sparking fuse.
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#e86a6a'); g.addColorStop(1, '#7d1a1a');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4a0d0d'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#d8c08a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(8, -r - 10, 14, -r - 12); ctx.stroke();
      ctx.fillStyle = Math.random() > 0.5 ? '#ffdd55' : '#ff9933';
      ctx.beginPath(); ctx.arc(15, -r - 13, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 1);
      return;
    }
    const mat = materialColors(b.material);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.15, 0, 0, r);
    g.addColorStop(0, mat.light); g.addColorStop(0.7, mat.fill); g.addColorStop(1, mat.dark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = mat.dark; ctx.lineWidth = 2; ctx.stroke();
    // Spokes on wheels, highlight on balls — rotation must read.
    if (b.label === 'wrecking-ball' || b.material === 'metal') {
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); ctx.stroke();
      }
      ctx.fillStyle = '#2c3440';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.4, r * 0.28, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawPolyBody(ctx, b) {
    const vs = b.verts;
    const mat = materialColors(b.material);
    ctx.beginPath();
    ctx.moveTo(vs[0].x, vs[0].y);
    for (let i = 1; i < vs.length; i++) ctx.lineTo(vs[i].x, vs[i].y);
    ctx.closePath();
    if (b.isStatic && b.material === 'stone') {
      // Ground slabs: earthy top edge, dark body.
      ctx.fillStyle = GROUND_FILL;
      ctx.fill();
      ctx.fillStyle = GROUND_TOP;
      ctx.fillRect(vs[0].x, vs[0].y, vs[1].x - vs[0].x, 8);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let i = 0; i < 5; i++) {
        const px = vs[0].x + ((i * 137) % (vs[1].x - vs[0].x));
        ctx.fillRect(px, vs[0].y + 14, 4, 4);
      }
      return;
    }
    if (b.isStatic && b.material === 'metal') {
      // Crane masts and arms: dark steel, not a white pillar.
      ctx.fillStyle = '#4a5568';
      ctx.fill();
      ctx.strokeStyle = '#2c3440'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#6b7a90';
      ctx.fillRect(vs[0].x + 3, vs[0].y, Math.max(2, vs[1].x - vs[0].x - 6), 4);
      return;
    }
    const w = vs[1].x - vs[0].x, h = vs[2].y - vs[1].y;
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, mat.light); g.addColorStop(0.5, mat.fill); g.addColorStop(1, mat.dark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = mat.dark; ctx.lineWidth = 2; ctx.stroke();
    if (b.material === 'wood') {
      // Grain lines along the plank.
      ctx.strokeStyle = 'rgba(90,55,20,0.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 6, -h * 0.18); ctx.lineTo(w / 2 - 6, -h * 0.18);
      ctx.moveTo(-w / 2 + 6, h * 0.22); ctx.lineTo(w / 2 - 6, h * 0.22);
      ctx.stroke();
      // End bolts.
      ctx.fillStyle = '#5d3a16';
      ctx.beginPath(); ctx.arc(-w / 2 + 9, 0, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(w / 2 - 9, 0, 2.5, 0, Math.PI * 2); ctx.fill();
    } else if (b.material === 'stone') {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < 4; i++) {
        const px = -w / 2 + 8 + ((i * 31) % Math.max(1, w - 16));
        const py = -h / 2 + 8 + ((i * 17) % Math.max(1, h - 16));
        ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1;
      ctx.strokeRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
    } else if (b.material === 'metal') {
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(-w / 2 + 3, -h / 2 + 2, w - 6, 4);
      ctx.fillStyle = '#2c3440';
      for (const sx of [-1, 1]) {
        ctx.beginPath(); ctx.arc(sx * (w / 2 - 8), 0, 3, 0, Math.PI * 2); ctx.fill();
      }
    } else if (b.material === 'rubber') {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(-w / 2 + 4, -h / 2 + 3, w - 8, 5);
    }
  }

  drawParticles(ctx, world) {
    for (const p of world.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawGhost(ctx, g) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = g.valid ? '#8aff9e' : '#ff6a6a';
    ctx.fillStyle = g.valid ? 'rgba(140,255,160,0.25)' : 'rgba(255,100,100,0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (g.kind === 'circle' || g.kind === 'bomb') {
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else if (g.kind === 'box') {
      ctx.translate(g.x, g.y); ctx.rotate(g.angle);
      ctx.fillRect(-g.w / 2, -g.h / 2, g.w, g.h);
      ctx.strokeRect(-g.w / 2, -g.h / 2, g.w, g.h);
    } else if (g.kind === 'plank') {
      const dx = g.x2 - g.x, dy = g.y2 - g.y;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      ctx.translate(g.x, g.y); ctx.rotate(ang);
      ctx.fillRect(0, -7, len, 14);
      ctx.strokeRect(0, -7, len, 14);
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
    } else if (g.kind === 'rope' || g.kind === 'spring') {
      ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(g.x2, g.y2); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(g.x, g.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(g.x2, g.y2, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawVignette(ctx, w, h) {
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, h * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

function materialColors(material) {
  switch (material) {
    case 'wood': return { fill: '#b07a3e', dark: '#8a5c28', light: '#d9a05f' };
    case 'metal': return { fill: '#8d99a8', dark: '#5d6878', light: '#c3cedb' };
    case 'stone': return { fill: '#9a938a', dark: '#6f6960', light: '#c2bcb2' };
    case 'rubber': return { fill: '#e0533d', dark: '#a93424', light: '#f28a6d' };
    case 'bomb': return { fill: '#c22e2e', dark: '#7d1a1a', light: '#e86a6a' };
    default: return { fill: '#888888', dark: '#555555', light: '#bbbbbb' };
  }
}
