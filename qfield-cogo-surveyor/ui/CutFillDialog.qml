import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo
import "../cogo/Grade.js" as Grade
import "../cogo/Alignment.js" as Alignment

/**
 * The design surface and the earthwork that comes off it.
 *
 * Three things live here: defining what "design" means (a flat pad elevation, or
 * a profile plus a cross-section template running along the alignment), checking
 * cut or fill at a point, and totalling volumes by average end area or by grid.
 */
CogoDialog {
    id: cutFillDialog

    required property var tools

    title: qsTr("Cut and fill")

    readonly property var surveyState: tools.surveyState

    // --- Design surface ----------------------------------------------------

    readonly property var designModes: ["none", "flat", "profile"]

    function setDesignMode(mode) {
        surveyState.designMode = mode;
        surveyState.save();
    }

    function addPVI() {
        const list = surveyState.profilePVIs.slice();
        list.push({
            "station": list.length === 0 ? surveyState.alignmentStartStation : 0,
            "elevation": 0,
            "curveLength": 0
        });
        surveyState.profilePVIs = list;
        surveyState.rebuildProfile();
        surveyState.save();
    }

    function updatePVI(index, key, value) {
        const list = surveyState.profilePVIs.slice();
        list[index] = Object.assign({}, list[index]);
        list[index][key] = value;
        surveyState.profilePVIs = list;
        surveyState.rebuildProfile();
        surveyState.save();
    }

    function removePVI(index) {
        const list = surveyState.profilePVIs.slice();
        list.splice(index, 1);
        surveyState.profilePVIs = list;
        surveyState.rebuildProfile();
        surveyState.save();
    }

    function updateTemplate(side, index, key, value) {
        const next = {
            "left": (surveyState.template.left || []).slice(),
            "right": (surveyState.template.right || []).slice()
        };
        next[side][index] = Object.assign({}, next[side][index]);
        next[side][index][key] = value;
        surveyState.template = next;
        surveyState.save();
    }

    function addTemplateSegment(side) {
        const next = {
            "left": (surveyState.template.left || []).slice(),
            "right": (surveyState.template.right || []).slice()
        };
        next[side].push({
            "width": 12,
            "slope": -2
        });
        surveyState.template = next;
        surveyState.save();
    }

    function removeTemplateSegment(side, index) {
        const next = {
            "left": (surveyState.template.left || []).slice(),
            "right": (surveyState.template.right || []).slice()
        };
        next[side].splice(index, 1);
        surveyState.template = next;
        surveyState.save();
    }

    SectionHeader {
        text: qsTr("Design surface")
    }

    RowLayout {
        width: parent.width
        spacing: 6

        Label {
            text: qsTr("Surface")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
        }

        QfComboBox {
            Layout.fillWidth: true
            font: Theme.tinyFont
            model: [qsTr("None"), qsTr("Flat elevation"), qsTr("Profile and template")]
            currentIndex: Math.max(0, cutFillDialog.designModes.indexOf(cutFillDialog.surveyState.designMode))
            onActivated: cutFillDialog.setDesignMode(cutFillDialog.designModes[currentIndex])
        }
    }

    FieldRow {
        label: qsTr("Design elevation")
        visible: cutFillDialog.surveyState.designMode === "flat"
        suffix: cutFillDialog.surveyState.distanceUnit
        text: String(cutFillDialog.surveyState.flatDesignElevation)
        onEditingFinished: {
            const v = Number(text);
            if (isFinite(v)) {
                cutFillDialog.surveyState.flatDesignElevation = v;
                cutFillDialog.surveyState.save();
            }
        }
    }

    Label {
        width: parent.width
        visible: cutFillDialog.surveyState.designMode === "profile" && !cutFillDialog.surveyState.hasAlignment
        text: qsTr("A profile design needs an alignment. Define one in the Alignment tool first.")
        font: Theme.tinyFont
        color: Theme.warningColor
        wrapMode: Text.WordWrap
    }

    // --- Profile -----------------------------------------------------------

    SectionHeader {
        text: qsTr("Profile PVIs")
        visible: cutFillDialog.surveyState.designMode === "profile"
    }

    Repeater {
        model: cutFillDialog.surveyState.designMode === "profile" ? cutFillDialog.surveyState.profilePVIs : []

        Rectangle {
            required property int index
            required property var modelData

            width: parent.width
            height: pviRow.implicitHeight + 12
            color: Theme.controlBackgroundAlternateColor
            radius: 4

            RowLayout {
                id: pviRow
                x: 6
                y: 6
                width: parent.width - 12
                spacing: 6

                TextField {
                    Layout.fillWidth: true
                    font: Theme.defaultFont
                    placeholderText: qsTr("Station")
                    text: cutFillDialog.surveyState.formatStation(modelData.station)
                    selectByMouse: true
                    onEditingFinished: {
                        const v = Cogo.parseStation(text);
                        if (v !== null)
                            cutFillDialog.updatePVI(index, "station", v);
                    }
                }

                TextField {
                    Layout.fillWidth: true
                    font: Theme.defaultFont
                    placeholderText: qsTr("Elevation")
                    text: String(modelData.elevation)
                    inputMethodHints: Qt.ImhFormattedNumbersOnly
                    selectByMouse: true
                    onEditingFinished: {
                        const v = Number(text);
                        if (isFinite(v))
                            cutFillDialog.updatePVI(index, "elevation", v);
                    }
                }

                TextField {
                    Layout.preferredWidth: parent.width * 0.24
                    font: Theme.defaultFont
                    placeholderText: qsTr("VC len")
                    text: modelData.curveLength ? String(modelData.curveLength) : ""
                    enabled: index > 0 && index < cutFillDialog.surveyState.profilePVIs.length - 1
                    inputMethodHints: Qt.ImhFormattedNumbersOnly
                    selectByMouse: true
                    onEditingFinished: {
                        const v = text.trim() === "" ? 0 : Number(text);
                        if (isFinite(v))
                            cutFillDialog.updatePVI(index, "curveLength", v);
                    }
                }

                QfToolButton {
                    iconSource: Theme.getThemeVectorIcon("ic_delete_forever_white_24dp")
                    iconColor: Theme.errorColor
                    bgcolor: "transparent"
                    width: 28
                    height: 28
                    padding: 0
                    onClicked: cutFillDialog.removePVI(index)
                }
            }
        }
    }

    QfButton {
        width: parent.width
        visible: cutFillDialog.surveyState.designMode === "profile"
        font: Theme.tinyFont
        text: qsTr("Add PVI")
        onClicked: cutFillDialog.addPVI()
    }

    Label {
        width: parent.width
        visible: cutFillDialog.surveyState.profileErrors.length > 0
        text: cutFillDialog.surveyState.profileErrors.join("\n")
        font: Theme.tinyFont
        color: Theme.warningColor
        wrapMode: Text.WordWrap
    }

    Repeater {
        model: cutFillDialog.surveyState.profile ? cutFillDialog.surveyState.profile.curves : []

        ResultRow {
            required property var modelData
            label: qsTr("VC at %1").arg(cutFillDialog.surveyState.formatStation(modelData.pviStation))
            value: {
                const kind = modelData.crest ? qsTr("crest") : qsTr("sag");
                const turning = modelData.turningPointStation === null ? qsTr("none") : `${cutFillDialog.surveyState.formatStation(modelData.turningPointStation)} @ ${modelData.turningPointElevation.toFixed(2)}`;
                return qsTr("%1  A %2%  K %3\n%4 point %5").arg(kind).arg(modelData.A.toFixed(2)).arg(modelData.K === null ? "--" : modelData.K.toFixed(1)).arg(modelData.crest ? qsTr("High") : qsTr("Low")).arg(turning);
            }
        }
    }

    // --- Template ----------------------------------------------------------

    SectionHeader {
        text: qsTr("Cross-section template")
        visible: cutFillDialog.surveyState.designMode === "profile"
    }

    Label {
        width: parent.width
        visible: cutFillDialog.surveyState.designMode === "profile"
        text: qsTr("Segments run outward from the centreline. A negative slope falls away from the centreline. Past the last segment the outermost slope is extended.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    TemplateSideEditor {
        visible: cutFillDialog.surveyState.designMode === "profile"
        side: "left"
        title: qsTr("Left of centreline")
        segments: cutFillDialog.surveyState.template.left || []
        onSegmentChanged: (side, index, key, value) => cutFillDialog.updateTemplate(side, index, key, value)
        onSegmentAdded: side => cutFillDialog.addTemplateSegment(side)
        onSegmentRemoved: (side, index) => cutFillDialog.removeTemplateSegment(side, index)
    }

    TemplateSideEditor {
        visible: cutFillDialog.surveyState.designMode === "profile"
        side: "right"
        title: qsTr("Right of centreline")
        segments: cutFillDialog.surveyState.template.right || []
        onSegmentChanged: (side, index, key, value) => cutFillDialog.updateTemplate(side, index, key, value)
        onSegmentAdded: side => cutFillDialog.addTemplateSegment(side)
        onSegmentRemoved: (side, index) => cutFillDialog.removeTemplateSegment(side, index)
    }

    // --- Point check -------------------------------------------------------

    SectionHeader {
        text: qsTr("Cut or fill at a point")
    }

    PointInput {
        id: checkPoint
        tools: cutFillDialog.tools
        label: qsTr("Point (elevation is the existing ground)")
    }

    Column {
        id: pointCheck

        width: parent.width
        spacing: 4

        readonly property var designElevation: checkPoint.value ? cutFillDialog.surveyState.designElevationAt(checkPoint.value) : null
        readonly property var cutFill: {
            if (!checkPoint.value || designElevation === null || checkPoint.value.z === null)
                return null;
            return Grade.cutFill(designElevation, checkPoint.value.z, cutFillDialog.surveyState.gradeTolerance);
        }

        Label {
            width: parent.width
            visible: !cutFillDialog.surveyState.hasDesign
            text: qsTr("Choose a design surface above before checking cut or fill.")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            wrapMode: Text.WordWrap
        }

        Label {
            width: parent.width
            visible: cutFillDialog.surveyState.hasDesign && checkPoint.value !== null && checkPoint.value.z === null
            text: qsTr("Enter the existing ground elevation for this point.")
            font: Theme.tinyFont
            color: Theme.secondaryTextColor
            wrapMode: Text.WordWrap
        }

        ResultRow {
            label: qsTr("Design elevation")
            visible: pointCheck.designElevation !== null
            value: pointCheck.designElevation === null ? "--" : pointCheck.designElevation.toFixed(3)
        }

        ResultRow {
            label: qsTr("Existing ground")
            visible: checkPoint.value !== null && checkPoint.value.z !== null
            value: (checkPoint.value && checkPoint.value.z !== null) ? checkPoint.value.z.toFixed(3) : "--"
        }

        ResultRow {
            label: qsTr("Cut / fill")
            emphasis: true
            visible: pointCheck.cutFill !== null
            tone: {
                if (!pointCheck.cutFill)
                    return "";
                if (pointCheck.cutFill.kind === "grade")
                    return "good";
                return pointCheck.cutFill.kind === "cut" ? "warning" : "error";
            }
            value: pointCheck.cutFill ? pointCheck.cutFill.text : "--"
        }

        ResultRow {
            label: qsTr("Station / offset")
            visible: cutFillDialog.surveyState.hasAlignment && checkPoint.value !== null
            value: {
                if (!cutFillDialog.surveyState.hasAlignment || !checkPoint.value)
                    return "--";
                const so = Alignment.stationOffset(cutFillDialog.surveyState.alignment, checkPoint.value);
                return so ? `${cutFillDialog.surveyState.formatStation(so.station)}  ${Math.abs(so.offset).toFixed(2)} ${so.side}` : "--";
            }
        }
    }

    // --- Volumes -----------------------------------------------------------

    SectionHeader {
        text: qsTr("Earthwork volumes")
    }

    property var sections: []

    function addSection() {
        const list = sections.slice();
        list.push({
            "station": "",
            "cutArea": "",
            "fillArea": ""
        });
        sections = list;
    }

    function updateSection(index, key, value) {
        if (sections[index] === undefined || sections[index][key] === value)
            return;
        const list = sections.slice();
        list[index] = Object.assign({}, list[index]);
        list[index][key] = value;
        sections = list;
    }

    function removeSection(index) {
        const list = sections.slice();
        list.splice(index, 1);
        sections = list;
    }

    readonly property var volumes: {
        if (sections.length < 2)
            return null;
        const parsed = [];
        for (const s of sections) {
            const station = Cogo.parseStation(s.station);
            if (station === null)
                return null;
            parsed.push({
                "station": station,
                "cutArea": Number(s.cutArea) || 0,
                "fillArea": Number(s.fillArea) || 0
            });
        }
        return Grade.averageEndArea(parsed);
    }

    Label {
        width: parent.width
        text: qsTr("Enter the end areas measured at each section. Volumes are reported by average end area, with the prismoidal figure alongside.")
        font: Theme.tinyFont
        color: Theme.secondaryTextColor
        wrapMode: Text.WordWrap
    }

    Repeater {
        model: cutFillDialog.sections

        RowLayout {
            required property int index
            required property var modelData

            width: parent.width
            spacing: 6

            TextField {
                Layout.fillWidth: true
                font: Theme.defaultFont
                placeholderText: qsTr("Station")
                text: modelData.station
                selectByMouse: true
                onEditingFinished: cutFillDialog.updateSection(index, "station", text)
            }

            TextField {
                Layout.fillWidth: true
                font: Theme.defaultFont
                placeholderText: qsTr("Cut area")
                text: modelData.cutArea
                inputMethodHints: Qt.ImhFormattedNumbersOnly
                selectByMouse: true
                onEditingFinished: cutFillDialog.updateSection(index, "cutArea", text)
            }

            TextField {
                Layout.fillWidth: true
                font: Theme.defaultFont
                placeholderText: qsTr("Fill area")
                text: modelData.fillArea
                inputMethodHints: Qt.ImhFormattedNumbersOnly
                selectByMouse: true
                onEditingFinished: cutFillDialog.updateSection(index, "fillArea", text)
            }

            QfToolButton {
                iconSource: Theme.getThemeVectorIcon("ic_delete_forever_white_24dp")
                iconColor: Theme.errorColor
                bgcolor: "transparent"
                width: 28
                height: 28
                padding: 0
                onClicked: cutFillDialog.removeSection(index)
            }
        }
    }

    QfButton {
        width: parent.width
        font: Theme.tinyFont
        text: qsTr("Add section")
        onClicked: cutFillDialog.addSection()
    }

    Column {
        width: parent.width
        spacing: 4
        visible: cutFillDialog.volumes !== null

        ResultRow {
            label: qsTr("Cut volume")
            emphasis: true
            value: {
                if (!cutFillDialog.volumes)
                    return "--";
                const v = cutFillDialog.volumes;
                return cutFillDialog.surveyState.units === "ft" ? `${v.cutVolumeYards.toFixed(1)} cy` : `${v.cutVolume.toFixed(1)} m³`;
            }
        }

        ResultRow {
            label: qsTr("Fill volume")
            emphasis: true
            value: {
                if (!cutFillDialog.volumes)
                    return "--";
                const v = cutFillDialog.volumes;
                return cutFillDialog.surveyState.units === "ft" ? `${v.fillVolumeYards.toFixed(1)} cy` : `${v.fillVolume.toFixed(1)} m³`;
            }
        }

        ResultRow {
            label: qsTr("Net (cut less fill)")
            emphasis: true
            tone: cutFillDialog.volumes && cutFillDialog.volumes.netVolume < 0 ? "warning" : ""
            value: {
                if (!cutFillDialog.volumes)
                    return "--";
                const v = cutFillDialog.volumes;
                const net = cutFillDialog.surveyState.units === "ft" ? v.netVolumeYards : v.netVolume;
                const unit = cutFillDialog.surveyState.units === "ft" ? "cy" : "m³";
                return `${net.toFixed(1)} ${unit}  (${net >= 0 ? qsTr("export") : qsTr("import")})`;
            }
        }

        ResultRow {
            label: qsTr("Prismoidal cut / fill")
            value: {
                if (!cutFillDialog.volumes)
                    return "--";
                const v = cutFillDialog.volumes;
                if (cutFillDialog.surveyState.units === "ft")
                    return `${Cogo.toCubicYards(v.prismoidalCutVolume).toFixed(1)} / ${Cogo.toCubicYards(v.prismoidalFillVolume).toFixed(1)} cy`;
                return `${v.prismoidalCutVolume.toFixed(1)} / ${v.prismoidalFillVolume.toFixed(1)} m³`;
            }
        }
    }
}
