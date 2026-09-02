.pragma library
.import "Cogo.js" as Cogo

// Traverse.js - open and closed traverse reduction, misclosure and adjustment.
//
// A leg is:
//   {
//     mode: "azimuth" | "bearing" | "deflection" | "angleRight" | "angleLeft",
//     angle: Number,        // degrees, meaning depends on mode
//     distance: Number,     // horizontal, unless zenith is supplied
//     zenith: Number|null,  // optional zenith angle; reduces distance and gives dz
//     dz: Number|null,      // optional direct elevation difference
//     hi: Number|null,      // instrument height, applied to dz
//     ht: Number|null,      // target height, applied to dz
//     desc: String
//   }
//
// Angle modes, all measured the way a field book records them:
//   azimuth      - absolute grid azimuth of the leg
//   bearing      - absolute azimuth, already converted from a quadrant bearing
//   deflection   - turned from the prolongation of the previous leg, + right
//   angleRight   - turned clockwise at the station from the back line to the
//                  foresight; this is what a total station reports by default
//   angleLeft    - the same, turned counter-clockwise

// Reduce a chain of legs into coordinates.
//   start        starting point { x, y, z }
//   legs         array as described above
//   startAzimuth azimuth of the back line at the first station; required when
//                the first leg is angular rather than absolute
function computeTraverse(start, legs, startAzimuth) {
  var points = [{
    index: 0,
    point: Cogo.pt(start.x, start.y, start.z === undefined ? null : start.z),
    station: "1",
    desc: "START"
  }];
  var courses = [];
  var errors = [];

  var current = points[0].point;
  var prevAzimuth = (startAzimuth === undefined || startAzimuth === null) ? null : Cogo.norm360(startAzimuth);

  for (var i = 0; i < legs.length; i++) {
    var leg = legs[i];
    var az = resolveAzimuth(leg, prevAzimuth, i, errors);
    if (az === null)
      break;

    var horizontal = Number(leg.distance);
    if (!isFinite(horizontal)) {
      errors.push("Leg " + (i + 1) + ": distance is missing or not a number.");
      break;
    }

    var dz = null;
    if (leg.zenith !== undefined && leg.zenith !== null && leg.zenith !== "") {
      var reduced = Cogo.reduceSlope(horizontal, Number(leg.zenith));
      horizontal = reduced.horizontal;
      dz = reduced.vertical;
    } else if (leg.dz !== undefined && leg.dz !== null && leg.dz !== "") {
      dz = Number(leg.dz);
    }
    if (dz !== null) {
      // Instrument and target heights move the trunnion axis onto the ground.
      if (leg.hi !== undefined && leg.hi !== null && leg.hi !== "")
        dz += Number(leg.hi);
      if (leg.ht !== undefined && leg.ht !== null && leg.ht !== "")
        dz -= Number(leg.ht);
    }

    var latitude = horizontal * Math.cos(az * Cogo.D2R);
    var departure = horizontal * Math.sin(az * Cogo.D2R);
    var next = Cogo.pt(current.x + departure, current.y + latitude, (current.z === null || dz === null) ? null : current.z + dz);

    courses.push({
      index: i,
      from: i,
      to: i + 1,
      azimuth: az,
      bearing: Cogo.azimuthToBearing(az),
      distance: horizontal,
      latitude: latitude,
      departure: departure,
      dz: dz,
      desc: leg.desc || ""
    });
    points.push({
      index: i + 1,
      point: next,
      station: String(i + 2),
      desc: leg.desc || ""
    });

    current = next;
    prevAzimuth = az;
  }

  return {
    points: points,
    courses: courses,
    errors: errors,
    perimeter: courses.reduce(function (s, c) {
      return s + c.distance;
    }, 0),
    sumLatitude: courses.reduce(function (s, c) {
      return s + c.latitude;
    }, 0),
    sumDeparture: courses.reduce(function (s, c) {
      return s + c.departure;
    }, 0)
  };
}

function resolveAzimuth(leg, prevAzimuth, index, errors) {
  var mode = leg.mode || "azimuth";
  var angle = Number(leg.angle);
  if (!isFinite(angle)) {
    errors.push("Leg " + (index + 1) + ": angle is missing or not a number.");
    return null;
  }
  if (mode === "azimuth" || mode === "bearing")
    return Cogo.norm360(angle);

  if (prevAzimuth === null) {
    errors.push("Leg " + (index + 1) + ": an angular leg needs a starting azimuth or a preceding leg.");
    return null;
  }
  if (mode === "deflection")
    return Cogo.norm360(prevAzimuth + angle);
  if (mode === "angleRight")
    return Cogo.norm360(prevAzimuth + 180.0 + angle);
  if (mode === "angleLeft")
    return Cogo.norm360(prevAzimuth + 180.0 - angle);

  errors.push("Leg " + (index + 1) + ": unknown angle mode '" + mode + "'.");
  return null;
}

// --- Closure ---------------------------------------------------------------

// Compare the computed end of a traverse against where it should have landed.
// `closingPoint` defaults to the start, which is the loop-traverse case.
function closure(result, closingPoint) {
  if (result.courses.length === 0)
    return null;
  var start = result.points[0].point;
  var computedEnd = result.points[result.points.length - 1].point;
  var target = closingPoint ? Cogo.pt(closingPoint.x, closingPoint.y, closingPoint.z === undefined ? null : closingPoint.z) : start;

  var errorEast = computedEnd.x - target.x;
  var errorNorth = computedEnd.y - target.y;
  var linear = Math.sqrt(errorEast * errorEast + errorNorth * errorNorth);
  var hasZ = computedEnd.z !== null && target.z !== null && target.z !== undefined;

  return {
    // Sign convention: the correction is what must be ADDED to the computed
    // coordinates to land on the target.
    errorEast: errorEast,
    errorNorth: errorNorth,
    errorLatitude: errorNorth,
    errorDeparture: errorEast,
    errorElevation: hasZ ? computedEnd.z - target.z : null,
    linearError: linear,
    errorAzimuth: linear < 1e-12 ? null : Cogo.azimuth(target, computedEnd),
    perimeter: result.perimeter,
    // Relative precision, reported the way a survey report does: 1:N.
    precision: linear < 1e-12 ? Infinity : result.perimeter / linear,
    precisionText: linear < 1e-12 ? "exact" : ("1:" + Math.round(result.perimeter / linear)),
    computedEnd: computedEnd,
    target: target
  };
}

// Angular misclosure for a closed polygon measured with interior angles.
// The interior angles of an n-sided polygon must total (n - 2) x 180.
function angularMisclosure(angles, kind) {
  var n = angles.length;
  if (n < 3)
    return null;
  var sum = angles.reduce(function (s, a) {
    return s + Number(a);
  }, 0);
  var expected;
  if (kind === "exterior")
    expected = (n + 2) * 180.0;
  else if (kind === "deflection")
    expected = 360.0;
  else
    expected = (n - 2) * 180.0;
  var misclosure = sum - expected;
  return {
    count: n,
    sum: sum,
    expected: expected,
    misclosure: misclosure,
    perAngle: misclosure / n,
    // The usual field tolerance check, in seconds per angle.
    misclosureSeconds: misclosure * 3600.0
  };
}

// Distribute an angular misclosure equally across the observed angles.
function balanceAngles(angles, kind) {
  var m = angularMisclosure(angles, kind);
  if (!m)
    return null;
  var correction = -m.perAngle;
  return {
    misclosure: m,
    correction: correction,
    balanced: angles.map(function (a) {
      return Number(a) + correction;
    })
  };
}

// --- Adjustment ------------------------------------------------------------

// Compass (Bowditch) rule: distribute the misclosure in proportion to each
// course's length. This is the right choice when angles and distances are of
// comparable quality, which is the normal case for total-station and GNSS work.
function compassRule(result, closingPoint) {
  return adjust(result, closingPoint, "compass");
}

// Transit rule: distribute in proportion to each course's latitude/departure.
// Appropriate when the angles are much better than the distances.
function transitRule(result, closingPoint) {
  return adjust(result, closingPoint, "transit");
}

function adjust(result, closingPoint, method) {
  var cl = closure(result, closingPoint);
  if (!cl)
    return null;

  var courses = result.courses;
  var sumAbsLat = courses.reduce(function (s, c) {
    return s + Math.abs(c.latitude);
  }, 0);
  var sumAbsDep = courses.reduce(function (s, c) {
    return s + Math.abs(c.departure);
  }, 0);
  var perimeter = result.perimeter;
  var sumAbsDz = courses.reduce(function (s, c) {
    return s + (c.dz === null ? 0 : Math.abs(c.dz));
  }, 0);

  var adjustedCourses = [];
  for (var i = 0; i < courses.length; i++) {
    var c = courses[i];
    var latCorr = 0;
    var depCorr = 0;
    if (method === "transit") {
      latCorr = sumAbsLat < 1e-12 ? 0 : -cl.errorNorth * (Math.abs(c.latitude) / sumAbsLat);
      depCorr = sumAbsDep < 1e-12 ? 0 : -cl.errorEast * (Math.abs(c.departure) / sumAbsDep);
    } else {
      var w = perimeter < 1e-12 ? 0 : (c.distance / perimeter);
      latCorr = -cl.errorNorth * w;
      depCorr = -cl.errorEast * w;
    }
    var dzCorr = 0;
    if (cl.errorElevation !== null && c.dz !== null) {
      // Elevation closure follows the same weighting idea, on length.
      dzCorr = perimeter < 1e-12 ? 0 : -cl.errorElevation * (c.distance / perimeter);
    }

    var adjLat = c.latitude + latCorr;
    var adjDep = c.departure + depCorr;
    adjustedCourses.push({
      index: c.index,
      latitude: adjLat,
      departure: adjDep,
      latitudeCorrection: latCorr,
      departureCorrection: depCorr,
      dz: c.dz === null ? null : c.dz + dzCorr,
      dzCorrection: c.dz === null ? null : dzCorr,
      distance: Math.sqrt(adjLat * adjLat + adjDep * adjDep),
      azimuth: Cogo.norm360(Math.atan2(adjDep, adjLat) * Cogo.R2D),
      originalDistance: c.distance,
      originalAzimuth: c.azimuth,
      desc: c.desc
    });
  }

  var pts = [{
    index: 0,
    point: Cogo.pt(result.points[0].point.x, result.points[0].point.y, result.points[0].point.z),
    station: result.points[0].station,
    desc: result.points[0].desc
  }];
  var cur = pts[0].point;
  for (var k = 0; k < adjustedCourses.length; k++) {
    var ac = adjustedCourses[k];
    var z = (cur.z === null || ac.dz === null) ? null : cur.z + ac.dz;
    cur = Cogo.pt(cur.x + ac.departure, cur.y + ac.latitude, z);
    pts.push({
      index: k + 1,
      point: cur,
      station: result.points[k + 1].station,
      desc: ac.desc
    });
  }

  return {
    method: method,
    closure: cl,
    courses: adjustedCourses,
    points: pts,
    sumAbsLatitude: sumAbsLat,
    sumAbsDeparture: sumAbsDep,
    sumAbsDz: sumAbsDz
  };
}

// --- Area ------------------------------------------------------------------

// Area enclosed by a traverse, treating the point list as a closed ring.
// squareUnits is in the project's own units; the acre/hectare figures are only
// meaningful when those units are feet or metres respectively.
function traverseArea(points) {
  var ring = points.map(function (p) {
    return p.point ? p.point : p;
  });
  var sq = Cogo.area(ring);
  return {
    squareUnits: sq,
    acres: Cogo.toAcres(sq),
    hectares: Cogo.toHectares(sq),
    signedArea: Cogo.signedArea(ring),
    // Negative signed area means the ring was entered clockwise.
    clockwise: Cogo.signedArea(ring) < 0
  };
}
