// Tumbleworks levels — one job: the scripted demo scenes the screenshots and
// the play-test drive, plus the canned bridge the "goal" shot uses.
// Each builder receives a live Game and constructs a scene with its own API,
// so a screenshot is always a real render of the game's code.

import { PARTS } from './config.js';

// A sturdy bridge across the level-1 pit: three planks, two support beams.
export function buildDemoBridge(game) {
  const w = game.world;
  const plank = (x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    const body = w.spawnPart('plank', cx, cy, ang, { length: len, material: 'wood' });
    return body;
  };
  plank(430, 636, 580, 636);
  plank(580, 636, 730, 636);
  plank(730, 636, 880, 636);
  // A diagonal brace under the middle span.
  plank(560, 636, 640, 700);
  plank(700, 636, 640, 700);
  // A couple of balls and a wheel rolling on the deck for motion.
  w.spawnPart('circle', 520, 560, 0, { r: 18, material: 'rubber' });
  w.spawnPart('circle', 700, 560, 0, { r: 26, material: 'metal' });
  return w;
}

// A half-built bridge plus a ghost preview — the "build" screenshot.
export function buildHalfBridge(game) {
  const w = game.world;
  const plank = (x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    w.spawnPart('plank', (x1 + x2) / 2, (y1 + y2) / 2, ang, { length: len, material: 'wood' });
  };
  plank(430, 636, 580, 636);
  plank(580, 636, 660, 636);
  return w;
}

// A tower mid-collapse: crates stacked, wrecking ball swung into them.
export function buildCollapseScene(game) {
  const w = game.world;
  // Extra crates stacked high on the platform, then the wrecking ball.
  const mat = { material: 'stone' };
  const spots = [[880, 546], [928, 546], [880, 502], [928, 502], [904, 458], [880, 414]];
  for (const [x, y] of spots) {
    w.spawnPart('box', x, y, 0, { w: 44, h: 44, ...mat });
  }
  return w;
}

// A finished bridge with the steel ball already rolling into the target.
export function buildGoalScene(game) {
  buildDemoBridge(game);
  const w = game.world;
  const ball = w.payload;
  if (ball) {
    ball.x = 1000; ball.y = 590;
    ball.vx = 120; ball.vy = 0;
  }
  return w;
}
