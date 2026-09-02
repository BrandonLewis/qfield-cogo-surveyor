"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { loadModule } = require("./qmljs.js");

const C = loadModule("Cogo.js");
const T = loadModule("Traverse.js");

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b} (tol ${tol})`);

// A 400 x 300 rectangle walked clockwise from its north-west corner.
function rectangle(lastLeg = 300) {
  return T.computeTraverse(C.pt(1000, 5000), [
    { mode: "azimuth", angle: 90, distance: 400, desc: "E" },
    { mode: "azimuth", angle: 180, distance: 300, desc: "S" },
    { mode: "azimuth", angle: 270, distance: 400, desc: "W" },
    { mode: "azimuth", angle: 0, distance: lastLeg, desc: "N" }
  ]);
}

test("a traverse walks out coordinates leg by leg", () => {
  const r = rectangle();
  assert.strictEqual(r.points.length, 5);
  assert.strictEqual(r.courses.length, 4);
  close(r.points[1].point.x, 1400);
  close(r.points[1].point.y, 5000);
  close(r.points[2].point.y, 4700);
  close(r.perimeter, 1400);
});

test("latitudes and departures follow the azimuth", () => {
  const r = rectangle();
  close(r.courses[0].departure, 400);
  close(r.courses[0].latitude, 0);
  close(r.courses[1].latitude, -300);
  close(r.courses[1].departure, 0);
  close(r.sumLatitude, 0, 1e-9);
  close(r.sumDeparture, 0, 1e-9);
});

test("a perfectly closed loop reports zero misclosure", () => {
  const cl = T.closure(rectangle());
  close(cl.linearError, 0, 1e-9);
  assert.strictEqual(cl.precision, Infinity);
  assert.strictEqual(cl.precisionText, "exact");
});

test("misclosure and relative precision are reported the way a survey report does", () => {
  const r = rectangle(299.8);
  const cl = T.closure(r);
  // The short last leg leaves the traverse 0.2 south of where it started.
  close(cl.errorNorth, -0.2, 1e-9);
  close(cl.errorEast, 0, 1e-9);
  close(cl.linearError, 0.2, 1e-9);
  close(cl.precision, 1399.8 / 0.2, 1e-6);
  assert.strictEqual(cl.precisionText, "1:6999");
});

test("closure can be taken against a known point instead of the start", () => {
  const r = T.computeTraverse(C.pt(0, 0), [
    { mode: "azimuth", angle: 0, distance: 100 }
  ]);
  const cl = T.closure(r, C.pt(0, 100.05));
  close(cl.errorNorth, -0.05, 1e-9);
  close(cl.linearError, 0.05, 1e-9);
});

test("the compass rule closes the traverse exactly", () => {
  const adj = T.compassRule(rectangle(299.8));
  const first = adj.points[0].point;
  const last = adj.points[adj.points.length - 1].point;
  close(C.distance2d(first, last), 0, 1e-9);
});

test("compass rule corrections are proportional to leg length", () => {
  const r = rectangle(299.8);
  const adj = T.compassRule(r);
  // Total latitude correction is +0.2, split by length over a 1399.8 perimeter.
  close(adj.courses[0].latitudeCorrection, 0.2 * (400 / 1399.8), 1e-9);
  close(adj.courses[1].latitudeCorrection, 0.2 * (300 / 1399.8), 1e-9);
  const totalLatCorrection = adj.courses.reduce((s, c) => s + c.latitudeCorrection, 0);
  close(totalLatCorrection, 0.2, 1e-9);
});

test("the transit rule closes the traverse and weights by latitude and departure", () => {
  const r = rectangle(299.8);
  const adj = T.transitRule(r);
  close(C.distance2d(adj.points[0].point, adj.points[adj.points.length - 1].point), 0, 1e-9);
  // Legs running due east have no latitude, so they take no latitude correction.
  close(adj.courses[0].latitudeCorrection, 0, 1e-12);
  assert.ok(Math.abs(adj.courses[1].latitudeCorrection) > 0);
});

test("adjusted courses carry recomputed distances and azimuths", () => {
  const adj = T.compassRule(rectangle(299.8));
  for (const c of adj.courses) {
    close(c.distance, Math.sqrt(c.latitude ** 2 + c.departure ** 2), 1e-9);
    close(c.azimuth, C.norm360(Math.atan2(c.departure, c.latitude) * C.R2D), 1e-9);
  }
});

// --- Angle modes -----------------------------------------------------------

test("angleRight is turned from the back line, the way a total station reads", () => {
  const r = T.computeTraverse(C.pt(0, 0), [
    { mode: "azimuth", angle: 0, distance: 100 },
    { mode: "angleRight", angle: 90, distance: 100 }
  ]);
  // Coming in on 000, the back line is 180; turning 90 right gives 270.
  close(r.courses[1].azimuth, 270);
});

test("angleLeft mirrors angleRight", () => {
  const r = T.computeTraverse(C.pt(0, 0), [
    { mode: "azimuth", angle: 0, distance: 100 },
    { mode: "angleLeft", angle: 90, distance: 100 }
  ]);
  close(r.courses[1].azimuth, 90);
});

test("deflection angles turn from the prolongation of the previous leg", () => {
  const r = T.computeTraverse(C.pt(0, 0), [
    { mode: "azimuth", angle: 0, distance: 100 },
    { mode: "deflection", angle: 90, distance: 100 },
    { mode: "deflection", angle: -45, distance: 100 }
  ]);
  close(r.courses[1].azimuth, 90);
  close(r.courses[2].azimuth, 45);
});

test("an angular first leg can start from a supplied back azimuth", () => {
  const r = T.computeTraverse(C.pt(0, 0), [
    { mode: "angleRight", angle: 90, distance: 100 }
  ], 0);
  close(r.courses[0].azimuth, 270);
});

test("an angular first leg without a starting azimuth is an error, not a guess", () => {
  const r = T.computeTraverse(C.pt(0, 0), [
    { mode: "angleRight", angle: 90, distance: 100 }
  ]);
  assert.strictEqual(r.courses.length, 0);
  assert.ok(r.errors.some(e => /starting azimuth/.test(e)));
});

test("bad input stops the traverse and is reported", () => {
  const missingDistance = T.computeTraverse(C.pt(0, 0), [
    { mode: "azimuth", angle: 0, distance: 100 },
    { mode: "azimuth", angle: 90 }
  ]);
  assert.strictEqual(missingDistance.courses.length, 1);
  assert.ok(missingDistance.errors.some(e => /distance/.test(e)));

  const badMode = T.computeTraverse(C.pt(0, 0), [
    { mode: "azimuth", angle: 0, distance: 100 },
    { mode: "sideshot", angle: 10, distance: 50 }
  ]);
  assert.ok(badMode.errors.some(e => /unknown angle mode/.test(e)));
});

// --- Elevations ------------------------------------------------------------

test("zenith angles reduce slope distances and carry elevation", () => {
  const r = T.computeTraverse(C.pt(0, 0, 100), [
    { mode: "azimuth", angle: 0, distance: 100, zenith: 60 }
  ]);
  close(r.courses[0].distance, 100 * Math.sin(60 * C.D2R), 1e-9);
  close(r.courses[0].dz, 100 * Math.cos(60 * C.D2R), 1e-9);
  close(r.points[1].point.z, 100 + 100 * Math.cos(60 * C.D2R), 1e-9);
});

test("instrument and target heights shift the elevation difference", () => {
  const r = T.computeTraverse(C.pt(0, 0, 100), [
    { mode: "azimuth", angle: 0, distance: 100, dz: 5, hi: 5.2, ht: 6.0 }
  ]);
  close(r.courses[0].dz, 5 + 5.2 - 6.0, 1e-9);
});

test("vertical misclosure is reported and adjusted", () => {
  const r = T.computeTraverse(C.pt(0, 0, 100), [
    { mode: "azimuth", angle: 0, distance: 100, dz: 10 },
    { mode: "azimuth", angle: 90, distance: 100, dz: -5 },
    { mode: "azimuth", angle: 180, distance: 100, dz: -5 },
    { mode: "azimuth", angle: 270, distance: 100, dz: 0.2 }
  ]);
  const cl = T.closure(r);
  close(cl.errorElevation, 0.2, 1e-9);
  const adj = T.compassRule(r);
  close(adj.points[adj.points.length - 1].point.z, 100, 1e-9);
});

// --- Angles and area -------------------------------------------------------

test("interior angles of a polygon must total (n - 2) x 180", () => {
  const m = T.angularMisclosure([108, 108, 108, 108, 108]);
  close(m.expected, 540);
  close(m.misclosure, 0, 1e-9);

  const off = T.angularMisclosure([108, 108, 108, 108, 108.05]);
  close(off.misclosure, 0.05, 1e-9);
  close(off.misclosureSeconds, 180, 1e-6);
  close(off.perAngle, 0.01, 1e-9);
});

test("exterior and deflection angle sums use their own totals", () => {
  close(T.angularMisclosure([1, 2, 3, 4], "exterior").expected, 1080);
  close(T.angularMisclosure([1, 2, 3, 4], "deflection").expected, 360);
});

test("angle balancing spreads the misclosure evenly", () => {
  const b = T.balanceAngles([108, 108, 108, 108, 108.05]);
  close(b.correction, -0.01, 1e-9);
  close(b.balanced.reduce((s, a) => s + a, 0), 540, 1e-9);
});

test("fewer than three angles cannot be checked", () => {
  assert.strictEqual(T.angularMisclosure([90, 90]), null);
});

test("traverse area comes back in square units and acres", () => {
  const r = rectangle();
  const a = T.traverseArea(r.points);
  close(a.squareUnits, 120000, 1e-6);
  close(a.acres, 120000 / 43560, 1e-9);
  // The rectangle was walked clockwise.
  assert.strictEqual(a.clockwise, true);
});
