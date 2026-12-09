import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_START,
  START_LIMIT,
  START_PRESETS,
  START_STORAGE_KEY,
  loadStart,
  normalizeHeadingDeg,
  normalizeStart,
  rotateStart,
  saveStart,
} from './src/field-setup.js';

const close = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);

// A stand-in for main.js's localStorage helper.
function fakeStore(initial) {
  const data = new Map(initial ? [[START_STORAGE_KEY, initial]] : []);
  return {
    get: (key) => (data.has(key) ? data.get(key) : null),
    set: (key, value) => data.set(key, value),
    raw: data,
  };
}

test('headings are wrapped into [0, 360)', () => {
  assert.equal(normalizeHeadingDeg(0), 0);
  assert.equal(normalizeHeadingDeg(-90), 270);
  assert.equal(normalizeHeadingDeg(360), 0);
  assert.equal(normalizeHeadingDeg(450), 90);
  assert.equal(normalizeHeadingDeg(-360), 0);
  assert.equal(normalizeHeadingDeg('12.5'), 12.5);
  assert.equal(normalizeHeadingDeg('nope'), 0);
  assert.equal(normalizeHeadingDeg(Number.NaN), 0);
  assert.equal(normalizeHeadingDeg(-0.0001) > 359.9, true);
});

test('a start is clamped to the field and always has a heading in range', () => {
  assert.deepEqual(normalizeStart({ x: 10, y: -20, headingDeg: 90 }), {
    x: 10, y: -20, headingDeg: 90, useForRoutes: true,
  });
  assert.equal(normalizeStart({ x: 500 }).x, START_LIMIT);
  assert.equal(normalizeStart({ y: -500 }).y, -START_LIMIT);
  assert.equal(normalizeStart({ headingDeg: -45 }).headingDeg, 315);
  assert.equal(normalizeStart({ x: 'x', y: null }).x, 0);
  assert.equal(normalizeStart({ useForRoutes: false }).useForRoutes, false);
  assert.deepEqual(normalizeStart(null), { x: 0, y: 0, headingDeg: 0, useForRoutes: true });
  assert.deepEqual(normalizeStart(undefined), { x: 0, y: 0, headingDeg: 0, useForRoutes: true });
});

test('the default start is the first pose of the game routine, in the drawing frame', () => {
  // routeToField() in route.js maps this to the drawing frame: x -59.955, y 0, heading 180 becomes
  // x 10.25, y 70.205, heading PI (the drawing frame is the routine frame moved to the corner).
  const centre = 70.205;
  close(centre + DEFAULT_START.x, 10.25, 1e-6);
  close(centre + DEFAULT_START.y, 70.205, 1e-6);
  assert.equal(DEFAULT_START.headingDeg, 180);
});

test('a quarter turn is a rotation about the field centre, heading included', () => {
  const start = { x: 60, y: 0, headingDeg: 0 };
  assert.deepEqual(rotateStart(start, 0), normalizeStart(start));

  const ninety = rotateStart(start, 1);
  close(ninety.x, 0);
  close(ninety.y, 60);
  assert.equal(ninety.headingDeg, 90);

  const back = rotateStart(start, 4);
  close(back.x, start.x);
  close(back.y, start.y);
  assert.equal(back.headingDeg, 0);

  // Turning the other way is three quarter turns, not a half turn.
  assert.deepEqual(rotateStart(start, -1), rotateStart(start, 3));
  assert.equal(rotateStart(start, -1).headingDeg, 270);
});

test('the four presets are the same pose against each wall', () => {
  assert.equal(START_PRESETS.length, 4);
  START_PRESETS.forEach(({ start }, index) => {
    assert.deepEqual(start, rotateStart(DEFAULT_START, index));
    assert.ok(start.headingDeg >= 0 && start.headingDeg < 360);
    assert.ok(Math.abs(start.x) <= START_LIMIT && Math.abs(start.y) <= START_LIMIT);
  });
  // Each placement is on a different wall, level with the middle of it.
  close(Math.abs(START_PRESETS[0].start.x), DEFAULT_START.x, 1e-9);
  close(START_PRESETS[0].start.y, 0);
  close(START_PRESETS[1].start.x, 0);
  close(Math.abs(START_PRESETS[2].start.x), DEFAULT_START.x, 1e-9);
  close(START_PRESETS[3].start.x, 0);
});

test('the start survives a save and a load', () => {
  const store = fakeStore();
  assert.deepEqual(loadStart(store), { ...DEFAULT_START });

  const saved = saveStart(store, { x: -12.5, y: 33, headingDeg: 271, useForRoutes: false });
  assert.deepEqual(saved, { x: -12.5, y: 33, headingDeg: 271, useForRoutes: false });

  const raw = JSON.parse(store.get(START_STORAGE_KEY));
  assert.deepEqual(raw, saved);
  assert.deepEqual(loadStart(store), saved);
});

test('a stored start fills in whatever it is missing', () => {
  const store = fakeStore(JSON.stringify({ y: 10 }));
  const loaded = loadStart(store);
  assert.equal(loaded.x, DEFAULT_START.x);
  assert.equal(loaded.y, 10);
  assert.equal(loaded.headingDeg, DEFAULT_START.headingDeg);
  assert.equal(loaded.useForRoutes, true);
});

test('unusable stored data falls back to the default start', () => {
  for (const text of ['not json', 'null', '[]', '"start"', '{"x":"left"}']) {
    assert.deepEqual(loadStart(fakeStore(text)), { ...DEFAULT_START }, text);
  }
  assert.deepEqual(loadStart(null), { ...DEFAULT_START });
});

test('a store that refuses writes still returns the normalized start', () => {
  const readOnly = { get: () => null, set: () => { throw new Error('private window'); } };
  assert.deepEqual(saveStart(readOnly, { x: 200, y: 0, headingDeg: -10 }), {
    x: START_LIMIT, y: 0, headingDeg: 350, useForRoutes: true,
  });
});
