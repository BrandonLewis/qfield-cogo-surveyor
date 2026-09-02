import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo

/**
 * Northing/Easting/Elevation entry with the three ways a surveyor actually
 * supplies a point in the field: stand on it (GNSS), tap it on the map, or pick
 * a stored COGO point.
 *
 * `value` is the resolved point, or null when the entry is incomplete. Read it
 * rather than the text fields.
 */
ColumnLayout {
    id: pointInput

    required property var tools
    property string label: qsTr("Point")
    property bool showElevation: true

    readonly property var value: parsePoint()
    readonly property bool valid: value !== null

    signal changed

    width: parent ? parent.width : 0
    spacing: 4

    function parsePoint() {
        const n = Number(northingField.text);
        const e = Number(eastingField.text);
        if (northingField.text.trim() === "" || eastingField.text.trim() === "")
            return null;
        if (!isFinite(n) || !isFinite(e))
            return null;
        let z = null;
        if (showElevation && elevationField.text.trim() !== "") {
            const parsed = Number(elevationField.text);
            if (isFinite(parsed))
                z = parsed;
        }
        return Cogo.pt(e, n, z);
    }

    function setPoint(point) {
        if (!point)
            return;
        northingField.text = point.y.toFixed(3);
        eastingField.text = point.x.toFixed(3);
        if (showElevation)
            elevationField.text = (point.z === null || point.z === undefined) ? "" : point.z.toFixed(3);
        pointInput.changed();
    }

    function clear() {
        northingField.text = "";
        eastingField.text = "";
        elevationField.text = "";
        pointInput.changed();
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: 6

        Label {
            text: pointInput.label
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            Layout.fillWidth: true
            elide: Text.ElideRight
        }

        QfToolButton {
            objectName: "gpsButton"
            iconSource: Theme.getThemeVectorIcon("ic_location_valid_white_24dp")
            iconColor: Theme.mainColor
            bgcolor: "transparent"
            width: 32
            height: 32
            padding: 0
            ToolTip.text: qsTr("Use the current GNSS position")
            ToolTip.visible: hovered
            onClicked: {
                const position = pointInput.tools.currentPosition();
                if (!position.valid) {
                    pointInput.tools.toast(qsTr("No valid GNSS position is available."));
                    return;
                }
                pointInput.setPoint(position.point);
                pointInput.tools.reportAccuracy(position);
            }
        }

        QfToolButton {
            objectName: "mapPickButton"
            iconSource: Theme.getThemeVectorIcon("ic_map_white_24dp")
            iconColor: Theme.mainColor
            bgcolor: "transparent"
            width: 32
            height: 32
            padding: 0
            ToolTip.text: qsTr("Tap the point on the map")
            ToolTip.visible: hovered
            onClicked: pointInput.tools.pickFromMap(point => pointInput.setPoint(point))
        }

        QfToolButton {
            objectName: "storedPointButton"
            iconSource: Qt.resolvedUrl("../resources/images/points.svg")
            iconColor: Theme.mainColor
            bgcolor: "transparent"
            width: 32
            height: 32
            padding: 0
            enabled: pointInput.tools.surveyState.points.length > 0
            ToolTip.text: qsTr("Pick a stored point")
            ToolTip.visible: hovered
            onClicked: storedPointsMenu.open()

            QfMenu {
                id: storedPointsMenu

                Repeater {
                    model: pointInput.tools.surveyState.points

                    MenuItem {
                        text: `${modelData.name}${modelData.desc ? " - " + modelData.desc : ""}`
                        font: Theme.defaultFont
                        onTriggered: pointInput.setPoint(Cogo.pt(modelData.x, modelData.y, modelData.z))
                    }
                }
            }
        }
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: 6

        TextField {
            id: northingField
            objectName: "northingField"
            Layout.fillWidth: true
            font: Theme.defaultFont
            placeholderText: qsTr("Northing")
            inputMethodHints: Qt.ImhFormattedNumbersOnly
            selectByMouse: true
            onTextChanged: pointInput.changed()
        }

        TextField {
            id: eastingField
            objectName: "eastingField"
            Layout.fillWidth: true
            font: Theme.defaultFont
            placeholderText: qsTr("Easting")
            inputMethodHints: Qt.ImhFormattedNumbersOnly
            selectByMouse: true
            onTextChanged: pointInput.changed()
        }

        TextField {
            id: elevationField
            objectName: "elevationField"
            Layout.fillWidth: true
            visible: pointInput.showElevation
            font: Theme.defaultFont
            placeholderText: qsTr("Elev")
            inputMethodHints: Qt.ImhFormattedNumbersOnly
            selectByMouse: true
            onTextChanged: pointInput.changed()
        }
    }
}
