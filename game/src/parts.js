// The twelve buildable parts. Each factory builds a physics body (see
// physics.js) plus the numbers the renderer and the game logic need: size,
// colour, and the extra data for springs, launchers, bells and ropes. Static
// parts (ramp, spring, launcher, bell, anchor) never move; the rest are live
// bodies the moment the machine runs.

import { PALETTE } from './config.js';
import { createBody, createLink, createParticle } from './physics.js';

let nextBodyId = 1;

function stampBody(body, partId) {
  body.instanceId = nextBodyId;
  nextBodyId += 1;
  body.partId = partId;
  return body;
}

/** Four corner particles of a box centred on (cx, cy), rotated by `angle`. */
function boxParticles(cx, cy, width, height, angle, cornerRadius, invMass) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = width / 2;
  const hh = height / 2;
  const corners = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return corners.map(([ox, oy]) =>
    createParticle(cx + ox * cos - oy * sin, cy + ox * sin + oy * cos, cornerRadius, invMass),
  );
}

/** Six links holding a four-corner box rigid: four edges plus two diagonals. */
function boxLinks(particles) {
  return [
    createLink(particles[0], particles[1]),
    createLink(particles[1], particles[2]),
    createLink(particles[2], particles[3]),
    createLink(particles[3], particles[0]),
    createLink(particles[0], particles[2]),
    createLink(particles[1], particles[3]),
  ];
}

function makeBoxBody(partId, cx, cy, width, height, angle, options) {
  const particles = boxParticles(cx, cy, width, height, angle, 5, options.invMass ?? 1);
  const links = boxLinks(particles);
  const edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
  ];
  const body = createBody('box', partId, particles, links, edges, options);
  body.width = width;
  body.height = height;
  return stampBody(body, partId);
}

function makeBallBody(partId, x, y, radius, options) {
  const body = createBody(
    'ball',
    partId,
    [createParticle(x, y, radius, options.invMass ?? 1)],
    [],
    [],
    options,
  );
  body.radius = radius;
  return stampBody(body, partId);
}

/**
 * Build one part at (x, y). `angle` rotates boxes and planks; for the ramp it
 * flips the slope direction (0 = down to the right, 1 = down to the left).
 * Every body carries its part id, so the chain counter can name what it hit.
 */
export function makePart(partId, x, y, angle = 0) {
  switch (partId) {
    case 'ball':
      // Much heavier than a domino (mass ~6.7 vs ~2.7): it should plough
      // through a domino row, not stop at it.
      return makeBallBody('ball', x, y, 16, { restitution: 0.4, friction: 0.004, invMass: 0.15, data: { radius: 16 } });
    case 'box':
      return makeBoxBody('box', x, y, 46, 46, angle, { restitution: 0.15, friction: 0.25, data: { width: 46, height: 46 } });
    case 'plank':
      return makeBoxBody('plank', x, y, 120, 14, angle, { restitution: 0.2, friction: 0.2, data: { width: 120, height: 14 } });
    case 'ramp': {
      // A fixed 45-degree plank: a static segment the ball rolls down.
      const dir = angle === 0 ? 1 : -1;
      const half = 75;
      // 45 degrees: the vertical drop over the run equals the run itself.
      const segment = {
        x1: x - half,
        y1: y - dir * half,
        x2: x + half,
        y2: y + dir * half,
        friction: 0.002,
        restitution: 0.3,
      };
      const body = createBody(
        'ramp',
        'ramp',
        [createParticle(x, y, 4, 0)],
        [],
        [],
        { staticBody: true, data: { segment, flip: angle } },
      );
      return stampBody(body, 'ramp');
    }
    case 'domino':
      // Very light and slick: a tap from the heavy ball sends it flying and
      // tipping instead of stopping the ball dead against it. Light enough
      // that a fallen domino is shoved aside, not pushed back into the ball.
      return makeBoxBody('domino', x, y, 14, 64, angle, { restitution: 0.1, friction: 0.05, invMass: 6, data: { width: 14, height: 64 } });
    case 'pendulum': {
      // A fixed anchor with a ball on a rope, released from a held angle.
      const anchor = createParticle(x, y, 4, 0);
      const ropeLength = 130;
      const ball = createParticle(x - 92, y + 92, 14, 1);
      const body = createBody(
        'pendulum',
        'pendulum',
        [anchor, ball],
        [createLink(anchor, ball)],
        [],
        { restitution: 0.3, friction: 0.005, data: { ropeLength, anchorIndex: 0, ballIndex: 1 } },
      );
      body.radius = 14;
      return stampBody(body, 'pendulum');
    }
    case 'spring': {
      const body = createBody(
        'spring',
        'spring',
        [createParticle(x, y, 4, 0)],
        [],
        [],
        { staticBody: true, data: { width: 64, height: 16, squash: 0 } },
      );
      return stampBody(body, 'spring');
    }
    case 'launcher': {
      const body = createBody(
        'launcher',
        'launcher',
        [createParticle(x, y, 4, 0)],
        [],
        [],
        { staticBody: true, data: { angle: -Math.PI / 4, fired: false } },
      );
      return stampBody(body, 'launcher');
    }
    case 'bell': {
      const body = createBody(
        'bell',
        'bell',
        [createParticle(x, y, 4, 0)],
        [],
        [],
        { staticBody: true, data: { radius: 34, rung: false } },
      );
      return stampBody(body, 'bell');
    }
    case 'anchor': {
      const body = createBody(
        'anchor',
        'anchor',
        [createParticle(x, y, 8, 0)],
        [],
        [],
        { staticBody: true, data: { radius: 8 } },
      );
      return stampBody(body, 'anchor');
    }
    case 'rope': {
      // A fixed anchor with a ball hanging 90 px below it on a rope.
      const anchor = createParticle(x, y, 4, 0);
      const ball = createParticle(x, y + 90, 12, 1);
      const body = createBody(
        'rope',
        'rope',
        [anchor, ball],
        [createLink(anchor, ball)],
        [],
        { restitution: 0.3, friction: 0.005, data: { ropeLength: 90, anchorIndex: 0, ballIndex: 1 } },
      );
      body.radius = 12;
      return stampBody(body, 'rope');
    }
    case 'wreck': {
      // A heavy ball on a rope from a fixed ceiling anchor — one link, like
      // the pendulum part. A chain of many short links cannot hold a long
      // rope taut in three solver passes: the ball sags and never swings.
      // One link is enforced exactly, so the ball swings like a pendulum.
      // The anchor sits at the top of the field (y 64); the ball hangs at
      // the given y, so a click low in the field makes a long rope that can
      // reach a tower, and a click near the top makes a short one.
      const topY = 64;
      const ballY = Math.max(y, topY + 56);
      const ropeLength = ballY - topY;
      const anchor = createParticle(x, topY, 4, 0);
      const ball = createParticle(x, ballY, 26, 0.3);
      const body = createBody(
        'wreck',
        'wreck',
        [anchor, ball],
        [createLink(anchor, ball)],
        [],
        { restitution: 0.1, friction: 0.005, data: { ropeLength, anchorIndex: 0, ballIndex: 1 } },
      );
      body.radius = 26;
      return stampBody(body, 'wreck');
    }
    default:
      return makeBallBody('ball', x, y, 16, { restitution: 0.55, data: { radius: 16 } });
  }
}

/** The colour a part is drawn in. */
export function partColor(partId) {
  return PALETTE[partId] ?? PALETTE.text;
}

/** Short label shown under a placed part's ghost and in the chain feed. */
export function partLabel(partId) {
  const names = {
    ball: 'Ball',
    box: 'Box',
    plank: 'Plank',
    ramp: 'Ramp',
    domino: 'Domino',
    pendulum: 'Pendulum',
    spring: 'Spring',
    launcher: 'Launcher',
    bell: 'Goal Bell',
    anchor: 'Anchor Pin',
    rope: 'Rope + Ball',
    wreck: 'Wrecking Ball',
  };
  return names[partId] ?? partId;
}

/** Half-width and half-height a part reaches from its placement point. */
export function partExtents(partId) {
  const extents = {
    ball: [16, 16],
    box: [23, 23],
    plank: [60, 7],
    ramp: [75, 75],
    domino: [7, 32],
    pendulum: [14, 106],
    spring: [32, 8],
    launcher: [22, 22],
    bell: [34, 34],
    anchor: [8, 8],
    rope: [12, 102],
    wreck: [26, 26],
  };
  return extents[partId] ?? [20, 20];
}
