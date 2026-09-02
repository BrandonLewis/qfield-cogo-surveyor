import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

/**
 * Editor for one side of a cross-section template. Segments run outward from the
 * centreline; a negative slope falls away from it.
 *
 * Kept as its own component so each side has an unambiguous `side` rather than a
 * nested repeater whose inner modelData shadows the outer one.
 */
Column {
    id: sideEditor

    // "left" or "right"
    required property string side
    required property string title
    required property var segments

    signal segmentChanged(string side, int index, string key, real value)
    signal segmentAdded(string side)
    signal segmentRemoved(string side, int index)

    width: parent ? parent.width : 0
    spacing: 4

    Label {
        text: sideEditor.title
        font: Theme.strongTipFont
        color: Theme.mainColor
    }

    Label {
        width: parent.width
        visible: sideEditor.segments.length === 0
        text: qsTr("No segments: this side stays level with the centreline.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Repeater {
        model: sideEditor.segments

        RowLayout {
            required property int index
            required property var modelData

            width: sideEditor.width
            spacing: 6

            TextField {
                Layout.fillWidth: true
                font: Theme.defaultFont
                placeholderText: qsTr("Width")
                text: String(modelData.width)
                inputMethodHints: Qt.ImhFormattedNumbersOnly
                selectByMouse: true
                onEditingFinished: {
                    const v = Number(text);
                    if (isFinite(v))
                        sideEditor.segmentChanged(sideEditor.side, index, "width", v);
                }
            }

            TextField {
                Layout.fillWidth: true
                font: Theme.defaultFont
                placeholderText: qsTr("Slope %")
                text: String(modelData.slope)
                inputMethodHints: Qt.ImhFormattedNumbersOnly
                selectByMouse: true
                onEditingFinished: {
                    const v = Number(text);
                    if (isFinite(v))
                        sideEditor.segmentChanged(sideEditor.side, index, "slope", v);
                }
            }

            QfToolButton {
                iconSource: Theme.getThemeVectorIcon("ic_delete_forever_white_24dp")
                iconColor: Theme.errorColor
                bgcolor: "transparent"
                width: 28
                height: 28
                padding: 0
                onClicked: sideEditor.segmentRemoved(sideEditor.side, index)
            }
        }
    }

    QfButton {
        width: parent.width
        font: Theme.tinyFont
        text: qsTr("Add segment")
        onClicked: sideEditor.segmentAdded(sideEditor.side)
    }
}
