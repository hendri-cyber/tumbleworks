// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game opens in BUILD mode with the Domino
// Run machine already loaded, so it is fun before the player builds anything.
//
// ?shot=cover|build|collapse|flight (with &seed=N) stages that scene instead
// of running the loop, paints it twice and sets window.__shotReady, so a
// screenshot is always the same frame for the same seed.
// window.__tumble exposes the live state for playtests: mode, score, chain,
// bell, hero position and how many bodies are moving.

import { BEST_KEY, GRAVITY_STOPS, STEP } from './config.js';
import { createWorld, launchWorld, resetWorld, stepWorld, wreckWorld } from './world.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld();
const renderer = createRenderer(canvas);

const ui = {
  ghost: { visible: false, x: 0, y: 0, partId: 'ball', angle: 0 },
  helpOpen: false,
  muted: false,
  mouse: { x: 0, y: 0 },
};

let best = 0;
try {
  best = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
} catch {
  best = 0;
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score lasts one visit.
  }
}

// ---- Sounds: tiny WebAudio synth, no files. A garnish; the game plays muted.
let audioCtx = null;
function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null) {
  if (ui.muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch {
    // Sound is never worth crashing the game over.
  }
}

function playEvent(event) {
  switch (event.type) {
    case 'launch':
      tone(520, 0.12, 'sine', 0.12, 780);
      break;
    case 'chain':
      tone(620 + event.count * 45, 0.09, 'sine', 0.12);
      break;
    case 'ding':
      tone(880, 0.35, 'sine', 0.16);
      tone(1318, 0.45, 'sine', 0.1);
      break;
    case 'boing':
      tone(180, 0.18, 'sine', 0.15, 640);
      break;
    case 'thud':
      tone(95, 0.12, 'triangle', 0.18, 48);
      break;
    case 'whoosh':
      tone(720, 0.25, 'sawtooth', 0.06, 170);
      break;
    case 'collapse':
      tone(220, 0.3, 'sawtooth', 0.1, 85);
      break;
    case 'wreck':
      tone(320, 0.15, 'triangle', 0.12, 160);
      break;
    default:
      break;
  }
}

function drainEvents() {
  while (world.events.length > 0) playEvent(world.events.shift());
  if (world.score > best) {
    best = world.score;
    saveBest(best);
  }
}

// ---- Commands the toolbar, top bar and keyboard all call.
const actions = {
  launch() {
    if (!world.running) {
      launchWorld(world);
      status.textContent = 'Machine running. Watch the chain.';
    }
  },
  launchOrPause() {
    if (!world.running) {
      launchWorld(world);
      status.textContent = 'Machine running. Watch the chain.';
    } else if (world.banner && world.banner.kind === 'bell') {
      resetWorld(world);
      launchWorld(world);
      status.textContent = 'Replaying the same machine.';
    } else {
      world.paused = !world.paused;
      status.textContent = world.paused ? 'Paused.' : 'Running.';
    }
  },
  reset() {
    resetWorld(world);
    status.textContent = 'Back to the built machine.';
  },
  wreck() {
    if (world.mode === 'wreck') {
      resetWorld(world);
      status.textContent = 'Back to build mode.';
    } else {
      wreckWorld(world);
      status.textContent = 'Wreck mode: drag the wrecking ball back and let go.';
    }
  },
  togglePause() {
    if (!world.running) return;
    world.paused = !world.paused;
    status.textContent = world.paused ? 'Paused.' : 'Running.';
  },
  toggleSlowmo() {
    world.slowmo = !world.slowmo;
    status.textContent = world.slowmo ? 'Slow motion on.' : 'Slow motion off.';
  },
  toggleMute() {
    ui.muted = !ui.muted;
    status.textContent = ui.muted ? 'Sound off.' : 'Sound on.';
  },
  toggleHelp() {
    ui.helpOpen = !ui.helpOpen;
  },
  cycleGravity() {
    const index = GRAVITY_STOPS.indexOf(world.gravityScale);
    const next = GRAVITY_STOPS[(index + 1) % GRAVITY_STOPS.length];
    world.gravityScale = next;
    status.textContent = `Gravity ${next.toFixed(1)}x.`;
  },
  setGravity(value) {
    world.gravityScale = value;
  },
  onPlace() {
    tone(1200, 0.04, 'square', 0.05);
  },
  onPreset() {
    tone(900, 0.06, 'square', 0.05);
  },
  onClear() {
    tone(500, 0.08, 'square', 0.05);
  },
};

createInput(canvas, world, ui, actions);

function describeState() {
  let moving = 0;
  for (const body of world.bodies) {
    if (body.staticBody) continue;
    let fastest = 0;
    for (const p of body.particles) {
      fastest = Math.max(fastest, Math.hypot(p.x - p.px, p.y - p.py));
    }
    if (fastest > 0.5) moving += 1;
  }
  return {
    mode: world.mode,
    running: world.running,
    paused: world.paused,
    score: world.score,
    chain: world.chain.size,
    bellRung: world.bellRung,
    parts: world.bodies.length,
    moving,
    hero: world.hero
      ? { x: world.hero.particles[0].x, y: world.hero.particles[0].y }
      : null,
    best,
  };
}

function runShot(name) {
  stageShot(name, world, ui);
  let painted = 0;
  function paint() {
    renderer.draw(world, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__tumble = describeState();
      window.__shotReady = true;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME) * (world.slowmo ? 0.25 : 1);
    last = now;
    if (world.running && !world.paused) {
      while (accumulator >= STEP) {
        stepWorld(world);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    drainEvents();
    renderer.draw(world, ui);
    window.__tumble = describeState();
    // Full live state for the headless playtest (positions, angles, the
    // selected part). Read-only from the page's point of view; the game
    // itself never reads it back.
    window.__world = world;
  }

  status.textContent = 'Tumbleworks. Domino Run loaded — press Space or LAUNCH to run it.';
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
