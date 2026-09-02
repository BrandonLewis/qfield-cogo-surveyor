import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

/**
 * One computed value in a results block: label on the left, value on the right.
 * `emphasis` promotes the row (used for the headline answer), and `tone` colours
 * it for cut/fill and for out-of-tolerance warnings.
 */
RowLayout {
    id: resultRow

    property alias label: labelItem.text
    property alias value: valueItem.text
    property bool emphasis: false
    // "" | "good" | "warning" | "error"
    property string tone: ""

    width: parent ? parent.width : 0
    spacing: 8

    Label {
        id: labelItem
        Layout.alignment: Qt.AlignTop
        font: resultRow.emphasis ? Theme.defaultFont : Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Item {
        Layout.fillWidth: true
    }

    Label {
        id: valueItem
        Layout.alignment: Qt.AlignTop | Qt.AlignRight
        horizontalAlignment: Text.AlignRight
        font: resultRow.emphasis ? Theme.strongResultFont : Theme.resultFont
        color: {
            switch (resultRow.tone) {
            case "good":
                return Theme.goodColor;
            case "warning":
                return Theme.warningColor;
            case "error":
                return Theme.errorColor;
            default:
                return Theme.mainTextColor;
            }
        }
        wrapMode: Text.WordWrap
    }
}
