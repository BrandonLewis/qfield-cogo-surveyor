.pragma library

// Cogo.js - core coordinate geometry primitives.
//
// Conventions used throughout this plugin:
//   * A point is a plain object { x, y, z } where x = Easting, y = Northing.
//     This matches QGIS map coordinates, so points can be handed straight to
//     GeometryUtils without swapping members.
//   * Azimuths are degrees clockwise from grid north, normalised to [0, 360).
//   * Offsets are signed: positive is RIGHT of the alignment looking up-station.
//   * Distances and elevations carry no unit. The caller decides feet or metres;
//     only the cubic-yard/acre helpers assume feet.

var D2R = Math.PI / 180.0;
var R2D = 180.0 / Math.PI;

// Degree of curve is defined against a 100-unit arc, so this constant is
// unit-agnostic as long as stationing uses the same unit as the radius.
var DEGREE_OF_CURVE_CONST = 5729.5779513082325;

var EPS = 1e-9;

function pt(x, y, z) {
  return {
    x: x,
    y: y,
    z: (z === undefined || z === null) ? null : z
  };
}

// --- Survey units and GNSS heights -----------------------------------------
//
// The units setting is one of:
//   "m"    metres
//   "ft"   US survey feet (1200/3937 m). The original "ft", so a project that
//          saved "ft" before the international foot was offered keeps its
//          meaning.
//   "ift"  international feet (0.3048 m)

function metresPerUnit(units) {
  if (units === "m")
    return 1.0;
  if (units === "ft")
    return 1200.0 / 3937.0;
  if (units === "ift")
    return 0.3048;
  return NaN;
}

// QField reports GNSS heights and accuracies in metres whatever the project CRS.
function fromMetres(value, units) {
  return value / metresPerUnit(units);
}

function isFeet(units) {
  return units === "ft" || units === "ift";
}

// Every readout says which foot it is in.
function unitLabel(units) {
  if (units === "ft")
    return "US ft";
  if (units === "ift")
    return "ft";
  return "m";
}

// A saved setting, read back. Anything unrecognised falls back to the original
// default, US survey feet.
function normaliseUnits(saved) {
  return (saved === "m" || saved === "ft" || saved === "ift") ? saved : "ft";
}

// The units a project CRS suggests, given its mapUnits and the Qgis.DistanceUnit
// enum. QGIS before 3.40 has no FeetUSSurvey and reports both feet as Feet, so
// without it the CRS's answer is not trusted at all: null means no suggestion.
function suggestUnits(mapUnits, distanceUnit) {
  if (!distanceUnit || distanceUnit.FeetUSSurvey === undefined)
    return null;
  if (mapUnits === distanceUnit.Meters)
    return "m";
  if (mapUnits === distanceUnit.FeetUSSurvey)
    return "ft";
  if (mapUnits === distanceUnit.Feet)
    return "ift";
  return null;
}

// QField's own antenna height. `settings` is QField's positioningSettings
// (antennaHeightActivated, antennaHeight in metres) and may be missing;
// `appliedMetres` is positioning.antennaHeight, what QField's receiver actually
// takes off, which is 0 when the setting is off.
function qfieldAntenna(settings, appliedMetres) {
  var applied = (typeof appliedMetres === "number" && isFinite(appliedMetres)) ? appliedMetres : 0;
  if (settings && settings.antennaHeightActivated !== undefined)
    return { activated: !!settings.antennaHeightActivated, heightMetres: settings.antennaHeightActivated ? applied : 0 };
  return { activated: applied !== 0, heightMetres: applied };
}

// The one rod height for a reading. When QField's antenna height is on, QField
// has already taken it off in the receiver, so it is reported in survey units
// and nothing more comes off; otherwise the plugin's own rod height, entered in
// survey units, comes off after conversion. Either way exactly once.
function rodHeight(qfield, pluginHeight, units) {
  if (qfield && qfield.activated)
    return { source: "qfield", height: fromMetres(qfield.heightMetres, units), subtract: 0 };
  var h = isFinite(pluginHeight) ? pluginHeight : 0;
  return { source: "plugin", height: h, subtract: h };
}

// Ground elevation in survey units from a receiver height in metres.
function groundElevation(heightMetres, units, rod) {
  if (heightMetres === null || heightMetres === undefined || !isFinite(heightMetres))
    return null;
  return fromMetres(heightMetres, units) - (rod ? rod.subtract : 0);
}

// True when QField's projected height differs from the plain metres the plugin
// uses: the project CRS has a vertical part that transformed it (a unit or a
// datum). The plugin does not follow it, and says so.
function projectHeightMismatch(projectedZ, metresZ) {
  if (!isFinite(projectedZ) || !isFinite(metresZ))
    return false;
  return Math.abs(projectedZ - metresZ) > 0.001;
}

function isPoint(p) {
  return !!p && isFinite(p.x) && isFinite(p.y);
}

function norm360(a) {
  var r = a % 360.0;
  if (r < 0)
    r += 360.0;
  return r;
}

// Normalise to (-180, 180]. Used for deflection angles.
function norm180(a) {
  var r = norm360(a);
  if (r > 180.0)
    r -= 360.0;
  return r;
}

function distance2d(p1, p2) {
  var dx = p2.x - p1.x;
  var dy = p2.y - p1.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function distance3d(p1, p2) {
  var dx = p2.x - p1.x;
  var dy = p2.y - p1.y;
  var dz = (p2.z || 0) - (p1.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// Grid azimuth from p1 to p2, clockwise from north.
function azimuth(p1, p2) {
  var dE = p2.x - p1.x;
  var dN = p2.y - p1.y;
  if (Math.abs(dE) < EPS && Math.abs(dN) < EPS)
    return 0.0;
  return norm360(Math.atan2(dE, dN) * R2D);
}

// Full inverse: the bread-and-butter "what is between these two points".
function inverse(p1, p2) {
  var dE = p2.x - p1.x;
  var dN = p2.y - p1.y;
  var hasZ = !(p2.z === null || p2.z === undefined || p1.z === null || p1.z === undefined);
  var dZ = hasZ ? (p2.z - p1.z) : null;
  var horizontal = Math.sqrt(dE * dE + dN * dN);
  var az = azimuth(p1, p2);
  var result = {
    distance: horizontal,
    horizontalDistance: horizontal,
    azimuth: az,
    backAzimuth: norm360(az + 180.0),
    bearing: azimuthToBearing(az),
    dE: dE,
    dN: dN,
    dZ: dZ,
    slopeDistance: dZ === null ? horizontal : Math.sqrt(horizontal * horizontal + dZ * dZ),
    gradePercent: (dZ === null || horizontal < EPS) ? null : (dZ / horizontal) * 100.0,
    zenithAngle: null,
    verticalAngle: null
  };
  if (dZ !== null) {
    result.verticalAngle = Math.atan2(dZ, horizontal) * R2D;
    result.zenithAngle = 90.0 - result.verticalAngle;
  }
  return result;
}

// Traverse a distance along an azimuth from a point.
function forward(p, az, dist, dz) {
  var r = az * D2R;
  var newZ;
  if (dz === undefined || dz === null)
    newZ = p.z;
  else
    newZ = (p.z || 0) + dz;
  return pt(p.x + dist * Math.sin(r), p.y + dist * Math.cos(r), newZ);
}

// --- Angle parsing and formatting -----------------------------------------

function dmsToDeg(d, m, s) {
  var num = Number(d) || 0;
  var sign = num < 0 ? -1 : 1;
  return sign * (Math.abs(num) + (Number(m) || 0) / 60.0 + (Number(s) || 0) / 3600.0);
}

function degToDms(deg) {
  var sign = deg < 0 ? -1 : 1;
  var v = Math.abs(deg);
  var d = Math.floor(v);
  var mFloat = (v - d) * 60.0;
  var m = Math.floor(mFloat);
  var s = (mFloat - m) * 60.0;
  // Guard against 59.9999... rounding up into a full minute/degree.
  if (s >= 59.99995) {
    s = 0;
    m += 1;
  }
  if (m >= 60) {
    m = 0;
    d += 1;
  }
  return {
    sign: sign,
    d: d,
    m: m,
    s: s
  };
}

function pad2(n) {
  return (n < 10 ? "0" : "") + n;
}

function formatDms(deg, secDecimals) {
  if (deg === null || deg === undefined || !isFinite(deg))
    return "--";
  var p = (secDecimals === undefined) ? 1 : secDecimals;
  var v = degToDms(deg);
  var sec = v.s.toFixed(p);
  if (Number(sec) >= 60) {
    sec = (0).toFixed(p);
    v.m += 1;
    if (v.m >= 60) {
      v.m = 0;
      v.d += 1;
    }
  }
  var secPad = Number(sec) < 10 ? "0" : "";
  return (v.sign < 0 ? "-" : "") + v.d + "°" + pad2(v.m) + "'" + secPad + sec + "\"";
}

// Quadrant bearing -> azimuth. Returns null when the text is not a bearing.
function parseBearing(text) {
  var s = String(text).trim().toUpperCase();
  var m = s.match(/^([NS])\s*(.+?)\s*([EW])$/);
  if (!m)
    return null;
  var ns = m[1];
  var ew = m[3];
  var body = m[2].replace(/[°D]/g, " ").replace(/['’M]/g, " ").replace(/["”S]/g, " ").replace(/[-:]/g, " ").replace(/\s+/g, " ").trim();
  var parts = body.split(" ").filter(function (t) {
    return t !== "";
  });
  if (parts.length === 0)
    return null;
  for (var i = 0; i < parts.length; i++) {
    if (isNaN(Number(parts[i])))
      return null;
  }
  var ang = parts.length === 1 ? Number(parts[0]) : dmsToDeg(Number(parts[0]), parts[1], parts.length > 2 ? parts[2] : 0);
  if (ang < 0 || ang > 90)
    return null;
  if (ns === "N" && ew === "E")
    return norm360(ang);
  if (ns === "S" && ew === "E")
    return norm360(180.0 - ang);
  if (ns === "S" && ew === "W")
    return norm360(180.0 + ang);
  return norm360(360.0 - ang);
}

// Accepts the shapes a survey crew actually types:
//   45.5      45-30-00      45 30 00      45d30m00s      45 deg 30' 00"
//   N45-30-00E   S 12 15 30 W   (quadrant bearings)
// Returns degrees, or null when nothing parseable was found.
function parseAngle(text) {
  if (text === null || text === undefined)
    return null;
  var s = String(text).trim();
  if (s === "")
    return null;

  var quad = parseBearing(s);
  if (quad !== null)
    return quad;

  // Strip symbols down to a numeric token list.
  var cleaned = s.replace(/[°dD]/g, " ").replace(/['’mM]/g, " ").replace(/["”sS]/g, " ").replace(/[-:]/g, " ").replace(/\s+/g, " ").trim();
  var negative = s.charAt(0) === "-";
  var parts = cleaned.split(" ").filter(function (t) {
    return t !== "";
  });
  if (parts.length === 0)
    return null;
  for (var i = 0; i < parts.length; i++) {
    if (isNaN(Number(parts[i])))
      return null;
  }
  var deg;
  if (parts.length === 1)
    deg = Math.abs(Number(parts[0]));
  else
    deg = dmsToDeg(Math.abs(Number(parts[0])), parts[1], parts.length > 2 ? parts[2] : 0);
  return negative ? -deg : deg;
}

function azimuthToBearing(az) {
  var a = norm360(az);
  var ns, ew, ang;
  if (a <= 90.0) {
    ns = "N";
    ew = "E";
    ang = a;
  } else if (a <= 180.0) {
    ns = "S";
    ew = "E";
    ang = 180.0 - a;
  } else if (a <= 270.0) {
    ns = "S";
    ew = "W";
    ang = a - 180.0;
  } else {
    ns = "N";
    ew = "W";
    ang = 360.0 - a;
  }
  return {
    ns: ns,
    ew: ew,
    angle: ang,
    text: ns + " " + formatDms(ang) + " " + ew
  };
}

// Clockwise angle turned from one azimuth to another, in [0, 360).
function angleRight(azFrom, azTo) {
  return norm360(azTo - azFrom);
}

// Deflection from an incoming tangent to an outgoing one, in (-180, 180].
// Positive deflects right.
function deflection(azIn, azOut) {
  return norm180(azOut - azIn);
}

// --- Slope / grade ---------------------------------------------------------

// Total-station reduction: zenith 90 is level, 0 is straight up.
function reduceSlope(slopeDistance, zenithDeg) {
  var z = zenithDeg * D2R;
  return {
    horizontal: slopeDistance * Math.sin(z),
    vertical: slopeDistance * Math.cos(z)
  };
}

function gradePercent(rise, run) {
  if (Math.abs(run) < EPS)
    return null;
  return (rise / run) * 100.0;
}

// "4:1" style ratio (run per unit rise). Returns null for a level surface.
function gradeRatio(rise, run) {
  if (Math.abs(rise) < EPS)
    return null;
  return Math.abs(run / rise);
}

// --- Point/line relationships ---------------------------------------------

function pointAlong(a, b, t) {
  var hasZ = !(a.z === null || a.z === undefined || b.z === null || b.z === undefined);
  return pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, hasZ ? a.z + (b.z - a.z) * t : null);
}

function midpoint(a, b) {
  return pointAlong(a, b, 0.5);
}

// Drops a perpendicular from p onto the infinite line a->b.
// t is the parametric position (0 at a, 1 at b); offset is signed, positive
// when p lies to the right of a->b looking from a toward b.
function perpendicularFoot(a, b, p) {
  var dx = b.x - a.x;
  var dy = b.y - a.y;
  var len2 = dx * dx + dy * dy;
  if (len2 < EPS * EPS)
    return null;
  var t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  var foot = pt(a.x + t * dx, a.y + t * dy);
  var cross = dx * (p.y - a.y) - dy * (p.x - a.x);
  var len = Math.sqrt(len2);
  return {
    point: foot,
    t: t,
    alongDistance: t * len,
    // cross > 0 puts p to the LEFT of a->b, so negate for the survey sign.
    offset: -cross / len,
    segmentLength: len
  };
}

// Which side of a->b does p fall on? 1 right, -1 left, 0 collinear.
function sideOfLine(a, b, p) {
  var cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  if (Math.abs(cross) < EPS)
    return 0;
  return cross < 0 ? 1 : -1;
}

// --- Intersections ---------------------------------------------------------

// Bearing-bearing: one unique solution unless the lines are parallel.
function intersectTwoBearings(p1, az1, p2, az2) {
  var d1x = Math.sin(az1 * D2R);
  var d1y = Math.cos(az1 * D2R);
  var d2x = Math.sin(az2 * D2R);
  var d2y = Math.cos(az2 * D2R);
  var den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < EPS)
    return null;
  var t = ((p2.x - p1.x) * d2y - (p2.y - p1.y) * d2x) / den;
  return pt(p1.x + t * d1x, p1.y + t * d1y);
}

function intersectTwoLines(p1, p2, p3, p4) {
  return intersectTwoBearings(p1, azimuth(p1, p2), p3, azimuth(p3, p4));
}

// Bearing-distance: a line through p1 cutting a circle of radius r about p2.
// Returns 0, 1 or 2 points ordered along the bearing direction.
function intersectBearingDistance(p1, az1, p2, r) {
  var dx = Math.sin(az1 * D2R);
  var dy = Math.cos(az1 * D2R);
  var fx = p1.x - p2.x;
  var fy = p1.y - p2.y;
  var b = 2 * (fx * dx + fy * dy);
  var c = fx * fx + fy * fy - r * r;
  var disc = b * b - 4 * c;
  if (disc < -EPS)
    return [];
  if (disc < 0)
    disc = 0;
  var sq = Math.sqrt(disc);
  var t1 = (-b - sq) / 2;
  var t2 = (-b + sq) / 2;
  var out = [pt(p1.x + t1 * dx, p1.y + t1 * dy)];
  if (Math.abs(t2 - t1) > EPS)
    out.push(pt(p1.x + t2 * dx, p1.y + t2 * dy));
  return out;
}

// Distance-distance: classic two-circle intersection. Returns 0, 1 or 2 points;
// the first is left of p1->p2, the second right of it.
function intersectTwoDistances(p1, r1, p2, r2) {
  var d = distance2d(p1, p2);
  if (d < EPS)
    return [];
  if (d > r1 + r2 + EPS)
    return [];
  if (d < Math.abs(r1 - r2) - EPS)
    return [];
  var a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  var h2 = r1 * r1 - a * a;
  var h = h2 <= 0 ? 0 : Math.sqrt(h2);
  var ux = (p2.x - p1.x) / d;
  var uy = (p2.y - p1.y) / d;
  var mx = p1.x + a * ux;
  var my = p1.y + a * uy;
  if (h < EPS)
    return [pt(mx, my)];
  return [pt(mx - h * uy, my + h * ux), pt(mx + h * uy, my - h * ux)];
}

// --- Area / perimeter ------------------------------------------------------

// Shoelace area. Positive when the ring is counter-clockwise.
function signedArea(points) {
  var n = points.length;
  if (n < 3)
    return 0;
  var sum = 0;
  for (var i = 0; i < n; i++) {
    var a = points[i];
    var b = points[(i + 1) % n];
    sum += (a.x * b.y - b.x * a.y);
  }
  return sum / 2.0;
}

function area(points) {
  return Math.abs(signedArea(points));
}

function perimeter(points, closed) {
  var total = 0;
  for (var i = 0; i < points.length - 1; i++)
    total += distance2d(points[i], points[i + 1]);
  if (closed && points.length > 2)
    total += distance2d(points[points.length - 1], points[0]);
  return total;
}

// --- Unit helpers ----------------------------------------------------------

var SQFT_PER_ACRE = 43560.0;
var CUFT_PER_CUYD = 27.0;
var SQM_PER_HECTARE = 10000.0;

function toAcres(squareFeet) {
  return squareFeet / SQFT_PER_ACRE;
}

function toHectares(squareMetres) {
  return squareMetres / SQM_PER_HECTARE;
}

function toCubicYards(cubicFeet) {
  return cubicFeet / CUFT_PER_CUYD;
}

// Degree of curve, arc definition (100-unit arc).
function degreeOfCurveArc(radius) {
  if (Math.abs(radius) < EPS)
    return null;
  return DEGREE_OF_CURVE_CONST / radius;
}

function radiusFromDegreeArc(degree) {
  if (Math.abs(degree) < EPS)
    return null;
  return DEGREE_OF_CURVE_CONST / degree;
}

// Degree of curve, chord definition (100-unit chord).
function degreeOfCurveChord(radius) {
  if (radius < 50.0)
    return null;
  return 2.0 * Math.asin(50.0 / radius) * R2D;
}

function radiusFromDegreeChord(degree) {
  if (Math.abs(degree) < EPS)
    return null;
  return 50.0 / Math.sin(degree * D2R / 2.0);
}

// --- Stationing ------------------------------------------------------------

// 1234.56 -> "12+34.56". Metric projects usually want interval 1000.
function formatStation(station, decimals, interval) {
  if (station === null || station === undefined || !isFinite(station))
    return "--";
  var dec = (decimals === undefined) ? 2 : decimals;
  var iv = (interval === undefined) ? 100 : interval;
  var negative = station < 0;
  var v = Math.abs(station);
  var whole = Math.floor(v / iv);
  var rem = v - whole * iv;
  // Rounding the remainder can push it up to a full station.
  if (Number(rem.toFixed(dec)) >= iv) {
    rem = 0;
    whole += 1;
  }
  var remStr = rem.toFixed(dec);
  var digits = String(iv).length - 1;
  var intLen = remStr.indexOf(".") === -1 ? remStr.length : remStr.indexOf(".");
  while (intLen < digits) {
    remStr = "0" + remStr;
    intLen += 1;
  }
  return (negative ? "-" : "") + whole + "+" + remStr;
}

// "12+34.56" or plain "1234.56" -> 1234.56
function parseStation(text) {
  if (text === null || text === undefined)
    return null;
  var s = String(text).trim().replace(/\s+/g, "");
  if (s === "")
    return null;
  var negative = false;
  if (s.charAt(0) === "-") {
    negative = true;
    s = s.substring(1);
  }
  var idx = s.indexOf("+");
  var value;
  if (idx === -1) {
    value = Number(s);
  } else {
    var whole = Number(s.substring(0, idx));
    var rem = Number(s.substring(idx + 1));
    if (isNaN(whole) || isNaN(rem))
      return null;
    var tail = s.substring(idx + 1);
    var dot = tail.indexOf(".");
    var digits = dot === -1 ? tail.length : dot;
    var interval = Math.pow(10, digits);
    value = whole * interval + rem;
  }
  if (isNaN(value))
    return null;
  return negative ? -value : value;
}
