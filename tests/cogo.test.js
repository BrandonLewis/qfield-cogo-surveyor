"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { loadModule } = require("./qmljs.js");

const C = loadModule("Cogo.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b} (tol ${tol})`);

test("azimuth follows the survey convention: clockwise from north", () => {
  const o = C.pt(0, 0);
  close(C.azimuth(o, C.pt(0, 100)), 0);
  close(C.azimuth(o, C.pt(100, 0)), 90);
  close(C.azimuth(o, C.pt(0, -100)), 180);
  close(C.azimuth(o, C.pt(-100, 0)), 270);
  close(C.azimuth(o, C.pt(100, 100)), 45);
});

test("inverse returns distance, azimuth, back azimuth and bearing", () => {
  const inv = C.inverse(C.pt(1000, 5000), C.pt(1500, 5500));
  close(inv.distance, Math.sqrt(500 ** 2 + 500 ** 2), 1e-9);
  close(inv.azimuth, 45);
  close(inv.backAzimuth, 225);
  assert.strictEqual(inv.bearing.ns, "N");
  assert.strictEqual(inv.bearing.ew, "E");
  close(inv.bearing.angle, 45);
});

test("inverse carries elevation through to grade and zenith", () => {
  const inv = C.inverse(C.pt(0, 0, 100), C.pt(0, 100, 110));
  close(inv.dZ, 10);
  close(inv.gradePercent, 10);
  close(inv.slopeDistance, Math.sqrt(100 ** 2 + 10 ** 2), 1e-9);
  close(inv.zenithAngle, 90 - Math.atan2(10, 100) * C.R2D, 1e-9);
});

test("inverse reports no vertical data when either point lacks an elevation", () => {
  const inv = C.inverse(C.pt(0, 0), C.pt(0, 100, 110));
  assert.strictEqual(inv.dZ, null);
  assert.strictEqual(inv.gradePercent, null);
  assert.strictEqual(inv.zenithAngle, null);
});

test("forward and inverse round-trip", () => {
  const start = C.pt(1234.567, 8765.432);
  for (const az of [0, 37.5, 123.456, 271.9, 359.99]) {
    for (const d of [1, 250.75, 5000]) {
      const end = C.forward(start, az, d);
      close(C.azimuth(start, end), az, 1e-9);
      close(C.distance2d(start, end), d, 1e-9);
    }
  }
});

test("parseAngle accepts the formats a crew actually types", () => {
  close(C.parseAngle("45.5"), 45.5);
  close(C.parseAngle("45-30-00"), 45.5);
  close(C.parseAngle("45 30 00"), 45.5);
  close(C.parseAngle("45d30m00s"), 45.5);
  close(C.parseAngle("45°30'00\""), 45.5);
  close(C.parseAngle("45-30-15"), 45 + 30 / 60 + 15 / 3600, 1e-12);
  close(C.parseAngle("-12-30-00"), -12.5);
});

test("parseAngle reads quadrant bearings into azimuths", () => {
  close(C.parseAngle("N45-30-00E"), 45.5);
  close(C.parseAngle("S 45-30-00 E"), 180 - 45.5);
  close(C.parseAngle("S45-30-00W"), 180 + 45.5);
  close(C.parseAngle("N45-30-00W"), 360 - 45.5);
});

test("parseAngle rejects nonsense rather than guessing", () => {
  assert.strictEqual(C.parseAngle(""), null);
  assert.strictEqual(C.parseAngle("abc"), null);
  assert.strictEqual(C.parseAngle(null), null);
  // A quadrant bearing angle above 90 degrees is not a bearing.
  assert.strictEqual(C.parseBearing("N95-00-00E"), null);
});

test("azimuth and bearing convert both ways", () => {
  for (const az of [0, 15, 89.9, 90, 135, 180, 225, 270, 315, 359.5]) {
    const b = C.azimuthToBearing(az);
    close(C.parseBearing(`${b.ns}${b.angle}${b.ew}`), C.norm360(az), 1e-9);
  }
});

test("formatDms rolls 59.99 seconds up instead of printing 60", () => {
  assert.strictEqual(C.formatDms(45.9999999, 1), "46°00'00.0\"");
  assert.strictEqual(C.formatDms(0), "0°00'00.0\"");
  assert.strictEqual(C.formatDms(-1.5), "-1°30'00.0\"");
  assert.strictEqual(C.formatDms(null), "--");
});

test("deflection is signed and normalised to +/-180", () => {
  close(C.deflection(0, 90), 90);
  close(C.deflection(0, 270), -90);
  close(C.deflection(350, 10), 20);
  close(C.deflection(10, 350), -20);
  close(C.deflection(0, 180), 180);
});

test("angleRight is the clockwise turn between azimuths", () => {
  close(C.angleRight(0, 90), 90);
  close(C.angleRight(90, 0), 270);
  close(C.angleRight(350, 10), 20);
});

test("perpendicularFoot signs offsets right-positive", () => {
  const a = C.pt(0, 0);
  const b = C.pt(100, 0); // heading due east
  // South of an eastbound line is the right-hand side.
  close(C.perpendicularFoot(a, b, C.pt(50, -10)).offset, 10);
  close(C.perpendicularFoot(a, b, C.pt(50, 10)).offset, -10);
  close(C.perpendicularFoot(a, b, C.pt(50, -10)).alongDistance, 50);
});

test("perpendicularFoot returns null for a zero-length line", () => {
  assert.strictEqual(C.perpendicularFoot(C.pt(5, 5), C.pt(5, 5), C.pt(0, 0)), null);
});

test("bearing-bearing intersection", () => {
  const p = C.intersectTwoBearings(C.pt(0, 0), 45, C.pt(100, 0), 315);
  close(p.x, 50, 1e-9);
  close(p.y, 50, 1e-9);
  assert.strictEqual(C.intersectTwoBearings(C.pt(0, 0), 90, C.pt(0, 50), 90), null);
});

test("bearing-distance intersection returns both roots along the bearing", () => {
  const sols = C.intersectBearingDistance(C.pt(0, 0), 90, C.pt(100, 0), 20);
  assert.strictEqual(sols.length, 2);
  close(sols[0].x, 80, 1e-9);
  close(sols[1].x, 120, 1e-9);
  assert.strictEqual(C.intersectBearingDistance(C.pt(0, 0), 0, C.pt(100, 0), 20).length, 0);
});

test("distance-distance intersection returns left then right of the base line", () => {
  const sols = C.intersectTwoDistances(C.pt(0, 0), 50, C.pt(80, 0), 50);
  assert.strictEqual(sols.length, 2);
  close(sols[0].x, 40, 1e-9);
  close(Math.abs(sols[0].y), 30, 1e-9);
  // Circles that cannot reach each other give no answer rather than NaN.
  assert.strictEqual(C.intersectTwoDistances(C.pt(0, 0), 10, C.pt(100, 0), 10).length, 0);
  // Fully contained circles likewise.
  assert.strictEqual(C.intersectTwoDistances(C.pt(0, 0), 100, C.pt(1, 0), 10).length, 0);
});

test("tangent circles give a single solution", () => {
  const sols = C.intersectTwoDistances(C.pt(0, 0), 50, C.pt(100, 0), 50);
  assert.strictEqual(sols.length, 1);
  close(sols[0].x, 50, 1e-6);
});

test("area and perimeter of a closed figure", () => {
  const sq = [C.pt(0, 0), C.pt(100, 0), C.pt(100, 100), C.pt(0, 100)];
  close(C.area(sq), 10000, 1e-9);
  close(C.perimeter(sq, true), 400, 1e-9);
  close(C.perimeter(sq, false), 300, 1e-9);
  // Counter-clockwise entry is positive, clockwise negative.
  assert.ok(C.signedArea(sq) > 0);
  assert.ok(C.signedArea(sq.slice().reverse()) < 0);
});

test("acres and cubic yards", () => {
  close(C.toAcres(43560), 1, 1e-12);
  close(C.toCubicYards(27), 1, 1e-12);
  close(C.toHectares(10000), 1, 1e-12);
});

test("degree of curve, arc and chord definitions", () => {
  close(C.degreeOfCurveArc(5729.5779513082325), 1, 1e-9);
  close(C.radiusFromDegreeArc(1), 5729.5779513082325, 1e-6);
  // Chord definition is slightly different, and diverges as the curve sharpens.
  close(C.radiusFromDegreeChord(C.degreeOfCurveChord(1000)), 1000, 1e-6);
  assert.ok(C.degreeOfCurveChord(1000) > C.degreeOfCurveArc(1000));
  // A radius under half a chord length has no chord-definition degree.
  assert.strictEqual(C.degreeOfCurveChord(10), null);
});

test("station formatting and parsing round-trip", () => {
  assert.strictEqual(C.formatStation(1234.56), "12+34.56");
  assert.strictEqual(C.formatStation(0), "0+00.00");
  assert.strictEqual(C.formatStation(5), "0+05.00");
  assert.strictEqual(C.formatStation(-150), "-1+50.00");
  assert.strictEqual(C.formatStation(1234.56, 2, 1000), "1+234.56");
  close(C.parseStation("12+34.56"), 1234.56, 1e-9);
  close(C.parseStation("1234.56"), 1234.56, 1e-9);
  close(C.parseStation("1+234.56"), 1234.56, 1e-9);
  close(C.parseStation("-1+50.00"), -150, 1e-9);
  assert.strictEqual(C.parseStation("junk"), null);
});

test("formatStation rounds the remainder up into the next station", () => {
  assert.strictEqual(C.formatStation(99.999), "1+00.00");
});

test("slope reduction from a zenith angle", () => {
  const r = C.reduceSlope(100, 90);
  close(r.horizontal, 100, 1e-9);
  close(r.vertical, 0, 1e-9);
  const r2 = C.reduceSlope(100, 60);
  close(r2.horizontal, 100 * Math.sin(60 * C.D2R), 1e-9);
  close(r2.vertical, 100 * Math.cos(60 * C.D2R), 1e-9);
});

test("grade helpers", () => {
  close(C.gradePercent(5, 100), 5);
  assert.strictEqual(C.gradePercent(5, 0), null);
  close(C.gradeRatio(1, 3), 3);
  assert.strictEqual(C.gradeRatio(0, 100), null);
});

test("GNSS metres convert to US survey feet, and pass through in metric projects", () => {
  close(C.fromMetres(1200, "ft"), 3937);
  close(C.fromMetres(12.5, "m"), 12.5);
});
