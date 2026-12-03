import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { parseRoute, routeToField } from './src/route.js';
import { exportRobotRoutine, parseRobotRoutine } from './src/routine-format.js';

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
  const parsed = parseRobotRoutine(text);

  assert.equal(parsed.name, 'Skills-Test');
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
  assert.equal(start.x, 70.205 - -10);
  assert.equal(start.y, 70.205 - 15);
  assert.equal(start.heading, 0);
});

test('invalid point speeds and out-of-range action indexes are rejected', () => {
  assert.throws(() => parseRobotRoutine(
    '#PATH-POINTS-START bad\n1,2,128,0\n#PATH.JERRYIO-DATA {}\n',
  ), /speed must be from 0 to 127/);
  assert.throws(() => parseRobotRoutine(
    '#PATH-POINTS-START bad\n1,2,60,0\n#AUTON-ACTION 2 intake_in\n#PATH.JERRYIO-DATA {}\n',
  ), /outside the routine/);
});

test('both routines exposed by the simulator are robot-runnable', () => {
  for (const filename of ['override-game.auton.txt', 'override-skills.auton.txt']) {
    const text = readFileSync(`static/${filename}`, 'utf8');
    const route = parseRoute(text);
    assert.deepEqual(route.errors, [], filename);
    assert.ok(route.steps.length > 0, filename);
  }
});
