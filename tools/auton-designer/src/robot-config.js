// Robot One ("BATMAN", team 47874R) — every dimension the 3D model is built from.
// Units: inches, degrees. Robot frame: +x forward (intake end), +y left, +z up, origin on the floor
// under the centre of the drivetrain rails.
//
// src tags:
//   code     = value read from the PROS project (file:line in `ref`)
//   notebook = stated in the engineering notebook text (slide in `ref`)
//   count    = counted holes (0.5 in pitch) in a notebook photo
//   photo    = scaled from a notebook photo (accuracy about +/-0.5 in unless noted)
//   part     = standard VEX part dimension
//   rule     = game-manual limit, used only as a check
//   user     = told to me directly by the team
//   assumed  = not in any file; see ASSUMPTIONS.md

const v = (value, src, ref, note = '') => ({ value, src, ref, note });

export const ROBOT = {
  name: 'Robot One (47874R BATMAN)',

  chassis: {
    railLength: v(15.0, 'user', 'You, 2026-11-25, measured: the outside drivetrain length is 15 inches. Agrees with the hole count on slide 73 image133 (29.7 pitches between rail ends)', '30-hole C-channel'),
    outerWidth: v(12.5, 'user', 'You, 2026-11-25, measured: width is 12.5 inches, across the drive base (the red guide wheels stick out past it). Agrees with the hole count on slide 46 image79 (25 holes on the rear cross brace)', '25-hole C-channel'),
    railHeight: v(1.0, 'part', '1x2x1 C-channel, 2-hole face on the side'),
    railFlange: v(0.5, 'part', '1x2x1 C-channel'),
    podInnerRailOffset: v(2.5, 'photo', 'slide 46 image79 / slide 57 image129', 'outer face of outer rail to inner face of inner rail'),
    axleHeight: v(1.3785, 'code', 'main.cpp:79 (wheel_diameter 2.757 / 2)'),
    railCentreBelowAxle: v(0.25, 'photo', 'image133: omni hub sits in the upper hole row of the rail; wheel bottoms are 1.0-1.15 in below the rail centre'),
    rearOpenBetweenPods: v(true, 'photo', 'slide 98 image166: floor visible between the pods under the claw', 'gap = 7.5 in between the inner rails; a 5.61 in Goal fits'),
    rearBraceX: v(-2.6, 'photo', 'slide 98 image163: cross channel seen behind the claw', '+/-1; placed under the tower so the claw clears it'),
    rearBraceZ: v(2.9, 'photo', 'slide 98 image163', '+/-0.7'),
  },

  drivetrain: {
    wheelDiameter: v(2.757, 'code', 'main.cpp:79'),
    trackWidth: v(10.5, 'code', 'main.cpp:45'),
    wheelWidth: v(1.0, 'part', '2.75 in omni wheel'),
    // Axle x positions. Gear train read from slide 57 image129 and slide 73 image133:
    // omni(48T) - 36T - traction(48T) - 36T - 36T - 36T - omni(48T); centre distances 1.75 / 1.5 in.
    frontOmniX: v(4.75, 'photo', 'image133: axle 2.96 in from the front rail end; snapped to a hole (2.75)'),
    tractionX: v(1.25, 'photo', 'image133: 6.33 in from the front rail end; gear train gives +3.5 from the front omni'),
    rearOmniX: v(-5.25, 'photo', 'image133: 12.7-12.9 in from the front rail end; gear train gives +10.0 from the front omni'),
    gearX: v([3.0, -0.5, -2.0, -3.5], 'photo', 'image129 / image133', '36T gears between the wheels'),
    motorCartridgeRpm: v(600, 'code', 'main.cpp:47'),
    externalRatio: v(36 / 48, 'notebook', 'slides 42, 45: 36T input, 48T output, 450 rpm'),
    motors: v(4, 'code', 'main.cpp:126-156'),
    motorLayout: v('flat against the inside of the inner rails, on the first and last 36T gears', 'photo', 'slide 46 image79'),
  },

  lift: {
    // 3-stage string (cascade) lift on vertical C-channels. Stage 0 is fixed; the carriage carries the claw.
    stageDepth: v(0.98, 'photo', 'image133: three 1 in strips side by side, 2.94 in fore-aft'),
    towerFrontX: v(-0.54, 'photo', 'image133: strips span 8.04 to 10.98 in behind the front rail end'),
    uprightHalfSpacing: v(4.0, 'photo', 'slide 98 image166 (rear view): 3.75 +/-0.5; set to 4.0 so the uprights stand on the inner rails clear of the drive motors'),
    stageLength: v(16.27, 'user', 'Set so the top of the lowered lift is 17.9 in above the floor, which you measured on 2026-11-25. It was 15.87 from image133 (top at 17.56)'),
    stageBottomZ: v(1.63, 'photo', 'image133: uprights stand on top of the inner rails'),
    stowedTopZ: v(17.9, 'user', 'You, 2026-11-25, measured: the starting height is 17.9 inches at the top of the lowered cascade lift', 'must be under 18 (rule R3): 0.1 in to spare'),
    carriageLength: v(4.2, 'photo', 'slide 53 text: "third small C-Channel"; image133: its top is about 12 in above the floor'),
    // How far each part rises relative to the one it rides on, with the lift at the top of its travel.
    // You, 2026-11-25: the top of the fully raised lift is 46 inches above the floor (the model had 48).
    stageTravel: v([14.05, 14.05, 6.55], 'user', 'You, 2026-11-25: fully raised, the highest point is 46 in. That is the top of the last stage: 17.9 lowered plus 28.1. How far the carriage then runs up that stage (6.55) is assumed (A7)', 'stage 1, stage 2, carriage; the carriage rises 34.65 in all'),
    // Motor degrees at the top of the travel. NOT the 5000 in lift.cpp:15, which is only the program's upper limit:
    // the model used to take 5000 as the top, and on the real robot the route's lift moves then went far too high
    // (you, 2026-11-25). The lift motors are 200 rpm, not geared (you, same day), so they turn at most 1200
    // degrees a second. With the winch diameter (3/4 in, you, same day) the top works out at 2147 degrees.
    maxMotorDeg: v(2147, 'user', 'Worked out from your figures of 2026-11-25: the winch the string winds on is 3/4 in across, so one motor turn pulls 2.356 in of string; the motors drive it directly; and the first stage must rise 14.05 in for the top to reach 46 in. 14.05 / 2.356 = 5.96 turns. Agrees with your 1.8 s: 200 rpm motors turn 2160 degrees in that time', 'string building up on the winch would make it a little less'),
    winchDiameter: v(0.75, 'user', 'You, 2026-11-25: the diameter of the winch is 3/4 of an inch, where the string goes around'),
    codeLimitDeg: v(5000, 'code', 'lift.cpp:15 kMaxLiftTravelDegrees: the program will not drive the lift past this'),
    motorRpm: v(200, 'user', 'You, 2026-11-25: 200 rpm, not geared'),
    // User, 2026-11-23: the lift goes up a little quicker than the notebook's 2.54 s (slide 100, an older lift) and
    // comes down quicker still. No times were given, so both numbers are my guess at that (ASSUMPTIONS.md A49).
    fullRaiseSeconds: v(1.8, 'user', 'You, 2026-11-25, measured: 1.8 seconds to get from bottom to top', 'was 2.2, a guess'),
    fullLowerSeconds: v(1.75, 'assumed', 'comes down quicker than it goes up (you, 2026-11-23); 200 rpm motors cannot be much quicker than the 1.8 s they take going up', 'time it with a stopwatch'),
    maxTopZ: v(46.0, 'user', 'You, 2026-11-25: 46 inches, floor to the highest point, fully raised', 'was 48 from slide 53'),
    spoolZ: v(7.7, 'photo', 'image133: left lift motor spans 7.0-9.7 in, shaft at its lower end'),
    motors: v(2, 'code', 'main.cpp:188-189'),
  },

  claw: {
    // Counter-rotating roller claw on the lift carriage. Pivot axis is left-right. "From pivot" distances are
    // measured down the claw arm with the claw at 0 degrees (hanging down).
    pivotX: v(-4.85, 'photo', 'image133: roller reversing gears 12.35 in behind the front rail end'),
    // Lowered 1.4 in on 2026-11-23: the user said the claw sits lower, low enough to take a starting Pin-and-Cup
    // stack as one piece. 7.35 is the height at which the flex wheels (bottom at 6.35) reach the rim of a Cup
    // standing on the tiles (6.48) with the claw at 90 degrees, and at which the code's own angles work with the
    // lift at its 200-degree clearance: fully up (117.5) just passes over a standing Pin, 112.5 touches its top.
    // My photo reading was 8.75 +/-0.4 (image133 upper roller at 6.9 in). The user looked at the result the same
    // day and said the height is about right (A35); a tape measure would still pin it down.
    pivotZ: v(7.35, 'user', 'claw low enough to pick up a starting Pin and Cup together; see comment', 'photo reading was 8.75 +/-0.4'),
    pivotGearTeeth: v(48, 'code', 'main.cpp:194 ratio 0.25 with the 12T pinion; image166'),
    pinionTeeth: v(12, 'photo', 'image166: metal pinions on the shaft above the red gears'),
    pinionAngle: v(35, 'photo', 'image133: pivot motor shaft up and forward of the pivot', 'degrees above horizontal, toward the front'),
    upperRollerFromPivot: v(1.85, 'photo', 'image166'),
    rollerSpacing: v(3.5, 'photo', 'image163: 520 px between roller shafts against 300 px (2 in) wheels'),
    pinAxisFromPivot: v(3.6, 'photo', 'midway between the two rollers'),
    armLength: v(5.9, 'photo', 'image163'),
    rollerWheelDiameter: v(2.0, 'part', '2 in flex wheel'),
    width: v(6.0, 'photo', 'image163'),
    // Re-measured 2026-11-23 on image163. Across: against the 0.5 in hole pitch of the channel under the plate
    // (153 px per inch). Up and down the camera foreshortens, so the scale there is taken from the hole itself,
    // which is round: 336 px tall against 429 px wide, so 120 px per inch. Before this the plate was 6.0 x 5.2
    // with a 2.2 in slot; the hole is in fact a circle wider than a Pin's 2.35 in shoulder.
    plateWidth: v(6.4, 'photo', 'image163: 988 px between the plate edges', '+/-0.2'),
    plateHeight: v(4.1, 'photo', 'image163: about 490 px top to bottom at 120 px per inch', '+/-0.3'),
    plateHole: v(2.8, 'photo', 'image163: round hole 429 px across, spanning 5.6 channel holes', '+/-0.1; a circle, not a slot'),
    plateThroat: v(1.67, 'photo', 'image163: the hole is open to the top edge through a gap 255 px wide', '+/-0.1'),
    plateHoleDrop: v(0.32, 'photo', 'image163: hole centre 1.73 in above the bottom edge and 2.37 below the top', 'below the middle of the plate; the 0.5 in channel on the bottom edge then stops 1.23 in from the centre, just outside a Pin shoulder (1.18)'),
    plateOffset: v(1.25, 'photo', 'image133: plate 1.15-1.55 in behind the roller plane'),
    pinCentreAheadOfPlate: v(0.8, 'assumed', 'A18', 'flange stops just ahead of the plate, one half pokes through the hole'),
    gearRatio: v(0.25, 'code', 'main.cpp:194'),
    angles: v({ down: 0, flip: 15, grip: 62.5, up: 90, engage: 112.5, fullUp: 117.5 }, 'code', 'claw.cpp:240-282, controls.cpp:34-39'),
    motors: v('pivot: green cartridge (code). Rollers: notebook says 5.5 W, rear photo shows a full-size motor', 'notebook', 'slides 54, 56; image166'),
  },

  intake: {
    width: v(7.0, 'photo', 'slide 98 image175: floor roller fills the 7.5 in gap between the pods'),
    floorRollerX: v(8.1, 'photo', 'image175: just ahead of the pod end caps'),
    floorRollerZ: v(0.62, 'photo', 'image175: resting just above the tiles'),
    floorRollerDiameter: v(1.1, 'photo', 'image79'),
    // Floating upper arm: pivots at the back, rests on stops, and is pushed up by an object passing under it.
    armPivotX: v(1.4, 'photo', 'image133: arm bolt 6.17 in behind the front rail end'),
    armPivotZ: v(7.05, 'photo', 'image133'),
    armFrontX: v(8.83, 'photo', 'image133'),
    armFrontZ: v(5.44, 'photo', 'image133'),
    armHalfSpacing: v(4.4, 'photo', 'image175: front bar about 9.1 in wide'),
    upperRollerX: v(7.3, 'photo', 'image133'),
    upperRollerZ: v(4.55, 'photo', 'image133: shaft hangs 1.1 in below the arm on red standoffs'),
    upperRollerWidth: v(7.5, 'photo', 'image175'),
    flexWheelDiameter: v(2.0, 'part', '2 in flex wheel'),
    flexWheelCount: v(7, 'count', 'image175'),
    mouthGap: v(2.38, 'photo', 'between the floor roller (top 1.17) and the flex wheels (bottom 3.55)', 'the Pin shoulder is 2.35 and the Cup waist 2.32 (manual p132-133)'),
    armMaxRaise: v(12, 'assumed', 'A19', 'degrees; enough for the 3.16 in Pin flange to pass'),
    driveSprocketX: v(3.27, 'photo', 'image133: large red sprocket'),
    driveSprocketZ: v(8.25, 'photo', 'image133'),
    motorX: v(2.6, 'photo', 'image133: motor low on the left side, ahead of the tower', '+/-1; moved forward to clear the battery'),
    motorZ: v(3.6, 'photo', 'image133'),
    motors: v(1, 'code', 'main.cpp:185'),
    toggleTurnsPerMotorTurn: v(1 / 3.5, 'code', 'intake.cpp:3'),
  },

  extras: {
    // Toggle flippers: two arms over the intake with rubber bumpers hanging from the tips.
    flipperBaseX: v(1.4, 'photo', 'image133: shares the intake arm bolt'),
    flipperBaseZ: v(7.05, 'photo', 'image133'),
    flipperKneeX: v(4.4, 'photo', 'image133'),
    flipperKneeZ: v(12.5, 'photo', 'image133'),
    flipperTipX: v(9.7, 'photo', 'image133'),
    flipperTipZ: v(14.2, 'photo', 'image133'),
    flipperBumperZ: v(12.48, 'user', 'You, 2026-11-23: the black bumpers are right at the edge between colours on the Toggle. At the start that is the yellow/blue edge facing the field, 0.72 in below the Toggle axis (13.20, p135)', 'was 13.2 (axis height, you 2026-11-22); photo gives 13.05'),
    // Spinning flippers (photos of 2026-11-25; you, 2026-11-25: "they spin, and connected to the intake", two of them).
    flipperAxisX: v(7.9, 'assumed', 'A57: far enough back that the red sprocket on the shaft stays behind the front of the robot'),
    flipperAxisZ: v(13.2, 'user', 'You, 2026-11-22 (Q2): the flippers are the same height as the field Toggles (axis 13.20, p135). Taken for the new shaft too'),
    flipperBarLength: v(5.0, 'photo', 'IMG_3249: about ten 0.5 in holes, turning about the middle one', '+/-0.5'),
    flipperPaddleReach: v(4.1, 'photo', 'IMG_3249: the grey paddles end about 1.6 in beyond the bar', '+/-0.5; shaft to paddle tip'),
    flipperPaddleLength: v(2.6, 'photo', 'IMG_3249', '+/-0.4'),
    flipperPaddleWidth: v(1.8, 'photo', 'IMG_3250', '+/-0.4'),
    flipperSprocketTeeth: v(24, 'photo', 'IMG_3249: red sprocket about 3.7 in across', 'tooth count not read; a size guess'),
    // Tracking wheel (the odometry pod). The program gives it a radius of 1.0 in and puts it on the centre line
    // (main.cpp:85, :89), on port 12. Where along the robot it sits is in no file or photo: assumed (A64).
    trackingWheelX: v(-3.6, 'assumed', 'A64: between the drive pods, just ahead of where a Goal comes in under the claw', 'measure it: inches ahead of (+) or behind (-) the middle of the drive base'),
    trackingWheelDiameter: v(2.0, 'code', 'main.cpp:85 tracking_wheel_radius = 1.0'),
    // Distance sensors, one on each side (you, 2026-11-26: "The robot has four distance sensors, one of each
    // side"). Ports and the front and back positions are from main.cpp:94-105; the left and right positions are
    // 0, 0 there (not filled in) and the back one is written as 7 in AHEAD of the centre, which I take to be 7 in
    // behind. Heights are in no file. So: where each one sits is assumed (A60). `x` is inches ahead of the
    // robot's centre, `left` inches to its left, `height` inches above the tiles.
    distanceSensors: v([
      { side: 'front', port: 18, x: 7.878, left: 0, height: 4.0 },
      { side: 'back', port: 16, x: -7.0, left: 3.0, height: 4.0 },
      { side: 'left', port: 13, x: 0, left: 6.0, height: 4.0 },
      { side: 'right', port: 19, x: 0, left: -6.0, height: 4.0 },
    ], 'assumed', 'A60: ports and two offsets from main.cpp:94-105, the rest assumed', 'measure all four: ahead of centre, left of centre, height'),
    // V5 Distance Sensor: reads from 20 mm to 2000 mm; about +/-15 mm under 200 mm and about 5 % beyond that.
    distanceSensorRange: v([0.8, 78.7], 'part', 'V5 Distance Sensor: 20 mm to 2000 mm'),
    guideWheelDiameter: v(1.45, 'photo', 'image133: red discs on the front corners'),
    guideWheelX: v(7.2, 'photo', 'image133'),
    guideWheelZ: v(2.1, 'photo', 'image133'),
    guideWheelY: v(6.0, 'photo', 'image175: centred on the outer end of the pod cap'),
    trackingWheelPort: v(12, 'code', 'main.cpp:83'),
    trackingWheelDiameter: v(2.0, 'code', 'main.cpp:85 (effective radius 1.0)'),
  },
  mass: {
    total: v(14.0, 'assumed', 'A8', 'lb; no weight in the references'),
    comX: v(-1.0, 'assumed', 'A9'),
    comZ: v(5.0, 'assumed', 'A9', 'lift down'),
  },

  limits: {
    startCube: v(18.0, 'rule', 'R3 / SG1'),
    maxHeight: v(50.0, 'rule', 'SG3'),
  },
};

export const val = (o) => o.value;
