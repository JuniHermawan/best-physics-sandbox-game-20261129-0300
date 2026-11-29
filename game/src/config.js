// Tumbleworks — configuration: tuning constants, part catalogue and level data.
// One job: every number the rest of the game reads lives here, so tuning never
// means hunting through the engine.

export const WORLD = {
  width: 1280,
  height: 720,
  groundY: 640,
  gravity: 980, // px / s^2, downward
  maxBodies: 220,
  maxParticles: 600,
  stepHz: 120, // fixed physics steps per second
  solverIterations: 10,
  airDrag: 0.12,
  angularDrag: 0.25,
};

// Catalogue of parts the build toolbar offers. `cost` is the score cost of one
// placement; `kind` is the shape the physics engine builds.
export const PARTS = {
  beam:    { label: 'Beam',    kind: 'plank',  w: 120, h: 16, material: 'wood',  cost: 10, hint: 'Drag to set length & angle' },
  plank:   { label: 'Plank',   kind: 'plank',  w: 80,  h: 12, material: 'wood',  cost: 6,  hint: 'Drag to set length & angle' },
  wheel:   { label: 'Wheel',   kind: 'circle', r: 26, material: 'metal', cost: 8,  hint: 'Click to drop a rolling wheel' },
  ball:    { label: 'Ball',    kind: 'circle', r: 18, material: 'rubber', cost: 5, hint: 'Click to drop a bouncy ball' },
  crate:   { label: 'Crate',   kind: 'box',    w: 44, h: 44, material: 'stone', cost: 7,  hint: 'Click to drop a heavy crate' },
  rope:    { label: 'Rope',    kind: 'rope',   material: 'rope', cost: 4,  hint: 'Drag from an anchor to a body' },
  spring:  { label: 'Spring',  kind: 'spring', material: 'metal', cost: 9, hint: 'Drag between two points' },
  bomb:    { label: 'Explosive', kind: 'bomb', r: 16, material: 'bomb', cost: 12, hint: 'Click to place, it blows on Play' },
};

export const MATERIALS = {
  wood:   { density: 0.0016, restitution: 0.15, friction: 0.55, fill: '#b07a3e', dark: '#8a5c28', light: '#d9a05f' },
  metal:  { density: 0.0032, restitution: 0.25, friction: 0.35, fill: '#8d99a8', dark: '#5d6878', light: '#c3cedb' },
  stone:  { density: 0.0040, restitution: 0.05, friction: 0.70, fill: '#9a938a', dark: '#6f6960', light: '#c2bcb2' },
  rubber: { density: 0.0012, restitution: 0.72, friction: 0.60, fill: '#e0533d', dark: '#a93424', light: '#f28a6d' },
  rope:   { density: 0.0004, restitution: 0.0,  friction: 0.40, fill: '#d8c08a', dark: '#a98f55', light: '#efe0b0' },
  bomb:   { density: 0.0020, restitution: 0.20, friction: 0.50, fill: '#c22e2e', dark: '#7d1a1a', light: '#e86a6a' },
};

// The three challenge levels. Each level is a function that receives a fresh
// World and populates its static scenery, spawn points and win condition.
export const LEVELS = [
  {
    id: 'bridge',
    name: '1 · Bridge the Gap',
    blurb: 'Build a bridge over the pit so the steel ball rolls into the glowing target zone.',
    par: 6, // par parts for a perfect score
    goalText: 'Roll the steel ball into the target zone',
  },
  {
    id: 'topple',
    name: '2 · Topple the Tower',
    blurb: 'Swing the wrecking ball and flatten the tower — no crate left stacked on another.',
    par: 1,
    goalText: 'Flatten the tower: no crate left stacked',
  },
  {
    id: 'launch',
    name: '3 · Launch the Payload',
    blurb: 'Use springs, ropes and explosives to lob the payload into the target zone.',
    par: 4,
    goalText: 'Land the payload ball inside the target zone',
  },
  {
    id: 'sandbox',
    name: 'Free Play · Sandbox',
    blurb: 'No goal, no limits — build machines, towers and chain reactions.',
    par: 0,
    goalText: '',
  },
];
