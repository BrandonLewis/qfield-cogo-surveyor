"use strict";

// GNSS heights: which foot, where the height comes from, and which rod height
// is taken off it.

const test = require("node:test");
const assert = require("node:assert");
const { loadModule } = require("./qmljs.js");

const C = loadModule("Cogo.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b} (tol ${tol})`);

// Qgis::DistanceUnit as QGIS 3.40+ exposes it (Meters, Kilometers, Feet, ...),
// and as earlier versions do, without FeetUSSurvey.
const UNITS_340 = { Meters: 0, Kilometers: 1, Feet: 2, FeetUSSurvey: 29 };
const UNITS_OLD = { Meters: 0, Kilometers: 1, Feet: 2 };

test("the two feet are told apart", () => {
  close(C.fromMetres(1200, "ft"), 3937);
  close(C.fromMetres(0.3048, "ift"), 1);
  close(C.fromMetres(12.5, "m"), 12.5);
  close(C.metresPerUnit("ft"), 1200 / 3937);
  close(C.metresPerUnit("ift"), 0.3048);
  close(C.metresPerUnit("m"), 1);
});

test("an unknown unit is refused rather than guessed", () => {
  assert.ok(Number.isNaN(C.fromMetres(10, "yd")));
  assert.ok(Number.isNaN(C.fromMetres(10, undefined)));
});

test("both feet count as feet for the imperial defaults", () => {
  assert.strictEqual(C.isFeet("ft"), true);
  assert.strictEqual(C.isFeet("ift"), true);
  assert.strictEqual(C.isFeet("m"), false);
});

test("every label says which foot", () => {
  assert.strictEqual(C.unitLabel("ft"), "US ft");
  assert.strictEqual(C.unitLabel("ift"), "ft");
  assert.strictEqual(C.unitLabel("m"), "m");
});

test("a saved 'ft' still means US survey feet", () => {
  assert.strictEqual(C.normaliseUnits("ft"), "ft");
  assert.strictEqual(C.normaliseUnits("ift"), "ift");
  assert.strictEqual(C.normaliseUnits("m"), "m");
  assert.strictEqual(C.normaliseUnits(undefined), "ft");
  assert.strictEqual(C.normaliseUnits("furlongs"), "ft");
});

test("the CRS suggests a foot only on QGIS 3.40 and later", () => {
  assert.strictEqual(C.suggestUnits(29, UNITS_340), "ft");
  assert.strictEqual(C.suggestUnits(2, UNITS_340), "ift");
  assert.strictEqual(C.suggestUnits(0, UNITS_340), "m");
  assert.strictEqual(C.suggestUnits(1, UNITS_340), null);
  // Before 3.40 a US survey foot CRS reports plain Feet: not to be trusted.
  assert.strictEqual(C.suggestUnits(2, UNITS_OLD), null);
  assert.strictEqual(C.suggestUnits(0, UNITS_OLD), null);
  assert.strictEqual(C.suggestUnits(2, undefined), null);
});

test("QField's antenna height is read from its positioning settings", () => {
  assert.deepStrictEqual(C.qfieldAntenna({ antennaHeightActivated: true, antennaHeight: 2 }, 2), { activated: true, heightMetres: 2 });
  assert.deepStrictEqual(C.qfieldAntenna({ antennaHeightActivated: false, antennaHeight: 2 }, 0), { activated: false, heightMetres: 0 });
  // What positioning reports is what the receiver actually took off.
  assert.deepStrictEqual(C.qfieldAntenna({ antennaHeightActivated: true, antennaHeight: 2 }, 1.5), { activated: true, heightMetres: 1.5 });
  // On at zero is still on: the plugin's own rod height must not apply.
  assert.deepStrictEqual(C.qfieldAntenna({ antennaHeightActivated: true, antennaHeight: 0 }, 0), { activated: true, heightMetres: 0 });
  // Without the settings object, a non-zero applied height means it is on.
  assert.deepStrictEqual(C.qfieldAntenna(null, 1.8), { activated: true, heightMetres: 1.8 });
  assert.deepStrictEqual(C.qfieldAntenna(null, 0), { activated: false, heightMetres: 0 });
  assert.deepStrictEqual(C.qfieldAntenna(null, undefined), { activated: false, heightMetres: 0 });
});

test("with QField's antenna height on, it is the rod height, shown in survey units and not taken off again", () => {
  const rod = C.rodHeight({ activated: true, heightMetres: 2 }, 5, "ft");
  assert.strictEqual(rod.source, "qfield");
  close(rod.height, 2 * 3937 / 1200);
  assert.strictEqual(rod.subtract, 0);
  // QField already removed 2 m from 102 m in the receiver.
  close(C.groundElevation(100, "ft", rod), 100 * 3937 / 1200);
});

test("with QField's antenna height off, the plugin's rod height comes off once, in survey units", () => {
  const rod = C.rodHeight({ activated: false, heightMetres: 0 }, 5, "ft");
  assert.strictEqual(rod.source, "plugin");
  assert.strictEqual(rod.height, 5);
  assert.strictEqual(rod.subtract, 5);
  close(C.groundElevation(100, "ft", rod), 100 * 3937 / 1200 - 5);
  close(C.groundElevation(100, "ift", C.rodHeight({ activated: false, heightMetres: 0 }, 5, "ift")), 100 / 0.3048 - 5);
});

test("switching QField's antenna height mid-session changes the source on the next reading", () => {
  const before = C.rodHeight({ activated: false, heightMetres: 0 }, 6, "m");
  close(C.groundElevation(100, "m", before), 94);
  // Turned on in QField at 2 m: the receiver now delivers 98 m for the same spot.
  const after = C.rodHeight({ activated: true, heightMetres: 2 }, 6, "m");
  assert.strictEqual(after.source, "qfield");
  close(C.groundElevation(98, "m", after), 98);
});

test("no height gives no ground elevation", () => {
  const rod = C.rodHeight({ activated: false, heightMetres: 0 }, 0, "m");
  assert.strictEqual(C.groundElevation(NaN, "m", rod), null);
  assert.strictEqual(C.groundElevation(null, "m", rod), null);
});

test("a project CRS that transforms the height is reported, not silently followed", () => {
  // QField's projected z is the same metres the plugin works from: no notice.
  assert.strictEqual(C.projectHeightMismatch(123.456, 123.456), false);
  // A compound CRS with a vertical part in feet hands back feet.
  assert.strictEqual(C.projectHeightMismatch(123.456 * 3937 / 1200, 123.456), true);
  // Or a vertical datum shift.
  assert.strictEqual(C.projectHeightMismatch(93.4, 123.456), true);
  assert.strictEqual(C.projectHeightMismatch(NaN, 123.456), false);
  assert.strictEqual(C.projectHeightMismatch(123.4565, 123.456), false);
});
