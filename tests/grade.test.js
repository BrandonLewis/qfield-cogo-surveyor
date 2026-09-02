"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { loadModule } = require("./qmljs.js");

const C = loadModule("Cogo.js");
const G = loadModule("Grade.js");

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b} (tol ${tol})`);

test("ground above design is cut, ground below is fill", () => {
  const cut = G.cutFill(100, 103.25);
  assert.strictEqual(cut.kind, "cut");
  close(cut.depth, 3.25);
  assert.strictEqual(cut.text, "CUT 3.25");

  const fill = G.cutFill(100, 97.5);
  assert.strictEqual(fill.kind, "fill");
  close(fill.depth, -2.5);
  assert.strictEqual(fill.text, "FILL 2.50");
});

test("within tolerance the point is on grade rather than a hundredth of cut", () => {
  assert.strictEqual(G.cutFill(100, 100.002).kind, "grade");
  assert.strictEqual(G.cutFill(100, 100.002).text, "ON GRADE");
  // The tolerance can be tightened for precision work.
  assert.strictEqual(G.cutFill(100, 100.002, 0.001).kind, "cut");
});

test("cutFill refuses non-numeric input instead of returning NaN", () => {
  assert.strictEqual(G.cutFill(100, null), null);
  assert.strictEqual(G.cutFill("abc", 100), null);
});

// --- Vertical curves -------------------------------------------------------

// Worked crest curve: PVI at station 1000, elevation 500, +3% to -2%, L = 400.
//   BVC = 800 @ 494.00,  EVC = 1200 @ 496.00,  A = -5,  K = 80
//   high point at x = -g1 L / (g2 - g1) = 240 from the BVC -> station 1040
test("an equal-tangent vertical curve resolves its ends, K and turning point", () => {
  const vc = G.verticalCurve(1000, 500, 3, -2, 400);
  close(vc.A, -5);
  close(vc.K, 80);
  close(vc.bvcStation, 800);
  close(vc.bvcElevation, 494);
  close(vc.evcStation, 1200);
  close(vc.evcElevation, 496);
  assert.strictEqual(vc.crest, true);
  close(vc.turningPointStation, 1040);
  close(vc.turningPointElevation, 497.6);
});

test("elevations on a vertical curve follow the parabola and its tangents", () => {
  const vc = G.verticalCurve(1000, 500, 3, -2, 400);
  close(G.elevationOnVerticalCurve(vc, 800), 494);
  close(G.elevationOnVerticalCurve(vc, 1200), 496);
  close(G.elevationOnVerticalCurve(vc, 1040), 497.6);
  // At the PVI station the curve sits below the PVI by the middle ordinate,
  // which for a vertical curve is A x L / 800.
  close(vc.middleOrdinate, -5 * 400 / 800);
  close(G.elevationOnVerticalCurve(vc, 1000), 500 + vc.middleOrdinate);
  close(G.elevationOnVerticalCurve(vc, 1000), 497.5);
  // Outside the curve the tangent grades are extended.
  close(G.elevationOnVerticalCurve(vc, 700), 494 - 3, 1e-9);
  close(G.elevationOnVerticalCurve(vc, 1300), 496 - 2, 1e-9);
});

test("a sag curve is flagged and its low point found", () => {
  const vc = G.verticalCurve(1000, 500, -3, 2, 400);
  assert.strictEqual(vc.crest, false);
  close(vc.A, 5);
  close(vc.turningPointStation, 1040);
  assert.ok(vc.turningPointElevation < vc.bvcElevation);
});

test("a curve with no grade change has no turning point", () => {
  const vc = G.verticalCurve(1000, 500, 2, 2, 400);
  assert.strictEqual(vc.turningPointStation, null);
  assert.strictEqual(vc.K, null);
});

test("vertical curve length must be positive", () => {
  assert.ok(G.verticalCurve(1000, 500, 3, -2, 0).error);
  assert.strictEqual(G.verticalCurve(null, 500, 3, -2, 400), null);
});

// --- Profiles --------------------------------------------------------------

test("a profile computes its grades and applies vertical curves", () => {
  const p = G.buildProfile([
    { station: 0, elevation: 100 },
    { station: 500, elevation: 115, curveLength: 200 },
    { station: 1000, elevation: 105 }
  ]);
  assert.deepStrictEqual(p.errors, []);
  close(p.grades[0], 3);
  close(p.grades[1], -2);
  assert.strictEqual(p.curves.length, 1);

  close(G.elevationOnProfile(p, 0), 100);
  close(G.elevationOnProfile(p, 250), 107.5);
  close(G.elevationOnProfile(p, 1000), 105);
  // At the PVI the curve pulls the grade down by the middle ordinate.
  close(G.elevationOnProfile(p, 500), 115 - 1.25);
});

test("profile PVIs are sorted and grade breaks without curves are kept", () => {
  const p = G.buildProfile([
    { station: 1000, elevation: 105 },
    { station: 0, elevation: 100 },
    { station: 500, elevation: 115 }
  ]);
  assert.deepStrictEqual(p.pvis.map(v => v.station), [0, 500, 1000]);
  assert.strictEqual(p.curves.length, 0);
  close(G.elevationOnProfile(p, 500), 115);
});

test("a profile extends its end grades beyond the first and last PVI", () => {
  const p = G.buildProfile([
    { station: 0, elevation: 100 },
    { station: 100, elevation: 105 }
  ]);
  close(G.elevationOnProfile(p, -100), 95);
  close(G.elevationOnProfile(p, 200), 110);
});

test("overlapping vertical curves are reported", () => {
  const p = G.buildProfile([
    { station: 0, elevation: 100 },
    { station: 100, elevation: 110, curveLength: 400 },
    { station: 200, elevation: 100 }
  ]);
  assert.ok(p.errors.some(e => /extends/.test(e)));
});

test("a profile needs at least two PVIs", () => {
  const p = G.buildProfile([{ station: 0, elevation: 100 }]);
  assert.ok(p.errors.length > 0);
  assert.strictEqual(G.elevationOnProfile(p, 50), null);
});

// --- Templates -------------------------------------------------------------

const TEMPLATE = {
  left: [{ width: 12, slope: -2 }, { width: 6, slope: -4 }],
  right: [{ width: 12, slope: -2 }, { width: 6, slope: -4 }]
};

test("a template drops across the lane then the shoulder", () => {
  close(G.templateElevation(100, 0, TEMPLATE), 100);
  close(G.templateElevation(100, 6, TEMPLATE), 100 - 6 * 0.02);
  close(G.templateElevation(100, 12, TEMPLATE), 100 - 12 * 0.02);
  close(G.templateElevation(100, 18, TEMPLATE), 100 - 12 * 0.02 - 6 * 0.04);
  // Left and right are mirrored here, so the sign of the offset does not matter.
  close(G.templateElevation(100, -18, TEMPLATE), G.templateElevation(100, 18, TEMPLATE));
});

test("beyond the template the outermost slope is extended", () => {
  const at18 = G.templateElevation(100, 18, TEMPLATE);
  close(G.templateElevation(100, 25, TEMPLATE), at18 - 7 * 0.04);
});

test("an asymmetric template treats each side on its own", () => {
  const t = { left: [{ width: 10, slope: -5 }], right: [{ width: 10, slope: 2 }] };
  close(G.templateElevation(100, -10, t), 99.5);
  close(G.templateElevation(100, 10, t), 100.2);
});

test("with no template the centreline elevation carries across", () => {
  close(G.templateElevation(100, 25, null), 100);
  close(G.templateElevation(100, 25, {}), 100);
});

test("design elevation combines the profile and the template", () => {
  const p = G.buildProfile([
    { station: 0, elevation: 100 },
    { station: 1000, elevation: 110 }
  ]);
  close(G.designElevation(p, TEMPLATE, 500, 0), 105);
  close(G.designElevation(p, TEMPLATE, 500, 12), 105 - 0.24);
});

// --- Plane surfaces --------------------------------------------------------

test("a planar pad grades along its azimuth and across it", () => {
  // Origin at (0,0) elevation 100, running due north at +2%, cross grade -1%.
  const plane = G.planeSurface(C.pt(0, 0), 100, 0, 2, -1);
  close(G.planeElevation(plane, C.pt(0, 100)), 102);
  close(G.planeElevation(plane, C.pt(0, -100)), 98);
  // 50 east of a northbound line is 50 to the right.
  close(G.planeElevation(plane, C.pt(50, 0)), 99.5);
  close(G.planeElevation(plane, C.pt(-50, 0)), 100.5);
  close(G.planeElevation(plane, C.pt(50, 100)), 101.5);
});

// --- Slope staking ---------------------------------------------------------

test("a cut slope daylights where it meets rising ground", () => {
  // Hinge at offset 12, elevation 99. Ground rises 10 over 60 from offset 0.
  const ground = [{ offset: 0, elevation: 99 }, { offset: 60, elevation: 109 }];
  const cp = G.catchPoint(12, 99, 3, false, ground, true);
  close(cp.offset, 24);
  close(cp.elevation, 103);
  close(cp.horizontalFromHinge, 12);
  close(cp.verticalFromHinge, 4);
  close(cp.slopeDistance, Math.sqrt(12 ** 2 + 4 ** 2), 1e-9);
  assert.strictEqual(cp.kind, "cut");
  assert.strictEqual(cp.ratioText, "3:1");
});

test("a fill slope daylights where it meets falling ground", () => {
  const ground = [{ offset: 0, elevation: 100 }, { offset: 60, elevation: 94 }];
  const cp = G.catchPoint(10, 100, 2, true, ground, true);
  assert.strictEqual(cp.kind, "fill");
  assert.ok(cp.offset > 10);
  // The catch point sits on both the ground line and the design slope.
  close(cp.elevation, 100 - (cp.offset - 10) / 2, 1e-6);
});

test("a slope that never meets the ground inside the section returns null", () => {
  // The hinge starts 5 above ground and the cut slope rises while the ground
  // falls away, so the two never meet inside the section.
  const ground = [{ offset: 0, elevation: 100 }, { offset: 60, elevation: 80 }];
  assert.strictEqual(G.catchPoint(0, 105, 3, false, ground, true), null);
});

test("a hinge already sitting on the ground catches at zero distance", () => {
  const ground = [{ offset: 0, elevation: 100 }, { offset: 60, elevation: 80 }];
  const cp = G.catchPoint(0, 100, 3, false, ground, true);
  close(cp.offset, 0);
  close(cp.slopeDistance, 0);
});

test("slope staking can search to the left of the hinge", () => {
  const ground = [{ offset: -60, elevation: 109 }, { offset: 0, elevation: 99 }];
  const cp = G.catchPoint(-12, 99, 3, false, ground, false);
  assert.ok(cp !== null);
  close(cp.offset, -24, 1e-6);
  close(cp.elevation, 103, 1e-6);
});

test("slope staking rejects nonsense input", () => {
  assert.strictEqual(G.catchPoint(0, 100, 0, false, [{ offset: 0, elevation: 100 }], true), null);
  assert.strictEqual(G.catchPoint(0, 100, 3, false, [], true), null);
});

// --- Cross-section areas ---------------------------------------------------

test("a rectangular trench gives its exact area despite the vertical faces", () => {
  const ground = [{ offset: -50, elevation: 100 }, { offset: 50, elevation: 100 }];
  const design = [
    { offset: -50, elevation: 100 },
    { offset: -10, elevation: 100 },
    { offset: -10, elevation: 96 },
    { offset: 10, elevation: 96 },
    { offset: 10, elevation: 100 },
    { offset: 50, elevation: 100 }
  ];
  const a = G.sectionAreas(ground, design);
  close(a.cutArea, 80, 1e-4);
  close(a.fillArea, 0, 1e-4);
});

test("a section that crosses from cut to fill splits at the crossing", () => {
  const ground = [{ offset: -50, elevation: 90 }, { offset: 50, elevation: 110 }];
  const design = [{ offset: -50, elevation: 100 }, { offset: 50, elevation: 100 }];
  const a = G.sectionAreas(ground, design);
  close(a.cutArea, 250, 1e-6);
  close(a.fillArea, 250, 1e-6);
  close(a.netArea, 0, 1e-6);
});

test("section areas are taken only over the range the two surfaces share", () => {
  const ground = [{ offset: -100, elevation: 100 }, { offset: 100, elevation: 100 }];
  const design = [{ offset: -10, elevation: 95 }, { offset: 10, elevation: 95 }];
  const a = G.sectionAreas(ground, design);
  close(a.fromOffset, -10);
  close(a.toOffset, 10);
  close(a.cutArea, 20 * 5, 1e-6);
});

test("surfaces that do not overlap give zero area rather than a wrong one", () => {
  const ground = [{ offset: -100, elevation: 100 }, { offset: -50, elevation: 100 }];
  const design = [{ offset: 50, elevation: 95 }, { offset: 100, elevation: 95 }];
  const a = G.sectionAreas(ground, design);
  close(a.cutArea, 0);
  close(a.fillArea, 0);
});

// --- Volumes ---------------------------------------------------------------

test("average end area over a constant section is area times length", () => {
  const v = G.averageEndArea([
    { station: 0, cutArea: 100, fillArea: 0 },
    { station: 300, cutArea: 100, fillArea: 0 }
  ]);
  close(v.cutVolume, 30000);
  close(v.cutVolumeYards, 30000 / 27, 1e-9);
  close(v.fillVolume, 0);
  close(v.netVolume, 30000);
});

test("average end area averages between differing sections", () => {
  const v = G.averageEndArea([
    { station: 0, cutArea: 100, fillArea: 0 },
    { station: 100, cutArea: 200, fillArea: 0 },
    { station: 200, cutArea: 0, fillArea: 50 }
  ]);
  // (100+200)/2 x 100 + (200+0)/2 x 100
  close(v.cutVolume, 15000 + 10000);
  close(v.fillVolume, (0 + 50) / 2 * 100);
  assert.strictEqual(v.intervals.length, 2);
});

test("sections are sorted by station before volumes are taken", () => {
  const v = G.averageEndArea([
    { station: 300, cutArea: 100, fillArea: 0 },
    { station: 0, cutArea: 100, fillArea: 0 }
  ]);
  close(v.cutVolume, 30000);
});

test("a single section cannot produce a volume", () => {
  const v = G.averageEndArea([{ station: 0, cutArea: 100, fillArea: 0 }]);
  close(v.cutVolume, 0);
  assert.ok(v.errors.length > 0);
});

test("the prismoidal figure is reported alongside the average end area", () => {
  const v = G.averageEndArea([
    { station: 0, cutArea: 100, fillArea: 0 },
    { station: 100, cutArea: 200, fillArea: 0 }
  ]);
  close(v.cutVolume, 15000);
  close(v.prismoidalCutVolume, 15000, 1e-9);
});

test("grid volume totals the corner depths over each complete cell", () => {
  const v = G.gridVolume([[3, 3], [3, 3]], 50, 50);
  close(v.cutVolume, 3 * 2500);
  close(v.cutVolumeYards, 7500 / 27, 1e-9);
  assert.strictEqual(v.completeCells, 1);
  assert.strictEqual(v.skippedCells, 0);
});

test("grid cells mix cut and fill by corner", () => {
  // Two corners at +4 cut, two at -4 fill: equal volumes, zero net.
  const v = G.gridVolume([[4, 4], [-4, -4]], 10, 10);
  close(v.cutVolume, 2 * 4 * 100 / 4);
  close(v.fillVolume, 2 * 4 * 100 / 4);
  close(v.netVolume, 0);
});

test("grid cells with a missing corner are skipped and counted", () => {
  const v = G.gridVolume([[3, 3, null], [3, 3, 3]], 50, 50);
  assert.strictEqual(v.completeCells, 1);
  assert.strictEqual(v.skippedCells, 1);
  close(v.cutVolume, 3 * 2500);
});

test("grid volume needs a real grid and real cell dimensions", () => {
  assert.strictEqual(G.gridVolume([[1, 1]], 10, 10), null);
  assert.strictEqual(G.gridVolume([[1, 1], [1, 1]], 0, 10), null);
});

test("interpolate clamps outside the series and reads inside it", () => {
  const s = [{ offset: 0, elevation: 100 }, { offset: 100, elevation: 110 }];
  close(G.interpolate(s, -50), 100);
  close(G.interpolate(s, 150), 110);
  close(G.interpolate(s, 50), 105);
});
