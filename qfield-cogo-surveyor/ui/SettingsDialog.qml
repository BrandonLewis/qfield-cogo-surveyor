import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

/**
 * Plugin preferences: units, stationing and the tolerances the readout judges a
 * position against.
 */
CogoDialog {
    id: settingsDialog

    required property var tools

    title: qsTr("COGO Surveyor settings")

    readonly property var surveyState: tools.surveyState
    readonly property var unitValues: ["ft", "ift", "m"]
    readonly property bool rodFromQField: tools.rod.source === "qfield"
    // The rod height row, reachable for the load test.
    readonly property alias rodField: rodRow

    function commit(property, text, minimum) {
        const value = Number(text);
        if (!isFinite(value))
            return false;
        if (minimum !== undefined && value < minimum)
            return false;
        surveyState[property] = value;
        surveyState.save();
        return true;
    }

    SectionHeader {
        text: qsTr("Units")
    }

    RowLayout {
        width: parent.width
        spacing: 6

        Label {
            text: qsTr("Project units")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
        }

        QfComboBox {
            Layout.fillWidth: true
            font: Theme.tinyFont
            model: [qsTr("US survey feet (US ft)"), qsTr("International feet (ft)"), qsTr("Metres (m)")]
            currentIndex: Math.max(0, settingsDialog.unitValues.indexOf(settingsDialog.surveyState.units))
            onActivated: {
                settingsDialog.surveyState.units = settingsDialog.unitValues[currentIndex];
                settingsDialog.surveyState.save();
            }
        }
    }

    Label {
        width: parent.width
        text: qsTr("Match the unit of the project's coordinate system: coordinates are not converted. GNSS heights and accuracies arrive in metres and are converted to this unit. US survey feet are 1200/3937 m, international feet 0.3048 m. Volumes report cubic yards in feet and cubic metres in metres.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    SectionHeader {
        text: qsTr("Stationing")
    }

    FieldRow {
        label: qsTr("Station interval")
        hint: qsTr("100 for feet (12+34.56), 1000 for metric chainage (1+234.56).")
        text: String(settingsDialog.surveyState.stationInterval)
        onEditingFinished: settingsDialog.commit("stationInterval", text, 1)
    }

    FieldRow {
        label: qsTr("Default stakeout interval")
        suffix: settingsDialog.surveyState.distanceUnit
        text: String(settingsDialog.surveyState.stakeoutInterval)
        onEditingFinished: settingsDialog.commit("stakeoutInterval", text, 0)
    }

    SectionHeader {
        text: qsTr("Field tolerances")
    }

    FieldRow {
        label: qsTr("On-grade tolerance")
        suffix: settingsDialog.surveyState.distanceUnit
        hint: qsTr("Cut or fill inside this band reads ON GRADE.")
        text: String(settingsDialog.surveyState.gradeTolerance)
        onEditingFinished: settingsDialog.commit("gradeTolerance", text, 0)
    }

    FieldRow {
        label: qsTr("Accuracy warning threshold")
        suffix: settingsDialog.surveyState.distanceUnit
        hint: qsTr("The live readout warns when the GNSS horizontal accuracy is worse than this.")
        text: String(settingsDialog.surveyState.accuracyWarning)
        onEditingFinished: settingsDialog.commit("accuracyWarning", text, 0)
    }

    FieldRow {
        id: rodRow
        label: settingsDialog.rodFromQField ? qsTr("Rod / antenna height (from QField)") : qsTr("Rod / antenna height")
        suffix: settingsDialog.surveyState.distanceUnit
        hint: settingsDialog.rodFromQField ? qsTr("QField's antenna height is on in its positioning settings, so QField takes it off and the plugin uses it. Change it there.") : qsTr("Subtracted from the receiver's elevation to reach the ground. Turn on QField's own antenna height instead and the plugin uses that.")
        readOnly: settingsDialog.rodFromQField
        text: settingsDialog.rodFromQField ? settingsDialog.tools.rod.height.toFixed(3) : String(settingsDialog.surveyState.antennaHeight)
        onEditingFinished: {
            if (!settingsDialog.rodFromQField)
                settingsDialog.commit("antennaHeight", text);
        }
    }

    SectionHeader {
        text: qsTr("Project data")
    }

    Label {
        width: parent.width
        text: qsTr("Points, the alignment and the design surface are stored in the QGIS project, so they travel with it through QFieldCloud.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    QfButton {
        width: parent.width
        font: Theme.tinyFont
        text: qsTr("Clear all COGO data from this project")
        onClicked: confirmReset.open()
    }

    Dialog {
        id: confirmReset
        parent: settingsDialog.tools.mainWindow.contentItem
        modal: true
        title: qsTr("Clear all COGO data?")
        standardButtons: Dialog.Yes | Dialog.No
        x: (settingsDialog.tools.mainWindow.width - width) / 2
        y: (settingsDialog.tools.mainWindow.height - height) / 2

        Label {
            width: parent.width
            text: qsTr("This removes the stored points, the alignment and the design surface from this project. It cannot be undone.")
            font: Theme.defaultFont
            color: Theme.mainTextColor
            wrapMode: Text.WordWrap
        }

        onAccepted: {
            settingsDialog.surveyState.reset();
            settingsDialog.tools.toast(qsTr("COGO data cleared."));
        }
    }
}
