"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { loadModule } = require("./qmljs.js");

const C = loadModule("Cogo.js");
const V = loadModule("Curves.js");

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b} (tol ${tol})`);

// Reference curve worked by hand: R = 500, delta = 30 degrees.
//   T  = 500 tan(15)      = 133.97460
//   L  = 500 x 30 x pi/180 = 261.79939
//   LC = 2 x 500 sin(15)   = 258.81905
//   M  = 500 (1 - cos 15)  = 17.03709
//   E  = 500 (sec 15 - 1)  = 17.63809
test("circular curve elements from radius and delta", () => {
  const c = V.solveCircular({ radius: 500, delta: 30 });
  close(c.tangent, 133.974596, 1e-5);
  close(c.length, 261.799388, 1e-5);
  close(c.chord, 258.819045, 1e-5);
  close(c.middleOrdinate, 17.037087, 1e-5);
  close(c.external, 17.638093, 1e-5);
  close(c.degreeArc, 11.459156, 1e-5);
  assert.strictEqual(c.direction, 1);
});

test("a negative delta marks a left-hand curve without changing the elements", () => {
  const right = V.solveCircular({ radius: 500, delta: 30 });
  const left = V.solveCircular({ radius: 500, delta: -30 });
  assert.strictEqual(left.direction, -1);
  close(left.tangent, right.tangent);
  close(left.length, right.length);
});

test("the curve solver accepts any independent pair", () => {
  const ref = V.solveCircular({ radius: 500, delta: 30 });
  const pairs = [
    { tangent: ref.tangent, delta: 30 },
    { length: ref.length, delta: 30 },
    { chord: ref.chord, delta: 30 },
    { external: ref.external, delta: 30 },
    { middleOrdinate: ref.middleOrdinate, delta: 30 },
    { radius: 500, length: ref.length },
    { radius: 500, tangent: ref.tangent },
    { radius: 500, chord: ref.chord },
    { radius: 500, external: ref.external },
    { radius: 500, middleOrdinate: ref.middleOrdinate },
    { degreeArc: ref.degreeArc, delta: 30 },
    { degreeChord: ref.degreeChord, delta: 30 },
    { length: ref.length, tangent: ref.tangent },
    { length: ref.length, chord: ref.chord }
  ];
  for (const known of pairs) {
    const c = V.solveCircular(known);
    assert.ok(!c.error, `${JSON.stringify(known)} -> ${c.error}`);
    close(c.radius, 500, 1e-3);
    close(c.deltaAbs, 30, 1e-4);
  }
});

test("the curve solver refuses under-determined or impossible input", () => {
  assert.ok(V.solveCircular({ radius: 500 }).error);
  assert.ok(V.solveCircular({}).error);
  assert.ok(V.solveCircular({ radius: -5, delta: 30 }).error);
  assert.ok(V.solveCircular({ radius: 500, delta: 0 }).error);
  assert.ok(V.solveCircular({ radius: 500, delta: 400 }).error);
});

test("curve geometry places PC and PT a tangent length either side of the PI", () => {
  const c = V.solveCircular({ radius: 500, delta: 30 });
  const pi = C.pt(2000, 5000);
  const g = V.circularGeometry(c, pi, 90, null, 1500);

  close(C.distance2d(g.pc, pi), c.tangent);
  close(C.distance2d(g.pt, pi), c.tangent);
  // Both curve ends are exactly one radius from the centre.
  close(C.distance2d(g.center, g.pc), 500);
  close(C.distance2d(g.center, g.pt), 500);
  // The long chord matches the solved value.
  close(C.distance2d(g.pc, g.pt), c.chord, 1e-6);
  // Stations run PI - T to PC, then the arc length to PT.
  close(g.pcStation, 1500 - c.tangent);
  close(g.ptStation, 1500 - c.tangent + c.length);
});

test("the curve is tangent to both approach lines", () => {
  const c = V.solveCircular({ radius: 500, delta: 30 });
  const g = V.circularGeometry(c, C.pt(2000, 5000), 90, null, 1500);
  // The radius to the PC is perpendicular to the back tangent.
  close(Math.abs(C.norm180(C.azimuth(g.pc, g.center) - 90)), 90, 1e-6);
  close(Math.abs(C.norm180(C.azimuth(g.pt, g.center) - g.azOut)), 90, 1e-6);
});

test("an explicit ahead azimuth overrides the solved delta direction", () => {
  const c = V.solveCircular({ radius: 500, delta: 30 });
  // Heading east then turning to 060 is a left-hand curve.
  const g = V.circularGeometry(c, C.pt(0, 0), 90, 60, 1000);
  assert.strictEqual(g.direction, -1);
  close(g.deltaAbs, 30);
});

test("stakeout deflections reach half the delta at the PT", () => {
  const c = V.solveCircular({ radius: 500, delta: 30 });
  const g = V.circularGeometry(c, C.pt(2000, 5000), 90, null, 1500);
  const rows = V.circularStakeout(g, 50);

  assert.strictEqual(rows[0].kind, "PC");
  assert.strictEqual(rows[rows.length - 1].kind, "PT");
  close(rows[0].deflectionAbs, 0);
  // The total deflection from the back tangent to the PT is always delta/2.
  close(rows[rows.length - 1].deflectionAbs, 15, 1e-9);
  close(rows[rows.length - 1].chordFromPC, c.chord, 1e-6);
  // The final stakeout point is the PT itself.
  close(C.distance2d(rows[rows.length - 1].point, g.pt), 0, 1e-9);
});

test("every stakeout point lies exactly on the curve", () => {
  const c = V.solveCircular({ radius: 500, delta: 90 });
  const g = V.circularGeometry(c, C.pt(0, 0), 45, null, 2000);
  for (const row of V.circularStakeout(g, 25))
    close(C.distance2d(g.center, row.point), 500, 1e-6);
});

test("stakeout rows land on even stations between the PC and PT", () => {
  const c = V.solveCircular({ radius: 500, delta: 30 });
  const g = V.circularGeometry(c, C.pt(2000, 5000), 90, null, 1500);
  const evens = V.circularStakeout(g, 50).filter(r => r.kind === "even");
  assert.ok(evens.length > 0);
  for (const row of evens) {
    close(row.station % 50, 0, 1e-6);
    assert.ok(row.station > g.pcStation && row.station < g.ptStation);
  }
});

test("a left-hand curve stakes out to the left of the back tangent", () => {
  const c = V.solveCircular({ radius: 500, delta: -30 });
  const g = V.circularGeometry(c, C.pt(0, 0), 0, null, 1000);
  const rows = V.circularStakeout(g, 50);
  assert.ok(rows.every(r => r.deflection <= 1e-12));
  close(rows[rows.length - 1].deflection, -15, 1e-9);
});

// --- Spirals ---------------------------------------------------------------

test("spiral solution reproduces the standard clothoid relationships", () => {
  const s = V.solveSpiral(200, 1000, 40);
  assert.ok(!s.error);
  // Spiral angle theta_s = Ls / 2R, in degrees.
  close(s.thetaS, (200 / (2 * 1000)) * C.R2D, 1e-9);
  // The circular portion takes what is left after both spirals.
  close(s.deltaC, 40 - 2 * s.thetaS, 1e-9);
  close(s.circularLength, 1000 * s.deltaC * C.D2R, 1e-9);
  close(s.totalLength, 2 * 200 + s.circularLength, 1e-9);
  // X approaches Ls and Y stays small for a gentle spiral.
  assert.ok(s.X < 200 && s.X > 199);
  assert.ok(s.Y > 0 && s.Y < 7);
  // The shift p is positive, and the total tangent exceeds the circular one.
  assert.ok(s.p > 0);
  assert.ok(s.Ts > 1000 * Math.tan(20 * C.D2R));
});

test("spirals too long for the delta are refused with an explanation", () => {
  const s = V.solveSpiral(2000, 500, 10);
  assert.ok(s.error);
  assert.match(s.error, /spiral angle/i);
});

test("spiral inputs must be positive", () => {
  assert.ok(V.solveSpiral(0, 500, 30).error);
  assert.ok(V.solveSpiral(100, 0, 30).error);
  assert.ok(V.solveSpiral(100, 500, 0).error);
});

test("spiral geometry places TS, SC, CS and ST with consistent stationing", () => {
  const s = V.solveSpiral(200, 1000, 40);
  const g = V.spiralGeometry(s, C.pt(5000, 10000), 90, 3000);

  close(C.distance2d(g.ts, g.pi), s.Ts, 1e-6);
  close(C.distance2d(g.st, g.pi), s.Ts, 1e-6);
  // The circular portion runs at the design radius about the centre.
  close(C.distance2d(g.center, g.sc), 1000, 1e-4);
  close(C.distance2d(g.center, g.cs), 1000, 1e-4);

  close(g.tsStation, 3000 - s.Ts, 1e-9);
  close(g.scStation - g.tsStation, 200, 1e-9);
  close(g.csStation - g.scStation, s.circularLength, 1e-9);
  close(g.stStation - g.csStation, 200, 1e-9);
});

test("spiral stakeout starts at the TS with zero deflection and ends at the SC", () => {
  const s = V.solveSpiral(200, 1000, 40);
  const g = V.spiralGeometry(s, C.pt(5000, 10000), 90, 3000);
  const rows = V.spiralStakeout(s, g, 25);

  assert.strictEqual(rows[0].kind, "TS");
  assert.strictEqual(rows[rows.length - 1].kind, "SC");
  close(rows[0].deflectionAbs, 0);
  close(rows[0].distanceFromOrigin, 0);
  close(C.distance2d(rows[0].point, g.ts), 0, 1e-9);
  close(rows[rows.length - 1].distanceFromOrigin, 200, 1e-9);
  close(C.distance2d(rows[rows.length - 1].point, g.sc), 0, 1e-6);
  // A spiral's deflection at its end is about a third of the spiral angle.
  close(rows[rows.length - 1].deflectionAbs, s.thetaS / 3, 0.02);
});

test("spiral stakeout run from the far end closes on the CS", () => {
  const s = V.solveSpiral(200, 1000, 40);
  const g = V.spiralGeometry(s, C.pt(5000, 10000), 90, 3000);
  const rows = V.spiralStakeout(s, g, 25, true);
  assert.strictEqual(rows[0].kind, "ST");
  assert.strictEqual(rows[rows.length - 1].kind, "CS");
  close(C.distance2d(rows[0].point, g.st), 0, 1e-9);
  close(C.distance2d(rows[rows.length - 1].point, g.cs), 0, 1e-6);
  // Stationing decreases when running back from the ST.
  assert.ok(rows[rows.length - 1].station < rows[0].station);
});
