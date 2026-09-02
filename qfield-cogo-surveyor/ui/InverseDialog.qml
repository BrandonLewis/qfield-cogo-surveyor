import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo

/**
 * Inverse: what lies between two points. Distance, azimuth, quadrant bearing,
 * the latitude/departure breakdown and, when both points carry elevations, the
 * slope distance and grade.
 */
CogoDialog {
    id: inverseDialog

    required property var tools

    title: qsTr("Inverse")

    readonly property var from: fromPoint.value
    readonly property var to: toPoint.value
    readonly property var solution: (from && to) ? Cogo.inverse(from, to) : null

    function reset() {
        fromPoint.clear();
        toPoint.clear();
    }

    PointInput {
        id: fromPoint
        tools: inverseDialog.tools
        label: qsTr("From point")
    }

    PointInput {
        id: toPoint
        tools: inverseDialog.tools
        label: qsTr("To point")
    }

    SectionHeader {
        text: qsTr("Result")
    }

    Label {
        width: parent.width
        visible: inverseDialog.solution === null
        text: qsTr("Enter or capture both points to compute the inverse.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Column {
        width: parent.width
        spacing: 4
        visible: inverseDialog.solution !== null

        ResultRow {
            label: qsTr("Horizontal distance")
            emphasis: true
            value: inverseDialog.solution ? inverseDialog.tools.surveyState.formatDistance(inverseDialog.solution.distance, 3) : "--"
        }

        ResultRow {
            label: qsTr("Azimuth")
            emphasis: true
            value: inverseDialog.solution ? Cogo.formatDms(inverseDialog.solution.azimuth, 1) : "--"
        }

        ResultRow {
            label: qsTr("Bearing")
            value: inverseDialog.solution ? inverseDialog.solution.bearing.text : "--"
        }

        ResultRow {
            label: qsTr("Back azimuth")
            value: inverseDialog.solution ? Cogo.formatDms(inverseDialog.solution.backAzimuth, 1) : "--"
        }

        ResultRow {
            label: qsTr("Northing difference (latitude)")
            value: inverseDialog.solution ? inverseDialog.tools.surveyState.formatDistance(inverseDialog.solution.dN, 3) : "--"
        }

        ResultRow {
            label: qsTr("Easting difference (departure)")
            value: inverseDialog.solution ? inverseDialog.tools.surveyState.formatDistance(inverseDialog.solution.dE, 3) : "--"
        }

        ResultRow {
            label: qsTr("Elevation difference")
            visible: inverseDialog.solution && inverseDialog.solution.dZ !== null
            value: (inverseDialog.solution && inverseDialog.solution.dZ !== null) ? inverseDialog.tools.surveyState.formatDistance(inverseDialog.solution.dZ, 3) : "--"
        }

        ResultRow {
            label: qsTr("Slope distance")
            visible: inverseDialog.solution && inverseDialog.solution.dZ !== null
            value: (inverseDialog.solution && inverseDialog.solution.dZ !== null) ? inverseDialog.tools.surveyState.formatDistance(inverseDialog.solution.slopeDistance, 3) : "--"
        }

        ResultRow {
            label: qsTr("Grade")
            visible: inverseDialog.solution && inverseDialog.solution.gradePercent !== null
            value: {
                if (!inverseDialog.solution || inverseDialog.solution.gradePercent === null)
                    return "--";
                const ratio = Cogo.gradeRatio(inverseDialog.solution.dZ, inverseDialog.solution.distance);
                const pct = inverseDialog.solution.gradePercent.toFixed(2) + " %";
                return ratio === null ? pct : `${pct}  (${ratio.toFixed(2)}:1)`;
            }
        }

        ResultRow {
            label: qsTr("Zenith angle")
            visible: inverseDialog.solution && inverseDialog.solution.zenithAngle !== null
            value: (inverseDialog.solution && inverseDialog.solution.zenithAngle !== null) ? Cogo.formatDms(inverseDialog.solution.zenithAngle, 1) : "--"
        }
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: inverseDialog.solution !== null

        QfButton {
            Layout.fillWidth: true
            font: Theme.defaultFont
            text: qsTr("Show on map")
            onClicked: inverseDialog.tools.flashLine([inverseDialog.from, inverseDialog.to])
        }

        QfButton {
            Layout.fillWidth: true
            font: Theme.defaultFont
            text: qsTr("Copy")
            onClicked: {
                const r = inverseDialog.solution;
                const text = [qsTr("Distance: %1").arg(r.distance.toFixed(3)), qsTr("Azimuth: %1").arg(Cogo.formatDms(r.azimuth, 1)), qsTr("Bearing: %1").arg(r.bearing.text), qsTr("dN: %1").arg(r.dN.toFixed(3)), qsTr("dE: %1").arg(r.dE.toFixed(3))].join("\n");
                platformUtilities.copyTextToClipboard(text);
                inverseDialog.tools.toast(qsTr("Inverse copied to the clipboard."));
            }
        }
    }
}
