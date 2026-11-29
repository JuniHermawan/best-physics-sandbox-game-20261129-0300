// Tumbleworks shots — one job: scripted demo scenes for reproducible
// screenshots. Reads ?shot=<name> from the URL, builds a scene with the
// game's own placement API, steps the simulation a fixed number of frames,
// then sets window.__shotReady so the screenshot tool knows the frame is set.
// Nothing here draws anything itself: every pixel comes from render.js.

import { WORLD } from './config.js';
import { buildDemoBridge, buildHalfBridge, buildCollapseScene, buildGoalScene } from './levels.js';

const STEP = 1 / WORLD.stepHz;

function stepWorld(game, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) game.world.step(STEP, true);
}

export function runShot(game) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return;
  window.__shotReady = false;

  // Let the page finish its first paint, then build the scene.
  setTimeout(() => {
    game.running = false;
    if (shot === 'cover') {
      game.loadLevel(0);
      buildDemoBridge(game);
      game.setMode('play');
      stepWorld(game, 1.6); // bridge built, balls mid-roll, structure in motion
      game.running = true;
    } else if (shot === 'collapse') {
      game.loadLevel(1);
      buildCollapseScene(game);
      game.setMode('play');
      stepWorld(game, 2.2); // wrecking ball swung through, tower mid-topple
      game.running = true;
    } else if (shot === 'build') {
      game.loadLevel(0);
      buildHalfBridge(game);
      game.setMode('build');
      game.selectPart('beam');
      // A ghost preview of the next plank, mid-drag, so the shot shows
      // placement in progress.
      game.renderer.ghost = { kind: 'plank', x: 660, y: 636, x2: 830, y2: 636, valid: true };
      game.running = false;
    } else if (shot === 'goal') {
      game.loadLevel(0);
      buildGoalScene(game);
      game.setMode('play');
      // Step until the steel ball reaches the target zone (or 6s max).
      for (let i = 0; i < 6 / STEP; i++) {
        game.world.step(STEP, true);
        if (game.world.won) break;
      }
      game.running = false;
    }
    // One render pass happens on the next animation frame; mark ready then.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { window.__shotReady = true; });
    });
  }, 300);
}
