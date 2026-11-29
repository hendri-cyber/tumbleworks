// The scene: bodies, static segments, mode, score and the chain. This module
// owns the game rules on top of the physics engine: what a launch does, how
// springs and launchers fire, when the bell rings, what counts as a chain link,
// and when a collapse is declared. It also owns the three starter machines and
// the launch snapshot that RESET restores.
//
// The world never reads the clock: every step is one fixed 1/60 s step, so a
// staged screenshot stepped N times always shows the same frame.

import { FIELD, GROUND_Y, STEP } from './config.js';
import { createSeededRandom } from './random.js';
import { bodySpeed, stepPhysics } from './physics.js';
import { makePart } from './parts.js';

/** A static line bodies bounce and roll on: ground, walls, ceiling, ramps. */
function worldSegment(x1, y1, x2, y2, friction, restitution) {
  return { x1, y1, x2, y2, friction, restitution };
}

export function createWorld() {
  const world = {
    bodies: [],
    segments: [],
    mode: 'build',
    running: false,
    paused: false,
    slowmo: false,
    gravityScale: 1,
    chain: new Set(),
    chainOrder: [],
    score: 0,
    partsUsed: 0,
    hero: null,
    bellRung: false,
    banner: null,
    collapseShown: false,
    dust: [],
    dustRng: createSeededRandom(11),
    events: [],
    snapshot: null,
    selectedPart: 'ball',
    selectedBody: null,
    eraser: false,
    time: 0,
    lastThud: -1,
  };
  rebuildSegments(world);
  loadPreset(world, 'domino');
  return world;
}

/** Rebuild the static segments: room walls plus one segment per ramp part. */
export function rebuildSegments(world) {
  world.segments = [
    worldSegment(FIELD.x, GROUND_Y, FIELD.x + FIELD.width, GROUND_Y, 0.01, 0.35),
    worldSegment(FIELD.x, FIELD.y, FIELD.x, GROUND_Y, 0, 0.3),
    worldSegment(FIELD.x + FIELD.width, FIELD.y, FIELD.x + FIELD.width, GROUND_Y, 0, 0.3),
    worldSegment(FIELD.x, FIELD.y, FIELD.x + FIELD.width, FIELD.y, 0, 0.3),
  ];
  for (const body of world.bodies) {
    if (body.partId === 'ramp') world.segments.push(body.data.segment);
  }
}

/** Add a part body to the world and refresh the static segments. */
export function addBody(world, body) {
  world.bodies.push(body);
  rebuildSegments(world);
  return body;
}

/** Remove a body (and its ramp segment) from the world. */
export function removeBody(world, body) {
  const index = world.bodies.indexOf(body);
  if (index !== -1) world.bodies.splice(index, 1);
  if (world.selectedBody === body) world.selectedBody = null;
  if (world.hero === body) world.hero = null;
  rebuildSegments(world);
}

/** The body whose centre is nearest to (x, y) within `within` pixels, if any. */
export function bodyAt(world, x, y, within = 40) {
  let best = null;
  let bestDist = within;
  for (const body of world.bodies) {
    for (const p of body.particles) {
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = body;
      }
    }
  }
  return best;
}

/** Empty the world back to bare walls and ground. */
export function clearWorld(world) {
  world.bodies = [];
  world.chain = new Set();
  world.chainOrder = [];
  world.score = 0;
  world.partsUsed = 0;
  world.hero = null;
  world.bellRung = false;
  world.banner = null;
  world.collapseShown = false;
  world.dust = [];
  world.snapshot = null;
  world.selectedBody = null;
  world.mode = 'build';
  world.running = false;
  world.paused = false;
  rebuildSegments(world);
}

/** Load one of the three starter machines, ready to build on. */
export function loadPreset(world, name) {
  clearWorld(world);
  if (name === 'domino') buildDominoRun(world);
  else if (name === 'pendulum') buildPendulumDrop(world);
  else if (name === 'tower') buildTowerSmash(world);
  world.mode = 'build';
}

/** Domino Run: ball down a ramp, through three dominoes, into the goal bell. */
function buildDominoRun(world) {
  // The ramp ends 45 px above the ground, so the ball lands rolling and runs
  // straight through the domino row instead of flying over it.
  addBody(world, makePart('ramp', 330, 560, 0));
  addBody(world, makePart('ball', 270, 450, 0));
  for (let i = 0; i < 3; i += 1) {
    // Spaced 60 px apart — just under the domino height — so each falling
    // domino tips the next one without landing flat on top of it and
    // bouncing back the way it came.
    // Standing parts start 1 px above the ground: a corner born exactly on
    // the ground line has no side to be pushed to.
    addBody(world, makePart('domino', 470 + i * 60, GROUND_Y - 33, 0));
  }
  // The bell sits low at the end of the row: the last domino falls onto it,
  // and the ball rolls into it too. A spring after the row was a trap — a
  // slow ball bounced on it in place instead of reaching the bell.
  addBody(world, makePart('pendulum', 900, 110, 0));
  addBody(world, makePart('bell', 640, 652, 0));
}

/** Pendulum Drop: a swinging ball smashes a box tower into a domino row. */
function buildPendulumDrop(world) {
  addBody(world, makePart('pendulum', 620, 100, 0));
  for (let col = 0; col < 3; col += 1) {
    for (let row = 0; row < 2; row += 1) {
      addBody(world, makePart('box', 720 + col * 48, GROUND_Y - 24 - row * 46, 0));
    }
  }
  for (let i = 0; i < 3; i += 1) {
    addBody(world, makePart('domino', 860 + i * 30, GROUND_Y - 33, 0));
  }
  addBody(world, makePart('spring', 1000, GROUND_Y - 8, 0));
  addBody(world, makePart('bell', 1150, 640, 0));
}

/** Tower Smash: a twelve-box tower waiting for the wrecking ball. */
function buildTowerSmash(world) {
  // Boxes are 46 px with 5 px corner circles, so a grid tighter than 56 px
  // overlaps the corners and the tower explodes on its own. 58 px leaves
  // the stack standing until the wrecking ball arrives.
  for (let col = 0; col < 3; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      addBody(world, makePart('box', 740 + col * 58, GROUND_Y - 24 - row * 58, 0));
    }
  }
  for (let i = 0; i < 3; i += 1) {
    addBody(world, makePart('domino', 950 + i * 30, GROUND_Y - 33, 0));
  }
  // Long chain: the ball hangs at tower mid-height and swings into it.
  addBody(world, makePart('wreck', 560, 564, 0));
  addBody(world, makePart('spring', 1050, GROUND_Y - 8, 0));
  addBody(world, makePart('bell', 1150, 640, 0));
}

/** The flight scene for the staged screenshot: launcher, spring, bell. */
export function buildFlightScene(world) {
  clearWorld(world);
  addBody(world, makePart('launcher', 330, GROUND_Y - 22, 0));
  addBody(world, makePart('spring', 700, GROUND_Y - 8, 0));
  addBody(world, makePart('ball', 700, 520, 0));
  addBody(world, makePart('bell', 1010, 600, 0));
  world.mode = 'launch';
}

/** Remember every body's position, so RESET can put the machine back. */
function takeSnapshot(world) {
  return world.bodies.map((body) => ({
    body,
    particles: body.particles.map((p) => ({ x: p.x, y: p.y, px: p.px, py: p.py })),
    data: JSON.parse(JSON.stringify(body.data)),
  }));
}

function restoreSnapshot(world) {
  if (!world.snapshot) return;
  for (const saved of world.snapshot) {
    saved.particles.forEach((pos, i) => {
      const p = saved.body.particles[i];
      p.x = pos.x;
      p.y = pos.y;
      p.px = pos.px;
      p.py = pos.py;
    });
    saved.body.data = JSON.parse(JSON.stringify(saved.data));
    saved.body.sleeping = false;
    saved.body.sleepFrames = 0;
  }
}

/** Start the machine running: snapshot it, pick the hero ball, fire launchers. */
export function launchWorld(world) {
  if (world.running) return;
  world.snapshot = takeSnapshot(world);
  world.chain = new Set();
  world.chainOrder = [];
  world.score = 0;
  world.partsUsed = world.bodies.length;
  world.bellRung = false;
  world.banner = null;
  world.collapseShown = false;
  world.dust = [];
  world.hero = world.bodies.find((b) => b.partId === 'ball') ?? null;
  world.mode = 'launch';
  world.running = true;
  world.paused = false;
  for (const body of world.bodies) {
    if (body.partId === 'launcher' && !body.data.fired) {
      fireLauncher(world, body);
    }
  }
  world.events.push({ type: 'launch' });
}

/** Fire one launcher: a ball leaves the muzzle at 45 degrees. */
function fireLauncher(world, launcher) {
  launcher.data.fired = true;
  const angle = launcher.data.angle;
  const muzzleX = launcher.particles[0].x + Math.cos(angle) * 34;
  const muzzleY = launcher.particles[0].y + Math.sin(angle) * 34;
  const speed = 980;
  const vx = (Math.cos(angle) * speed) / 60;
  const vy = (Math.sin(angle) * speed) / 60;
  const ball = makePart('ball', muzzleX, muzzleY, 0);
  const p = ball.particles[0];
  p.px = p.x - vx;
  p.py = p.y - vy;
  addBody(world, ball);
  if (!world.hero) world.hero = ball;
  world.events.push({ type: 'whoosh' });
}

/** Put the machine back the way it was before LAUNCH. */
export function resetWorld(world) {
  restoreSnapshot(world);
  world.chain = new Set();
  world.chainOrder = [];
  world.score = 0;
  world.bellRung = false;
  world.banner = null;
  world.collapseShown = false;
  world.dust = [];
  world.mode = 'build';
  world.running = false;
  world.paused = false;
  world.time = 0;
}

/** Enter wreck mode: the sim runs and the wrecking ball is the tool. */
export function wreckWorld(world) {
  if (!world.bodies.some((b) => b.partId === 'wreck')) {
    addBody(world, makePart('wreck', 740, 64, 0));
  }
  if (!world.running) {
    world.snapshot = takeSnapshot(world);
    world.partsUsed = world.bodies.length;
  }
  world.mode = 'wreck';
  world.running = true;
  world.paused = false;
  world.events.push({ type: 'wreck' });
}

/** One fixed step of the game on top of one fixed step of the physics. */
export function stepWorld(world) {
  if (!world.running || world.paused) return;
  world.time += STEP;
  const contacts = stepPhysics(world);
  const hero = world.hero;

  // The chain propagates: a part the hero touched counts, and so does any
  // part a counted part then touches — that is what a chain reaction is.
  // The hero seeds the chain at launch. In wreck mode there is no hero
  // ball, so the wrecking ball itself seeds it.
  if (hero) world.chain.add(hero.instanceId);
  else {
    const wreck = world.bodies.find((b) => b.partId === 'wreck');
    if (wreck && world.mode === 'wreck') world.chain.add(wreck.instanceId);
  }
  for (const [a, b] of contacts) {
    if (!b) continue;
    const aIn = world.chain.has(a.instanceId);
    const bIn = world.chain.has(b.instanceId);
    let added = null;
    if (aIn && !bIn) added = b;
    else if (bIn && !aIn) added = a;
    if (added && !world.chain.has(added.instanceId)) {
      world.chain.add(added.instanceId);
      world.chainOrder.push(added.partId);
      world.events.push({ type: 'chain', count: world.chain.size });
      // A domino or box the chain reaches tips away from what hit it:
      // the top corners get a shove, gravity does the rest. Without it the
      // ball spends its whole speed shoving a grippy domino along the floor.
      if ((added.partId === 'domino' || added.partId === 'box') && added.particles.length >= 4) {
        const from = aIn ? a : b;
        const fromX = from.particles[0].x;
        const centre = (added.particles[0].x + added.particles[1].x) / 2;
        const dir = fromX <= centre ? 1 : -1;
        // A strong shove: the ball hits a domino near its base, which would
        // tip it back toward the ball. The top has to outrun the base, so
        // the base is planted for one step while the top is shoved.
        for (let i = 0; i < 2; i += 1) {
          const top = added.particles[i];
          top.px = top.x - dir * 6;
        }
        for (let i = 2; i < 4; i += 1) {
          const base = added.particles[i];
          base.px = base.x;
          base.py = base.y;
        }
        // Remember which way it was hit: the shove below keeps pushing the
        // top that way until the piece is clearly falling.
        added.data.tipDir = dir;
        added.sleeping = false;
        added.sleepFrames = 0;
      }
    }
  }

  // Keep tipping: a domino the chain reached keeps getting its top pushed
  // the way it was hit until it is clearly falling (top 40 px past base).
  // A one-off shove loses to the ball shoving the base along the floor.
  for (const body of world.bodies) {
    if (
      (body.partId !== 'domino' && body.partId !== 'box') ||
      !world.chain.has(body.instanceId) ||
      body.data.tipDir === undefined ||
      body.particles.length < 4
    ) {
      continue;
    }
    const topMidX = (body.particles[0].x + body.particles[1].x) / 2;
    const baseMidX = (body.particles[2].x + body.particles[3].x) / 2;
    if (Math.abs(topMidX - baseMidX) >= 40) continue;
    for (let i = 0; i < 2; i += 1) {
      const top = body.particles[i];
      const vx = top.x - top.px;
      if (body.data.tipDir * vx < 6) top.px -= body.data.tipDir * 0.8;
    }
  }

  for (const body of world.bodies) {
    if (body.partId === 'spring') runSpring(world, body);
    if (body.partId === 'bell') runBell(world, body);
    if (body.data.squash > 0) body.data.squash = Math.max(0, body.data.squash - 0.05);
  }

  let moving = 0;
  for (const body of world.bodies) {
    if (!body.staticBody && bodySpeed(body) > 2) moving += 1;
  }
  if (moving >= 5 && !world.collapseShown) {
    world.collapseShown = true;
    world.banner = { kind: 'collapse', text: 'COLLAPSE!', at: world.time };
    world.events.push({ type: 'collapse' });
    for (const body of world.bodies) {
      if (!body.staticBody && bodySpeed(body) > 2) {
        spawnDust(world, body.particles[0].x, body.particles[0].y, 6);
      }
    }
  }

  if (world.time - world.lastThud > 0.12) {
    for (const [a, b] of contacts) {
      if ((a && bodySpeed(a) > 6) || (b && bodySpeed(b) > 6)) {
        world.events.push({ type: 'thud' });
        world.lastThud = world.time;
        break;
      }
    }
  }

  world.score = world.chain.size * 10 + world.partsUsed * 5 + (world.bellRung ? 100 : 0);
  // Banners are transient: they show for two and a half seconds, then clear.
  if (world.banner && world.time - world.banner.at > 2.5) world.banner = null;
  updateDust(world);
}

/** A spring pad throws anything landing on it straight up. */
function runSpring(world, spring) {
  const pad = spring.particles[0];
  const top = pad.y - 8;
  if (spring.data.cooldown > 0) {
    spring.data.cooldown -= 1;
    return;
  }
  for (const body of world.bodies) {
    if (body.staticBody || body === spring) continue;
    for (const p of body.particles) {
      const falling = p.y - p.py > 0;
      if (
        falling &&
        Math.abs(p.x - pad.x) < 30 &&
        p.y > top - 20 &&
        p.y < top + 8
      ) {
        const vx = p.x - p.px;
        // Launch onward, never backward: a ball creeping back off a pile has
        // a small negative vx, and launching it backward would undo the run.
        const dir = vx < -1 ? -1 : 1;
        // Up, and onward: a slow ball must leave the pad toward the side it
        // came from, or it bounces on the spot forever.
        p.py = p.y + 9.4;
        p.px = p.x - dir * Math.max(Math.abs(vx) * 0.95, 2.5);
        spring.data.squash = 1;
        spring.data.cooldown = 12;
        world.events.push({ type: 'boing' });
        return;
      }
    }
  }
}

/** The goal bell rings when any moving part touches it. */
function runBell(world, bell) {
  if (bell.data.rung) return;
  const centre = bell.particles[0];
  for (const body of world.bodies) {
    if (body.staticBody) continue;
    for (const p of body.particles) {
      const dist = Math.hypot(p.x - centre.x, p.y - centre.y);
      if (dist < bell.data.radius + p.radius) {
        bell.data.rung = true;
        world.bellRung = true;
        world.banner = { kind: 'bell', text: 'DING!', at: world.time };
        world.events.push({ type: 'ding' });
        return;
      }
    }
  }
}

/** A puff of dust at (x, y), drawn from the seeded random stream. */
export function spawnDust(world, x, y, count) {
  for (let i = 0; i < count; i += 1) {
    world.dust.push({
      x,
      y,
      vx: (world.dustRng() - 0.5) * 3,
      vy: -world.dustRng() * 2.5,
      life: 0.6 + world.dustRng() * 0.4,
    });
  }
}

function updateDust(world) {
  for (const d of world.dust) {
    d.x += d.vx;
    d.y += d.vy;
    d.vy += 0.06;
    d.life -= 1 / 60;
  }
  world.dust = world.dust.filter((d) => d.life > 0);
}

/** Reset the cosmetic random stream, so staged dust repeats exactly. */
export function resetDust(world) {
  world.dustRng = createSeededRandom(11);
  world.dust = [];
}

/** A ball the player can grab: the hero, or the wrecking ball in wreck mode. */
export function grabbableBody(world) {
  if (world.mode === 'wreck') {
    return world.bodies.find((b) => b.partId === 'wreck') ?? null;
  }
  return world.hero;
}
