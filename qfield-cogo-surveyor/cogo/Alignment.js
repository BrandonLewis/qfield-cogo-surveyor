.pragma library
.import "Cogo.js" as Cogo

// Alignment.js - horizontal alignments made of tangents and circular curves,
// plus the station/offset solutions that field work actually runs on.
//
// An alignment is:
//   {
//     startStation: Number,
//     elements: [ lineElement | arcElement ],
//     pis: [ ... ]           // retained so the alignment can be re-edited
//   }
//
// A line element:  { type:"line", start, end, startStation, length, azimuth }
// An arc element:  { type:"arc", start, end, center, radius, startStation,
//                    length, delta, direction, azIn, azOut }
//   direction is +1 for a curve turning right, -1 for one turning left.

var TINY_DELTA = 1e-7;

// Build an alignment from PI (point of intersection) coordinates. Each PI may
// carry a `radius`; a radius of 0/absent leaves a sharp corner.
//
// Returns { startStation, elements, pis, warnings }. Warnings flag curves whose
// tangents are longer than the distance available between PIs - the geometry is
// still produced so the user can see and fix it, rather than silently dropped.
function fromPIs(pis, startStation) {
  var warnings = [];
  var elements = [];
  var station = (startStation === undefined || startStation === null) ? 0 : startStation;

  if (!pis || pis.length < 2)
    return { startStation: station, elements: [], pis: pis || [], warnings: ["An alignment needs at least two points."] };

  var cursor = Cogo.pt(pis[0].x, pis[0].y);

  for (var i = 1; i < pis.length - 1; i++) {
    var prev = pis[i - 1];
    var cur = pis[i];
    var next = pis[i + 1];
    var azIn = Cogo.azimuth(prev, cur);
    var azOut = Cogo.azimuth(cur, next);
    var delta = Cogo.deflection(azIn, azOut);
    var radius = Number(cur.radius) || 0;

    if (radius <= 0 || Math.abs(delta) < TINY_DELTA) {
      if (radius > 0 && Math.abs(delta) < TINY_DELTA)
        warnings.push("PI " + (i + 1) + ": tangents are collinear, curve ignored.");
      station = pushLine(elements, cursor, Cogo.pt(cur.x, cur.y), station);
      cursor = Cogo.pt(cur.x, cur.y);
      continue;
    }

    var direction = delta > 0 ? 1 : -1;
    var tangentLength = radius * Math.tan(Math.abs(delta) * Cogo.D2R / 2.0);

    var availBack = Cogo.distance2d(cursor, cur);
    var availAhead = Cogo.distance2d(cur, next);
    if (tangentLength > availBack + 1e-6)
      warnings.push("PI " + (i + 1) + ": curve tangent (" + tangentLength.toFixed(2) + ") overruns the previous PI.");
    if (tangentLength > availAhead + 1e-6)
      warnings.push("PI " + (i + 1) + ": curve tangent (" + tangentLength.toFixed(2) + ") overruns the next PI.");

    var pcPoint = Cogo.forward(cur, Cogo.norm360(azIn + 180.0), tangentLength);
    var ptPoint = Cogo.forward(cur, azOut, tangentLength);
    var center = Cogo.forward(pcPoint, Cogo.norm360(azIn + direction * 90.0), radius);

    if (Cogo.distance2d(cursor, pcPoint) > 1e-9)
      station = pushLine(elements, cursor, pcPoint, station);

    var arcLength = radius * Math.abs(delta) * Cogo.D2R;
    elements.push({
      type: "arc",
      start: pcPoint,
      end: ptPoint,
      center: center,
      radius: radius,
      startStation: station,
      length: arcLength,
      delta: delta,
      direction: direction,
      azIn: azIn,
      azOut: azOut,
      pi: Cogo.pt(cur.x, cur.y),
      tangentLength: tangentLength
    });
    station += arcLength;
    cursor = ptPoint;
  }

  var last = pis[pis.length - 1];
  if (Cogo.distance2d(cursor, last) > 1e-9)
    station = pushLine(elements, cursor, Cogo.pt(last.x, last.y), station);

  return {
    startStation: (startStation === undefined || startStation === null) ? 0 : startStation,
    elements: elements,
    pis: pis,
    warnings: warnings
  };
}

function pushLine(elements, from, to, station) {
  var length = Cogo.distance2d(from, to);
  if (length < 1e-12)
    return station;
  elements.push({
    type: "line",
    start: from,
    end: to,
    startStation: station,
    length: length,
    azimuth: Cogo.azimuth(from, to)
  });
  return station + length;
}

function totalLength(alignment) {
  var sum = 0;
  for (var i = 0; i < alignment.elements.length; i++)
    sum += alignment.elements[i].length;
  return sum;
}

function endStation(alignment) {
  return alignment.startStation + totalLength(alignment);
}

// --- Station/offset --------------------------------------------------------

// Solve station and offset for an arbitrary point.
//
// Offset is signed: positive means the point lies to the RIGHT of the alignment
// looking up-station. Points beyond either end are solved against the extended
// end tangent (or the end arc's tangent) and flagged with `beyondStart` /
// `beyondEnd`, because a crew walking past the end of an alignment still wants
// a number rather than a blank.
function stationOffset(alignment, point) {
  var els = alignment.elements;
  if (!els || els.length === 0)
    return null;

  var candidates = [];

  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    var c = (el.type === "line") ? solveOnLine(el, point) : solveOnArc(el, point);
    if (c) {
      c.elementIndex = i;
      candidates.push(c);
    }
  }

  var onAlignment = candidates.filter(function (c) {
    return c.onElement;
  });

  var chosen = null;
  if (onAlignment.length > 0) {
    chosen = pickSmallestOffset(onAlignment);
  } else {
    // Outside every element's perpendicular band. This happens off the ends and
    // outside sharp corners; the closest point is then a vertex or an end.
    var vertexBest = nearestVertex(alignment, point);
    var extended = candidates.filter(function (c) {
      return (c.elementIndex === 0 && c.beyondStart) || (c.elementIndex === els.length - 1 && c.beyondEnd);
    });
    var extBest = extended.length > 0 ? pickSmallestOffset(extended) : null;
    if (extBest && vertexBest) {
      chosen = Math.abs(extBest.offset) <= Math.abs(vertexBest.offset) ? extBest : vertexBest;
    } else {
      chosen = extBest || vertexBest;
    }
  }

  if (!chosen)
    return null;

  return {
    station: chosen.station,
    offset: chosen.offset,
    tangentAzimuth: chosen.tangentAzimuth,
    basePoint: chosen.basePoint,
    elementIndex: chosen.elementIndex,
    elementType: chosen.elementType,
    onAlignment: !!chosen.onElement,
    beyondStart: !!chosen.beyondStart,
    beyondEnd: !!chosen.beyondEnd,
    side: chosen.offset > 0 ? "RT" : (chosen.offset < 0 ? "LT" : "ON")
  };
}

function pickSmallestOffset(list) {
  var best = list[0];
  for (var i = 1; i < list.length; i++) {
    if (Math.abs(list[i].offset) < Math.abs(best.offset))
      best = list[i];
  }
  return best;
}

function solveOnLine(el, point) {
  var foot = Cogo.perpendicularFoot(el.start, el.end, point);
  if (!foot)
    return null;
  var along = foot.alongDistance;
  return {
    station: el.startStation + along,
    offset: foot.offset,
    tangentAzimuth: el.azimuth,
    basePoint: foot.point,
    elementType: "line",
    onElement: along >= -1e-9 && along <= el.length + 1e-9,
    beyondStart: along < 0,
    beyondEnd: along > el.length
  };
}

function solveOnArc(el, point) {
  var d = Cogo.distance2d(el.center, point);
  if (d < 1e-9)
    return null; // At the centre every station is equidistant; no solution.

  // Angle swept from the arc's start point, measured in the curve's direction.
  var azToStart = Cogo.azimuth(el.center, el.start);
  var azToPoint = Cogo.azimuth(el.center, point);
  var swept = el.direction > 0 ? Cogo.norm360(azToPoint - azToStart) : Cogo.norm360(azToStart - azToPoint);
  var deltaAbs = Math.abs(el.delta);

  // Anything past the arc is reported relative to the nearer end, so the "not on
  // this element" branch still carries a sensible station.
  var onElement = swept <= deltaAbs + 1e-9;
  if (!onElement) {
    // Past the end of the arc, or behind its start - decide which is nearer.
    var pastEnd = swept - deltaAbs;
    var beforeStart = 360.0 - swept;
    if (beforeStart < pastEnd)
      swept = 0;
    else
      swept = deltaAbs;
  }

  var arcDistance = el.radius * swept * Cogo.D2R;
  var tangentAz = Cogo.norm360(el.azIn + el.direction * swept);
  // Inside the curve (nearer the centre) is the side the curve turns toward.
  var offset = el.direction * (el.radius - d);
  var basePoint = Cogo.forward(el.center, Cogo.norm360(azToStart + el.direction * swept), el.radius);

  return {
    station: el.startStation + arcDistance,
    offset: onElement ? offset : signedDistanceTo(basePoint, point, tangentAz),
    tangentAzimuth: tangentAz,
    basePoint: basePoint,
    elementType: "arc",
    onElement: onElement,
    beyondStart: !onElement && arcDistance <= 1e-9,
    beyondEnd: !onElement && arcDistance > 1e-9
  };
}

// Perpendicular distance from a base point to p, signed right-positive against
// the given forward azimuth.
function signedDistanceTo(basePoint, p, forwardAz) {
  var ahead = Cogo.forward(basePoint, forwardAz, 1.0);
  var foot = Cogo.perpendicularFoot(basePoint, ahead, p);
  return foot ? foot.offset : Cogo.distance2d(basePoint, p);
}

// Fallback used outside sharp corners: snap to the nearest element endpoint.
function nearestVertex(alignment, point) {
  var els = alignment.elements;
  var best = null;
  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    var ends = [
      { p: el.start, station: el.startStation, az: el.type === "line" ? el.azimuth : el.azIn },
      { p: el.end, station: el.startStation + el.length, az: el.type === "line" ? el.azimuth : el.azOut }
    ];
    for (var k = 0; k < ends.length; k++) {
      var d = Cogo.distance2d(ends[k].p, point);
      if (best === null || d < best.dist) {
        best = {
          dist: d,
          station: ends[k].station,
          offset: signedDistanceTo(ends[k].p, point, ends[k].az),
          tangentAzimuth: ends[k].az,
          basePoint: ends[k].p,
          elementIndex: i,
          elementType: el.type,
          onElement: false
        };
      }
    }
  }
  if (best) {
    // At a corner the perpendicular offset understates the real distance; report
    // the true distance to the vertex, keeping the side sign.
    var sign = best.offset < 0 ? -1 : 1;
    best.offset = sign * best.dist;
  }
  return best;
}

// --- Station/offset to coordinates (stakeout) ------------------------------

// Point on the centreline at a station, with the tangent azimuth there.
// Stations before the start or past the end run out along the end tangents.
function pointAtStation(alignment, station) {
  var els = alignment.elements;
  if (!els || els.length === 0)
    return null;

  var first = els[0];
  var last = els[els.length - 1];
  var startSta = alignment.startStation;
  var endSta = last.startStation + last.length;

  if (station < startSta - 1e-9) {
    var azStart = first.type === "line" ? first.azimuth : first.azIn;
    return {
      point: Cogo.forward(first.start, Cogo.norm360(azStart + 180.0), startSta - station),
      tangentAzimuth: azStart,
      elementIndex: 0,
      extended: true
    };
  }
  if (station > endSta + 1e-9) {
    var azEnd = last.type === "line" ? last.azimuth : last.azOut;
    return {
      point: Cogo.forward(last.end, azEnd, station - endSta),
      tangentAzimuth: azEnd,
      elementIndex: els.length - 1,
      extended: true
    };
  }

  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    var local = station - el.startStation;
    if (local < -1e-9 || local > el.length + 1e-9)
      continue;
    if (el.type === "line") {
      return {
        point: Cogo.forward(el.start, el.azimuth, local),
        tangentAzimuth: el.azimuth,
        elementIndex: i,
        extended: false
      };
    }
    var sweptDeg = (local / el.radius) * Cogo.R2D;
    var azToStart = Cogo.azimuth(el.center, el.start);
    return {
      point: Cogo.forward(el.center, Cogo.norm360(azToStart + el.direction * sweptDeg), el.radius),
      tangentAzimuth: Cogo.norm360(el.azIn + el.direction * sweptDeg),
      elementIndex: i,
      extended: false
    };
  }
  return null;
}

// Station + offset -> coordinates. Positive offset goes right of the alignment.
function pointAtStationOffset(alignment, station, offset) {
  var base = pointAtStation(alignment, station);
  if (!base)
    return null;
  var off = Number(offset) || 0;
  var p = Math.abs(off) < 1e-12 ? base.point : Cogo.forward(base.point, Cogo.norm360(base.tangentAzimuth + 90.0), off);
  return {
    point: p,
    basePoint: base.point,
    tangentAzimuth: base.tangentAzimuth,
    extended: base.extended
  };
}

// --- Derived geometry ------------------------------------------------------

// Even stations across the alignment, plus every element boundary (PC/PT), which
// is what a stakeout list needs.
function stakeoutStations(alignment, interval, includeKeyPoints) {
  var out = [];
  var startSta = alignment.startStation;
  var endSta = endStation(alignment);
  var iv = Number(interval) || 0;

  if (iv > 0) {
    var first = Math.ceil(startSta / iv) * iv;
    for (var s = first; s <= endSta + 1e-9; s += iv)
      out.push({ station: s, kind: "even" });
  }

  if (includeKeyPoints !== false) {
    out.push({ station: startSta, kind: "BOA" });
    for (var i = 0; i < alignment.elements.length; i++) {
      var el = alignment.elements[i];
      if (el.type === "arc") {
        out.push({ station: el.startStation, kind: "PC" });
        out.push({ station: el.startStation + el.length, kind: "PT" });
      }
    }
    out.push({ station: endSta, kind: "EOA" });
  }

  out.sort(function (a, b) {
    return a.station - b.station;
  });

  // Collapse duplicates, letting a named key point win over a plain even station.
  var deduped = [];
  for (var k = 0; k < out.length; k++) {
    var prev = deduped.length > 0 ? deduped[deduped.length - 1] : null;
    if (prev && Math.abs(prev.station - out[k].station) < 1e-6) {
      if (prev.kind === "even" && out[k].kind !== "even")
        prev.kind = out[k].kind;
      continue;
    }
    deduped.push({ station: out[k].station, kind: out[k].kind });
  }

  for (var j = 0; j < deduped.length; j++) {
    var at = pointAtStation(alignment, deduped[j].station);
    deduped[j].point = at ? at.point : null;
    deduped[j].tangentAzimuth = at ? at.tangentAzimuth : null;
  }
  return deduped;
}

// A true parallel offset line. Lines shift sideways; arcs keep their centre and
// change radius, so tangency is preserved and the result closes at each PC/PT.
// Sharp corners (no curve) are mitred by intersecting the adjacent offsets.
// `arcSegment` controls arc densification (default ~2 units of chord length).
function offsetAlignment(alignment, offset, arcSegment) {
  var els = alignment.elements;
  var off = Number(offset) || 0;
  var seg = Number(arcSegment) || 2.0;
  var strands = [];

  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    if (el.type === "line") {
      var perp = Cogo.norm360(el.azimuth + 90.0);
      strands.push([Cogo.forward(el.start, perp, off), Cogo.forward(el.end, perp, off)]);
    } else {
      // Offsetting right shrinks a right-hand curve and grows a left-hand one.
      var r = el.radius - el.direction * off;
      var pts = [];
      if (r <= 1e-9) {
        // The offset has collapsed past the centre of the curve; emit the centre
        // so the line stays continuous rather than inverting.
        pts.push(Cogo.pt(el.center.x, el.center.y));
      } else {
        var azToStart = Cogo.azimuth(el.center, el.start);
        var deltaAbs = Math.abs(el.delta);
        var steps = Math.max(2, Math.ceil((r * deltaAbs * Cogo.D2R) / seg));
        for (var s = 0; s <= steps; s++) {
          var a = Cogo.norm360(azToStart + el.direction * deltaAbs * (s / steps));
          pts.push(Cogo.forward(el.center, a, r));
        }
      }
      strands.push(pts);
    }
  }

  if (strands.length === 0)
    return [];

  var result = strands[0].slice();
  for (var k = 1; k < strands.length; k++) {
    var prevEl = els[k - 1];
    var curEl = els[k];
    var prevPts = result;
    var nextPts = strands[k];

    var tangentContinuous = (prevEl.type === "arc" || curEl.type === "arc");
    if (tangentContinuous) {
      // Offsets of tangent-continuous elements already meet; drop the seam point.
      result = prevPts.concat(nextPts.slice(1));
      continue;
    }

    // Two straight legs meeting at an un-curved PI: mitre them.
    var a1 = prevPts[prevPts.length - 2];
    var a2 = prevPts[prevPts.length - 1];
    var b1 = nextPts[0];
    var b2 = nextPts[1];
    var x = Cogo.intersectTwoLines(a1, a2, b1, b2);
    if (x) {
      prevPts[prevPts.length - 1] = x;
      result = prevPts.concat(nextPts.slice(1));
    } else {
      result = prevPts.concat(nextPts);
    }
  }
  return result;
}

// Densify the centreline for drawing on the map canvas.
function centerlinePoints(alignment, arcSegment) {
  return offsetAlignment(alignment, 0, arcSegment);
}
