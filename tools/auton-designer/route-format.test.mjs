import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { parseRoute, routeToField } from './src/route.js';
import { exportRobotRoutine, parseRobotRoutine } from './src/routine-format.js';
import {
  parseDraft,
  parseRoute as parseSkillsRoute,
  saveUserRoute,
} from '../../main-skills-sim/model-3d/src/route.js';

test('robot routine export round-trips points and directives', () => {
  const text = exportRobotRoutine({
    name: 'Skills Test',
    mode: 'SKILLS',
    route: 'TURN_DRIVE_TURN',
    backwards: true,
    speed: 72,
    points: [
      { x: -18.25, y: 7.5, heading: 270 },
      { x: 22, y: 31, heading: 90 },
    ],
    actions: [{ point: 1, name: 'intake_in', values: [] }],
  });
  const document = JSON.parse(text);
  assert.equal(document.format, 'batman.auton');
  assert.equal(document.version, 2);
  assert.deepEqual(document.steps.map(({ type }) => type), ['pose', 'action', 'pose']);
  const parsed = parseRobotRoutine(text);

  assert.equal(parsed.name, 'Skills Test');
  assert.equal(parsed.mode, 'SKILLS');
  assert.equal(parsed.route, 'TURN_DRIVE_TURN');
  assert.equal(parsed.backwards, true);
  assert.deepEqual(parsed.points.map(({ x, y, speed, heading }) => ({ x, y, speed, heading })), [
    { x: -18.25, y: 7.5, speed: 72, heading: 270 },
    { x: 22, y: 31, speed: 72, heading: 90 },
  ]);
  assert.deepEqual(parsed.actions.map(({ point, name, values }) => ({ point, name, values })), [
    { point: 1, name: 'intake_in', values: [] },
  ]);
});

test('3D route playback uses the same point coordinates and action order', () => {
  const text = exportRobotRoutine({
    name: 'Preview',
    backwards: true,
    points: [
      { x: -10, y: 15, heading: 270 },
      { x: 20, y: 25, heading: 90 },
    ],
    actions: [{ point: 1, name: 'intake_in', values: [] }],
  });
  const route = parseRoute(text);

  assert.deepEqual(route.errors, []);
  assert.deepEqual(route.steps.map(({ command, args }) => [command, args]), [
    ['start', ['-10', '15', '-180']],
    ['intake', ['in']],
    ['goto', ['20', '25', 'back', '60']],
    ['turn', ['0']],
  ]);
  const start = routeToField(-10, 15, -180);
  assert.equal(start.x, 70.205 + -10);
  assert.equal(start.y, 70.205 + 15);
  assert.equal(Math.abs(start.heading), Math.PI);
});

test('invalid point speeds and out-of-range action indexes are rejected', () => {
  assert.throws(() => parseRobotRoutine(
    '#PATH-POINTS-START bad\n1,2,128,0\n#PATH.JERRYIO-DATA {}\n',
  ), /speed must be from 0 to 127/);
  assert.throws(() => parseRobotRoutine(
    '#PATH-POINTS-START bad\n1,2,60,0\n#AUTON-ACTION 2 intake_in\n#PATH.JERRYIO-DATA {}\n',
  ), /outside the routine/);
  assert.throws(() => parseRobotRoutine(JSON.stringify({
    format: 'batman.auton',
    version: 2,
    steps: [{ type: 'action', point: 1, name: 'intake_in', values: [] }],
  })), /match the next path point/);
  assert.throws(() => parseRobotRoutine(JSON.stringify({
    format: 'batman.auton',
    version: 3,
    steps: [{ type: 'pose', x: 1, y: 2, headingDeg: 0 }],
  })), /version 2/);
});

test('both routines exposed by the simulator are robot-runnable', () => {
  for (const filename of ['override-game.auton.json', 'override-skills.auton.json']) {
    const text = readFileSync(`static/${filename}`, 'utf8');
    const route = parseRoute(text);
    assert.deepEqual(route.errors, [], filename);
    assert.ok(route.steps.length > 0, filename);
  }
});

test('legacy robot text routines remain importable', () => {
  for (const filename of ['override-game.auton.txt', 'override-skills.auton.txt']) {
    const text = readFileSync(`static/${filename}`, 'utf8');
    assert.ok(parseRobotRoutine(text).points.length > 0, filename);
    assert.deepEqual(parseRoute(text).errors, [], filename);
  }
});

test('Main Skills command routines use versioned JSON and remain editable', () => {
  const text = JSON.stringify({
    format: 'batman.auton',
    version: 2,
    name: 'Skills JSON',
    mode: 'SKILLS',
    settings: { route: 'BOOMERANG', backwards: false, speed: 60 },
    steps: [
      { type: 'command', name: 'start', args: ['59.95', '0', '0'] },
      { type: 'command', name: 'intake', args: ['in'] },
      { type: 'command', name: 'wait', args: ['250'] },
    ],
  });
  const route = parseSkillsRoute(text);
  assert.deepEqual(route.errors, []);
  assert.deepEqual(route.steps.map(({ command, args }) => [command, args]), [
    ['start', ['59.95', '0', '0']],
    ['intake', ['in']],
    ['wait', ['250']],
  ]);
  assert.deepEqual(parseDraft(text).map(({ command, args }) => [command, args]), [
    ['start', ['59.95', '0', '0']],
    ['intake', ['in']],
    ['wait', ['250']],
  ]);
  const unsupported = parseSkillsRoute(JSON.stringify({
    format: 'batman.auton',
    version: 2,
    steps: [{ type: 'command', name: '__proto__', args: [] }],
  }));
  assert.equal(unsupported.steps.length, 1);
  assert.match(unsupported.errors[0].message, /not a route command/);
});

test('Main Skills route saving writes the canonical JSON payload', async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  try {
    await saveUserRoute('JSON Save Test', 'start 59.95 0 0\nintake in\n');
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.match(request.url, /\/api\/routes\/save\?name=json-save-test$/);
  const routine = JSON.parse(request.options.body);
  assert.equal(routine.format, 'batman.auton');
  assert.equal(routine.version, 2);
  assert.equal(routine.name, 'JSON Save Test');
  assert.deepEqual(routine.steps, [
    { type: 'command', name: 'start', args: ['59.95', '0', '0'] },
    { type: 'command', name: 'intake', args: ['in'] },
  ]);
});
