.pragma library
.import "Cogo.js" as Cogo

// Grade.js - vertical geometry, cut/fill and earthwork volumes.
//
// Sign convention used everywhere in this file:
//   depth = ground - design
//   depth > 0  ->  CUT   (existing ground is high, material comes off)
//   depth < 0  ->  FILL  (existing ground is low, material goes on)
// `cutFill()` returns the signed depth plus a plain-language classification so
// callers never have to re-derive which way round it is.

var GRADE_TOLERANCE = 0.005;   // within this, call it on-grade rather than 0.001 cut

// Number(null), Number("") and Number(false) are all 0, which would quietly turn
// a missing elevation into elevation zero and report a hundred feet of cut. Any
// value that is not genuinely numeric is rejected here instead.
function strictNumber(v) {
  if (v === null || v === undefined || v === "" || typeof v === "boolean")
    return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

function cutFill(designElevation, groundElevation, tolerance) {
  var d = strictNumber(designElevation);
  var g = strictNumber(groundElevation);
  if (d === null || g === null)
    return null;
  var tol = (tolerance === undefined || tolerance === null) ? GRADE_TOLERANCE : Number(tolerance);
  var depth = g - d;
  var kind;
  if (Math.abs(depth) <= tol)
    kind = "grade";
  else if (depth > 0)
    kind = "cut";
  else
    kind = "fill";
  return {
    depth: depth,
    magnitude: Math.abs(depth),
    kind: kind,
    designElevation: d,
    groundElevation: g,
    text: kind === "grade" ? "ON GRADE" : (kind.toUpperCase() + " " + Math.abs(depth).toFixed(2))
  };
}

// --- Vertical curves -------------------------------------------------------

// Equal-tangent parabolic vertical curve.
//   g1, g2 are grades in percent (a +2.5% grade is 2.5)
//   length is the horizontal length of the curve
function verticalCurve(pviStation, pviElevation, g1Percent, g2Percent, length) {
  var sta = strictNumber(pviStation);
  var elev = strictNumber(pviElevation);
  var g1Raw = strictNumber(g1Percent);
  var g2Raw = strictNumber(g2Percent);
  var L = strictNumber(length);
  if (sta === null || elev === null || g1Raw === null || g2Raw === null)
    return null;
  var g1 = g1Raw / 100.0;
  var g2 = g2Raw / 100.0;
  if (L === null || !(L > 0))
    return { error: "Vertical curve length must be greater than zero." };

  var A = (g2 - g1) * 100.0;              // algebraic grade change, percent
  var bvcStation = sta - L / 2.0;
  var evcStation = sta + L / 2.0;
  var bvcElevation = elev - g1 * (L / 2.0);
  var evcElevation = elev + g2 * (L / 2.0);

  var vc = {
    pviStation: sta,
    pviElevation: elev,
    g1: g1Percent,
    g2: g2Percent,
    length: L,
    A: A,
    // K is length per percent of grade change - the number design standards
    // are written against for sight distance.
    K: Math.abs(A) < 1e-9 ? null : L / Math.abs(A),
    bvcStation: bvcStation,
    bvcElevation: bvcElevation,
    evcStation: evcStation,
    evcElevation: evcElevation,
    crest: A < 0,
    turningPointStation: null,
    turningPointElevation: null,
    middleOrdinate: A * L / 800.0
  };

  // High or low point, when it falls inside the curve.
  if (Math.abs(g2 - g1) > 1e-12) {
    var x = (-g1 * L) / (g2 - g1);
    if (x > 0 && x < L) {
      vc.turningPointStation = bvcStation + x;
      vc.turningPointElevation = elevationOnVerticalCurve(vc, vc.turningPointStation);
    }
  }
  return vc;
}

// Elevation on a vertical curve at a station. Outside the curve the tangents
// are extended, so this is safe to call across a whole profile.
function elevationOnVerticalCurve(vc, station) {
  var s = Number(station);
  var g1 = vc.g1 / 100.0;
  var g2 = vc.g2 / 100.0;
  if (s <= vc.bvcStation)
    return vc.bvcElevation + g1 * (s - vc.bvcStation);
  if (s >= vc.evcStation)
    return vc.evcElevation + g2 * (s - vc.evcStation);
  var x = s - vc.bvcStation;
  return vc.bvcElevation + g1 * x + ((g2 - g1) / (2.0 * vc.length)) * x * x;
}

// --- Profiles --------------------------------------------------------------

// A profile is an ordered list of PVIs:
//   [{ station, elevation, curveLength }]
// curveLength of 0 (or absent) leaves a grade break. The first and last PVIs
// are the profile's ends and cannot carry a curve.
//
// Returns { pvis, grades, curves, errors } ready for elevationOnProfile().
function buildProfile(pvis) {
  var errors = [];
  var clean = (pvis || []).map(function (p) {
    return {
      station: Number(p.station),
      elevation: Number(p.elevation),
      curveLength: Number(p.curveLength) || 0
    };
  }).filter(function (p) {
    return isFinite(p.station) && isFinite(p.elevation);
  });

  clean.sort(function (a, b) {
    return a.station - b.station;
  });

  if (clean.length < 2) {
    return { pvis: clean, grades: [], curves: [], errors: ["A profile needs at least two PVIs."] };
  }

  var grades = [];
  for (var i = 0; i < clean.length - 1; i++) {
    var run = clean[i + 1].station - clean[i].station;
    if (Math.abs(run) < 1e-9) {
      errors.push("Two PVIs share station " + clean[i].station + ".");
      grades.push(0);
      continue;
    }
    grades.push(((clean[i + 1].elevation - clean[i].elevation) / run) * 100.0);
  }

  var curves = [];
  for (var k = 1; k < clean.length - 1; k++) {
    if (clean[k].curveLength <= 0)
      continue;
    var vc = verticalCurve(clean[k].station, clean[k].elevation, grades[k - 1], grades[k], clean[k].curveLength);
    if (!vc || vc.error) {
      errors.push("PVI at station " + clean[k].station + ": " + ((vc && vc.error) || "invalid vertical curve."));
      continue;
    }
    // A curve that runs past its neighbouring PVIs would overlap the next one.
    if (vc.bvcStation < clean[k - 1].station - 1e-6)
      errors.push("PVI at station " + clean[k].station + ": curve extends back past the previous PVI.");
    if (vc.evcStation > clean[k + 1].station + 1e-6)
      errors.push("PVI at station " + clean[k].station + ": curve extends past the next PVI.");
    curves.push(vc);
  }

  return { pvis: clean, grades: grades, curves: curves, errors: errors };
}

// Design elevation on the profile centreline at a station.
function elevationOnProfile(profile, station) {
  var s = Number(station);
  if (!profile || !profile.pvis || profile.pvis.length < 2 || !isFinite(s))
    return null;

  // Inside a vertical curve, the curve governs.
  for (var c = 0; c < profile.curves.length; c++) {
    var vc = profile.curves[c];
    if (s >= vc.bvcStation - 1e-9 && s <= vc.evcStation + 1e-9)
      return elevationOnVerticalCurve(vc, s);
  }

  var pvis = profile.pvis;
  // Before the first PVI or after the last, extend the end grade.
  if (s <= pvis[0].station)
    return pvis[0].elevation + (profile.grades[0] / 100.0) * (s - pvis[0].station);
  var lastIdx = pvis.length - 1;
  if (s >= pvis[lastIdx].station)
    return pvis[lastIdx].elevation + (profile.grades[profile.grades.length - 1] / 100.0) * (s - pvis[lastIdx].station);

  for (var i = 0; i < pvis.length - 1; i++) {
    if (s >= pvis[i].station && s <= pvis[i + 1].station)
      return pvis[i].elevation + (profile.grades[i] / 100.0) * (s - pvis[i].station);
  }
  return null;
}

// --- Cross-section templates ----------------------------------------------

// A template describes the design surface either side of the centreline:
//   {
//     left:  [{ width, slope }, ...],   // slope in percent, + rises outward
//     right: [{ width, slope }, ...]
//   }
// Segments run outward from the centreline. Beyond the last segment the final
// slope is extended, which is what a daylight/slope-stake search wants.
function templateElevation(centerlineElevation, offset, template) {
  var base = Number(centerlineElevation);
  var off = Number(offset);
  if (!isFinite(base) || !isFinite(off))
    return null;
  if (!template)
    return base;

  var segments = off >= 0 ? (template.right || []) : (template.left || []);
  var remaining = Math.abs(off);
  var elev = base;

  if (segments.length === 0)
    return elev;

  for (var i = 0; i < segments.length; i++) {
    var w = Number(segments[i].width);
    var slope = Number(segments[i].slope) / 100.0;
    if (!isFinite(w) || w <= 0)
      continue;
    var run = Math.min(remaining, w);
    elev += run * slope;
    remaining -= run;
    if (remaining <= 1e-9)
      return elev;
  }
  // Past the template, extend the outermost slope.
  var lastSlope = Number(segments[segments.length - 1].slope) / 100.0;
  return elev + remaining * lastSlope;
}

// Full design surface elevation: profile along the alignment, template across it.
function designElevation(profile, template, station, offset) {
  var cl = elevationOnProfile(profile, station);
  if (cl === null)
    return null;
  return templateElevation(cl, offset, template);
}

// --- Planar design surface -------------------------------------------------

// A simpler design surface for pads and parking bays: one known point, a grade
// along a chosen azimuth, and a cross grade perpendicular to it.
function planeSurface(originPoint, originElevation, azimuth, gradePercent, crossGradePercent) {
  return {
    kind: "plane",
    origin: Cogo.pt(originPoint.x, originPoint.y),
    elevation: Number(originElevation),
    azimuth: Number(azimuth) || 0,
    grade: Number(gradePercent) || 0,
    crossGrade: Number(crossGradePercent) || 0
  };
}

function planeElevation(plane, point) {
  if (!plane)
    return null;
  var foot = Cogo.perpendicularFoot(plane.origin, Cogo.forward(plane.origin, plane.azimuth, 1.0), point);
  if (!foot)
    return null;
  // alongDistance runs with the azimuth; offset is right-positive.
  return plane.elevation + foot.alongDistance * (plane.grade / 100.0) + foot.offset * (plane.crossGrade / 100.0);
}

// --- Slope staking ---------------------------------------------------------

// Where does a design slope leaving a hinge point meet existing ground?
//
//   hingeOffset/hingeElevation  the catch point search starts here
//   slopeRatio                  run per unit rise, e.g. 3 for 3:1
//   fillNotCut                  true to run the slope downward (embankment)
//   ground                      [{ offset, elevation }] existing cross-section,
//                               sorted by offset
//   searchRight                 direction to search from the hinge
//
// Returns the catch (daylight) point, the slope distance to it and the
// horizontal/vertical components, or null when the slope never meets ground
// inside the supplied section.
function catchPoint(hingeOffset, hingeElevation, slopeRatio, fillNotCut, ground, searchRight) {
  var h0 = Number(hingeOffset);
  var e0 = Number(hingeElevation);
  var ratio = Math.abs(Number(slopeRatio));
  if (!isFinite(h0) || !isFinite(e0) || !(ratio > 0) || !ground || ground.length < 2)
    return null;

  var dir = searchRight === false ? -1 : 1;
  // Cut slopes rise away from the hinge; fill slopes fall away from it.
  var slopePerUnit = (fillNotCut ? -1 : 1) / ratio;

  var sorted = normalizeSeries(ground);
  if (sorted.length < 2)
    return null;

  var slopeElevAt = function (offset) {
    return e0 + Math.abs(offset - h0) * slopePerUnit;
  };

  // Walk the ground segments away from the hinge looking for a sign change in
  // (ground - slope). The catch point is where that difference reaches zero.
  var samples = [];
  for (var i = 0; i < sorted.length; i++) {
    var o = sorted[i].offset;
    if (dir > 0 && o < h0 - 1e-9)
      continue;
    if (dir < 0 && o > h0 + 1e-9)
      continue;
    samples.push({ offset: o, elevation: sorted[i].elevation });
  }
  if (dir < 0)
    samples.reverse();

  // Make sure the hinge itself is the first sample.
  var groundAtHinge = interpolateNormalized(sorted, h0);
  if (groundAtHinge !== null && (samples.length === 0 || Math.abs(samples[0].offset - h0) > 1e-9))
    samples.unshift({ offset: h0, elevation: groundAtHinge });

  for (var k = 0; k < samples.length - 1; k++) {
    var a = samples[k];
    var b = samples[k + 1];
    var da = a.elevation - slopeElevAt(a.offset);
    var db = b.elevation - slopeElevAt(b.offset);
    if (Math.abs(da) < 1e-9)
      return buildCatch(h0, e0, a.offset, a.elevation, ratio, fillNotCut);
    if (da * db > 0)
      continue;
    var t = da / (da - db);
    var offset = a.offset + t * (b.offset - a.offset);
    var elevation = a.elevation + t * (b.elevation - a.elevation);
    return buildCatch(h0, e0, offset, elevation, ratio, fillNotCut);
  }
  return null;
}

function buildCatch(hingeOffset, hingeElevation, offset, elevation, ratio, fillNotCut) {
  var run = offset - hingeOffset;
  var rise = elevation - hingeElevation;
  return {
    offset: offset,
    elevation: elevation,
    horizontalFromHinge: run,
    verticalFromHinge: rise,
    slopeDistance: Math.sqrt(run * run + rise * rise),
    ratio: ratio,
    kind: fillNotCut ? "fill" : "cut",
    ratioText: ratio.toFixed(ratio % 1 === 0 ? 0 : 2) + ":1"
  };
}

var FACE_EPSILON = 1e-7;

// Sort a section series by offset and pull apart any repeated offsets.
//
// A repeated offset is a vertical face - a trench wall, a curb, a retaining
// wall - and it is entirely normal in a cross-section. Left as exact duplicates
// they make interpolation ambiguous and silently corrupt the area integration,
// so each repeat is nudged by a negligible amount to make the face very steep
// instead of truly vertical. The area error introduced is on the order of
// 1e-7 x face height, which is far below survey precision.
//
// Input order is preserved for equal offsets, so a face entered top-to-bottom
// stays top-to-bottom.
function normalizeSeries(series) {
  var s = (series || []).map(function (p, i) {
    return { offset: Number(p.offset), elevation: Number(p.elevation), order: i };
  }).filter(function (p) {
    return isFinite(p.offset) && isFinite(p.elevation);
  });

  s.sort(function (a, b) {
    if (a.offset !== b.offset)
      return a.offset - b.offset;
    return a.order - b.order;
  });

  for (var i = 1; i < s.length; i++) {
    if (s[i].offset <= s[i - 1].offset)
      s[i].offset = s[i - 1].offset + FACE_EPSILON;
  }
  return s.map(function (p) {
    return { offset: p.offset, elevation: p.elevation };
  });
}

// Linear interpolation across an already-normalised series.
function interpolateNormalized(s, offset) {
  if (!s || s.length === 0)
    return null;
  var o = Number(offset);
  if (o <= s[0].offset)
    return s[0].elevation;
  if (o >= s[s.length - 1].offset)
    return s[s.length - 1].elevation;
  for (var i = 0; i < s.length - 1; i++) {
    var a = s[i].offset;
    var b = s[i + 1].offset;
    if (o >= a && o <= b) {
      var span = b - a;
      if (span < 1e-15)
        return s[i].elevation;
      var t = (o - a) / span;
      return s[i].elevation + t * (s[i + 1].elevation - s[i].elevation);
    }
  }
  return null;
}

// Linear interpolation across an offset/elevation series.
function interpolate(series, offset) {
  return interpolateNormalized(normalizeSeries(series), offset);
}

// --- Cross-section areas ---------------------------------------------------

// Cut and fill areas between an existing-ground line and a design line, both
// given as [{ offset, elevation }]. Areas are computed over the offset range
// the two share, with trapezoids split at every point where the surfaces cross,
// so a section that goes from cut to fill is accounted for correctly.
function sectionAreas(groundSeries, designSeries) {
  if (!groundSeries || !designSeries || groundSeries.length < 2 || designSeries.length < 2)
    return null;

  var ground = normalizeSeries(groundSeries);
  var design = normalizeSeries(designSeries);
  if (ground.length < 2 || design.length < 2)
    return null;

  var gOffsets = ground.map(function (p) {
    return p.offset;
  });
  var dOffsets = design.map(function (p) {
    return p.offset;
  });
  var lo = Math.max(Math.min.apply(null, gOffsets), Math.min.apply(null, dOffsets));
  var hi = Math.min(Math.max.apply(null, gOffsets), Math.max.apply(null, dOffsets));
  if (!(hi > lo))
    return { cutArea: 0, fillArea: 0, netArea: 0, stations: [] };

  // Union of both series' offsets, clipped to the shared range.
  var offsets = gOffsets.concat(dOffsets).filter(function (o) {
    return o >= lo - 1e-9 && o <= hi + 1e-9;
  });
  offsets.push(lo);
  offsets.push(hi);
  offsets.sort(function (a, b) {
    return a - b;
  });

  var unique = [];
  for (var i = 0; i < offsets.length; i++) {
    if (unique.length === 0 || Math.abs(offsets[i] - unique[unique.length - 1]) > 1e-9)
      unique.push(offsets[i]);
  }

  var cut = 0;
  var fill = 0;

  for (var k = 0; k < unique.length - 1; k++) {
    var o1 = unique[k];
    var o2 = unique[k + 1];
    var w = o2 - o1;
    if (w <= 1e-12)
      continue;
    var d1 = interpolateNormalized(ground, o1) - interpolateNormalized(design, o1);
    var d2 = interpolateNormalized(ground, o2) - interpolateNormalized(design, o2);

    if (d1 >= 0 && d2 >= 0) {
      cut += (d1 + d2) / 2.0 * w;
    } else if (d1 <= 0 && d2 <= 0) {
      fill += (-(d1 + d2) / 2.0) * w;
    } else {
      // The surfaces cross inside this strip; split at the crossing.
      var t = d1 / (d1 - d2);
      var wc = w * t;
      if (d1 > 0) {
        cut += (d1 / 2.0) * wc;
        fill += (-d2 / 2.0) * (w - wc);
      } else {
        fill += (-d1 / 2.0) * wc;
        cut += (d2 / 2.0) * (w - wc);
      }
    }
  }

  return {
    cutArea: cut,
    fillArea: fill,
    netArea: cut - fill,
    fromOffset: lo,
    toOffset: hi
  };
}

// --- Volumes ---------------------------------------------------------------

// Average end area between consecutive sections.
//   sections: [{ station, cutArea, fillArea }] in station order
//   prismoidal: when true, also returns the prismoidal volume, which needs a
//   middle-area estimate; the mean of the two end areas is used, which is the
//   standard field approximation.
function averageEndArea(sections, options) {
  var opts = options || {};
  var cubicFeetToYards = opts.cubicYards !== false;
  var s = (sections || []).slice().sort(function (a, b) {
    return Number(a.station) - Number(b.station);
  });
  if (s.length < 2)
    return { cutVolume: 0, fillVolume: 0, netVolume: 0, intervals: [], errors: ["Need at least two sections."] };

  var intervals = [];
  var totalCut = 0;
  var totalFill = 0;
  var totalPrismCut = 0;
  var totalPrismFill = 0;

  for (var i = 0; i < s.length - 1; i++) {
    var a = s[i];
    var b = s[i + 1];
    var L = Number(b.station) - Number(a.station);
    if (!(L > 0))
      continue;
    var ac = Number(a.cutArea) || 0;
    var bc = Number(b.cutArea) || 0;
    var af = Number(a.fillArea) || 0;
    var bf = Number(b.fillArea) || 0;

    var cutVol = (ac + bc) / 2.0 * L;
    var fillVol = (af + bf) / 2.0 * L;

    // Prismoidal: V = L/6 * (A1 + 4Am + A2), with Am taken as the mean area.
    var amCut = (ac + bc) / 2.0;
    var amFill = (af + bf) / 2.0;
    var prismCut = (L / 6.0) * (ac + 4.0 * amCut + bc);
    var prismFill = (L / 6.0) * (af + 4.0 * amFill + bf);

    totalCut += cutVol;
    totalFill += fillVol;
    totalPrismCut += prismCut;
    totalPrismFill += prismFill;

    intervals.push({
      fromStation: Number(a.station),
      toStation: Number(b.station),
      length: L,
      cutVolume: cutVol,
      fillVolume: fillVol,
      cutVolumeYards: Cogo.toCubicYards(cutVol),
      fillVolumeYards: Cogo.toCubicYards(fillVol)
    });
  }

  return {
    cutVolume: totalCut,
    fillVolume: totalFill,
    netVolume: totalCut - totalFill,
    cutVolumeYards: cubicFeetToYards ? Cogo.toCubicYards(totalCut) : null,
    fillVolumeYards: cubicFeetToYards ? Cogo.toCubicYards(totalFill) : null,
    netVolumeYards: cubicFeetToYards ? Cogo.toCubicYards(totalCut - totalFill) : null,
    prismoidalCutVolume: totalPrismCut,
    prismoidalFillVolume: totalPrismFill,
    intervals: intervals,
    errors: []
  };
}

// Grid (borrow pit) volume.
//   depths: 2D array [row][col] of signed depths (ground - design), null for a
//           cell corner outside the area
//   cellWidth/cellHeight: grid spacing
//
// Each complete cell contributes the mean of its four corner depths times the
// cell area. Cells with a missing corner are skipped and counted, so the caller
// can tell the user how much of the grid was unusable rather than silently
// under-reporting the volume.
function gridVolume(depths, cellWidth, cellHeight) {
  var w = Number(cellWidth);
  var h = Number(cellHeight);
  if (!depths || depths.length < 2 || !(w > 0) || !(h > 0))
    return null;

  var cellArea = w * h;
  var cut = 0;
  var fill = 0;
  var complete = 0;
  var skipped = 0;

  for (var r = 0; r < depths.length - 1; r++) {
    var rowA = depths[r];
    var rowB = depths[r + 1];
    if (!rowA || !rowB)
      continue;
    for (var c = 0; c < Math.min(rowA.length, rowB.length) - 1; c++) {
      var corners = [rowA[c], rowA[c + 1], rowB[c], rowB[c + 1]];
      var usable = true;
      for (var i = 0; i < 4; i++) {
        if (corners[i] === null || corners[i] === undefined || !isFinite(Number(corners[i]))) {
          usable = false;
          break;
        }
      }
      if (!usable) {
        skipped++;
        continue;
      }
      complete++;
      // Corners of a cell can straddle zero. Splitting the cell properly needs a
      // surface model, so each corner's own sign is carried at a quarter weight;
      // this matches the standard borrow-pit hand method.
      for (var k = 0; k < 4; k++) {
        var d = Number(corners[k]) * cellArea / 4.0;
        if (d > 0)
          cut += d;
        else
          fill += -d;
      }
    }
  }

  return {
    cutVolume: cut,
    fillVolume: fill,
    netVolume: cut - fill,
    cutVolumeYards: Cogo.toCubicYards(cut),
    fillVolumeYards: Cogo.toCubicYards(fill),
    netVolumeYards: Cogo.toCubicYards(cut - fill),
    cellArea: cellArea,
    completeCells: complete,
    skippedCells: skipped
  };
}
