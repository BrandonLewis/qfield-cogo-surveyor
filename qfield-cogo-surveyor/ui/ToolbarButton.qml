import QtQuick
import QtQuick.Controls

import org.qfield
import Theme

/**
 * One tool inside the plugin's toolbar drawer. Wraps QfToolButton so every entry
 * gets the same size, tint and tooltip treatment, and so the icon is named
 * rather than spelled out as a path at each call site.
 */
QfToolButton {
    id: toolbarButton

    // File name (without extension) under resources/images.
    required property string iconName
    property string tooltip: ""

    signal triggered

    iconSource: Qt.resolvedUrl(`../resources/images/${iconName}.svg`)
    iconColor: highlighted ? Theme.mainColor : "white"
    bgcolor: Theme.darkGray
    width: 40
    height: 40
    padding: 0
    round: true

    ToolTip.text: tooltip
    ToolTip.visible: hovered && tooltip !== ""

    onClicked: triggered()
}
