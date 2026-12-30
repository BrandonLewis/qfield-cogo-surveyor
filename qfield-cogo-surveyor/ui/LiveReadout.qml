import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo
import "../cogo/Alignment.js" as Alignment
import "../cogo/Grade.js" as Grade

/**
 * The real-time survey panel: where the rod is right now, relative to the
 * alignment and the design surface.
 *
 * The accuracy line is deliberately prominent. A cut/fill figure is only as good
 * as the fix that produced it, so the panel says plainly when the GNSS solution
 * is not good enough to grade from rather than showing a confident number.
 */
Rectangle {
    id: readout

    required property var tools
    required property var positioning

    readonly property var surveyState: tools.surveyState

    // Live position in project coordinates, elevation corrected for rod height.
    readonly property var position: tools.currentPosition()

    readonly property var stationOffset: (surveyState.hasAlignment && position.valid) ? Alignment.stationOffset(surveyState.alignment, position.point) : null

    readonly property var designElevation: position.valid ? surveyState.designElevationAt(position.point) : null

    readonly property var cutFill: {
        if (!position.valid || designElevation === null || position.point.z === null)
            return null;
        return Grade.cutFill(designElevation, position.point.z, surveyState.gradeTolerance);
    }

    readonly property bool accuracyPoor: position.valid && position.accuracy !== null && position.accuracy > surveyState.accuracyWarning

    width: Math.min(parent ? parent.width - 20 : 320, 340)
    height: layout.implicitHeight + 20
    radius: 6
    color: Theme.mainBackgroundColorSemiOpaque
    border.width: 1
    border.color: Theme.controlBorderColor

    ColumnLayout {
        id: layout
        x: 10
        y: 10
        width: parent.width - 20
        spacing: 3

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            Label {
                text: readout.surveyState.alignmentName !== "" ? readout.surveyState.alignmentName : qsTr("COGO live")
                font: Theme.strongTipFont
                color: Theme.mainColor
                elide: Text.ElideRight
                Layout.fillWidth: true
            }

            QfToolButton {
                iconSource: Theme.getThemeVectorIcon("ic_close_white_24dp")
                iconColor: Theme.secondaryTextColor
                bgcolor: "transparent"
                width: 24
                height: 24
                padding: 0
                onClicked: readout.visible = false
            }
        }

        // --- No fix ---------------------------------------------------------

        Label {
            Layout.fillWidth: true
            visible: !readout.position.valid
            text: readout.positioning && readout.positioning.active ? qsTr("Waiting for a valid position…") : qsTr("Positioning is off. Turn it on to use the live readout.")
            font: Theme.tinyFont
            color: Theme.warningColor
            wrapMode: Text.WordWrap
        }

        // --- Accuracy -------------------------------------------------------

        RowLayout {
            Layout.fillWidth: true
            visible: readout.position.valid
            spacing: 6

            Rectangle {
                Layout.preferredWidth: 8
                Layout.preferredHeight: 8
                radius: 4
                color: readout.accuracyPoor ? Theme.errorColor : Theme.goodColor
            }

            Label {
                Layout.fillWidth: true
                font: Theme.tinyFont
                color: readout.accuracyPoor ? Theme.errorColor : Theme.secondaryTextColor
                wrapMode: Text.WordWrap
                text: {
                    if (!readout.position.valid)
                        return "";
                    const accuracy = readout.position.accuracy === null ? qsTr("unknown") : `±${readout.position.accuracy.toFixed(3)} ${readout.surveyState.distanceUnit}`;
                    return `${readout.position.fixDescription} · ${accuracy}`;
                }
            }
        }

        Label {
            Layout.fillWidth: true
            visible: readout.accuracyPoor && readout.cutFill !== null
            text: qsTr("Accuracy is worse than the %1 %2 threshold - do not grade from this reading.").arg(readout.surveyState.accuracyWarning.toFixed(3)).arg(readout.surveyState.distanceUnit)
            font: Theme.tinyFont
            color: Theme.errorColor
            wrapMode: Text.WordWrap
        }

        // --- Station and offset ---------------------------------------------

        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 1
            color: Theme.controlBorderColor
            visible: readout.position.valid
        }

        ResultRow {
            visible: readout.stationOffset !== null
            label: qsTr("Station")
            emphasis: true
            value: readout.stationOffset ? readout.surveyState.formatStation(readout.stationOffset.station) : "--"
        }

        ResultRow {
            visible: readout.stationOffset !== null
            label: qsTr("Offset")
            emphasis: true
            tone: readout.stationOffset && !readout.stationOffset.onAlignment ? "warning" : ""
            value: readout.stationOffset ? `${Math.abs(readout.stationOffset.offset).toFixed(2)} ${readout.stationOffset.side}` : "--"
        }

        Label {
            Layout.fillWidth: true
            visible: readout.position.valid && !readout.surveyState.hasAlignment
            text: qsTr("No alignment defined - station and offset are unavailable.")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            wrapMode: Text.WordWrap
        }

        // --- Cut and fill ----------------------------------------------------

        ResultRow {
            visible: readout.cutFill !== null
            label: qsTr("Design")
            value: readout.designElevation === null ? "--" : readout.designElevation.toFixed(2)
        }

        ResultRow {
            visible: readout.cutFill !== null
            label: qsTr("Ground")
            value: (readout.position.valid && readout.position.point.z !== null) ? readout.position.point.z.toFixed(2) : "--"
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: cutFillLabel.implicitHeight + 10
            visible: readout.cutFill !== null
            radius: 4
            color: {
                if (!readout.cutFill)
                    return "transparent";
                if (readout.accuracyPoor)
                    return Theme.errorColor;
                if (readout.cutFill.kind === "grade")
                    return Theme.goodColor;
                return Theme.warningColor;
            }

            Label {
                id: cutFillLabel
                anchors.centerIn: parent
                width: parent.width - 10
                horizontalAlignment: Text.AlignHCenter
                font: Theme.strongResultFont
                color: "white"
                text: readout.cutFill ? readout.cutFill.text : ""
            }
        }

        Label {
            Layout.fillWidth: true
            visible: readout.position.valid && readout.cutFill === null
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            wrapMode: Text.WordWrap
            text: {
                // `visible` does not stop a binding from evaluating, so this has
                // to cope with there being no position at all.
                if (!readout.position.valid)
                    return "";
                if (!readout.surveyState.hasDesign)
                    return qsTr("No design surface set - open Cut and fill to define one.");
                if (readout.position.point.z === null)
                    return qsTr("No elevation from the GNSS receiver.");
                return qsTr("The design surface does not cover this location.");
            }
        }

        Label {
            Layout.fillWidth: true
            visible: readout.position.valid && readout.position.rodHeight !== 0
            text: (readout.position.rodHeightSource === "qfield" ? qsTr("Rod height %1 %2 applied (QField's antenna height).") : qsTr("Rod height %1 %2 applied.")).arg(readout.position.valid ? readout.position.rodHeight.toFixed(3) : "").arg(readout.surveyState.distanceUnit)
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            wrapMode: Text.WordWrap
        }
    }
}
