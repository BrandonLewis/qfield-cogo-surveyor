import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

/**
 * A labelled input row. Keeps every form in the plugin looking and behaving the
 * same: label above, field below, an optional unit suffix and an inline hint
 * that turns into a validation message when the entry cannot be read.
 */
ColumnLayout {
    id: fieldRow

    property alias label: labelItem.text
    property alias text: field.text
    property alias placeholderText: field.placeholderText
    property alias readOnly: field.readOnly
    property string suffix: ""
    property string hint: ""
    property string error: ""
    // Set for numeric-only entry; angle and station fields accept text.
    property bool numeric: true

    signal editingFinished

    width: parent ? parent.width : 0
    spacing: 2

    Label {
        id: labelItem
        Layout.fillWidth: true
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        visible: text !== ""
        wrapMode: Text.WordWrap
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: 6

        TextField {
            id: field
            Layout.fillWidth: true
            font: Theme.defaultFont
            color: Theme.mainTextColor
            selectByMouse: true
            inputMethodHints: fieldRow.numeric ? Qt.ImhFormattedNumbersOnly : Qt.ImhNoPredictiveText
            onEditingFinished: fieldRow.editingFinished()
        }

        Label {
            text: fieldRow.suffix
            visible: fieldRow.suffix !== ""
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
        }
    }

    Label {
        Layout.fillWidth: true
        visible: text !== ""
        text: fieldRow.error !== "" ? fieldRow.error : fieldRow.hint
        font: Theme.tinyFont
        color: fieldRow.error !== "" ? Theme.errorColor : Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }
}
