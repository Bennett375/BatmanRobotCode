// Field data for VEX V5 Override (2026-27), taken ONLY from the game manual v2.1.
// Every number has the manual page it was read from. Units: inches. "p137" = printed page 137.
//
// Field frame used here ("drawing frame"): origin at the inside lower-left corner of the field in the
// manual's AUDIENCE VIEW drawings, +x to the right (toward the blue Alliance Station), +y away from the
// audience. The simulator recentres this on the field centre.

export const FIELD = {
  // p140 Portable Field Perimeter Specifications (the perimeter type visible in the team's photos)
  insideWallToWall: 140.41,   // p137 gives 140.41 [3566.4]; p140 rounds to 140.4
  wallHeight: 11.54,          // p140
  wallThickness: 2.0,         // p140
  // p141 Metal perimeter alternative: 140.50 inside, 11.50 tall, 1.27 thick (not modelled)
  tilesPerSide: 6,            // Appendix B "Floor": 6 x 6 foam tiles
  // Tile seam positions along each axis. p137 / p139 dimension strings.
  seams: [23.11, 46.66, 70.20, 93.75, 117.30],
  centre: 70.205,
};

// p138 Tape Line Specifications
export const TAPE = {
  width: 0.75,                 // DERIVED: Midfield square is dimensioned 34.05 outside (p138) and its corners sit on
                               // tile junctions 33.30 apart, so 34.05 - 33.30 = 0.75. Not printed as a number.
  autonLinePairWidth: 2.50,    // p138 detail A: 2.50 [63.5] across the pair of Autonomous Lines (read as outer edge to outer edge)
  midfieldOutside: 34.05,      // p138: 34.05 [864.8]
  // Midfield: "CENTER OF TAPE LINE ALIGNS WITH CENTER OF 4 TILES" (p138 detail B) -> corners on tile junctions.
  midfieldCorners: [[46.66, 70.20], [70.20, 93.75], [93.75, 70.20], [70.20, 46.66]],
  // Load Zone (p138 detail C): outside tape edge at the centre of the tile; inside tape edge along the tile teeth.
  loadZoneOuterX: 23.11 / 2,   // centre of the first tile = 11.555
  loadZoneSeamY: 23.11,        // measured from the nearer end wall
};

// p137 Field Element Locations
export const GOALS = [
  { id: 'red-A', type: 'alliance', color: 'red', x: 23.11, y: 46.66, quadrant: 'red-left' },
  { id: 'red-B', type: 'alliance', color: 'red', x: 46.66, y: 23.11, quadrant: 'red-bottom' },
  { id: 'blue-A', type: 'alliance', color: 'blue', x: 93.75, y: 117.30, quadrant: 'blue-top' },
  { id: 'blue-B', type: 'alliance', color: 'blue', x: 117.30, y: 93.75, quadrant: 'blue-right' },
  { id: 'neutral-L', type: 'neutral', color: 'black', x: 23.11, y: 93.75, quadrant: 'red-left' },
  { id: 'neutral-T', type: 'neutral', color: 'black', x: 46.66, y: 117.30, quadrant: 'blue-top' },
  { id: 'neutral-R', type: 'neutral', color: 'black', x: 117.30, y: 46.66, quadrant: 'blue-right' },
  { id: 'neutral-B', type: 'neutral', color: 'black', x: 93.75, y: 23.11, quadrant: 'red-bottom' },
  { id: 'midfield', type: 'tall', color: 'black', x: 70.20, y: 70.20, quadrant: 'midfield' },
];

// p134 Goal Specifications
export const GOAL_DIMS = {
  baseAcrossFlats: 5.61,   // [142.5]
  topAcrossFlats: 3.49,    // [88.8]
  cornerRadius: 3.22,      // R3.22 [81.9] centre to chamfered corner
  holeDiameter: 2.37,      // [60.1] the mouth of the dip in the top (the innermost ring of the rim on the top view)
  // The top is not a plain hole: p134's top view shows a dip that narrows to a small open hole in the middle.
  // The next two are MEASURED off that view (5.61 across flats = 1080 px), they are not printed as numbers:
  dipRimDiameter: 3.17,    // outermost ring of the rim round the dip (610 px). A Pin's flange is 3.16
  centreHoleDiameter: 1.40, // the open hole at the bottom of the dip (270 px). A Pin's tip is 1.40
  // ASSUMED (no side section in the manual): the dip follows a Pin Half's cone, 2.35 at the flange down to 1.40
  // over 2.29 in, which is what the matching diameters above suggest; the rim steps down 0.10 in.
  dipDepth: 2.29,
  dipRimDrop: 0.10,
  capHeight: 3.25,         // [82.5] alliance goal total height; also the sloped cap on the neutral goals
  baseLip: 0.39,           // [10]
  tagCentreHeight: 1.49,   // [37.8] AprilTag centre above the cap base
  allianceHeight: 3.25,    // [82.5]
  neutralHeight: 5.77,     // [146.5]
  neutralPlinth: 2.52,     // [64]
  tallHeight: 8.77,        // [222.7]
  tallPlinth: 5.52,        // [140.2]
};

// p135 Toggle Specifications, p137 positions (centred on each wall), p142 starting orientation
export const TOGGLE_DIMS = {
  length: 25.99,           // [660.2]
  triangleHeight: 2.03,    // [51.6] face to opposite vertex
  axisFromApex: 1.19,      // [30.2]
  axisHeight: 13.20,       // [335.3] above the floor
  faceWidth: 2.05,         // Appendix B "Toggle": each face approximately 2.05 wide
};
// Each Quadrant is red or blue by the Alliance Goal it contains (Appendix B "Quadrant").
// Start (p142): yellow facing up and into the field, the Alliance colour of that side facing out.
export const TOGGLES = [
  { id: 'toggle-left', wall: 'left', x: 0, y: 70.20, quadrant: 'red-left', side: 'red' },
  { id: 'toggle-bottom', wall: 'bottom', x: 70.20, y: 0, quadrant: 'red-bottom', side: 'red' },
  { id: 'toggle-top', wall: 'top', x: 70.20, y: 140.41, quadrant: 'blue-top', side: 'blue' },
  { id: 'toggle-right', wall: 'right', x: 140.41, y: 70.20, quadrant: 'blue-right', side: 'blue' },
];

// p136 Loader Specifications, p137 positions
export const LOADER_DIMS = {
  depthIntoField: 3.74,    // [95]
  width: 4.02,             // [102.1]
  boreDiameter: 3.39,      // [86]
  heightLowered: 14.37,    // [365]
  heightRaised: 22.97,     // [583.5]
  openingAboveFloor: 3.25, // [82.5]
  raisedBottom: 11.85,     // [301]
};
export const LOADERS = [
  { id: 'loader-red-top', color: 'red', wall: 'left', y: 128.97 },
  { id: 'loader-red-bottom', color: 'red', wall: 'left', y: 11.44 },
  { id: 'loader-blue-top', color: 'blue', wall: 'right', y: 128.97 },
  { id: 'loader-blue-bottom', color: 'blue', wall: 'right', y: 11.44 },
];

// p132 Pin Specifications
export const PIN_DIMS = {
  height: 6.50,            // [165]
  halfHeight: 2.93,        // [74.5] tip to the start of the flange
  tipCylinder: 0.64,       // [16.187] straight section at the tip
  tipDiameter: 1.40,       // [35.6]
  shoulderDiameter: 2.35,  // [59.6] cone diameter where it meets the flange
  flangeDiameter: 3.16,    // [80.3]
  flangeAcrossFlats: 3.02, // [76.793]
};

// p133 Cup Specifications
export const CUP_DIMS = {
  height: 6.48,            // [164.5]
  rimDiameter: 3.16,       // [80.2]
  waistDiameter: 2.32,     // [59]
};

// p139 Scoring Object Locations + p23 Figure FO-2 (orientation icons) + p59-60 RSC4 (Skills changes).
// Coordinates on p139: 1.58, 23.11, 43.50, 46.66, 49.82, 70.20, 90.59, 93.75, 96.91, 117.30, 138.83.
const W0 = 1.58, W1 = 138.83;
const trio = (a) => [a - 3.16, a, a + 3.16]; // 43.50 / 46.66 / 49.82 and 90.59 / 93.75 / 96.91

// 8 groups of three Cups against the walls, all gray side up; the middle Cup holds a yellow/yellow Pin (FO-2).
function wallGroups() {
  const out = [];
  for (const c of [46.66, 93.75]) {
    const t = trio(c);
    t.forEach((v, i) => {
      out.push({ kind: 'cup', x: v, y: W1, up: 'gray', pin: i === 1 ? ['yellow', 'yellow'] : null });
      out.push({ kind: 'cup', x: v, y: W0, up: 'gray', pin: i === 1 ? ['yellow', 'yellow'] : null });
      out.push({ kind: 'cup', x: W0, y: v, up: 'gray', pin: i === 1 ? ['yellow', 'yellow'] : null });
      out.push({ kind: 'cup', x: W1, y: v, up: 'gray', pin: i === 1 ? ['yellow', 'yellow'] : null });
    });
  }
  return out;
}

// Cups standing on the tape lines, clear side up, each holding one upright Pin. pin = [bottomHalf, topHalf].
const FIELD_CUPS = [
  { kind: 'cup', x: 117.30, y: 117.30, up: 'clear', pin: ['yellow', 'yellow'] },
  { kind: 'cup', x: 93.75, y: 93.75, up: 'clear', pin: ['yellow', 'yellow'] },
  { kind: 'cup', x: 46.66, y: 46.66, up: 'clear', pin: ['yellow', 'yellow'] },
  { kind: 'cup', x: 23.11, y: 23.11, up: 'clear', pin: ['yellow', 'yellow'] },
  { kind: 'cup', x: 70.20, y: 93.75, up: 'clear', pin: ['red', 'blue'] },   // blue half up
  { kind: 'cup', x: 93.75, y: 70.20, up: 'clear', pin: ['red', 'blue'] },   // blue half up
  { kind: 'cup', x: 46.66, y: 70.20, up: 'clear', pin: ['blue', 'red'] },   // red half up
  { kind: 'cup', x: 70.20, y: 46.66, up: 'clear', pin: ['blue', 'red'] },   // red half up
];

// 4 "stars" on the double Autonomous Line: a Cup (clear side up) with four Pins lying flat around it,
// yellow half toward the Cup. North and east Pins are blue/yellow, west and south are red/yellow (FO-2).
const STARS = [[23.11, 117.30], [46.66, 93.75], [93.75, 46.66], [117.30, 23.11]];

export function scoringObjects(mode = 'skills') {
  const list = [...wallGroups(), ...FIELD_CUPS];
  for (const [x, y] of STARS) {
    list.push({ kind: 'cup', x, y, up: 'clear', pin: null });
    list.push({ kind: 'pin-flat', x, y, dir: [0, 1], colors: ['yellow', 'blue'] });
    list.push({ kind: 'pin-flat', x, y, dir: [1, 0], colors: ['yellow', 'blue'] });
    list.push({ kind: 'pin-flat', x, y, dir: [-1, 0], colors: ['yellow', 'red'] });
    list.push({ kind: 'pin-flat', x, y, dir: [0, -1], colors: ['yellow', 'red'] });
  }
  if (mode === 'head-to-head') {
    // p139 note + FO-2: the five neutral Goals each start with a yellow/yellow Pin. RSC4c removes these for Skills.
    for (const g of GOALS) if (g.color === 'black') list.push({ kind: 'pin-in-goal', goal: g.id, colors: ['yellow', 'yellow'] });
  }
  return list;
}

// RSC4b (p59): Skills Match Loads that begin off the field; RSC2c: one red/yellow Preload.
export const SKILLS_MATCH_LOADS = { redYellowPins: 3, blueYellowPins: 4, cups: 7, preload: ['red', 'yellow'] };
// Head-to-Head, red Alliance (Field Overview, p20): 10 Cups and 10 red/yellow Pins are that Alliance's Match Loads,
// and the 2 yellow/yellow Match Loads are one per Alliance (the VEX U field setup, p97, says each Alliance "gains
// an additional two" and then lists 3). SG5: a red Alliance Preload is a red/yellow Pin.
export const HEAD_TO_HEAD_MATCH_LOADS = { redYellowPins: 10, blueYellowPins: 0, yellowYellowPins: 1, cups: 10, preload: ['red', 'yellow'] };
