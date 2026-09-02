import QtQuick
import QtQuick.Controls

import org.qfield
import Theme

/**
 * Base dialog for every COGO tool.
 *
 * Field dialogs have to survive a phone held in one hand in the sun, so this
 * gives them all the same treatment: sized to the device rather than the
 * content, scrollable when the form is long, and closable without losing what
 * was typed.
 */
Dialog {
    id: cogoDialog

    required property var mainWindow

    // The scrollable body. Put form content in here.
    default property alias content: contentColumn.data

    property alias contentSpacing: contentColumn.spacing

    parent: mainWindow.contentItem
    visible: false
    modal: true
    focus: true
    font: Theme.defaultFont

    // Leave room for the on-screen keyboard and QField's own chrome.
    width: Math.min(mainWindow.width - 40, 560)
    height: Math.min(mainWindow.height - 100, implicitContentHeight + 120)

    x: (mainWindow.width - width) / 2
    y: (mainWindow.height - height) / 2

    standardButtons: Dialog.Close

    Component.onCompleted: {
        const closeButton = standardButton(Dialog.Close);
        if (closeButton)
            closeButton.text = qsTr("Close");
    }

    ScrollView {
        id: scrollView
        anchors.fill: parent
        contentWidth: availableWidth
        clip: true

        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
        ScrollBar.vertical.policy: ScrollBar.AsNeeded

        Column {
            id: contentColumn
            width: scrollView.availableWidth
            spacing: 8
        }
    }
}
