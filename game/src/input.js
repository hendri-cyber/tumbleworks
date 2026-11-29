// Mouse and keyboard. One canvas, one coordinate system: the pointer position
// is mapped from the page into 1280x720 logical pixels, then tested against
// the same rectangles the renderer draws. Clicks on the toolbar pick parts,
// clicks on the top bar run commands, clicks in the field place, move, rotate
// or delete parts — and in wreck mode drag the wrecking ball by its chain.
//
// R does double duty on purpose: with a part selected in build mode it rotates
// that part 15 degrees; anywhere else it resets the machine.

import {
  FIELD,
  GRAVITY_SLIDER,
  GRAVITY_STOPS,
  PART_LIST,
  TOOLBAR,
  TOOLBAR_TOOLS,
  TOPBAR,
  TOPBAR_BUTTONS,
  VIEW,
  insideRect,
  toolbarPartButtons,
  toolbarPresetButtons,
} from './config.js';
import { makePart, partExtents } from './parts.js';
import { moveBody, rotateBody } from './physics.js';
import {
  addBody,
  bodyAt,
  clearWorld,
  launchWorld,
  loadPreset,
  rebuildSegments,
  removeBody,
  resetWorld,
  wreckWorld,
} from './world.js';

const ROTATE_STEP = Math.PI / 12;

function snap(value) {
  return Math.round(value / 10) * 10;
}

function clampToField(x, y, partId = null) {
  const [halfW, halfH] = partId ? partExtents(partId) : [16, 16];
  return {
    x: Math.max(FIELD.x + halfW, Math.min(FIELD.x + FIELD.width - halfW, x)),
    // Keep the part's underside above the ground line, with 1 px to spare.
    y: Math.max(FIELD.y + halfH, Math.min(679 - halfH, y)),
  };
}

export function createInput(canvas, world, ui, actions) {
  let dragging = null;

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
      y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
    };
  }

  function flipRamp(body) {
    const dir = body.data.flip === 0 ? -1 : 1;
    body.data.flip = dir === 1 ? 0 : 1;
    const centre = body.particles[0];
    const half = 75;
    body.data.segment.x1 = centre.x - half;
    body.data.segment.y1 = centre.y - dir * half;
    body.data.segment.x2 = centre.x + half;
    body.data.segment.y2 = centre.y + dir * half;
    rebuildSegments(world);
  }

  function rotateSelected() {
    const body = world.selectedBody;
    if (!body) return;
    if (body.partId === 'ramp') flipRamp(body);
    else rotateBody(body, ROTATE_STEP);
  }

  function placeSelectedPart(x, y) {
    const spot = clampToField(snap(x), snap(y), world.selectedPart);
    const body = makePart(world.selectedPart, spot.x, spot.y, 0);
    addBody(world, body);
    world.selectedBody = body;
    actions.onPlace(body.partId);
  }

  function startDragBody(body, x, y) {
    dragging = { kind: 'body', body, lastX: x, lastY: y, lastDx: 0, lastDy: 0 };
  }

  function startDragParticle(body, particle, x, y) {
    dragging = { kind: 'particle', body, particle, lastX: x, lastY: y, lastDx: 0, lastDy: 0 };
  }

  function onMouseDown(event) {
    const pos = toCanvas(event);
    if (event.button === 2) {
      if (pos.x >= FIELD.x && pos.y >= FIELD.y) {
        const body = bodyAt(world, pos.x, pos.y, 48);
        if (body) removeBody(world, body);
      }
      return;
    }
    if (event.button !== 0) return;

    if (pos.x < TOOLBAR.width) {
      for (const button of toolbarPartButtons()) {
        if (insideRect(pos.x, pos.y, button)) {
          world.selectedPart = button.id;
          world.eraser = false;
          world.selectedBody = null;
          return;
        }
      }
      for (const button of toolbarPresetButtons()) {
        if (insideRect(pos.x, pos.y, button)) {
          loadPreset(world, button.id);
          actions.onPreset(button.id);
          return;
        }
      }
      if (insideRect(pos.x, pos.y, TOOLBAR_TOOLS.erase)) {
        world.eraser = !world.eraser;
        world.selectedBody = null;
        return;
      }
      if (insideRect(pos.x, pos.y, TOOLBAR_TOOLS.clear)) {
        clearWorld(world);
        actions.onClear();
        return;
      }
      return;
    }

    if (pos.y < TOPBAR.height) {
      if (insideRect(pos.x, pos.y, TOPBAR_BUTTONS.launch)) actions.launch();
      else if (insideRect(pos.x, pos.y, TOPBAR_BUTTONS.reset)) actions.reset();
      else if (insideRect(pos.x, pos.y, TOPBAR_BUTTONS.wreck)) actions.wreck();
      else if (insideRect(pos.x, pos.y, TOPBAR_BUTTONS.pause)) actions.togglePause();
      else if (insideRect(pos.x, pos.y, TOPBAR_BUTTONS.sound)) actions.toggleMute();
      else if (insideRect(pos.x, pos.y, TOPBAR_BUTTONS.help)) actions.toggleHelp();
      else if (insideRect(pos.x, pos.y, GRAVITY_SLIDER)) {
        const ratio = Math.max(0, Math.min(1, (pos.x - GRAVITY_SLIDER.x) / GRAVITY_SLIDER.width));
        const value = 0.2 + ratio * 1.8;
        actions.setGravity(GRAVITY_STOPS.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a)));
        dragging = { kind: 'slider', lastX: pos.x, lastY: pos.y, lastDx: 0, lastDy: 0 };
      }
      return;
    }

    if (pos.x < FIELD.x || pos.y < FIELD.y) return;

    if (world.eraser) {
      const body = bodyAt(world, pos.x, pos.y, 48);
      if (body) removeBody(world, body);
      return;
    }

    if (world.mode === 'wreck') {
      const wreck = world.bodies.find((b) => b.partId === 'wreck');
      if (wreck) {
        const ball = wreck.particles[wreck.particles.length - 1];
        startDragParticle(wreck, ball, pos.x, pos.y);
        return;
      }
    }

    if (world.running) {
      const body = bodyAt(world, pos.x, pos.y, 60);
      if (body && !body.staticBody) {
        let nearest = body.particles[0];
        let nearestDist = Infinity;
        for (const p of body.particles) {
          const dist = Math.hypot(p.x - pos.x, p.y - pos.y);
          if (dist < nearestDist) {
            nearestDist = dist;
            nearest = p;
          }
        }
        startDragParticle(body, nearest, pos.x, pos.y);
      }
      return;
    }

    const body = bodyAt(world, pos.x, pos.y, 48);
    if (body) {
      world.selectedBody = body;
      startDragBody(body, pos.x, pos.y);
      return;
    }
    if (world.selectedPart) {
      placeSelectedPart(pos.x, pos.y);
    }
  }

  function onMouseMove(event) {
    const pos = toCanvas(event);
    ui.mouse = pos;
    if (world.mode === 'build' && world.selectedPart && pos.x >= FIELD.x && pos.y >= FIELD.y) {
      const spot = clampToField(snap(pos.x), snap(pos.y), world.selectedPart);
      ui.ghost = { visible: true, x: spot.x, y: spot.y, partId: world.selectedPart, angle: 0 };
    } else {
      ui.ghost = { visible: false, x: 0, y: 0, partId: world.selectedPart, angle: 0 };
    }
    if (!dragging) return;
    const dx = pos.x - dragging.lastX;
    const dy = pos.y - dragging.lastY;
    dragging.lastDx = dx;
    dragging.lastDy = dy;
    dragging.lastX = pos.x;
    dragging.lastY = pos.y;
    if (dragging.kind === 'body') {
      moveBody(dragging.body, dx, dy);
    } else if (dragging.kind === 'particle') {
      const p = dragging.particle;
      p.x += dx;
      p.y += dy;
      p.px += dx;
      p.py += dy;
    } else if (dragging.kind === 'slider') {
      const ratio = Math.max(0, Math.min(1, (pos.x - GRAVITY_SLIDER.x) / GRAVITY_SLIDER.width));
      const value = 0.2 + ratio * 1.8;
      actions.setGravity(GRAVITY_STOPS.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a)));
    }
  }

  function onMouseUp() {
    if (dragging && dragging.kind === 'particle' && world.running) {
      // Let go with a fling: the last drag delta becomes the release velocity.
      const p = dragging.particle;
      p.px = p.x - dragging.lastDx * 2;
      p.py = p.y - dragging.lastDy * 2;
    }
    dragging = null;
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    const part = PART_LIST.find((entry) => entry.key && event.key === entry.key);
    if (part) {
      world.selectedPart = part.id;
      world.eraser = false;
      world.selectedBody = null;
      return;
    }
    switch (event.code) {
      case 'Space':
        event.preventDefault();
        actions.launchOrPause();
        break;
      case 'KeyR':
        if (world.mode === 'build' && world.selectedBody) rotateSelected();
        else actions.reset();
        break;
      case 'KeyC':
        clearWorld(world);
        actions.onClear();
        break;
      case 'KeyG':
        actions.cycleGravity();
        break;
      case 'KeyP':
        actions.togglePause();
        break;
      case 'KeyS':
        actions.toggleSlowmo();
        break;
      case 'KeyM':
        actions.toggleMute();
        break;
      case 'KeyH':
        actions.toggleHelp();
        break;
      case 'Escape':
        world.selectedBody = null;
        world.eraser = false;
        ui.helpOpen = false;
        break;
      case 'Delete':
      case 'Backspace':
        if (world.selectedBody) removeBody(world, world.selectedBody);
        break;
      default:
        break;
    }
  }

  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('keydown', onKeyDown);

  return {
    rotateSelected,
    placeSelectedPart,
    launchWorld: () => launchWorld(world),
    resetWorld: () => resetWorld(world),
    wreckWorld: () => wreckWorld(world),
  };
}
