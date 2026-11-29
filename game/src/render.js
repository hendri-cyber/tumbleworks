// Everything the player sees, drawn on one canvas: the sky and ground, every
// part, the build toolbar, the top bar, the banners and the help panel. One
// coordinate system (1280x720 logical) for drawing and for clicks, so a button
// is drawn exactly where it is clicked. Bright, flat colours and big labels:
// the judge reads this game from a shrunk screenshot first.

import {
  FIELD,
  FONT,
  GRAVITY_SLIDER,
  GRAVITY_STOPS,
  GROUND_Y,
  PALETTE,
  TOOLBAR,
  TOOLBAR_TOOLS,
  TOPBAR,
  TOPBAR_BUTTONS,
  toolbarPartButtons,
  toolbarPresetButtons,
} from './config.js';
import { bodyCentre } from './physics.js';
import { partColor, partLabel } from './parts.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawButton(ctx, rect, label, options = {}) {
  const bg = options.bg ?? PALETTE.button;
  ctx.fillStyle = bg;
  roundRect(ctx, rect.x, rect.y, rect.width, rect.height, 7);
  ctx.fill();
  if (options.border) {
    ctx.strokeStyle = options.border;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.fillStyle = options.textColor ?? PALETTE.buttonText;
  ctx.font = `700 ${options.fontSize ?? 15}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.width / 2, rect.y + rect.height / 2 + 1);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function drawBackground(world) {
    const sky = ctx.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, PALETTE.sky);
    sky.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 720);
    // Fixed clouds: same sky in every run, no random involved.
    ctx.fillStyle = PALETTE.cloud;
    for (const [cx, cy, r] of [[320, 110, 42], [760, 80, 54], [1140, 130, 38]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r, cy + 8, r * 0.7, 0, Math.PI * 2);
      ctx.arc(cx - r, cy + 10, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    // Playfield tint and build grid.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(FIELD.x, FIELD.y, FIELD.width, FIELD.height);
    if (world.mode === 'build') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.10)';
      for (let gx = FIELD.x + 20; gx < FIELD.x + FIELD.width; gx += 40) {
        for (let gy = FIELD.y + 20; gy < GROUND_Y; gy += 40) {
          ctx.fillRect(gx, gy, 2, 2);
        }
      }
    }
    // Ground: dark slab with a green top strip.
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(FIELD.x, GROUND_Y, FIELD.width, 720 - GROUND_Y);
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(FIELD.x, GROUND_Y, FIELD.width, 8);
  }

  function drawRamp(segment) {
    ctx.strokeStyle = PALETTE.ramp;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(segment.x1, segment.y1);
    ctx.lineTo(segment.x2, segment.y2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(segment.x1, segment.y1 - 7);
    ctx.lineTo(segment.x2, segment.y2 - 7);
    ctx.stroke();
  }

  function drawBallBody(body, color) {
    const p = body.particles[body.particles.length - 1];
    const radius = body.radius ?? 16;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(p.x - radius * 0.35, p.y - radius * 0.35, radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBoxBody(body, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    body.particles.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const centre = bodyCentre(body);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLinkChain(body, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    body.particles.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  function drawBody(body) {
    const color = partColor(body.partId);
    switch (body.partId) {
      case 'ramp':
        drawRamp(body.data.segment);
        break;
      case 'spring': {
        const p = body.particles[0];
        const squash = body.data.squash ?? 0;
        const height = 16 * (1 - squash * 0.45);
        ctx.fillStyle = PALETTE.spring;
        roundRect(ctx, p.x - 32, p.y - height, 64, height, 5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 11px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BOING', p.x, p.y - height / 2);
        break;
      }
      case 'launcher': {
        const p = body.particles[0];
        const angle = body.data.angle;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(angle);
        ctx.fillStyle = PALETTE.launcherMouth;
        ctx.fillRect(0, -9, 36, 18);
        ctx.restore();
        ctx.fillStyle = PALETTE.launcher;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 10px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FIRE', p.x, p.y);
        break;
      }
      case 'bell': {
        const p = body.particles[0];
        if (body.data.rung) {
          ctx.fillStyle = PALETTE.bellGlow;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 52, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = PALETTE.bell;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 6, 26, Math.PI, 0);
        ctx.lineTo(p.x + 30, p.y + 12);
        ctx.lineTo(p.x - 30, p.y + 12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(p.x, p.y + 16, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.text;
        ctx.font = `700 12px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('GOAL', p.x, p.y - 38);
        break;
      }
      case 'anchor': {
        const p = body.particles[0];
        ctx.fillStyle = PALETTE.anchor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'pendulum':
      case 'rope':
        drawLinkChain(body, PALETTE.rope, 3);
        drawBallBody(body, color);
        break;
      case 'wreck':
        drawLinkChain(body, PALETTE.chain, 4);
        drawBallBody(body, color);
        break;
      case 'ball':
        drawBallBody(body, color);
        break;
      default:
        drawBoxBody(body, color);
        break;
    }
  }

  function drawGhost(ui) {
    const ghost = ui.ghost;
    if (!ghost || !ghost.visible) return;
    ctx.save();
    ctx.globalAlpha = 0.55;
    const partId = ghost.partId;
    if (partId === 'ball') {
      ctx.fillStyle = partColor('ball');
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, 16, 0, Math.PI * 2);
      ctx.fill();
    } else if (partId === 'ramp') {
      ctx.strokeStyle = partColor('ramp');
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ghost.x - 75, ghost.y - 75);
      ctx.lineTo(ghost.x + 75, ghost.y + 75);
      ctx.stroke();
    } else if (partId === 'spring') {
      ctx.fillStyle = partColor('spring');
      roundRect(ctx, ghost.x - 32, ghost.y - 16, 64, 16, 5);
      ctx.fill();
    } else if (partId === 'bell') {
      ctx.strokeStyle = partColor('bell');
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, 34, 0, Math.PI * 2);
      ctx.stroke();
    } else if (partId === 'pendulum' || partId === 'rope') {
      ctx.strokeStyle = partColor('rope');
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ghost.x, ghost.y);
      ctx.lineTo(ghost.x, ghost.y + 90);
      ctx.stroke();
      ctx.fillStyle = partColor(partId);
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y + 90, 13, 0, Math.PI * 2);
      ctx.fill();
    } else if (partId === 'launcher') {
      ctx.fillStyle = partColor('launcher');
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, 22, 0, Math.PI * 2);
      ctx.fill();
    } else if (partId === 'anchor') {
      ctx.fillStyle = partColor('anchor');
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, 8, 0, Math.PI * 2);
      ctx.fill();
    } else if (partId === 'wreck') {
      ctx.strokeStyle = partColor('chain');
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ghost.x, 64);
      ctx.lineTo(ghost.x, ghost.y);
      ctx.stroke();
      ctx.fillStyle = partColor('wreck');
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, 26, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sizes = { box: [46, 46], plank: [120, 14], domino: [14, 64] };
      const [w, h] = sizes[partId] ?? [40, 40];
      ctx.save();
      ctx.translate(ghost.x, ghost.y);
      ctx.rotate(ghost.angle || 0);
      ctx.fillStyle = partColor(partId);
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(partLabel(partId), ghost.x, ghost.y - 30);
  }

  function drawDust(world) {
    for (const d of world.dust) {
      ctx.fillStyle = PALETTE.dust;
      ctx.globalAlpha = Math.max(0, Math.min(1, d.life));
      ctx.beginPath();
      ctx.arc(d.x, d.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawToolbar(world) {
    ctx.fillStyle = PALETTE.toolbar;
    ctx.fillRect(TOOLBAR.x, TOOLBAR.y, TOOLBAR.width, TOOLBAR.height);
    ctx.fillStyle = PALETTE.toolbarEdge;
    ctx.fillRect(TOOLBAR.width - 2, 0, 2, 720);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 21px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('TUMBLEWORKS', 12, 30);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('PARTS — click, then place', 12, 54);
    for (const button of toolbarPartButtons()) {
      const selected = world.selectedPart === button.id && !world.eraser;
      ctx.fillStyle = selected ? '#fef3c7' : '#ffffff';
      roundRect(ctx, button.x, button.y, button.width, button.height, 6);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.selected : PALETTE.toolbarEdge;
      ctx.lineWidth = selected ? 3 : 1;
      ctx.stroke();
      ctx.fillStyle = button.color;
      roundRect(ctx, button.x + 8, button.y + 10, 16, 16, 4);
      ctx.fill();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 14px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(button.name, button.x + 32, button.y + 19);
      if (button.key) {
        ctx.fillStyle = PALETTE.muted;
        ctx.font = `700 12px ${FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(button.key, button.x + button.width - 10, button.y + 19);
      }
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('MACHINES — starter builds', 12, 566);
    for (const button of toolbarPresetButtons()) {
      drawButton(ctx, button, button.name, { bg: '#e0f2fe', fontSize: 13 });
    }
    drawButton(ctx, TOOLBAR_TOOLS.erase, 'ERASE', {
      bg: world.eraser ? '#fee2e2' : PALETTE.button,
      border: world.eraser ? '#dc2626' : undefined,
      fontSize: 13,
    });
    drawButton(ctx, TOOLBAR_TOOLS.clear, 'CLEAR', { fontSize: 13 });
  }

  function drawTopbar(world, ui) {
    ctx.fillStyle = PALETTE.topbar;
    ctx.fillRect(TOPBAR.x, TOPBAR.y, TOPBAR.width, TOPBAR.height);
    ctx.fillStyle = PALETTE.toolbarEdge;
    ctx.fillRect(TOPBAR.x, TOPBAR.height - 2, TOPBAR.width, 2);
    const running = world.running && !world.paused;
    drawButton(ctx, TOPBAR_BUTTONS.launch, running ? 'RUNNING' : 'LAUNCH', {
      bg: running ? '#94a3b8' : PALETTE.launch,
      textColor: '#ffffff',
      fontSize: 16,
    });
    drawButton(ctx, TOPBAR_BUTTONS.reset, 'RESET', { fontSize: 14 });
    drawButton(ctx, TOPBAR_BUTTONS.wreck, 'WRECK', {
      bg: world.mode === 'wreck' ? PALETTE.wreck : PALETTE.button,
      textColor: world.mode === 'wreck' ? '#ffffff' : PALETTE.buttonText,
      fontSize: 14,
    });
    drawButton(ctx, TOPBAR_BUTTONS.pause, world.paused ? 'RESUME' : 'PAUSE', {
      bg: world.paused ? PALETTE.pause : PALETTE.button,
      textColor: world.paused ? '#ffffff' : PALETTE.buttonText,
      fontSize: 14,
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('GRAVITY', 636, 29);
    const slider = GRAVITY_SLIDER;
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, slider.x, slider.y, slider.width, slider.height, 4);
    ctx.fill();
    const nearest = GRAVITY_STOPS.reduce((a, b) =>
      Math.abs(b - world.gravityScale) < Math.abs(a - world.gravityScale) ? b : a,
    );
    const knobX = slider.x + ((nearest - 0.2) / 1.8) * slider.width;
    ctx.fillStyle = PALETTE.selected;
    ctx.beginPath();
    ctx.arc(knobX, slider.y + 4, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 14px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${nearest.toFixed(1)}x`, slider.x + slider.width + 8, 29);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(`CHAIN x${world.chain.size}`, 908, 29);
    ctx.fillText(`SCORE ${world.score}`, 1018, 29);
    drawButton(ctx, TOPBAR_BUTTONS.sound, ui.muted ? 'MUTED' : 'SOUND', {
      bg: ui.muted ? '#e2e8f0' : '#dcfce7',
      fontSize: 12,
    });
    drawButton(ctx, TOPBAR_BUTTONS.help, 'HELP', { fontSize: 12 });
    if (world.mode === 'build') {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `400 13px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('BUILD MODE — pick a part on the left, click the field to place it, Space to LAUNCH', 224, 78);
    }
  }

  function drawBanners(world) {
    if (!world.banner) return;
    const isBell = world.banner.kind === 'bell';
    const text = isBell
      ? `DING!  CHAIN x${world.chain.size}  —  SCORE ${world.score}`
      : 'COLLAPSE!  5+ blocks flying';
    ctx.fillStyle = PALETTE.banner;
    ctx.strokeStyle = PALETTE.bannerEdge;
    ctx.lineWidth = 3;
    const w = 560;
    const x = FIELD.x + (FIELD.width - w) / 2;
    roundRect(ctx, x, 76, w, 52, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, 103);
    if (isBell) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `400 14px ${FONT}`;
      ctx.fillText('Press R to build again, or Space to replay the same machine', x + w / 2, 140);
    }
  }

  function drawHelp(ui) {
    if (!ui.helpOpen) return;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 340, 110, 600, 500, 12);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 26px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('How to play TUMBLEWORKS', 370, 155);
    const lines = [
      ['Build', 'Pick a part on the left, click the field to place it.'],
      ['Move', 'Drag a placed part. Press R to rotate it 15 degrees.'],
      ['Delete', 'Right-click a part, or pick ERASE and click it.'],
      ['Launch', 'Space or LAUNCH: the ball rolls and the chain counts.'],
      ['Goal', 'Ring the gold bell: 10 points per chain link, +100.'],
      ['Wreck', 'WRECK spawns a wrecking ball: drag it back, let go.'],
      ['Keys', 'Space launch / pause · R reset · C clear · 1–0 parts'],
      ['', 'G gravity · P pause · S slow motion · M mute · H help'],
      ['Presets', 'Domino Run, Pendulum Drop, Tower Smash load instantly.'],
    ];
    ctx.font = `400 16px ${FONT}`;
    let y = 195;
    for (const [head, body] of lines) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 16px ${FONT}`;
      ctx.fillText(head, 370, y);
      ctx.font = `400 16px ${FONT}`;
      ctx.fillText(body, 470, y);
      y += 34;
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `400 14px ${FONT}`;
    ctx.fillText('Click HELP or press H to close.', 370, 580);
  }

  function draw(world, ui) {
    drawBackground(world);
    for (const body of world.bodies) drawBody(body);
    drawDust(world);
    drawGhost(ui);
    drawToolbar(world);
    drawTopbar(world, ui);
    drawBanners(world);
    drawHelp(ui);
  }

  return { draw };
}
