import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo
import "../cogo/Alignment.js" as Alignment

/**
 * Define the working alignment from its PIs and work station/offset against it.
 *
 * The alignment is stored in the project, so once it is defined here every other
 * part of the plugin - the live readout, the cut/fill surface - works from it.
 */
CogoDialog {
    id: alignmentDialog

    required property var tools

    title: qsTr("Alignment")

    readonly property var surveyState: tools.surveyState
    readonly property var alignment: surveyState.alignment

    // Station/offset of a queried point.
    readonly property var queryResult: (alignment && queryPoint.value) ? Alignment.stationOffset(alignment, queryPoint.value) : null

    // Coordinates for a typed station and offset.
    readonly property var stakeResult: {
        if (!alignment)
            return null;
        const station = Cogo.parseStation(stakeStationField.text);
        if (station === null)
            return null;
        const offset = stakeOffsetField.text.trim() === "" ? 0 : Number(stakeOffsetField.text);
        if (!isFinite(offset))
            return null;
        return Alignment.pointAtStationOffset(alignment, station, offset);
    }

    function addPI(point) {
        if (!point)
            return;
        const list = surveyState.alignmentPIs.slice();
        list.push({
            "x": point.x,
            "y": point.y,
            "radius": 0
        });
        surveyState.alignmentPIs = list;
        surveyState.rebuildAlignment();
        surveyState.save();
    }

    function updatePI(index, key, value) {
        const list = surveyState.alignmentPIs.slice();
        list[index] = Object.assign({}, list[index]);
        list[index][key] = value;
        surveyState.alignmentPIs = list;
        surveyState.rebuildAlignment();
        surveyState.save();
    }

    function removePI(index) {
        const list = surveyState.alignmentPIs.slice();
        list.splice(index, 1);
        surveyState.alignmentPIs = list;
        surveyState.rebuildAlignment();
        surveyState.save();
    }

    FieldRow {
        label: qsTr("Alignment name")
        numeric: false
        text: alignmentDialog.surveyState.alignmentName
        placeholderText: qsTr("Main line")
        onEditingFinished: {
            alignmentDialog.surveyState.alignmentName = text;
            alignmentDialog.surveyState.save();
        }
    }

    FieldRow {
        id: startStationField
        label: qsTr("Start station")
        numeric: false
        text: alignmentDialog.surveyState.formatStation(alignmentDialog.surveyState.alignmentStartStation)
        onEditingFinished: {
            const parsed = Cogo.parseStation(text);
            if (parsed !== null) {
                alignmentDialog.surveyState.alignmentStartStation = parsed;
                alignmentDialog.surveyState.rebuildAlignment();
                alignmentDialog.surveyState.save();
            }
        }
    }

    SectionHeader {
        text: qsTr("Points of intersection")
    }

    Label {
        width: parent.width
        visible: alignmentDialog.surveyState.alignmentPIs.length === 0
        text: qsTr("Add the alignment's PIs in order. Give an interior PI a radius to put a circular curve there; leave it at zero for a sharp corner.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Repeater {
        model: alignmentDialog.surveyState.alignmentPIs

        Rectangle {
            required property int index
            required property var modelData

            width: parent.width
            height: piColumn.implicitHeight + 12
            color: Theme.controlBackgroundAlternateColor
            radius: 4

            Column {
                id: piColumn
                x: 6
                y: 6
                width: parent.width - 12
                spacing: 4

                RowLayout {
                    width: parent.width
                    spacing: 6

                    Label {
                        text: qsTr("PI %1").arg(index + 1)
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
                        onClicked: alignmentDialog.removePI(index)
                    }
                }

                RowLayout {
                    width: parent.width
                    spacing: 6

                    TextField {
                        Layout.fillWidth: true
                        font: Theme.defaultFont
                        placeholderText: qsTr("Northing")
                        text: modelData.y.toFixed(3)
                        inputMethodHints: Qt.ImhFormattedNumbersOnly
                        selectByMouse: true
                        onEditingFinished: {
                            const v = Number(text);
                            if (isFinite(v))
                                alignmentDialog.updatePI(index, "y", v);
                        }
                    }

                    TextField {
                        Layout.fillWidth: true
                        font: Theme.defaultFont
                        placeholderText: qsTr("Easting")
                        text: modelData.x.toFixed(3)
                        inputMethodHints: Qt.ImhFormattedNumbersOnly
                        selectByMouse: true
                        onEditingFinished: {
                            const v = Number(text);
                            if (isFinite(v))
                                alignmentDialog.updatePI(index, "x", v);
                        }
                    }

                    TextField {
                        Layout.preferredWidth: parent.width * 0.28
                        font: Theme.defaultFont
                        placeholderText: qsTr("Radius")
                        text: modelData.radius ? String(modelData.radius) : ""
                        // Only interior PIs can carry a curve.
                        enabled: index > 0 && index < alignmentDialog.surveyState.alignmentPIs.length - 1
                        inputMethodHints: Qt.ImhFormattedNumbersOnly
                        selectByMouse: true
                        onEditingFinished: {
                            const v = text.trim() === "" ? 0 : Number(text);
                            if (isFinite(v))
                                alignmentDialog.updatePI(index, "radius", v);
                        }
                    }
                }
            }
        }
    }

    RowLayout {
        width: parent.width
        spacing: 6

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Add from GNSS")
            onClicked: {
                const position = alignmentDialog.tools.currentPosition();
                if (!position.valid) {
                    alignmentDialog.tools.toast(qsTr("No valid GNSS position is available."));
                    return;
                }
                alignmentDialog.addPI(position.point);
            }
        }

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Add from map")
            onClicked: alignmentDialog.tools.pickFromMap(point => alignmentDialog.addPI(point))
        }
    }

    Label {
        width: parent.width
        visible: alignmentDialog.surveyState.alignmentWarnings.length > 0
        text: alignmentDialog.surveyState.alignmentWarnings.join("\n")
        font: Theme.tinyFont
        color: Theme.warningColor
        wrapMode: Text.WordWrap
    }

    SectionHeader {
        text: qsTr("Alignment")
        visible: alignmentDialog.alignment !== null
    }

    Column {
        width: parent.width
        spacing: 4
        visible: alignmentDialog.alignment !== null

        ResultRow {
            label: qsTr("Total length")
            emphasis: true
            value: alignmentDialog.alignment ? alignmentDialog.surveyState.formatDistance(Alignment.totalLength(alignmentDialog.alignment), 3) : "--"
        }

        ResultRow {
            label: qsTr("Station range")
            emphasis: true
            value: alignmentDialog.alignment ? `${alignmentDialog.surveyState.formatStation(alignmentDialog.alignment.startStation)} to ${alignmentDialog.surveyState.formatStation(Alignment.endStation(alignmentDialog.alignment))}` : "--"
        }
    }

    Repeater {
        model: alignmentDialog.alignment ? alignmentDialog.alignment.elements : []

        ResultRow {
            required property var modelData
            required property int index
            label: qsTr("%1. %2").arg(index + 1).arg(modelData.type === "line" ? qsTr("Tangent") : qsTr("Curve"))
            value: {
                const start = alignmentDialog.surveyState.formatStation(modelData.startStation);
                if (modelData.type === "line")
                    return qsTr("%1\nlen %2  az %3").arg(start).arg(modelData.length.toFixed(3)).arg(Cogo.formatDms(modelData.azimuth, 0));
                return qsTr("%1\nR %2  Δ %3 %4").arg(start).arg(modelData.radius.toFixed(2)).arg(Cogo.formatDms(Math.abs(modelData.delta), 0)).arg(modelData.direction > 0 ? "RT" : "LT");
            }
        }
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: alignmentDialog.alignment !== null

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Show on map")
            onClicked: alignmentDialog.tools.flashLine(Alignment.centerlinePoints(alignmentDialog.alignment, alignmentDialog.surveyState.units === "ft" ? 5 : 2))
        }

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Clear")
            onClicked: {
                alignmentDialog.surveyState.alignmentPIs = [];
                alignmentDialog.surveyState.rebuildAlignment();
                alignmentDialog.surveyState.save();
            }
        }
    }

    SectionHeader {
        text: qsTr("Station and offset of a point")
        visible: alignmentDialog.alignment !== null
    }

    PointInput {
        id: queryPoint
        visible: alignmentDialog.alignment !== null
        tools: alignmentDialog.tools
        label: qsTr("Query point")
        showElevation: false
    }

    Column {
        width: parent.width
        spacing: 4
        visible: alignmentDialog.queryResult !== null

        ResultRow {
            label: qsTr("Station")
            emphasis: true
            value: alignmentDialog.queryResult ? alignmentDialog.surveyState.formatStation(alignmentDialog.queryResult.station) : "--"
        }

        ResultRow {
            label: qsTr("Offset")
            emphasis: true
            tone: alignmentDialog.queryResult && !alignmentDialog.queryResult.onAlignment ? "warning" : ""
            value: alignmentDialog.queryResult ? `${Math.abs(alignmentDialog.queryResult.offset).toFixed(3)} ${alignmentDialog.queryResult.side}` : "--"
        }

        ResultRow {
            label: qsTr("Tangent azimuth")
            value: alignmentDialog.queryResult ? Cogo.formatDms(alignmentDialog.queryResult.tangentAzimuth, 1) : "--"
        }

        Label {
            width: parent.width
            visible: alignmentDialog.queryResult && !alignmentDialog.queryResult.onAlignment
            text: alignmentDialog.queryResult && alignmentDialog.queryResult.beyondStart ? qsTr("Before the start of the alignment - solved on the extended back tangent.") : qsTr("Past the end of the alignment - solved on the extended forward tangent.")
            font: Theme.tinyFont
            color: Theme.warningColor
            wrapMode: Text.WordWrap
        }
    }

    SectionHeader {
        text: qsTr("Coordinates from a station and offset")
        visible: alignmentDialog.alignment !== null
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: alignmentDialog.alignment !== null

        TextField {
            id: stakeStationField
            Layout.fillWidth: true
            font: Theme.defaultFont
            placeholderText: qsTr("Station")
            selectByMouse: true
        }

        TextField {
            id: stakeOffsetField
            Layout.fillWidth: true
            font: Theme.defaultFont
            placeholderText: qsTr("Offset (+ right)")
            inputMethodHints: Qt.ImhFormattedNumbersOnly
            selectByMouse: true
        }
    }

    Column {
        width: parent.width
        spacing: 4
        visible: alignmentDialog.stakeResult !== null

        ResultRow {
            label: qsTr("Northing")
            emphasis: true
            value: alignmentDialog.stakeResult ? alignmentDialog.stakeResult.point.y.toFixed(3) : "--"
        }

        ResultRow {
            label: qsTr("Easting")
            emphasis: true
            value: alignmentDialog.stakeResult ? alignmentDialog.stakeResult.point.x.toFixed(3) : "--"
        }

        ResultRow {
            label: qsTr("Design elevation")
            visible: alignmentDialog.surveyState.hasDesign
            value: {
                if (!alignmentDialog.stakeResult)
                    return "--";
                const elevation = alignmentDialog.surveyState.designElevationAt(alignmentDialog.stakeResult.point);
                return elevation === null ? "--" : elevation.toFixed(3);
            }
        }

        RowLayout {
            width: parent.width
            spacing: 6

            QfButton {
                Layout.fillWidth: true
                font: Theme.tinyFont
                text: qsTr("Navigate")
                onClicked: alignmentDialog.tools.navigateTo(alignmentDialog.stakeResult.point)
            }

            QfButton {
                Layout.fillWidth: true
                font: Theme.tinyFont
                text: qsTr("Store point")
                onClicked: {
                    const label = `${alignmentDialog.surveyState.formatStation(Cogo.parseStation(stakeStationField.text))} ${stakeOffsetField.text}`;
                    alignmentDialog.surveyState.addPoint(alignmentDialog.stakeResult.point, "", label);
                    alignmentDialog.tools.toast(qsTr("Point stored."));
                }
            }
        }
    }

    SectionHeader {
        text: qsTr("Offset line")
        visible: alignmentDialog.alignment !== null
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: alignmentDialog.alignment !== null

        TextField {
            id: offsetLineField
            Layout.fillWidth: true
            font: Theme.defaultFont
            placeholderText: qsTr("Offset distance (+ right)")
            inputMethodHints: Qt.ImhFormattedNumbersOnly
            selectByMouse: true
        }

        QfButton {
            font: Theme.tinyFont
            text: qsTr("Show")
            enabled: offsetLineField.text.trim() !== "" && isFinite(Number(offsetLineField.text))
            onClicked: {
                const line = Alignment.offsetAlignment(alignmentDialog.alignment, Number(offsetLineField.text), alignmentDialog.surveyState.units === "ft" ? 5 : 2);
                alignmentDialog.tools.flashLine(line);
            }
        }
    }

    SectionHeader {
        text: qsTr("Stakeout stations")
        visible: alignmentDialog.alignment !== null
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: alignmentDialog.alignment !== null

        TextField {
            id: stakeoutIntervalField
            Layout.fillWidth: true
            font: Theme.defaultFont
            placeholderText: qsTr("Interval")
            text: String(alignmentDialog.surveyState.stakeoutInterval)
            inputMethodHints: Qt.ImhFormattedNumbersOnly
            selectByMouse: true
        }

        QfButton {
            font: Theme.tinyFont
            text: qsTr("Store all")
            onClicked: {
                const interval = Number(stakeoutIntervalField.text) || alignmentDialog.surveyState.stakeoutInterval;
                const rows = Alignment.stakeoutStations(alignmentDialog.alignment, interval);
                for (const row of rows)
                    alignmentDialog.surveyState.addPoint(row.point, "", `${row.kind} ${alignmentDialog.surveyState.formatStation(row.station)}`);
                alignmentDialog.tools.toast(qsTr("%1 stakeout points stored.").arg(rows.length));
            }
        }
    }
}
