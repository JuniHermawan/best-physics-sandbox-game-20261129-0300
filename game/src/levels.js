// Tumbleworks levels — one job: the scripted demo scenes the screenshots and
// the play-test drive, plus the canned bridge the "goal" shot uses.
// Each builder receives a live Game and constructs a scene with its own API,
// so a screenshot is always a real render of the game's code.

// A sturdy bridge across the level-1 pit: a bottom deck of three planks
// resting on the ledges and the stone piers, a staggered top layer, and
// two balls rolling on the deck for motion.
export function buildDemoBridge(game) {
  const w = game.world;
  const plank = (x1, y1, x2, y2, height = 14) => {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    return w.spawnPart('plank', (x1 + x2) / 2, (y1 + y2) / 2, ang,
      { length: len, height, material: 'wood' });
  };
  plank(430, 636, 580, 636);
  plank(580, 636, 730, 636);
  plank(730, 636, 880, 636);
  // Staggered top layer, resting on the deck.
  plank(505, 624, 655, 624, 10);
  plank(655, 624, 805, 624, 10);
  // A rubber ball and a steel wheel rolling on the deck.
  w.spawnPart('circle', 580, 590, 0, { r: 18, material: 'rubber' });
  w.spawnPart('circle', 770, 585, 0, { r: 26, material: 'metal' });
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

// A tower mid-collapse: extra crates stacked on top of the level-2 tower,
// then the wrecking ball swings through them.
export function buildCollapseScene(game) {
  const w = game.world;
  // Pyramid extension on top of the existing tower (no overlaps: each new
  // crate rests exactly on the one below it).
  const spots = [[880, 414], [856, 370], [904, 370]];
  for (const [x, y] of spots) {
    w.spawnPart('box', x, y, 0, { w: 44, h: 44, material: 'stone' });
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
