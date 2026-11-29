# TUMBLEWORKS — Chain-Reaction Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/hendri-cyber/tumbleworks/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/hendri-cyber/tumbleworks/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A 2D chain-reaction physics sandbox in plain canvas for the make.fun bounty
**best-physics-sandbox-game-20261129-0300** ("Make the best physics sandbox
game", $100, 50 paid places). Build a Rube Goldberg machine from 12 parts,
press LAUNCH, and watch one ball set off a chain that rings the goal bell.

Three things make it play well:

- **The chain is the score.** Every part the ball touches counts, and so does
  every part that part touches — a real chain reaction, not a hit counter.
  10 points per link, 5 per part used, 100 for ringing the bell. The Domino
  Run preset scores 195; a full Tower Smash scores 370.
- **The physics is built for this game, not borrowed.** A custom Verlet
  engine (fixed 1/60 s step, seeded RNG, no `Math.random` in the sim) with
  dominoes that tip away from what hits them, a spring that kicks the ball
  onward instead of bouncing it in place, and a wrecking ball on a rope that
  smashes a 12-box tower.
- **Three starter machines, one free sandbox.** Domino Run, Pendulum Drop
  and Tower Smash load with one click, and every part is placeable, movable,
  rotatable and deletable in build mode — the presets are starting points,
  not the whole game.

## How to play

Serve `game/` with any static server (`node serve.ts`, then open
http://localhost:8080) and play in a desktop browser. No network request,
no build step, no assets — every picture is drawn from code, every sound is
synthesised with WebAudio.

- **Build**: click a part on the left (Ball, Box, Plank, Ramp, Domino,
  Pendulum, Spring, Launcher, Goal Bell, Anchor Pin, Rope + Ball, Wrecking
  Ball), then click the field to place it. Drag a placed part to move it,
  click it to select it.
- **Launch**: press **Space** or click **LAUNCH**. The ball rolls, the chain
  counts up in the top bar, and the bell rings when anything touches it.
- **Wreck**: click **WRECK**, drag the wrecking ball back, let go. It swings
  in on its rope and smashes whatever stands in its way.
- **Keys**: 1–0 select a part · Space launch/pause · R rotate selected (or
  reset when nothing is selected) · C clear · G gravity cycle · P pause ·
  S slow-mo · M mute · H help · Esc deselect · Delete removes the selected
  part. The gravity slider in the top bar runs 0.2x to 2x.

## The parts

12 parts, all drawn and simulated in code:

| Part | What it does |
| --- | --- |
| Ball | Heavy (the hero). Rolls, bounces, ploughs through dominoes. |
| Box | 46 px block. Stack it, knock it over. |
| Plank | 120 px beam. A bridge, a seesaw, a shelf. |
| Ramp | 45-degree slope. Drops the ball into the machine. |
| Domino | 14 x 64 px. Tips away from what hits it; the next one falls too. |
| Pendulum | Ball on a 130 px rope. Swings into whatever hangs below it. |
| Spring | Kicks anything landing on it up — and onward, so a slow ball does not bounce on the spot. |
| Launcher | Fires a ball at -45 degrees, 980 px/s. |
| Goal Bell | Rings on any touch. +100 points. |
| Anchor Pin | A fixed pin to hang ropes from. |
| Rope + Ball | A ball on a 90 px rope, anchored where you click. |
| Wrecking Ball | A heavy ball on a rope from the ceiling. Drag it back, let go. |

## The presets

- **Domino Run** — ball down a ramp, through 3 dominoes, into a bell set low
  at the end of the row. The last domino falls onto the bell; the ball rolls
  into it too. Scores 195.
- **Pendulum Drop** — a swinging ball smashes a 6-box tower into a domino
  row.
- **Tower Smash** — a 12-box tower (3 wide, 4 high) waiting for the
  wrecking ball. Scores 370 when the whole tower goes and the bell rings.

## Under the hood

- Custom Verlet engine in `game/src/physics.js`: particle bodies, link
  constraints, segment and edge collisions with swept checks, per-contact
  push caps, bounce only on real impacts, and friction on edge contacts so
  a box tower stands until something hits it.
- Deterministic: the sim uses a seeded mulberry32 RNG and a fixed step, so
  the same seed always gives the same run. The 4 staged screenshots
  (`?shot=cover|build|collapse|flight&seed=11`) are the game itself,
  mid-play — nothing is composited.
- 1280x720 logical canvas, 60 fps. No external requests, no fonts, no
  assets. `main.ts` copies `game/` and `screenshots/` into `/output` and
  writes `dossier.json` with the kit's `buildDossier`.

## Verified

- Headless-Chrome playtest, real mouse and keyboard: **12/12 checks pass**
  (place, move, rotate, delete, launch chain, wreck tower, pause/resume,
  reset, clear, preset load, restart, zero page errors).
- Domino Run: bell rings at 1.5 s, chain 6, score 195. Tower Smash: chain
  18, score 370, bell rings.
- `main.ts` run twice produces byte-identical output (deterministic build).

Built for the make.fun bounty
[best-physics-sandbox-game-20261129-0300](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).
