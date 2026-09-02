import QtQuick
import QtQuick.Controls

import org.qfield
import Theme

/**
 * A titled rule separating blocks within a dialog.
 */
Column {
    id: sectionHeader

    property alias text: title.text

    width: parent ? parent.width : 0
    spacing: 4
    topPadding: 6

    Label {
        id: title
        width: parent.width
        font: Theme.strongTipFont
        color: Theme.mainColor
        wrapMode: Text.WordWrap
    }

    Rectangle {
        width: parent.width
        height: 1
        color: Theme.controlBorderColor
    }
}
