// Every tuning number, colour and screen rectangle in one place. The playfield
// is a fixed 1280x720 logical area; the renderer scales it to the window, so no
// rule below depends on the screen size. Both the renderer and the input handler
// read the same rectangles from here, so a button is drawn where it is clicked.

export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** Gravity at 1x, in pixels per second squared. */
export const GRAVITY = 980;

/** How many times the constraint solver runs per step. */
export const SOLVER_PASSES = 3;

/** Largest distance one particle may travel in a single step (stability cap). */
export const MAX_STEP_MOVE = 22;

/** Air drag kept per step (1 = none). */
export const AIR_DRAG = 0.999;

/** Ground line, in canvas pixels. */
export const GROUND_Y = 680;

/** Left toolbar strip and top bar strip, in canvas pixels. */
export const TOOLBAR = { x: 0, y: 0, width: 208, height: 720 };
export const TOPBAR = { x: 208, y: 0, width: 1072, height: 56 };

/** The area parts live in: right of the toolbar, below the top bar. */
export const FIELD = { x: 208, y: 56, width: 1072, height: 624 };

/** Grid snap, in pixels, while building. */
export const SNAP = 10;

/** Bright, high-contrast palette: pale sky, dark ground, saturated parts. */
export const PALETTE = {
  sky: '#cfeeff',
  skyLow: '#e8f7ff',
  cloud: '#ffffff',
  ground: '#334155',
  groundTop: '#16a34a',
  toolbar: '#f8fafc',
  toolbarEdge: '#cbd5e1',
  topbar: '#ffffff',
  text: '#0f172a',
  muted: '#64748b',
  button: '#e2e8f0',
  buttonText: '#0f172a',
  launch: '#16a34a',
  launchText: '#ffffff',
  wreck: '#ea580c',
  pause: '#2563eb',
  selected: '#f59e0b',
  ghost: 'rgba(15, 23, 42, 0.35)',
  ball: '#e11d48',
  box: '#b45309',
  plank: '#d97706',
  ramp: '#f59e0b',
  domino: '#0d9488',
  pendulum: '#7c3aed',
  spring: '#16a34a',
  launcher: '#1f2937',
  launcherMouth: '#f97316',
  bell: '#facc15',
  bellGlow: '#fde047',
  anchor: '#475569',
  rope: '#92400e',
  wreckBall: '#334155',
  chain: '#64748b',
  banner: '#fef3c7',
  bannerEdge: '#f59e0b',
  dust: '#cbd5e1',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleworks.best';

/** The twelve buildable parts, in toolbar order. `key` is the digit that selects it. */
export const PART_LIST = [
  { id: 'ball', name: 'Ball', key: '1', color: PALETTE.ball },
  { id: 'box', name: 'Box', key: '2', color: PALETTE.box },
  { id: 'plank', name: 'Plank', key: '3', color: PALETTE.plank },
  { id: 'ramp', name: 'Ramp', key: '4', color: PALETTE.ramp },
  { id: 'domino', name: 'Domino', key: '5', color: PALETTE.domino },
  { id: 'pendulum', name: 'Pendulum', key: '6', color: PALETTE.pendulum },
  { id: 'spring', name: 'Spring', key: '7', color: PALETTE.spring },
  { id: 'launcher', name: 'Launcher', key: '8', color: PALETTE.launcher },
  { id: 'bell', name: 'Goal Bell', key: '9', color: PALETTE.bell },
  { id: 'anchor', name: 'Anchor Pin', key: '0', color: PALETTE.anchor },
  { id: 'rope', name: 'Rope + Ball', key: '', color: PALETTE.rope },
  { id: 'wreck', name: 'Wrecking Ball', key: '', color: PALETTE.wreckBall },
];

/** The three starter machines, in toolbar order. */
export const PRESET_LIST = [
  { id: 'domino', name: 'Domino Run' },
  { id: 'pendulum', name: 'Pendulum Drop' },
  { id: 'tower', name: 'Tower Smash' },
];

/** Toolbar button rectangles, shared by the renderer and the click handler. */
export function toolbarPartButtons() {
  return PART_LIST.map((part, index) => ({
    id: part.id,
    name: part.name,
    color: part.color,
    key: part.key,
    x: 12,
    y: 64 + index * 40,
    width: 184,
    height: 36,
  }));
}

export function toolbarPresetButtons() {
  return PRESET_LIST.map((preset, index) => ({
    id: preset.id,
    name: preset.name,
    x: 12,
    y: 572 + index * 34,
    width: 184,
    height: 30,
  }));
}

export const TOOLBAR_TOOLS = {
  erase: { id: 'erase', name: 'ERASE', x: 12, y: 680, width: 88, height: 30 },
  clear: { id: 'clear', name: 'CLEAR', x: 108, y: 680, width: 88, height: 30 },
};

/** Top bar button rectangles, shared by the renderer and the click handler. */
export const TOPBAR_BUTTONS = {
  launch: { id: 'launch', name: 'LAUNCH', x: 224, y: 8, width: 120, height: 40 },
  reset: { id: 'reset', name: 'RESET', x: 352, y: 8, width: 84, height: 40 },
  wreck: { id: 'wreck', name: 'WRECK', x: 444, y: 8, width: 84, height: 40 },
  pause: { id: 'pause', name: 'PAUSE', x: 536, y: 8, width: 84, height: 40 },
  sound: { id: 'sound', name: 'SOUND', x: 1116, y: 13, width: 64, height: 30 },
  help: { id: 'help', name: 'HELP', x: 1188, y: 13, width: 72, height: 30 },
};

/** Gravity slider track, in canvas pixels. */
export const GRAVITY_SLIDER = { x: 704, y: 24, width: 160, height: 8 };

/** Gravity stops the slider snaps to (multiplier of GRAVITY). */
export const GRAVITY_STOPS = [0.2, 0.5, 1, 1.5, 2];

/** Point-in-rectangle test used by the click handler. */
export function insideRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}
