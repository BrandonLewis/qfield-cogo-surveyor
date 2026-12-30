# QField COGO Surveyor

Heavy-civil coordinate geometry for [QField](https://qfield.org): inverse, traverse with closure
and adjustment, circular and spiral curve layout, alignment station/offset, and real-time cut/fill
against a design surface.

QField 4.1 ships a built-in COGO framework covering the basics — point by XYZ, distance and angle
from a point, circle intersections. That framework is C++ and its operation registry is not reachable
from a QML plugin, so this plugin sits alongside it and adds the construction-survey work the
built-ins do not cover: stationing, alignments, grade, and earthwork.

## Installation

In QField: **Settings → Plugins → Install plugin from URL**, then paste the URL of a release archive:

```
https://github.com/BrandonLewis/qfield-cogo-surveyor/releases/download/v0.1.0/qfield-cogo-surveyor-v0.1.0.zip
```

To build the archive yourself, zip the *contents* of the `qfield-cogo-surveyor/` directory — QField
requires `main.qml` at the root of the archive:

```bash
cd qfield-cogo-surveyor && zip -r ../qfield-cogo-surveyor.zip ./*
```

Once installed the plugin adds a single toolbar button to the map canvas that opens a drawer of seven
tools.

## Tools

### Inverse

Two points in, everything between them out: horizontal and slope distance, azimuth and back azimuth,
quadrant bearing, the latitude/departure breakdown, grade as a percentage and as a ratio, and the
zenith angle. Points come from the GNSS receiver, a tap on the map, typed coordinates, or the point
store.

### Traverse

Legs are entered the way a field book records them — **azimuth**, **bearing**, **angle right**,
**angle left** or **deflection** — with optional zenith angles plus instrument and target heights for
trigonometric levelling.

The reduction reports linear misclosure, its azimuth, the northing/easting/elevation components and
the relative precision as `1:N`. Closed loops can be adjusted by the **compass (Bowditch) rule** or
the **transit rule**; both close the figure exactly. Enclosed area is reported in square units and
acres or hectares. Interior-angle misclosure against `(n − 2) × 180` is available for balancing angles
before the traverse is reduced.

### Curve layout

Circular curves solve from **any two independent values** — radius, degree of curve (arc or chord
definition), delta, arc length, tangent, long chord, external, or middle ordinate — and return the
complete element set. Placing the curve from its PI and back-tangent azimuth gives the PC, PT and
radius point with stationing, plus the classic **deflection-angle and chord stakeout table** run from
the PC, with radial azimuths from the curve centre for instrument setups on the radius point.

Spiral-curve-spiral is solved as a clothoid: spiral angle θs, the shift `p` and offset `k`, total
tangent Ts, external Es, long and short tangents, and the TS/SC/CS/ST key points with stationing,
plus a spiral stakeout table that can be run from either end.

### Alignment

An alignment is built from its PIs; give any interior PI a radius to put a circular curve there. The
plugin solves the tangent/arc element chain, flags curves whose tangents overrun their neighbouring
PIs, and stations the whole thing from a start station.

From there:

- **Station and offset of a point** — solved through tangents *and* curves. Points past either end are
  solved on the extended end tangent and flagged; points outside a sharp corner fall back to the
  vertex.
- **Coordinates from a station and offset** — for stakeout, with the design elevation alongside when a
  design surface is defined.
- **Offset lines** — true parallel offsets. Lines shift sideways, arcs keep their centre and change
  radius so tangency is preserved, and un-curved corners are mitred.
- **Stakeout station lists** — every even station plus the PC and PT of each curve.

Offsets are signed throughout: **positive is right of the alignment looking up-station.**

### Cut and fill

Define the design surface as either a **flat elevation** (pads, parking bays) or a **profile plus a
cross-section template** running along the alignment.

Profiles are PVI lists with equal-tangent parabolic vertical curves; each curve reports its algebraic
grade change `A`, its `K` value, its BVC/EVC, and its high or low point. Curves that overlap their
neighbouring PVIs are flagged. Templates are width-and-slope segments running outward from the
centreline on each side, with the outermost slope extended beyond the last segment.

With a surface defined, any point gives design elevation, existing ground and the resulting cut or
fill — with an **on-grade tolerance** so a hundredth of a foot does not read as cut.

Earthwork volumes are computed by **average end area** with the prismoidal figure alongside, reported
in cubic yards when working in feet and cubic metres when working in metres. Grid (borrow-pit) volumes
are supported by the underlying library, which counts and reports cells it had to skip for a missing
corner rather than silently under-reporting.

### COGO points

Everything the plugin computes or captures can be stored. Each point shows its station and offset
against the active alignment. Points export to the clipboard as CSV, or into a QField layer through
QField's own feature form, so attributes are filled in exactly as they are for any other capture.

### Live readout

A floating panel showing, in real time: the GNSS fix quality and horizontal accuracy, the current
station and offset against the alignment, and the design elevation, ground elevation and cut/fill at
the rod.

The accuracy line is deliberately prominent, and the cut/fill panel turns red when the fix is worse
than the configured threshold. **A cut/fill number is only as good as the fix behind it**, so the
panel says so rather than showing a confident figure the crew should not grade from.

## Conventions

These hold throughout the plugin and its library:

| Quantity | Convention |
|---|---|
| Coordinates | `{ x: Easting, y: Northing, z: Elevation }`, matching QGIS map coordinates |
| Azimuth | Degrees clockwise from grid north, normalised to `[0, 360)` |
| Offset | Signed; **positive is right** of the alignment looking up-station |
| Cut / fill | `depth = ground − design`; positive is **cut**, negative is **fill** |
| Deflection | Signed `(−180, 180]`; positive deflects right |
| Stationing | `12+34.56` in feet; the station interval is configurable for metric chainage |
| Units | The project CRS's own unit: metres, US survey feet or international feet. Coordinates are not converted; GNSS heights and accuracies are converted from metres. Only cubic yards and acres assume feet |

Angles are accepted in any of the forms a crew actually types: `45.5`, `45-30-00`, `45 30 00`,
`45d30m00s`, `45°30'00"`, and quadrant bearings such as `N45-30-00E`.

## Settings

Reached from QField's plugin manager (the **Configure** button) or the plugin's own settings tool:
units, station interval, default stakeout interval, on-grade tolerance, GNSS accuracy warning
threshold, and rod/antenna height.

### Units and the two feet

The units are **metres**, **US survey feet** (1200/3937 m) or **international feet** (0.3048 m).
Pick the one the project CRS uses: coordinates are taken as they are, and only GNSS heights and
accuracies, which QField reports in metres, are converted. Every readout and the CSV export label
which foot is in use: `US ft` for US survey feet, `ft` for international feet, `m` for metres. The
two feet differ by 2 ppm, about 0.01 ft at 5000 ft of elevation.

A project saved before 0.2.0 stored `ft`, which keeps meaning US survey feet, so nothing changes for
it. A project with no saved COGO settings starts with the unit its CRS reports, when QField is built
on QGIS 3.40 or later. Earlier QGIS cannot tell the feet apart (a US survey foot CRS reports plain
feet), so there the plugin makes no suggestion and starts in US survey feet. A saved choice is never
overridden.

### GNSS heights

The height is always taken in metres, before any conversion. The plugin runs its own coordinate
transform with the altitude transformation skipped and QField's vertical grid applied, so the height
is the receiver's, lifted from the ellipsoid to the geoid by the grid set in QField's positioning
settings. It does not use QField's projected height, which passes through the project CRS: a compound
CRS with a vertical part in feet would hand back feet, and converting those again would be wrong. If
the project CRS does change the height, the plugin says so once and carries on with QField's geoid
setting, so set the geoid grid there.

### Rod and antenna height

There is one rod height, taken off once:

- **QField's antenna height on** (QField's positioning settings): QField's receiver has already taken
  it off. The plugin's rod height field shows it, converted to the survey units, read-only and
  labelled as coming from QField. Change it in QField.
- **QField's antenna height off**: the plugin's own rod height, entered in the survey units, comes
  off after the height is converted.

Switching QField's setting mid-session takes effect on the next reading. Every stored GNSS shot
records the rod height used and its source (`qfield` or `plugin`), and the CSV export carries both
in `rod_height` and `rod_height_source`, after a `units` column.

## Data storage

Points, the alignment and the design surface are stored in QGIS **project variables**, so they persist
across sessions and travel with the project through QFieldCloud. Saving is best-effort: if the project
is read-only the plugin keeps working in memory and logs a warning rather than failing.

## Development

The survey mathematics lives in `qfield-cogo-surveyor/cogo/` as plain JavaScript resources that the
QML engine imports. They have no Qt dependency, which means they can be unit tested directly in Node:

```bash
npm test          # 135 unit tests across the COGO, alignment, curve, traverse, grade and height libraries
npm run icons     # regenerate the toolbar SVGs
npm run stubs     # regenerate the stub QML modules used by the load test
```

`tests/qmljs.js` loads those files into Node by translating the two QML-specific directives
(`.pragma library` and `.import`) and evaluating the rest verbatim, so the code under test is the same
code QField runs.

The QML is checked two ways, both in CI:

1. `qmllint` (via `PySide6-Essentials`) for syntax and structure. QField's own QML modules are not
   available outside the app, so unresolved-import warnings and everything downstream of them are
   expected and filtered; anything else fails the build.
2. `tests/load_qml.py` actually **instantiates** `main.qml` against minimal stub QField modules
   (`tests/qml-stubs/`, generated by `tools/write-qml-stubs.js`), then pushes real data through the
   plugin and opens every dialog so the `Repeater` delegates are built. This catches binding loops
   and null dereferences that only appear at runtime — it found several during development.

The stubs exist so every type and global resolves. They do not simulate QField's behaviour, so a
clean load proves the QML is well formed and instantiates cleanly, not that it behaves correctly
against the real application.

```
qfield-cogo-surveyor/
├── qfield-cogo-surveyor/     # the plugin payload — this directory's contents are zipped
│   ├── main.qml              # plugin root: shared services, toolbar, lifecycle
│   ├── metadata.txt
│   ├── cogo/                 # pure-JavaScript survey mathematics
│   │   ├── Cogo.js           # primitives: inverse, forward, angles, intersections, stationing
│   │   ├── Alignment.js      # tangent/arc alignments, station-offset, parallel offsets
│   │   ├── Curves.js         # circular and clothoid solutions and stakeout tables
│   │   ├── Traverse.js       # reduction, closure, compass and transit adjustment
│   │   └── Grade.js          # vertical curves, profiles, templates, cut/fill, volumes
│   ├── ui/                   # QML dialogs and shared components
│   └── resources/images/
├── tests/                    # Node unit tests for the cogo/ libraries
└── tools/make-icons.js
```

### Testing status

The COGO libraries are covered by 135 unit tests, including textbook worked examples for curves,
vertical curves and traverse closure, and round-trip checks that station/offset and its inverse agree
through both tangents and curves.

The QML layer is linted and is verified to load, instantiate and survive having data pushed through
every dialog — but against *stub* QField modules. It has **not yet been run inside a real QField**,
so nothing here is confirmed against actual GNSS input, a real project CRS, or QField's own widgets.

Field verification against a known control point and a known design surface is the sensible next step
before relying on this for production stakeout.

## Licence

GPL-2.0-or-later, matching QField itself. See [LICENSE](LICENSE).
