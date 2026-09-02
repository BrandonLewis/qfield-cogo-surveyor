import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo
import "../cogo/Curves.js" as Curves

/**
 * Circular and spiral curve layout. Solve the curve from any two known values,
 * place it on the ground from the PI and the tangent azimuths, then produce the
 * deflection-and-chord stakeout table a crew lays it out from.
 */
CogoDialog {
    id: curveDialog

    required property var tools

    title: qsTr("Curve layout")

    property bool spiralMode: false

    // --- Circular solution -------------------------------------------------

    readonly property var circular: {
        if (spiralMode)
            return null;
        const known = {};
        if (radiusField.text.trim() !== "")
            known.radius = Number(radiusField.text);
        if (degreeField.text.trim() !== "")
            known.degreeArc = Number(degreeField.text);
        if (deltaField.text.trim() !== "") {
            const d = Cogo.parseAngle(deltaField.text);
            if (d !== null)
                known.delta = turnRight.checked ? Math.abs(d) : -Math.abs(d);
        }
        if (lengthField.text.trim() !== "")
            known.length = Number(lengthField.text);
        if (tangentField.text.trim() !== "")
            known.tangent = Number(tangentField.text);
        return Curves.solveCircular(known);
    }

    readonly property bool circularSolved: circular !== null && !circular.error

    // --- Spiral solution ---------------------------------------------------

    readonly property var spiral: {
        if (!spiralMode)
            return null;
        const delta = Cogo.parseAngle(deltaField.text);
        if (delta === null || radiusField.text.trim() === "" || spiralLengthField.text.trim() === "")
            return { "error": qsTr("Enter the radius, the spiral length and delta.") };
        const signed = turnRight.checked ? Math.abs(delta) : -Math.abs(delta);
        return Curves.solveSpiral(Number(spiralLengthField.text), Number(radiusField.text), signed);
    }

    readonly property bool spiralSolved: spiral !== null && !spiral.error

    // --- Ground placement --------------------------------------------------

    readonly property var backAzimuth: Cogo.parseAngle(backAzimuthField.text)
    readonly property var piStation: Cogo.parseStation(piStationField.text)

    readonly property var geometry: {
        if (!piPoint.value || backAzimuth === null)
            return null;
        if (spiralMode)
            return spiralSolved ? Curves.spiralGeometry(spiral, piPoint.value, backAzimuth, piStation) : null;
        return circularSolved ? Curves.circularGeometry(circular, piPoint.value, backAzimuth, null, piStation) : null;
    }

    readonly property var stakeout: {
        if (!geometry)
            return [];
        const interval = Number(stakeoutIntervalField.text) || tools.surveyState.stakeoutInterval;
        if (spiralMode)
            return Curves.spiralStakeout(spiral, geometry, interval);
        return Curves.circularStakeout(geometry, interval);
    }

    RowLayout {
        width: parent.width
        spacing: 6

        QfSwitch {
            id: spiralSwitch
            checked: curveDialog.spiralMode
            onCheckedChanged: curveDialog.spiralMode = checked
        }

        Label {
            Layout.fillWidth: true
            text: qsTr("Spiral-curve-spiral")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            wrapMode: Text.WordWrap
        }
    }

    SectionHeader {
        text: qsTr("Curve parameters")
    }

    Label {
        width: parent.width
        visible: !curveDialog.spiralMode
        text: qsTr("Enter any two independent values. The rest are solved.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    FieldRow {
        id: radiusField
        label: qsTr("Radius (R)")
        suffix: curveDialog.tools.surveyState.distanceUnit
    }

    FieldRow {
        id: degreeField
        label: qsTr("Degree of curve (arc definition)")
        visible: !curveDialog.spiralMode
        suffix: "°"
    }

    FieldRow {
        id: deltaField
        label: qsTr("Delta (intersection angle)")
        numeric: false
        placeholderText: "30-00-00"
        hint: qsTr("Degrees, or degrees-minutes-seconds.")
        error: (text.trim() !== "" && Cogo.parseAngle(text) === null) ? qsTr("Not a readable angle.") : ""
    }

    FieldRow {
        id: lengthField
        label: qsTr("Arc length (L)")
        visible: !curveDialog.spiralMode
        suffix: curveDialog.tools.surveyState.distanceUnit
    }

    FieldRow {
        id: tangentField
        label: qsTr("Tangent distance (T)")
        visible: !curveDialog.spiralMode
        suffix: curveDialog.tools.surveyState.distanceUnit
    }

    FieldRow {
        id: spiralLengthField
        label: qsTr("Spiral length (Ls)")
        visible: curveDialog.spiralMode
        suffix: curveDialog.tools.surveyState.distanceUnit
    }

    RowLayout {
        id: turnRight

        // True when the curve deflects to the right. Read by the solvers above
        // to give delta its sign.
        readonly property bool checked: turnDirection.currentIndex === 0

        width: parent.width
        spacing: 6

        Label {
            text: qsTr("Curve turns")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
        }

        QfComboBox {
            id: turnDirection
            Layout.fillWidth: true
            font: Theme.tinyFont
            model: [qsTr("Right"), qsTr("Left")]
            currentIndex: 0
        }
    }

    Label {
        width: parent.width
        visible: !curveDialog.spiralMode && curveDialog.circular !== null && curveDialog.circular.error !== undefined
        text: curveDialog.circular ? (curveDialog.circular.error || "") : ""
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Label {
        width: parent.width
        visible: curveDialog.spiralMode && curveDialog.spiral !== null && curveDialog.spiral.error !== undefined
        text: curveDialog.spiral ? (curveDialog.spiral.error || "") : ""
        font: Theme.tinyFont
        color: Theme.warningColor
        wrapMode: Text.WordWrap
    }

    SectionHeader {
        text: qsTr("Solved elements")
        visible: curveDialog.circularSolved || curveDialog.spiralSolved
    }

    Column {
        width: parent.width
        spacing: 4
        visible: curveDialog.circularSolved

        ResultRow {
            label: qsTr("Radius (R)")
            emphasis: true
            value: curveDialog.circularSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.circular.radius, 3) : "--"
        }
        ResultRow {
            label: qsTr("Delta")
            emphasis: true
            value: curveDialog.circularSolved ? Cogo.formatDms(curveDialog.circular.deltaAbs, 1) + (curveDialog.circular.direction > 0 ? " RT" : " LT") : "--"
        }
        ResultRow {
            label: qsTr("Arc length (L)")
            value: curveDialog.circularSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.circular.length, 3) : "--"
        }
        ResultRow {
            label: qsTr("Tangent (T)")
            value: curveDialog.circularSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.circular.tangent, 3) : "--"
        }
        ResultRow {
            label: qsTr("Long chord (LC)")
            value: curveDialog.circularSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.circular.chord, 3) : "--"
        }
        ResultRow {
            label: qsTr("Middle ordinate (M)")
            value: curveDialog.circularSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.circular.middleOrdinate, 3) : "--"
        }
        ResultRow {
            label: qsTr("External (E)")
            value: curveDialog.circularSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.circular.external, 3) : "--"
        }
        ResultRow {
            label: qsTr("Degree of curve (arc / chord)")
            value: {
                if (!curveDialog.circularSolved)
                    return "--";
                const arc = curveDialog.circular.degreeArc;
                const chord = curveDialog.circular.degreeChord;
                return `${Cogo.formatDms(arc, 1)} / ${chord === null ? "--" : Cogo.formatDms(chord, 1)}`;
            }
        }
    }

    Column {
        width: parent.width
        spacing: 4
        visible: curveDialog.spiralSolved

        ResultRow {
            label: qsTr("Spiral angle (θs)")
            emphasis: true
            value: curveDialog.spiralSolved ? Cogo.formatDms(curveDialog.spiral.thetaS, 1) : "--"
        }
        ResultRow {
            label: qsTr("Circular delta (Δc)")
            value: curveDialog.spiralSolved ? Cogo.formatDms(curveDialog.spiral.deltaC, 1) : "--"
        }
        ResultRow {
            label: qsTr("Circular arc length")
            value: curveDialog.spiralSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.spiral.circularLength, 3) : "--"
        }
        ResultRow {
            label: qsTr("Total length (TS to ST)")
            value: curveDialog.spiralSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.spiral.totalLength, 3) : "--"
        }
        ResultRow {
            label: qsTr("Total tangent (Ts)")
            emphasis: true
            value: curveDialog.spiralSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.spiral.Ts, 3) : "--"
        }
        ResultRow {
            label: qsTr("External (Es)")
            value: curveDialog.spiralSolved ? curveDialog.tools.surveyState.formatDistance(curveDialog.spiral.Es, 3) : "--"
        }
        ResultRow {
            label: qsTr("Shift (p) / offset (k)")
            value: curveDialog.spiralSolved ? `${curveDialog.spiral.p.toFixed(3)} / ${curveDialog.spiral.k.toFixed(3)}` : "--"
        }
        ResultRow {
            label: qsTr("Long / short tangent")
            value: curveDialog.spiralSolved ? `${curveDialog.spiral.longTangent.toFixed(3)} / ${curveDialog.spiral.shortTangent.toFixed(3)}` : "--"
        }
    }

    SectionHeader {
        text: qsTr("Place on the ground")
    }

    PointInput {
        id: piPoint
        tools: curveDialog.tools
        label: qsTr("PI (point of intersection)")
        showElevation: false
    }

    FieldRow {
        id: backAzimuthField
        label: qsTr("Back tangent azimuth (into the PI)")
        numeric: false
        placeholderText: "90-00-00"
        error: (text.trim() !== "" && Cogo.parseAngle(text) === null) ? qsTr("Not a readable azimuth.") : ""
    }

    FieldRow {
        id: piStationField
        label: qsTr("PI station")
        numeric: false
        placeholderText: "10+00.00"
        hint: qsTr("Optional. Stations are computed from here.")
    }

    FieldRow {
        id: stakeoutIntervalField
        label: qsTr("Stakeout interval")
        suffix: curveDialog.tools.surveyState.distanceUnit
        placeholderText: String(curveDialog.tools.surveyState.stakeoutInterval)
    }

    SectionHeader {
        text: qsTr("Key points")
        visible: curveDialog.geometry !== null
    }

    Column {
        width: parent.width
        spacing: 4
        visible: curveDialog.geometry !== null && !curveDialog.spiralMode

        ResultRow {
            label: qsTr("PC")
            emphasis: true
            value: curveDialog.geometry ? formatKeyPoint(curveDialog.geometry.pc, curveDialog.geometry.pcStation) : "--"
        }
        ResultRow {
            label: qsTr("PT")
            emphasis: true
            value: curveDialog.geometry ? formatKeyPoint(curveDialog.geometry.pt, curveDialog.geometry.ptStation) : "--"
        }
        ResultRow {
            label: qsTr("Radius point")
            value: curveDialog.geometry ? formatKeyPoint(curveDialog.geometry.center, null) : "--"
        }
    }

    Column {
        width: parent.width
        spacing: 4
        visible: curveDialog.geometry !== null && curveDialog.spiralMode

        ResultRow {
            label: qsTr("TS")
            emphasis: true
            value: curveDialog.geometry ? formatKeyPoint(curveDialog.geometry.ts, curveDialog.geometry.tsStation) : "--"
        }
        ResultRow {
            label: qsTr("SC")
            value: curveDialog.geometry ? formatKeyPoint(curveDialog.geometry.sc, curveDialog.geometry.scStation) : "--"
        }
        ResultRow {
            label: qsTr("CS")
            value: curveDialog.geometry ? formatKeyPoint(curveDialog.geometry.cs, curveDialog.geometry.csStation) : "--"
        }
        ResultRow {
            label: qsTr("ST")
            emphasis: true
            value: curveDialog.geometry ? formatKeyPoint(curveDialog.geometry.st, curveDialog.geometry.stStation) : "--"
        }
    }

    function formatKeyPoint(point, station) {
        if (!point)
            return "--";
        const coords = `N ${point.y.toFixed(3)}\nE ${point.x.toFixed(3)}`;
        return station === null || station === undefined ? coords : `${curveDialog.tools.surveyState.formatStation(station)}\n${coords}`;
    }

    SectionHeader {
        text: qsTr("Stakeout table")
        visible: curveDialog.stakeout.length > 0
    }

    Repeater {
        model: curveDialog.stakeout

        ResultRow {
            required property var modelData
            label: {
                const kind = modelData.kind === "even" ? "" : ` (${modelData.kind})`;
                const station = modelData.station === null ? `+${modelData.arcFromPC !== undefined ? modelData.arcFromPC.toFixed(2) : modelData.distanceFromOrigin.toFixed(2)}` : curveDialog.tools.surveyState.formatStation(modelData.station);
                return station + kind;
            }
            value: {
                const chord = modelData.chordFromPC !== undefined ? modelData.chordFromPC : modelData.chordFromOrigin;
                return qsTr("defl %1\nchord %2").arg(Cogo.formatDms(modelData.deflection, 1)).arg(chord.toFixed(3));
            }
        }
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: curveDialog.stakeout.length > 0

        QfButton {
            Layout.fillWidth: true
            font: Theme.defaultFont
            text: qsTr("Show on map")
            onClicked: curveDialog.tools.flashLine(curveDialog.stakeout.map(row => row.point))
        }

        QfButton {
            Layout.fillWidth: true
            font: Theme.defaultFont
            text: qsTr("Store points")
            onClicked: {
                for (const row of curveDialog.stakeout) {
                    const label = row.station === null ? row.kind : curveDialog.tools.surveyState.formatStation(row.station);
                    curveDialog.tools.surveyState.addPoint(row.point, "", `${row.kind} ${label}`);
                }
                curveDialog.tools.toast(qsTr("%1 curve points stored.").arg(curveDialog.stakeout.length));
            }
        }
    }
}
