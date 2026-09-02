import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo
import "../cogo/Traverse.js" as Traverse

/**
 * Traverse entry and reduction. Legs are entered the way a field book records
 * them - azimuth, bearing, deflection or angle right - then reduced to
 * coordinates with a closure check and a Bowditch or transit adjustment.
 */
CogoDialog {
    id: traverseDialog

    required property var tools

    title: qsTr("Traverse")

    // Legs as entered: { mode, angleText, distance, desc }
    property var legs: []
    property bool closeOnStart: true
    property string adjustment: "compass"

    readonly property var startPointValue: startPoint.value

    readonly property var computed: {
        if (!startPointValue || legs.length === 0)
            return null;
        const parsed = [];
        for (const leg of legs) {
            const angle = Cogo.parseAngle(leg.angleText);
            if (angle === null)
                return null;
            parsed.push({
                "mode": leg.mode,
                "angle": angle,
                "distance": Number(leg.distance),
                "desc": leg.desc
            });
        }
        return Traverse.computeTraverse(startPointValue, parsed);
    }

    readonly property var closure: (computed && computed.courses.length > 0 && closeOnStart) ? Traverse.closure(computed) : null

    readonly property var adjusted: {
        if (!computed || !closeOnStart || computed.courses.length === 0)
            return null;
        return adjustment === "transit" ? Traverse.transitRule(computed) : Traverse.compassRule(computed);
    }

    readonly property var finalPoints: adjusted ? adjusted.points : (computed ? computed.points : [])

    function addLeg() {
        const list = legs.slice();
        list.push({
            "mode": list.length === 0 ? "azimuth" : "angleRight",
            "angleText": "",
            "distance": "",
            "desc": ""
        });
        legs = list;
    }

    function updateLeg(index, key, value) {
        if (legs[index] === undefined || legs[index][key] === value)
            return;
        const list = legs.slice();
        list[index] = Object.assign({}, list[index]);
        list[index][key] = value;
        legs = list;
    }

    function removeLeg(index) {
        const list = legs.slice();
        list.splice(index, 1);
        legs = list;
    }

    PointInput {
        id: startPoint
        tools: traverseDialog.tools
        label: qsTr("Starting point")
    }

    SectionHeader {
        text: qsTr("Legs")
    }

    Label {
        width: parent.width
        visible: traverseDialog.legs.length === 0
        text: qsTr("Add a leg for each course. The first leg needs an absolute azimuth or bearing; later legs may also be entered as an angle right or a deflection.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Repeater {
        model: traverseDialog.legs

        Rectangle {
            width: parent.width
            height: legColumn.implicitHeight + 12
            color: Theme.controlBackgroundAlternateColor
            radius: 4

            required property int index
            required property var modelData

            Column {
                id: legColumn
                x: 6
                y: 6
                width: parent.width - 12
                spacing: 4

                RowLayout {
                    width: parent.width
                    spacing: 6

                    Label {
                        text: qsTr("Leg %1").arg(index + 1)
                        font: Theme.strongTipFont
                        color: Theme.mainColor
                    }

                    Item {
                        Layout.fillWidth: true
                    }

                    QfToolButton {
                        iconSource: Theme.getThemeVectorIcon("ic_delete_forever_white_24dp")
                        iconColor: Theme.errorColor
                        bgcolor: "transparent"
                        width: 28
                        height: 28
                        padding: 0
                        onClicked: traverseDialog.removeLeg(index)
                    }
                }

                RowLayout {
                    width: parent.width
                    spacing: 6

                    QfComboBox {
                        Layout.preferredWidth: parent.width * 0.42
                        font: Theme.tinyFont
                        model: [qsTr("Azimuth"), qsTr("Bearing"), qsTr("Angle right"), qsTr("Angle left"), qsTr("Deflection")]
                        property var modes: ["azimuth", "bearing", "angleRight", "angleLeft", "deflection"]
                        currentIndex: Math.max(0, modes.indexOf(modelData.mode))
                        onActivated: traverseDialog.updateLeg(index, "mode", modes[currentIndex])
                    }

                    TextField {
                        Layout.fillWidth: true
                        font: Theme.defaultFont
                        placeholderText: qsTr("Angle")
                        text: modelData.angleText
                        inputMethodHints: Qt.ImhNoPredictiveText
                        selectByMouse: true
                        color: (text === "" || Cogo.parseAngle(text) !== null) ? Theme.mainTextColor : Theme.errorColor
                        onEditingFinished: traverseDialog.updateLeg(index, "angleText", text)
                    }
                }

                RowLayout {
                    width: parent.width
                    spacing: 6

                    TextField {
                        Layout.preferredWidth: parent.width * 0.42
                        font: Theme.defaultFont
                        placeholderText: qsTr("Distance")
                        text: modelData.distance
                        inputMethodHints: Qt.ImhFormattedNumbersOnly
                        selectByMouse: true
                        onEditingFinished: traverseDialog.updateLeg(index, "distance", text)
                    }

                    TextField {
                        Layout.fillWidth: true
                        font: Theme.defaultFont
                        placeholderText: qsTr("Description")
                        text: modelData.desc
                        selectByMouse: true
                        onEditingFinished: traverseDialog.updateLeg(index, "desc", text)
                    }
                }
            }
        }
    }

    QfButton {
        width: parent.width
        font: Theme.defaultFont
        text: qsTr("Add leg")
        onClicked: traverseDialog.addLeg()
    }

    SectionHeader {
        text: qsTr("Closure")
    }

    RowLayout {
        width: parent.width
        spacing: 6

        QfSwitch {
            checked: traverseDialog.closeOnStart
            onCheckedChanged: traverseDialog.closeOnStart = checked
        }

        Label {
            Layout.fillWidth: true
            text: qsTr("Closed loop back to the starting point")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            wrapMode: Text.WordWrap
        }
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: traverseDialog.closeOnStart

        Label {
            text: qsTr("Adjustment")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
        }

        QfComboBox {
            Layout.fillWidth: true
            font: Theme.tinyFont
            model: [qsTr("Compass (Bowditch)"), qsTr("Transit")]
            currentIndex: traverseDialog.adjustment === "transit" ? 1 : 0
            onActivated: traverseDialog.adjustment = currentIndex === 1 ? "transit" : "compass"
        }
    }

    Label {
        width: parent.width
        visible: traverseDialog.computed !== null && traverseDialog.computed.errors.length > 0
        text: traverseDialog.computed ? traverseDialog.computed.errors.join("\n") : ""
        font: Theme.tinyFont
        color: Theme.errorColor
        wrapMode: Text.WordWrap
    }

    Column {
        width: parent.width
        spacing: 4
        visible: traverseDialog.closure !== null

        ResultRow {
            label: qsTr("Linear misclosure")
            emphasis: true
            tone: {
                if (!traverseDialog.closure)
                    return "";
                // A one-in-five-thousand loop is the usual construction standard.
                if (traverseDialog.closure.precision >= 5000)
                    return "good";
                return traverseDialog.closure.precision >= 1000 ? "warning" : "error";
            }
            value: traverseDialog.closure ? traverseDialog.tools.surveyState.formatDistance(traverseDialog.closure.linearError, 4) : "--"
        }

        ResultRow {
            label: qsTr("Relative precision")
            emphasis: true
            value: traverseDialog.closure ? traverseDialog.closure.precisionText : "--"
        }

        ResultRow {
            label: qsTr("Northing error")
            value: traverseDialog.closure ? traverseDialog.closure.errorNorth.toFixed(4) : "--"
        }

        ResultRow {
            label: qsTr("Easting error")
            value: traverseDialog.closure ? traverseDialog.closure.errorEast.toFixed(4) : "--"
        }

        ResultRow {
            label: qsTr("Elevation error")
            visible: traverseDialog.closure && traverseDialog.closure.errorElevation !== null
            value: (traverseDialog.closure && traverseDialog.closure.errorElevation !== null) ? traverseDialog.closure.errorElevation.toFixed(4) : "--"
        }

        ResultRow {
            label: qsTr("Perimeter")
            value: traverseDialog.closure ? traverseDialog.tools.surveyState.formatDistance(traverseDialog.closure.perimeter, 3) : "--"
        }

        ResultRow {
            label: qsTr("Enclosed area")
            visible: traverseDialog.finalPoints.length > 2
            value: {
                if (traverseDialog.finalPoints.length < 3)
                    return "--";
                const a = Traverse.traverseArea(traverseDialog.finalPoints);
                const unit = traverseDialog.tools.surveyState.units === "ft" ? qsTr("%1 ac").arg(a.acres.toFixed(4)) : qsTr("%1 ha").arg(a.hectares.toFixed(4));
                return `${a.squareUnits.toFixed(1)}  (${unit})`;
            }
        }
    }

    SectionHeader {
        text: qsTr("Computed points")
        visible: traverseDialog.finalPoints.length > 1
    }

    Repeater {
        model: traverseDialog.finalPoints

        ResultRow {
            required property var modelData
            required property int index
            visible: traverseDialog.finalPoints.length > 1
            label: qsTr("Point %1 %2").arg(index + 1).arg(modelData.desc ? "- " + modelData.desc : "")
            value: `N ${modelData.point.y.toFixed(3)}\nE ${modelData.point.x.toFixed(3)}`
        }
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: traverseDialog.finalPoints.length > 1

        QfButton {
            Layout.fillWidth: true
            font: Theme.defaultFont
            text: qsTr("Show on map")
            onClicked: {
                const line = traverseDialog.finalPoints.map(p => p.point);
                if (traverseDialog.closeOnStart && line.length > 2)
                    line.push(line[0]);
                traverseDialog.tools.flashLine(line);
            }
        }

        QfButton {
            Layout.fillWidth: true
            font: Theme.defaultFont
            text: qsTr("Store points")
            onClicked: {
                // The first point is the start, which the user already has.
                for (let i = 1; i < traverseDialog.finalPoints.length; i++) {
                    const p = traverseDialog.finalPoints[i];
                    traverseDialog.tools.surveyState.addPoint(p.point, "", p.desc || qsTr("Traverse"));
                }
                traverseDialog.tools.toast(qsTr("%1 traverse points stored.").arg(traverseDialog.finalPoints.length - 1));
            }
        }
    }
}
