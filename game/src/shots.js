// The staged screenshots behind ?shot=cover|build|collapse|flight. Each one
// builds a fixed scene from the real presets, steps the real physics a fixed
// number of times, and returns the screen to draw — so the frame is what a
// short session of the game really looks like, and the same seed always gives
// the same frame. No shot is composited or edited: it is the game, mid-play.
//
// Step counts were tuned by looking at the frames: the cover catches the ball
// on the ramp with dominoes mid-fall, the collapse catches the tower coming
// apart, the flight catches the launcher ball at the top of its arc.

import { STEP } from './config.js';
import { bodyCentre } from './physics.js';
import { buildFlightScene, launchWorld, loadPreset, resetDust, stepWorld, wreckWorld } from './world.js';

/** Step the world `seconds` forward at the fixed step, ignoring the clock. */
function runFor(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) stepWorld(world);
}

/**
 * Set `world` to the named scene and return the UI flags the shot draws with:
 * the ghost preview for the build scene, and the wreck drag for collapse.
 * Any unknown name stages the cover.
 */
export function stageShot(name, world, ui) {
  resetDust(world);
  if (name === 'build') {
    loadPreset(world, 'domino');
    // A half-built machine: keep the ramp, ball and two dominoes, drop the rest.
    world.bodies = world.bodies.filter(
      (b) => b.partId === 'ramp' || b.partId === 'ball' || (b.partId === 'domino' && b.particles[0].x < 500),
    );
    world.selectedPart = 'ramp';
    ui.ghost = { visible: true, x: 620, y: 420, partId: 'ramp', angle: 0 };
    ui.helpOpen = false;
    return { screen: 'play' };
  }
  if (name === 'collapse') {
    loadPreset(world, 'tower');
    wreckWorld(world);
    const wreck = world.bodies.find((b) => b.partId === 'wreck');
    if (wreck) {
      // Pull the wrecking ball back to the left and let go: it swings in.
      // -36 degrees, not -60: a 500 px rope pulled to -60 goes past the
      // left wall (x 208) and the ball wedges against it instead of
      // swinging.
      const ball = wreck.particles[wreck.particles.length - 1];
      const anchor = wreck.particles[0];
      const angle = -Math.PI / 5;
      // The real chain length: the ball hangs wherever the part was placed.
      const length = Math.hypot(ball.x - anchor.x, ball.y - anchor.y);
      ball.x = anchor.x + Math.sin(angle) * length;
      ball.y = anchor.y + Math.cos(angle) * length;
      ball.px = ball.x;
      ball.py = ball.y;
      // Lay every chain link along the pulled-back line, or the links yank
      // the ball back toward the anchor on the first step.
      for (let i = 1; i < wreck.particles.length - 1; i += 1) {
        const p = wreck.particles[i];
        const frac = i / (wreck.particles.length - 1);
        p.x = anchor.x + Math.sin(angle) * length * frac;
        p.y = anchor.y + Math.cos(angle) * length * frac;
        p.px = p.x;
        p.py = p.y;
      }
      wreck.sleeping = false;
      wreck.sleepFrames = 0;
    }
    runFor(world, 1.5);
    ui.ghost = { visible: false, x: 0, y: 0, partId: 'wreck', angle: 0 };
    ui.helpOpen = false;
    return { screen: 'play' };
  }
  if (name === 'flight') {
    buildFlightScene(world);
    launchWorld(world);
    runFor(world, 0.85);
    ui.ghost = { visible: false, x: 0, y: 0, partId: 'launcher', angle: 0 };
    ui.helpOpen = false;
    return { screen: 'play' };
  }
  loadPreset(world, 'domino');
  launchWorld(world);
  runFor(world, 2.4);
  ui.ghost = { visible: false, x: 0, y: 0, partId: 'ball', angle: 0 };
  ui.helpOpen = false;
  return { screen: 'play' };
}

/** Where the hero ball is right now, for the playtest to assert on. */
export function heroPosition(world) {
  if (!world.hero) return null;
  const centre = bodyCentre(world.hero);
  return { x: centre.x, y: centre.y };
}
