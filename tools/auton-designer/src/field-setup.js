// Field setup: where the robot is put down on the field and which way it faces.
//
// The values use the routine frame, the same one .auton.json uses: inches from
// the centre of the field, heading counter-clockwise from +X in degrees. The
// simulator draws in a frame turned 180 degrees from that, so main.js runs the
// numbers through routeToField() before anything is placed.

export const START_STORAGE_KEY = 'field:start';

// The field is 144 in square, so a start stays inside +-72.
export const START_LIMIT = 72;

// Where the robot goes down unless it is changed: on the +X wall, level with
// the origin and facing out, which is also the first pose of
// static/override-game.auton.json and the Skills start in the drawing frame.
export const DEFAULT_START = Object.freeze({
  x: 59.955,
  y: 0,
  headingDeg: 0,
  useForRoutes: true,
});

/** Wrap a heading in degrees into [0, 360). */
export function normalizeHeadingDeg(value) {
  const degrees = Number(value);
  if (!Number.isFinite(degrees)) return 0;
  return ((degrees % 360) + 360) % 360;
}

const clampInches = (value) => {
  const inches = Number(value);
  if (!Number.isFinite(inches)) return 0;
  return Math.min(START_LIMIT, Math.max(-START_LIMIT, inches));
};

/** Turn anything into a usable start: finite, on the field, heading in range. */
export function normalizeStart(start) {
  const source = start && typeof start === 'object' ? start : {};
  return {
    x: clampInches(source.x),
    y: clampInches(source.y),
    headingDeg: normalizeHeadingDeg(source.headingDeg),
    useForRoutes: source.useForRoutes !== false,
  };
}

/**
 * Turn a start a quarter turn counter-clockwise about the field centre, the
 * same relationship the V5 quadrant start poses have: (x, y) -> (-y, x) and
 * the heading gains 90 degrees.
 */
export function rotateStart(start, quarters = 1) {
  const turns = ((Math.round(Number(quarters) || 0) % 4) + 4) % 4;
  const pose = normalizeStart(start);
  let x = pose.x;
  let y = pose.y;
  for (let i = 0; i < turns; i++) {
    const nextX = -y;
    y = x;
    x = nextX;
  }
  return { ...pose, x, y, headingDeg: normalizeHeadingDeg(pose.headingDeg + 90 * turns) };
}

/** The default start against each wall, a quarter turn apart. */
export const START_PRESETS = [
  { id: 'q1', label: 'Start 1 \u00b7 +X wall', start: rotateStart(DEFAULT_START, 0) },
  { id: 'q2', label: 'Start 2 \u00b7 +Y wall', start: rotateStart(DEFAULT_START, 1) },
  { id: 'q3', label: 'Start 3 \u00b7 -X wall', start: rotateStart(DEFAULT_START, 2) },
  { id: 'q4', label: 'Start 4 \u00b7 -Y wall', start: rotateStart(DEFAULT_START, 3) },
];

/** Read the saved start, falling back to the default for anything unusable. */
export function loadStart(store) {
  const isNumber = (value) => value !== null && value !== '' && typeof value !== 'boolean'
    && Number.isFinite(Number(value));
  try {
    const text = store?.get?.(START_STORAGE_KEY);
    if (!text) return { ...DEFAULT_START };
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULT_START };
    return normalizeStart({
      x: isNumber(parsed.x) ? parsed.x : DEFAULT_START.x,
      y: isNumber(parsed.y) ? parsed.y : DEFAULT_START.y,
      headingDeg: isNumber(parsed.headingDeg) ? parsed.headingDeg : DEFAULT_START.headingDeg,
      useForRoutes: parsed.useForRoutes !== false,
    });
  } catch {
    return { ...DEFAULT_START };
  }
}

/** Save a start and return it normalized, so callers keep one source of truth. */
export function saveStart(store, start) {
  const normalized = normalizeStart(start);
  try {
    store?.set?.(START_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    /* private window: the value still applies for this session */
  }
  return normalized;
}
