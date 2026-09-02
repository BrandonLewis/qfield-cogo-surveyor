"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { loadModule } = require("./qmljs.js");

const C = loadModule("Cogo.js");
const A = loadModule("Alignment.js");

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b} (tol ${tol})`);

// An L-shaped alignment: 1000 units east, then 1000 north, with a 200 radius
// curve at the PI. Starting station 1000.
function lAlignment() {
  return A.fromPIs([
    { x: 1000, y: 5000 },
    { x: 2000, y: 5000, radius: 200 },
    { x: 2000, y: 6000 }
  ], 1000);
}

test("a two-point alignment is a single tangent", () => {
  const al = A.fromPIs([{ x: 0, y: 0 }, { x: 0, y: 500 }], 0);
  assert.strictEqual(al.elements.length, 1);
  assert.strictEqual(al.elements[0].type, "line");
  close(al.elements[0].length, 500);
  close(A.endStation(al), 500);
});

test("an alignment needs at least two points", () => {
  const al = A.fromPIs([{ x: 0, y: 0 }], 0);
  assert.strictEqual(al.elements.length, 0);
  assert.ok(al.warnings.length > 0);
});

test("a curve at a PI splits the alignment into line, arc, line", () => {
  const al = lAlignment();
  assert.deepStrictEqual(al.elements.map(e => e.type), ["line", "arc", "line"]);
  assert.deepStrictEqual(al.warnings, []);
  // Tangent length for a 90 degree deflection at R=200 is exactly 200.
  close(al.elements[0].length, 800);
  close(al.elements[1].length, 200 * Math.PI / 2);
  close(al.elements[2].length, 800);
  // East then north is a left turn.
  assert.strictEqual(al.elements[1].direction, -1);
  close(al.elements[1].delta, -90);
});

test("stations run continuously from the start station", () => {
  const al = lAlignment();
  close(al.elements[0].startStation, 1000);
  close(al.elements[1].startStation, 1800);
  close(al.elements[2].startStation, 1800 + 200 * Math.PI / 2);
  close(A.totalLength(al), 800 + 200 * Math.PI / 2 + 800);
});

test("a PI with no radius leaves a sharp corner and keeps the full length", () => {
  const al = A.fromPIs([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 }
  ], 0);
  assert.deepStrictEqual(al.elements.map(e => e.type), ["line", "line"]);
  close(A.totalLength(al), 200);
});

test("a curve whose tangent overruns its neighbours is warned about, not dropped", () => {
  const al = A.fromPIs([
    { x: 0, y: 0 },
    { x: 100, y: 0, radius: 500 },
    { x: 100, y: 100 }
  ], 0);
  assert.ok(al.warnings.some(w => /overruns/.test(w)));
  assert.ok(al.elements.some(e => e.type === "arc"));
});

test("station/offset round-trips through tangents and curves", () => {
  const al = lAlignment();
  const end = A.endStation(al);
  for (let sta = 1000; sta <= end; sta += 37.5) {
    for (const off of [-40, -12.5, 0, 12.5, 40]) {
      const fwd = A.pointAtStationOffset(al, sta, off);
      const back = A.stationOffset(al, fwd.point);
      close(back.station, sta, 1e-6);
      close(back.offset, off, 1e-6);
    }
  }
});

test("offset sign is positive to the right looking up-station", () => {
  const al = A.fromPIs([{ x: 0, y: 0 }, { x: 0, y: 1000 }], 0); // due north
  // East of a northbound alignment is the right-hand side.
  const right = A.stationOffset(al, C.pt(25, 500));
  close(right.offset, 25);
  assert.strictEqual(right.side, "RT");
  const left = A.stationOffset(al, C.pt(-25, 500));
  close(left.offset, -25);
  assert.strictEqual(left.side, "LT");
});

test("a point on an arc reports the offset from the curve, not the chord", () => {
  const al = lAlignment();
  const arc = al.elements[1];
  // A point 30 outside the curve is 30 further from the centre than the radius.
  const outside = C.forward(arc.center, C.azimuth(arc.center, arc.start), arc.radius + 30);
  const so = A.stationOffset(al, outside);
  // The curve turns left, so its outside is the right-hand side.
  close(so.offset, 30, 1e-6);
  close(so.station, arc.startStation, 1e-6);
});

test("points beyond the ends are solved on the extended tangents and flagged", () => {
  const al = A.fromPIs([{ x: 0, y: 0 }, { x: 0, y: 1000 }], 500);
  const before = A.stationOffset(al, C.pt(10, -200));
  close(before.station, 300);
  close(before.offset, 10);
  assert.strictEqual(before.beyondStart, true);
  assert.strictEqual(before.onAlignment, false);

  const after = A.stationOffset(al, C.pt(-10, 1200));
  close(after.station, 1700);
  close(after.offset, -10);
  assert.strictEqual(after.beyondEnd, true);
});

test("outside a sharp corner the nearest point is the vertex itself", () => {
  const al = A.fromPIs([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 }
  ], 0);
  // Beyond the corner on the outside, no perpendicular lands on either leg.
  const so = A.stationOffset(al, C.pt(130, -40));
  close(so.station, 100, 1e-6);
  close(Math.abs(so.offset), Math.sqrt(30 * 30 + 40 * 40), 1e-6);
});

test("pointAtStation extends the end tangents rather than returning null", () => {
  const al = A.fromPIs([{ x: 0, y: 0 }, { x: 0, y: 100 }], 0);
  const before = A.pointAtStation(al, -50);
  close(before.point.y, -50);
  assert.strictEqual(before.extended, true);
  const after = A.pointAtStation(al, 150);
  close(after.point.y, 150);
  assert.strictEqual(after.extended, true);
  const inside = A.pointAtStation(al, 50);
  assert.strictEqual(inside.extended, false);
});

test("tangent azimuth rotates through a curve", () => {
  const al = lAlignment();
  close(A.pointAtStation(al, 1000).tangentAzimuth, 90);
  close(A.pointAtStation(al, A.endStation(al)).tangentAzimuth, 0);
  // Halfway round a 90 degree left curve the tangent has turned 45 degrees.
  const arc = al.elements[1];
  close(A.pointAtStation(al, arc.startStation + arc.length / 2).tangentAzimuth, 45);
});

test("stakeout stations include every even station plus the PC and PT", () => {
  const al = lAlignment();
  const rows = A.stakeoutStations(al, 100);
  const kinds = rows.map(r => r.kind);
  assert.ok(kinds.includes("PC"));
  assert.ok(kinds.includes("PT"));
  assert.ok(kinds.includes("BOA"));
  assert.ok(kinds.includes("EOA"));
  // Sorted, deduplicated and each carrying coordinates.
  for (let i = 1; i < rows.length; i++)
    assert.ok(rows[i].station > rows[i - 1].station);
  assert.ok(rows.every(r => r.point !== null));
});

test("an offset line stays exactly the offset distance from the centreline", () => {
  const al = lAlignment();
  for (const off of [-25, 15, 50]) {
    const line = A.offsetAlignment(al, off, 1);
    assert.ok(line.length > 3);
    // Every vertex of the offset line must solve back to the same offset.
    for (const p of line) {
      const so = A.stationOffset(al, p);
      close(so.offset, off, 1e-6);
    }
  }
});

test("offsetting a right-hand curve inward shrinks its radius", () => {
  // A right turn: north then east.
  const al = A.fromPIs([
    { x: 0, y: 0 },
    { x: 0, y: 1000, radius: 200 },
    { x: 1000, y: 1000 }
  ], 0);
  const arc = al.elements[1];
  assert.strictEqual(arc.direction, 1);
  const line = A.offsetAlignment(al, 50, 1);
  // The offset arc vertices sit 150 from the centre, not 250.
  const mid = line[Math.floor(line.length / 2)];
  close(C.distance2d(arc.center, mid), 150, 1e-6);
});

test("offsets of straight legs are mitred at a sharp corner", () => {
  const al = A.fromPIs([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 }
  ], 0);
  // East then north is a left turn, so the right-hand offset runs outside the
  // corner and must be mitred out to (110, -10) rather than crossing itself.
  const outside = A.offsetAlignment(al, 10, 1);
  assert.ok(
    outside.some(p => Math.abs(p.x - 110) < 1e-6 && Math.abs(p.y + 10) < 1e-6),
    "expected a mitred corner at (110, -10)");

  // The left-hand offset runs inside the corner and mitres in to (90, 10).
  const inside = A.offsetAlignment(al, -10, 1);
  assert.ok(
    inside.some(p => Math.abs(p.x - 90) < 1e-6 && Math.abs(p.y - 10) < 1e-6),
    "expected a mitred corner at (90, 10)");
});

test("stationOffset returns null for an empty alignment", () => {
  assert.strictEqual(A.stationOffset({ startStation: 0, elements: [] }, C.pt(0, 0)), null);
});
