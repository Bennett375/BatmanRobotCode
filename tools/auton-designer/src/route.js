import { FIELD } from './field-data.js';
import { ROBOT } from './robot-config.js';
import { parseRobotRoutine } from './routine-format.js';

export const ROUTE_URL = '../../static/override-game.auton.json';
export const ROUTES = [
  {
    id: 'override-game',
    label: 'Override game',
    file: 'static/override-game.auton.json',
    url: ROUTE_URL,
    about: 'The canonical robot-compatible JSON routine used by routine 5 in src/main.cpp.',
  },
  {
    id: 'override-skills',
    label: 'Override skills',
    file: 'static/override-skills.auton.json',
    url: '../../static/override-skills.auton.json',
    about: 'The canonical robot-compatible JSON routine used by routine 6 in src/main.cpp.',
  },
];

const finite = (value) => value !== '' && Number.isFinite(Number(value));
const speedOk = (value) => finite(value) && Number(value) >= 1 && Number(value) <= 127;
const ROBOT_ACTIONS = {
  intake_in: () => ['intake', 'in'],
  intake_out: () => ['intake', 'out'],
  intake_stop: () => ['intake', 'stop'],
  roller_up: () => ['claw', 'up'],
  roller_down: () => ['claw', '0'],
  roller_intake: () => ['rollers', 'in'],
  roller_outtake: () => ['rollers', 'out'],
  roller_persistent: (values) => ['rollers', 'hold', String(values[0] ?? 30)],
  roller_stop_persistent: () => ['rollers', 'release'],
  roller_outtake_for: (values) => values.length === 2
    ? ['rollers', 'out_for', ...values.map(String)] : null,
  roller_spin_to: (values) => values.length === 2 ? ['claw', String(values[1])] : null,
  lift_up_to: (values) => values.length === 1 ? ['lift', String(values[0])] : null,
  lift_down_to: (values) => values.length === 1 ? ['lift', String(values[0])] : null,
  lift_up: () => ['lift', String(ROBOT.lift.maxMotorDeg.value), 'nowait'],
  lift_down: () => ['lift', '0', 'nowait'],
  wait: (values) => ['wait', String(values[0] ?? 100)],
};

function commandError(command, args) {
  switch (command) {
    case 'start':
      return args.length === 3 && args.every(finite) ? '' : 'needs X Y HEADING';
    case 'goto': {
      if (args.length < 2 || !args.slice(0, 2).every(finite)) return 'needs X Y';
      const rest = args.slice(2);
      if (rest[0] === 'back') rest.shift();
      return rest.length <= 1 && (!rest.length || speedOk(rest[0]))
        ? '' : 'needs X Y, optionally back and a speed from 1 to 127';
    }
    case 'drive':
      return (args.length === 1 || (args.length === 2 && speedOk(args[1]))) &&
        finite(args[0]) ? '' : 'needs a distance and optional speed from 1 to 127';
    case 'turn':
      return args.length === 1 && finite(args[0]) ? '' : 'needs a heading in degrees';
    case 'wait':
      return args.length === 1 && finite(args[0]) && Number(args[0]) >= 0 &&
        Number(args[0]) <= 60000 ? '' : 'needs a time from 0 to 60000 ms';
    case 'intake':
      return args.length === 1 && ['in', 'out', 'stop'].includes(args[0])
        ? '' : 'needs in, out or stop';
    case 'rollers':
      if (args.length === 1 && ['in', 'out', 'stop', 'release'].includes(args[0])) return '';
      if (args.length === 2 && args[0] === 'hold' && finite(args[1]) && Number(args[1]) >= 0) return '';
      if (args.length === 3 && args[0] === 'out_for' &&
          args.slice(1).every(finite) && Number(args[1]) >= 0 &&
          Number(args[2]) >= 0 && Number(args[2]) <= 60000) return '';
      return 'invalid roller action';
    case 'claw':
      return (args.length === 1 && args[0] === 'up') ||
        (args.length === 1 && finite(args[0]) && Number(args[0]) >= 0 && Number(args[0]) <= 120)
        ? '' : 'needs up or an angle from 0 to 120 degrees';
    case 'lift':
      return (args.length === 1 || (args.length === 2 && args[1] === 'nowait')) &&
        finite(args[0]) && Number(args[0]) >= 0 && Number(args[0]) <= 5000
        ? '' : 'needs a position from 0 to 5000 and optional nowait';
    default:
      return 'is not supported by the 3D simulator';
  }
}

export function parseRoute(text) {
  const parsed = parseRobotRoutine(text);
  const steps = [];
  const errors = [];
  const backwards = parsed.backwards ? ['back'] : [];

  const append = (command, args, line) => {
    const problem = commandError(command, args);
    steps.push({ line, command, args, text: [command, ...args].join(' ') });
    if (problem) errors.push({ line, message: `line ${line} (${command}): ${problem}` });
  };
  const appendAction = (action) => {
    const convert = ROBOT_ACTIONS[action.name];
    const converted = convert && convert(action.values);
    if (!converted) {
      errors.push({
        line: action.line,
        message: `line ${action.line} (${action.name}): not supported by the 3D simulator`,
      });
      return;
    }
    append(converted[0], converted.slice(1), action.line);
  };

  if (parsed.steps) {
    const firstPoseIndex = parsed.steps.findIndex((step) => step.type === 'pose');
    let poseIndex = 0;
    if (firstPoseIndex >= 0) {
      const first = parsed.points[0];
      append('start', [String(first.x), String(first.y), String(90 - first.heading)], first.line);
    }

    for (const step of parsed.steps) {
      if (step.type === 'command') {
        append(step.name, step.args, step.line);
        continue;
      }
      if (step.type === 'action') {
        appendAction(step);
        continue;
      }
      if (poseIndex++ === 0) continue;

      const point = parsed.points[poseIndex - 1];
      const args = [String(point.x), String(point.y), ...backwards];
      if (point.speed > 0) args.push(String(point.speed));
      append('goto', args, point.line);
      append('turn', [String(90 - point.heading)], point.line);
    }
    return { steps, errors };
  }

  const first = parsed.points[0];
  append('start', [String(first.x), String(first.y), String(90 - first.heading)], first.line);

  for (let i = 0; i < parsed.points.length; i++) {
    parsed.actions.filter((action) => action.point === i).forEach(appendAction);
    if (i === 0) continue;

    const point = parsed.points[i];
    const args = [String(point.x), String(point.y), ...backwards];
    if (point.speed > 0) args.push(String(point.speed));
    append('goto', args, point.line);
    append('turn', [String(90 - point.heading)], point.line);
  }
  parsed.actions
    .filter((action) => action.point === parsed.points.length)
    .forEach(appendAction);
  parsed.scriptCommands.forEach((action) => {
    const convert = ROBOT_ACTIONS[action.name];
    if (convert) {
      const converted = convert(action.values);
      if (converted) append(converted[0], converted.slice(1), action.line);
      else errors.push({
        line: action.line,
        message: `line ${action.line} (${action.name}): invalid simulator action arguments`,
      });
    } else {
      append(action.name, action.values.map(String), action.line);
    }
  });

  return { steps, errors };
}

export async function loadRoute(url = ROUTE_URL) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not read ${url} (${response.status}).`);
  return parseRoute(await response.text());
}

// Robot routines use a centred field frame with the red Alliance Station's wall at x = -72 (the robot starts at
// x = -59.955 facing it, heading 180). The simulator's drawing frame starts at the inside lower-left corner, by the
// red wall, with the same axes, so the routine frame is the drawing frame moved to the field centre.
export function routeToField(x, y, headingDeg) {
  const heading = (headingDeg * Math.PI) / 180;
  return {
    x: FIELD.centre + x,
    y: FIELD.centre + y,
    heading: Math.atan2(Math.sin(heading), Math.cos(heading)),
  };
}

// The reverse: a drawing-frame pose (heading in radians) to the routine frame (heading in degrees, -180..180].
export function fieldToRoute(x, y, heading = 0) {
  const h = Math.atan2(Math.sin(heading), Math.cos(heading)) * 180 / Math.PI;
  return { x: x - FIELD.centre, y: y - FIELD.centre, headingDeg: h === -180 ? 180 : h };
}
