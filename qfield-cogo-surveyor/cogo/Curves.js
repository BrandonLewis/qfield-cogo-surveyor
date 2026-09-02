.pragma library
.import "Cogo.js" as Cogo

// Curves.js - circular and spiral (clothoid) curve solutions and the stakeout
// tables a crew lays them out from.
//
// Symbols follow standard US highway practice:
//   R  radius              D  degree of curve
//   L  arc length          T  tangent distance (PC to PI)
//   LC long chord          M  middle ordinate
//   E  external distance   delta  central/intersection angle

// Solve a circular curve from any two independent parameters.
// `known` is an object; recognised keys are radius, degreeArc, degreeChord,
// delta, length, tangent, chord, external, middleOrdinate.
// Returns the full element set, or { error } when the inputs are insufficient.
function solveCircular(known) {
  var R = numOrNull(known.radius);
  var delta = numOrNull(known.delta);
  var L = numOrNull(known.length);
  var T = numOrNull(known.tangent);
  var LC = numOrNull(known.chord);
  var E = numOrNull(known.external);
  var M = numOrNull(known.middleOrdinate);

  if (R === null && known.degreeArc !== undefined && known.degreeArc !== null && known.degreeArc !== "")
    R = Cogo.radiusFromDegreeArc(Number(known.degreeArc));
  if (R === null && known.degreeChord !== undefined && known.degreeChord !== null && known.degreeChord !== "")
    R = Cogo.radiusFromDegreeChord(Number(known.degreeChord));

  // Recover R and delta from whichever pair was supplied.
  if (R !== null && delta === null) {
    if (L !== null)
      delta = (L / R) * Cogo.R2D;
    else if (T !== null)
      delta = 2.0 * Math.atan(T / R) * Cogo.R2D;
    else if (LC !== null && Math.abs(LC / (2 * R)) <= 1)
      delta = 2.0 * Math.asin(LC / (2 * R)) * Cogo.R2D;
    else if (E !== null)
      delta = 2.0 * Math.acos(R / (R + E)) * Cogo.R2D;
    else if (M !== null && M <= R)
      delta = 2.0 * Math.acos((R - M) / R) * Cogo.R2D;
  } else if (R === null && delta !== null) {
    var half = delta * Cogo.D2R / 2.0;
    if (L !== null)
      R = L / (delta * Cogo.D2R);
    else if (T !== null)
      R = T / Math.tan(half);
    else if (LC !== null)
      R = LC / (2.0 * Math.sin(half));
    else if (E !== null)
      R = E / (1.0 / Math.cos(half) - 1.0);
    else if (M !== null)
      R = M / (1.0 - Math.cos(half));
  } else if (R === null && delta === null) {
    // Two of the derived values can still pin the curve down.
    if (L !== null && T !== null) {
      // Solve L = R*delta, T = R*tan(delta/2) for delta by bisection; the ratio
      // T/L is monotonic in delta over (0, 180), so this converges cleanly.
      delta = solveDeltaFromRatio(T / L);
      if (delta !== null)
        R = L / (delta * Cogo.D2R);
    } else if (L !== null && LC !== null) {
      delta = solveDeltaFromChordRatio(LC / L);
      if (delta !== null)
        R = L / (delta * Cogo.D2R);
    }
  }

  if (R === null || delta === null || !isFinite(R) || !isFinite(delta))
    return { error: "Need two independent values, for example radius and delta." };
  if (R <= 0)
    return { error: "Radius must be greater than zero." };
  if (Math.abs(delta) < 1e-9 || Math.abs(delta) >= 360)
    return { error: "Delta must be between 0 and 360 degrees." };

  var direction = delta < 0 ? -1 : 1;
  var dAbs = Math.abs(delta);
  var h = dAbs * Cogo.D2R / 2.0;

  return {
    radius: R,
    delta: delta,
    deltaAbs: dAbs,
    direction: direction,
    length: R * dAbs * Cogo.D2R,
    tangent: R * Math.tan(h),
    chord: 2.0 * R * Math.sin(h),
    middleOrdinate: R * (1.0 - Math.cos(h)),
    external: R * (1.0 / Math.cos(h) - 1.0),
    degreeArc: Cogo.degreeOfCurveArc(R),
    degreeChord: Cogo.degreeOfCurveChord(R)
  };
}

function numOrNull(v) {
  if (v === undefined || v === null || v === "")
    return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

// T/L = tan(d/2)/d_rad, strictly increasing on (0, 180).
function solveDeltaFromRatio(ratio) {
  if (!(ratio > 0))
    return null;
  var lo = 1e-6, hi = 179.999999;
  var f = function (d) {
    return Math.tan(d * Cogo.D2R / 2.0) / (d * Cogo.D2R);
  };
  if (ratio < f(lo) || ratio > f(hi))
    return null;
  for (var i = 0; i < 200; i++) {
    var mid = (lo + hi) / 2;
    if (f(mid) < ratio)
      lo = mid;
    else
      hi = mid;
  }
  return (lo + hi) / 2;
}

// LC/L = 2 sin(d/2)/d_rad, strictly decreasing on (0, 360).
function solveDeltaFromChordRatio(ratio) {
  if (!(ratio > 0) || ratio >= 1)
    return null;
  var lo = 1e-6, hi = 359.999999;
  var f = function (d) {
    return 2.0 * Math.sin(d * Cogo.D2R / 2.0) / (d * Cogo.D2R);
  };
  for (var i = 0; i < 200; i++) {
    var mid = (lo + hi) / 2;
    if (f(mid) > ratio)
      lo = mid;
    else
      hi = mid;
  }
  return (lo + hi) / 2;
}

// Place a solved curve on the ground.
//   pi        PI coordinates
//   azIn      azimuth of the back tangent (into the PI)
//   azOut     azimuth of the ahead tangent (out of the PI); optional if the
//             solved curve already carries a signed delta
//   piStation station of the PI; optional
function circularGeometry(curve, pi, azIn, azOut, piStation) {
  var direction = curve.direction;
  var deltaAbs = curve.deltaAbs;
  if (azOut !== undefined && azOut !== null) {
    var d = Cogo.deflection(azIn, azOut);
    direction = d < 0 ? -1 : 1;
    deltaAbs = Math.abs(d);
  }
  var aheadAz = (azOut !== undefined && azOut !== null) ? azOut : Cogo.norm360(azIn + direction * deltaAbs);

  var T = curve.tangent;
  var pc = Cogo.forward(pi, Cogo.norm360(azIn + 180.0), T);
  var ptPoint = Cogo.forward(pi, aheadAz, T);
  var center = Cogo.forward(pc, Cogo.norm360(azIn + direction * 90.0), curve.radius);
  var midOrdPoint = Cogo.forward(center, Cogo.azimuth(center, pi), curve.radius);

  var pcStation = (piStation === undefined || piStation === null) ? null : piStation - T;
  var ptStation = pcStation === null ? null : pcStation + curve.length;

  return {
    pc: pc,
    pt: ptPoint,
    pi: Cogo.pt(pi.x, pi.y),
    center: center,
    midpoint: midOrdPoint,
    radius: curve.radius,
    direction: direction,
    delta: direction * deltaAbs,
    deltaAbs: deltaAbs,
    length: curve.length,
    tangent: T,
    azIn: azIn,
    azOut: aheadAz,
    pcStation: pcStation,
    ptStation: ptStation
  };
}

// Classic deflection-angle stakeout table run from the PC.
// Each row gives the even station, the deflection turned from the back tangent,
// the chord measured from the PC, and the coordinates.
function circularStakeout(geometry, interval, includeEnds) {
  var rows = [];
  var R = geometry.radius;
  var dir = geometry.direction;
  var hasStations = geometry.pcStation !== null && geometry.pcStation !== undefined;
  var arcs = [];

  arcs.push(0);
  if (interval > 0) {
    if (hasStations) {
      var firstSta = Math.ceil(geometry.pcStation / interval) * interval;
      for (var s = firstSta; s < geometry.ptStation - 1e-9; s += interval) {
        var a = s - geometry.pcStation;
        if (a > 1e-9)
          arcs.push(a);
      }
    } else {
      for (var d = interval; d < geometry.length - 1e-9; d += interval)
        arcs.push(d);
    }
  }
  arcs.push(geometry.length);

  for (var i = 0; i < arcs.length; i++) {
    var arc = arcs[i];
    if (includeEnds === false && (i === 0 || i === arcs.length - 1))
      continue;
    // Deflection from the back tangent is half the subtended central angle.
    var deflDeg = (arc / R) * Cogo.R2D / 2.0;
    var chord = 2.0 * R * Math.sin(deflDeg * Cogo.D2R);
    var chordAz = Cogo.norm360(geometry.azIn + dir * deflDeg);
    var point = Cogo.forward(geometry.pc, chordAz, chord);
    var kind = i === 0 ? "PC" : (i === arcs.length - 1 ? "PT" : "even");
    rows.push({
      station: hasStations ? geometry.pcStation + arc : null,
      arcFromPC: arc,
      deflection: dir * deflDeg,
      deflectionAbs: deflDeg,
      chordFromPC: chord,
      chordAzimuth: chordAz,
      // Radial stakeout data, for setting up on the curve centre instead.
      radialAzimuth: Cogo.azimuth(geometry.center, point),
      point: point,
      kind: kind
    });
  }
  return rows;
}

// --- Spirals (clothoid) ----------------------------------------------------

// Series expansions of the clothoid, truncated where the next term is well
// below survey precision for the spiral angles used in practice.
function spiralX(l, theta) {
  var t2 = theta * theta;
  return l * (1.0 - t2 / 10.0 + (t2 * t2) / 216.0 - (t2 * t2 * t2) / 9360.0);
}

function spiralY(l, theta) {
  var t2 = theta * theta;
  return l * (theta / 3.0 - (theta * t2) / 42.0 + (theta * t2 * t2) / 1320.0 - (theta * t2 * t2 * t2) / 75600.0);
}

// Solve a symmetric spiral-curve-spiral. Ls is the length of each spiral, R the
// radius of the central circular curve, delta the total intersection angle
// (signed: positive turns right).
function solveSpiral(Ls, R, delta) {
  Ls = Number(Ls);
  R = Number(R);
  delta = Number(delta);
  if (!(Ls > 0) || !(R > 0))
    return { error: "Spiral length and radius must both be greater than zero." };
  if (!isFinite(delta) || Math.abs(delta) < 1e-9)
    return { error: "Delta must be greater than zero." };

  var direction = delta < 0 ? -1 : 1;
  var deltaAbs = Math.abs(delta);
  var thetaS = Ls / (2.0 * R);              // spiral angle, radians
  var thetaSDeg = thetaS * Cogo.R2D;
  var deltaC = deltaAbs - 2.0 * thetaSDeg;  // central angle of the circular arc

  if (deltaC < 0)
    return { error: "Spirals are too long for this delta: 2 x spiral angle (" + (2 * thetaSDeg).toFixed(4) + " deg) exceeds delta." };

  var X = spiralX(Ls, thetaS);
  var Y = spiralY(Ls, thetaS);
  var p = Y - R * (1.0 - Math.cos(thetaS));   // shift
  var k = X - R * Math.sin(thetaS);           // abscissa of the shifted PC
  var half = deltaAbs * Cogo.D2R / 2.0;
  var Ts = (R + p) * Math.tan(half) + k;      // TS to PI
  var Es = (R + p) / Math.cos(half) - R;      // external
  var Lc = R * deltaC * Cogo.D2R;

  return {
    spiralLength: Ls,
    radius: R,
    delta: direction * deltaAbs,
    deltaAbs: deltaAbs,
    direction: direction,
    thetaS: thetaSDeg,
    deltaC: deltaC,
    circularLength: Lc,
    totalLength: 2.0 * Ls + Lc,
    X: X,
    Y: Y,
    p: p,
    k: k,
    Ts: Ts,
    Es: Es,
    longTangent: X - Y / Math.tan(thetaS),
    shortTangent: Y / Math.sin(thetaS),
    longChord: Math.sqrt(X * X + Y * Y),
    degreeArc: Cogo.degreeOfCurveArc(R)
  };
}

// Place a spiral-curve-spiral on the ground and return its four key points.
function spiralGeometry(spiral, pi, azIn, piStation) {
  var dir = spiral.direction;
  var azOut = Cogo.norm360(azIn + dir * spiral.deltaAbs);

  var ts = Cogo.forward(pi, Cogo.norm360(azIn + 180.0), spiral.Ts);   // tangent to spiral
  var st = Cogo.forward(pi, azOut, spiral.Ts);                        // spiral to tangent

  // SC (spiral to curve) from TS using the spiral's local X/Y offsets.
  var sc = localToGround(ts, azIn, dir, spiral.X, spiral.Y);
  // CS (curve to spiral) is the mirror image measured back from ST.
  var cs = localToGround(st, Cogo.norm360(azOut + 180.0), -dir, spiral.X, spiral.Y);

  var azAtSC = Cogo.norm360(azIn + dir * spiral.thetaS);
  var center = Cogo.forward(sc, Cogo.norm360(azAtSC + dir * 90.0), spiral.radius);

  var tsStation = (piStation === undefined || piStation === null) ? null : piStation - spiral.Ts;
  var scStation = tsStation === null ? null : tsStation + spiral.spiralLength;
  var csStation = scStation === null ? null : scStation + spiral.circularLength;
  var stStation = csStation === null ? null : csStation + spiral.spiralLength;

  return {
    ts: ts,
    sc: sc,
    cs: cs,
    st: st,
    pi: Cogo.pt(pi.x, pi.y),
    center: center,
    azIn: azIn,
    azOut: azOut,
    direction: dir,
    tsStation: tsStation,
    scStation: scStation,
    csStation: csStation,
    stStation: stStation
  };
}

// Local spiral coordinates (x along the tangent, y offset toward the curve)
// converted to ground coordinates.
function localToGround(origin, tangentAz, dir, x, y) {
  var p = Cogo.forward(origin, tangentAz, x);
  return Cogo.forward(p, Cogo.norm360(tangentAz + dir * 90.0), y);
}

// Stakeout points along one spiral, from the TS toward the SC.
// Rows carry the deflection from the tangent and the chord from the TS, which
// is how a spiral is laid out from an instrument set on the TS.
function spiralStakeout(spiral, geometry, interval, fromEnd) {
  var rows = [];
  var Ls = spiral.spiralLength;
  var R = spiral.radius;
  var dir = spiral.direction * (fromEnd ? -1 : 1);
  var origin = fromEnd ? geometry.st : geometry.ts;
  var tangentAz = fromEnd ? Cogo.norm360(geometry.azOut + 180.0) : geometry.azIn;
  var baseStation = fromEnd ? geometry.stStation : geometry.tsStation;

  var dists = [0];
  var iv = Number(interval) || 0;
  if (iv > 0) {
    for (var d = iv; d < Ls - 1e-9; d += iv)
      dists.push(d);
  }
  dists.push(Ls);

  for (var i = 0; i < dists.length; i++) {
    var l = dists[i];
    var theta = (l * l) / (2.0 * R * Ls);
    var x = spiralX(l, theta);
    var y = spiralY(l, theta);
    var point = localToGround(origin, tangentAz, dir, x, y);
    var chord = Math.sqrt(x * x + y * y);
    var defl = l < 1e-12 ? 0 : Math.atan2(y, x) * Cogo.R2D;
    var station = baseStation === null ? null : (fromEnd ? baseStation - l : baseStation + l);
    rows.push({
      station: station,
      distanceFromOrigin: l,
      localX: x,
      localY: y,
      deflection: dir * defl,
      deflectionAbs: defl,
      chordFromOrigin: chord,
      spiralAngle: theta * Cogo.R2D,
      point: point,
      kind: i === 0 ? (fromEnd ? "ST" : "TS") : (i === dists.length - 1 ? (fromEnd ? "CS" : "SC") : "even")
    });
  }
  return rows;
}
