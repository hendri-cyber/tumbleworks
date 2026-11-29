// A small custom 2D physics engine, written from scratch: Verlet integration,
// distance constraints and positional collision. Bodies are sets of particles:
// a ball is one particle, a box is four corner particles held rigid by six
// distance links, a pendulum is a fixed anchor particle linked to a ball. That
// one shape keeps stacking, tipping, swinging and smashing stable without a
// separate box-box solver: corners collide against the other body's edges.
//
// Determinism: the step uses no clock and no unseeded random. The same bodies
// stepped the same number of times always land in the same place.

import { AIR_DRAG, GRAVITY, MAX_STEP_MOVE, SOLVER_PASSES, STEP } from './config.js';

/** One point of mass. `invMass` 0 pins it in place (anchors, static parts). */
export function createParticle(x, y, radius, invMass) {
  return { x, y, px: x, py: y, radius, invMass };
}

/** A distance link between two particles of the same body. */
export function createLink(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return { a, b, rest: Math.hypot(dx, dy) };
}

/**
 * A body: a set of particles plus the links that hold its shape, the edge list
 * other bodies collide against, and the material numbers. `edges` holds pairs
 * of particle indexes; a ball has none, a box has four.
 */
export function createBody(kind, partId, particles, links, edges, options = {}) {
  return {
    kind,
    partId,
    particles,
    links,
    edges,
    restitution: options.restitution ?? 0.2,
    friction: options.friction ?? 0.01,
    staticBody: options.staticBody ?? false,
    sleeping: false,
    sleepFrames: 0,
    data: options.data ?? {},
  };
}

/** The centre of a body: the average of its particles. */
export function bodyCentre(body) {
  let x = 0;
  let y = 0;
  for (const p of body.particles) {
    x += p.x;
    y += p.y;
  }
  return { x: x / body.particles.length, y: y / body.particles.length };
}

/** The fastest particle of a body, in pixels per step. */
export function bodySpeed(body) {
  let fastest = 0;
  for (const p of body.particles) {
    const speed = Math.hypot(p.x - p.px, p.y - p.py);
    if (speed > fastest) fastest = speed;
  }
  return fastest;
}

/** Rotate every particle of a body around its centre by `radians`. */
export function rotateBody(body, radians) {
  const centre = bodyCentre(body);
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  for (const p of body.particles) {
    const dx = p.x - centre.x;
    const dy = p.y - centre.y;
    const nx = centre.x + dx * cos - dy * sin;
    const ny = centre.y + dx * sin + dy * cos;
    const pvx = p.px - centre.x;
    const pvy = p.py - centre.y;
    p.px = centre.x + pvx * cos - pvy * sin;
    p.py = centre.y + pvx * sin + pvy * cos;
    p.x = nx;
    p.y = ny;
  }
  wakeBody(body);
}

/** Move a body by `dx, dy` without giving it velocity (used while dragging). */
export function moveBody(body, dx, dy) {
  for (const p of body.particles) {
    p.x += dx;
    p.y += dy;
    p.px += dx;
    p.py += dy;
  }
  wakeBody(body);
}

/** Let a sleeping body move again. */
export function wakeBody(body) {
  body.sleeping = false;
  body.sleepFrames = 0;
}

/** Set every particle's previous position to its current one: zero velocity. */
export function stillBody(body) {
  for (const p of body.particles) {
    p.px = p.x;
    p.py = p.y;
  }
}

/**
 * One fixed step of the world. `world` holds `bodies`, `segments` (static lines
 * with friction/restitution) and `gravityScale`. Returns the contacts found this
 * step as pairs of bodies, for the chain counter and the sounds.
 */
export function stepPhysics(world, dt = STEP) {
  const contacts = [];
  const gravityStep = GRAVITY * world.gravityScale * dt * dt;

  for (const body of world.bodies) {
    if (body.staticBody || body.sleeping) continue;
    let moved = 0;
    for (const p of body.particles) {
      if (p.invMass === 0) continue;
      let vx = (p.x - p.px) * AIR_DRAG;
      let vy = (p.y - p.py) * AIR_DRAG;
      const speed = Math.hypot(vx, vy);
      if (speed > MAX_STEP_MOVE) {
        vx = (vx / speed) * MAX_STEP_MOVE;
        vy = (vy / speed) * MAX_STEP_MOVE;
      }
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + gravityStep;
      moved = Math.max(moved, Math.hypot(vx, vy + gravityStep));
    }
    if (moved < 0.35) {
      body.sleepFrames += 1;
      if (body.sleepFrames > 25) body.sleeping = true;
    } else {
      body.sleepFrames = 0;
    }
  }

  for (let pass = 0; pass < SOLVER_PASSES; pass += 1) {
    for (const body of world.bodies) {
      for (const link of body.links) {
        satisfyLink(link);
      }
    }
  }

  for (const body of world.bodies) {
    if (body.staticBody) continue;
    for (const p of body.particles) {
      for (const segment of world.segments) {
        if (collideParticleSegment(p, segment, body)) contacts.push([body, null]);
      }
    }
  }

  const bodies = world.bodies;
  // Body-against-body runs once per solver pass, like the links: a single
  // pass with the push capped at 6 px cannot hold a box falling 8 px/step,
  // so a stack sinks through itself a little more every step until the
  // upper boxes are inside the lower ones. Contacts are only recorded on
  // the first pass, so the chain and the sounds do not count them twice.
  for (let pass = 0; pass < SOLVER_PASSES; pass += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        const a = bodies[i];
        const b = bodies[j];
        if (a.staticBody && b.staticBody) continue;
        if (a.sleeping && b.sleeping) continue;
        if (collideBodies(a, b)) {
          if (pass === 0) contacts.push([a, b]);
          if (a.sleeping) wakeBody(a);
          if (b.sleeping) wakeBody(b);
        }
      }
    }
  }

  return contacts;
}

/** Pull two linked particles back to their rest distance. */
function satisfyLink(link) {
  const { a, b } = link;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;
  const sum = a.invMass + b.invMass;
  if (sum === 0) return;
  const diff = (dist - link.rest) / dist;
  const aShare = (a.invMass / sum) * diff;
  const bShare = (b.invMass / sum) * diff;
  a.x += dx * aShare;
  a.y += dy * aShare;
  b.x -= dx * bShare;
  b.y -= dy * bShare;
}

/**
 * Push a particle out of a static segment, with bounce and ground friction.
 * Returns true when the two touched.
 */
function collideParticleSegment(p, segment, body) {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const lengthSq = dx * dx + dy * dy;
  let tRaw = 0;
  if (lengthSq > 0) {
    tRaw = ((p.x - segment.x1) * dx + (p.y - segment.y1) * dy) / lengthSq;
  }
  const t = Math.max(0, Math.min(1, tRaw));
  const qx = segment.x1 + dx * t;
  const qy = segment.y1 + dy * t;
  let nx = p.x - qx;
  let ny = p.y - qy;
  const dist = Math.hypot(nx, ny);
  // Swept check: a fast particle can cross the whole segment in one step and
  // land past it, where the distance test above sees nothing. When the
  // previous and current positions sit on opposite sides of the segment's
  // line, put the particle back on the side it came from. The crossing must
  // be inside the segment itself (tRaw between 0 and 1): crossing the line's
  // extension past an end is not a hit — a ball rolling past a ramp's lower
  // end used to teleport onto the ramp's tip.
  const len = Math.hypot(dx, dy) || 1;
  const sx = -dy / len;
  const sy = dx / len;
  const dPrev = (p.px - segment.x1) * sx + (p.py - segment.y1) * sy;
  const dNow = (p.x - segment.x1) * sx + (p.y - segment.y1) * sy;
  let crossed = false;
  if (dPrev !== 0 && dNow !== 0 && Math.sign(dPrev) !== Math.sign(dNow) && tRaw >= 0 && tRaw <= 1) {
    const side = dPrev > 0 ? 1 : -1;
    p.x = qx + sx * side * p.radius;
    p.y = qy + sy * side * p.radius;
    nx = sx * side;
    ny = sy * side;
    crossed = true;
  }
  if (!crossed) {
    if (dist >= p.radius) return false;
    if (dist === 0) {
      // Exactly on the line: push toward the side the particle came from,
      // else toward its body's centre, else the segment's own normal.
      const dPrev = (p.px - segment.x1) * sx + (p.py - segment.y1) * sy;
      if (dPrev !== 0) {
        const side = dPrev > 0 ? 1 : -1;
        nx = sx * side;
        ny = sy * side;
      } else if (body) {
        let cx = 0;
        let cy = 0;
        for (const q of body.particles) {
          cx += q.x;
          cy += q.y;
        }
        cx /= body.particles.length;
        cy /= body.particles.length;
        const mx = cx - qx;
        const my = cy - qy;
        const m = Math.hypot(mx, my);
        if (m > 0) {
          nx = mx / m;
          ny = my / m;
        } else {
          nx = sx;
          ny = sy;
        }
      } else {
        nx = sx;
        ny = sy;
      }
    } else {
      nx /= dist;
      ny /= dist;
    }
    const push = p.radius - dist;
    p.x += nx * push;
    p.y += ny * push;
  }
  // Bounce: reflect the incoming normal velocity, keeping the restitution.
  // Only a real impact bounces (vn below -1 px/step): a resting contact has
  // a small vn every step, and bouncing on that would bleed a rolling ball
  // dry against the first domino it touches.
  const vx = p.x - p.px;
  const vy = p.y - p.py;
  const vn = vx * nx + vy * ny;
  if (vn < -1) {
    const e = Math.min(body.restitution, segment.restitution ?? 0.4);
    const bounce = (1 + e) * vn;
    p.px = p.x - (vx - bounce * nx);
    p.py = p.y - (vy - bounce * ny);
  }
  // Friction: bleed off a little of the tangential slide each contact. The
  // body's own friction rules here: a ball rolls (near zero), a domino's
  // bottom corner grips the ground (high), so a push tips it instead of
  // shoving it along like a sled.
  const tx = -ny;
  const ty = nx;
  const tvx = p.x - p.px;
  const tvy = p.y - p.py;
  const vt = tvx * tx + tvy * ty;
  const mu = body.friction ?? segment.friction ?? 0.01;
  p.px = p.x - (tvx - vt * mu * tx);
  p.py = p.y - (tvy - vt * mu * ty);
  return true;
}

/**
 * Collide two bodies: every particle of each against the other's edges, plus
 * particle-to-particle for round bodies. The correction is split between the
 * particle and the edge's two ends, so a ball can knock a domino over instead
 * of stopping dead against it. Returns true when anything touched.
 */
function collideBodies(a, b) {
  let touched = false;
  for (const p of a.particles) {
    if (collideParticleWithEdges(p, b, a)) touched = true;
  }
  for (const p of b.particles) {
    if (collideParticleWithEdges(p, a, b)) touched = true;
  }
  // Round bodies (single particle each) also need a direct particle check.
  if (a.particles.length === 1 && b.particles.length === 1) {
    if (collideParticles(a.particles[0], b.particles[0], a, b)) touched = true;
  }
  return touched;
}

/** Push a particle out of another body's edges, sharing the push with the edge. */
function collideParticleWithEdges(p, other, owner) {
  if (other.edges.length === 0) return false;
  let touched = false;
  for (const [ia, ib] of other.edges) {
    const a = other.particles[ia];
    const b = other.particles[ib];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    let t = 0;
    if (lengthSq > 0) {
      t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
      t = Math.max(0, Math.min(1, t));
    }
    const qx = a.x + dx * t;
    const qy = a.y + dy * t;
    let nx = p.x - qx;
    let ny = p.y - qy;
    const dist = Math.hypot(nx, ny);
    const minDist = p.radius + 2;
    if (dist >= minDist) continue;
    if (dist === 0) {
      nx = -dy;
      ny = dx;
      const n = Math.hypot(nx, ny) || 1;
      nx /= n;
      ny /= n;
    } else {
      nx /= dist;
      ny /= dist;
    }
    const push = minDist - dist;
    const wa = p.invMass;
    const wb = (1 - t) * a.invMass + t * b.invMass;
    const sum = wa + wb;
    if (sum === 0) continue;
    // One contact may not shove a particle far: deep overlaps resolve over a
    // few steps instead of one explosive one (a ball squeezed between a
    // falling domino and the floor used to launch itself across the room).
    const cappedPush = Math.min(push, 6);
    // Positional correction, split by inverse mass.
    p.x += nx * cappedPush * (wa / sum);
    p.y += ny * cappedPush * (wa / sum);
    a.x -= nx * cappedPush * ((1 - t) * wb / sum);
    a.y -= ny * cappedPush * ((1 - t) * wb / sum);
    b.x -= nx * cappedPush * (t * wb / sum);
    b.y -= ny * cappedPush * (t * wb / sum);
    // Bounce on the relative normal velocity at the contact point. Only a
    // real impact bounces (see the segment collision): resting contact must
    // not bleed a rolling ball dry against the first domino it touches.
    const pvx = p.x - p.px;
    const pvy = p.y - p.py;
    const avx = a.x - a.px;
    const avy = a.y - a.py;
    const bvx = b.x - b.px;
    const bvy = b.y - b.py;
    const qvx = (1 - t) * avx + t * bvx;
    const qvy = (1 - t) * avy + t * bvy;
    const vn = (pvx - qvx) * nx + (pvy - qvy) * ny;
    if (vn < -1) {
      const e = (owner.restitution + other.restitution) / 2;
      const lambda = Math.max(-5, Math.min(5, (-(1 + e) * vn) / sum));
      p.px -= lambda * wa * nx;
      p.py -= lambda * wa * ny;
      a.px += lambda * (1 - t) * wb * nx;
      a.py += lambda * (1 - t) * wb * ny;
      b.px += lambda * t * wb * nx;
      b.py += lambda * t * wb * ny;
    }
    // Friction: damp the tangential relative velocity so stacked boxes grip
    // instead of sliding apart on their rounded corners. The normal has a
    // sideways component when a corner rests on an edge, and with no
    // friction a tower walks itself apart in half a second.
    const tx = -ny;
    const ty = nx;
    const vt = (pvx - qvx) * tx + (pvy - qvy) * ty;
    const mu = (owner.friction + other.friction) / 2;
    if (vt !== 0 && mu > 0) {
      p.px += tx * vt * mu * (wa / sum);
      p.py += ty * vt * mu * (wa / sum);
      a.px -= tx * vt * mu * ((1 - t) * wb / sum);
      a.py -= ty * vt * mu * ((1 - t) * wb / sum);
      b.px -= tx * vt * mu * (t * wb / sum);
      b.py -= ty * vt * mu * (t * wb / sum);
    }
    touched = true;
  }
  return touched;
}

/** Push two round-body particles apart, with a bounce. */
function collideParticles(p, q, bodyP, bodyQ) {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const dist = Math.hypot(dx, dy);
  const minDist = p.radius + q.radius;
  if (dist >= minDist || dist === 0) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = minDist - dist;
  const sum = p.invMass + q.invMass;
  if (sum === 0) return false;
  p.x -= nx * push * (p.invMass / sum);
  p.y -= ny * push * (p.invMass / sum);
  q.x += nx * push * (q.invMass / sum);
  q.y += ny * push * (q.invMass / sum);
  const rvx = (q.x - q.px) - (p.x - p.px);
  const rvy = (q.y - q.py) - (p.y - p.py);
  const vn = rvx * nx + rvy * ny;
  if (vn < -1) {
    const e = (bodyP.restitution + bodyQ.restitution) / 2;
    const lambda = Math.max(-5, Math.min(5, (-(1 + e) * vn) / sum));
    p.px += lambda * p.invMass * nx;
    p.py += lambda * p.invMass * ny;
    q.px -= lambda * q.invMass * nx;
    q.py -= lambda * q.invMass * ny;
  }
  return true;
}
