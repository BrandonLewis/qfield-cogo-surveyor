import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo
import "../cogo/Alignment.js" as Alignment

/**
 * The COGO point store: everything the plugin has computed or captured, with the
 * station/offset of each point against the active alignment, and the routes out
 * - onto a QField layer, to the clipboard as CSV, or to the map.
 */
CogoDialog {
    id: pointsDialog

    required property var tools

    title: qsTr("COGO points")

    readonly property var surveyState: tools.surveyState

    // Store the current GNSS fix, recording which rod height came off it.
    function storeGnssPosition() {
        const position = tools.currentPosition();
        if (!position.valid) {
            tools.toast(qsTr("No valid GNSS position is available."));
            return;
        }
        const name = surveyState.addPoint(position.point, "", descriptionField.text, {
            "rodHeight": position.rodHeight,
            "rodHeightSource": position.rodHeightSource
        });
        tools.reportAccuracy(position);
        tools.toast(qsTr("Point %1 stored.").arg(name));
    }

    SectionHeader {
        text: qsTr("Capture")
    }

    RowLayout {
        width: parent.width
        spacing: 6

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Store GNSS position")
            onClicked: pointsDialog.storeGnssPosition()
        }

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Store map tap")
            onClicked: pointsDialog.tools.pickFromMap(point => {
                const name = pointsDialog.surveyState.addPoint(point, "", descriptionField.text);
                pointsDialog.tools.toast(qsTr("Point %1 stored.").arg(name));
            })
        }
    }

    FieldRow {
        id: descriptionField
        label: qsTr("Description for captured points")
        numeric: false
        placeholderText: qsTr("e.g. IP, TBM, EOP")
    }

    SectionHeader {
        text: qsTr("Stored points (%1)").arg(pointsDialog.surveyState.points.length)
    }

    Label {
        width: parent.width
        visible: pointsDialog.surveyState.points.length === 0
        text: qsTr("No points stored yet. Capture one above, or store the results of any COGO tool.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Repeater {
        model: pointsDialog.surveyState.points

        Rectangle {
            required property int index
            required property var modelData

            width: parent.width
            height: pointColumn.implicitHeight + 12
            color: Theme.controlBackgroundAlternateColor
            radius: 4

            Column {
                id: pointColumn
                x: 6
                y: 6
                width: parent.width - 12
                spacing: 2

                RowLayout {
                    width: parent.width
                    spacing: 6

                    Label {
                        text: modelData.name
                        font: Theme.strongTipFont
                        color: Theme.mainColor
                    }

                    Label {
                        Layout.fillWidth: true
                        text: modelData.desc
                        font: Theme.tinyFont
                        color: Theme.secondaryTextColor
                        elide: Text.ElideRight
                    }

                    QfToolButton {
                        iconSource: Theme.getThemeVectorIcon("ic_geotag_white_24dp")
                        iconColor: Theme.mainColor
                        bgcolor: "transparent"
                        width: 28
                        height: 28
                        padding: 0
                        ToolTip.text: qsTr("Show on the map")
                        ToolTip.visible: hovered
                        onClicked: pointsDialog.tools.flashPoint(Cogo.pt(modelData.x, modelData.y))
                    }

                    QfToolButton {
                        iconSource: Theme.getThemeVectorIcon("ic_delete_forever_white_24dp")
                        iconColor: Theme.errorColor
                        bgcolor: "transparent"
                        width: 28
                        height: 28
                        padding: 0
                        onClicked: pointsDialog.surveyState.removePoint(index)
                    }
                }

                Label {
                    width: parent.width
                    text: `N ${modelData.y.toFixed(3)}   E ${modelData.x.toFixed(3)}${modelData.z === null ? "" : "   Z " + modelData.z.toFixed(3)}`
                    font: Theme.tinyFont
                    color: Theme.mainTextColor
                }

                Label {
                    width: parent.width
                    visible: pointsDialog.surveyState.hasAlignment
                    font: Theme.tinyFont
                    color: Theme.secondaryTextColor
                    text: {
                        if (!pointsDialog.surveyState.hasAlignment)
                            return "";
                        const so = Alignment.stationOffset(pointsDialog.surveyState.alignment, Cogo.pt(modelData.x, modelData.y));
                        if (!so)
                            return "";
                        return `${pointsDialog.surveyState.formatStation(so.station)}   ${Math.abs(so.offset).toFixed(2)} ${so.side}`;
                    }
                }
            }
        }
    }

    SectionHeader {
        text: qsTr("Export")
        visible: pointsDialog.surveyState.points.length > 0
    }

    Label {
        width: parent.width
        visible: pointsDialog.surveyState.points.length > 0
        text: qsTr("Adding to a layer opens QField's feature form for each point, so the attributes are filled in the usual way. It needs an editable point layer selected in the layer list.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    RowLayout {
        width: parent.width
        spacing: 6
        visible: pointsDialog.surveyState.points.length > 0

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Copy as CSV")
            onClicked: {
                platformUtilities.copyTextToClipboard(pointsDialog.surveyState.pointsAsCsv());
                pointsDialog.tools.toast(qsTr("%1 points copied as CSV.").arg(pointsDialog.surveyState.points.length));
            }
        }

        QfButton {
            Layout.fillWidth: true
            font: Theme.tinyFont
            text: qsTr("Clear all")
            onClicked: confirmClear.open()
        }
    }

    QfButton {
        width: parent.width
        visible: pointsDialog.surveyState.points.length > 0
        font: Theme.tinyFont
        text: qsTr("Add last point to the active layer")
        onClicked: {
            const points = pointsDialog.surveyState.points;
            const last = points[points.length - 1];
            pointsDialog.tools.addFeature(Cogo.pt(last.x, last.y, last.z));
        }
    }

    Dialog {
        id: confirmClear
        parent: pointsDialog.tools.mainWindow.contentItem
        modal: true
        title: qsTr("Clear all points?")
        standardButtons: Dialog.Yes | Dialog.No
        x: (pointsDialog.tools.mainWindow.width - width) / 2
        y: (pointsDialog.tools.mainWindow.height - height) / 2

        Label {
            width: parent.width
            text: qsTr("This removes every stored COGO point from the project. It cannot be undone.")
            font: Theme.defaultFont
            color: Theme.mainTextColor
            wrapMode: Text.WordWrap
        }

        onAccepted: {
            pointsDialog.surveyState.clearPoints();
            pointsDialog.tools.toast(qsTr("All COGO points cleared."));
        }
    }
}
