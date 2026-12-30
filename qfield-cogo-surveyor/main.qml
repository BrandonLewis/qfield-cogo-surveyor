import QtQuick
import QtQuick.Controls

import org.qfield
import Theme

import "ui"
import "cogo/Cogo.js" as Cogo

/**
 * QField COGO Surveyor
 *
 * Heavy-civil coordinate geometry for QField: inverse, traverse with closure and
 * adjustment, circular and spiral curve layout, alignment station/offset, and
 * cut/fill against a design surface - with a live readout driven by the GNSS
 * position.
 *
 * This root item owns the shared state, the shared services every dialog needs
 * (GNSS position, map picking, map highlighting, toasts) and the toolbar.
 */
Item {
    id: plugin

    objectName: "cogoSurveyorPlugin"

    property var mainWindow: iface.mainWindow()
    property var mapCanvas: iface.mapCanvas()
    property var positioning: iface.positioning()
    property var geometryHighlighter: iface.findItemByObjectName("geometryHighlighter")
    property var pointHandler: iface.findItemByObjectName("pointHandler")
    property var dashBoard: iface.findItemByObjectName("dashBoard")
    property var overlayFeatureFormDrawer: iface.findItemByObjectName("overlayFeatureFormDrawer")

    readonly property var surveyState: cogoState

    // Set while a dialog is waiting for the user to tap a point on the map.
    property var pendingPick: null

    readonly property string pointHandlerName: "cogo_surveyor_pick"

    CogoState {
        id: cogoState
    }

    // --- Shared services offered to the dialogs -----------------------------

    function toast(message) {
        mainWindow.displayToast(message);
    }

    /**
     * The current GNSS position in project coordinates.
     *
     * Elevation is the receiver's elevation less the configured rod height, so
     * it is the elevation of the ground the rod is standing on. QField's metres
     * are converted to the survey units here, once, for every tool. Accuracy is
     * carried through so callers can refuse to grade from a poor fix.
     */
    function currentPosition() {
        const blank = {
            "valid": false,
            "point": null,
            "accuracy": null,
            "fixDescription": qsTr("No position")
        };
        if (!positioning || !positioning.active)
            return blank;

        const information = positioning.positionInformation;
        if (!information || !information.latitudeValid || !information.longitudeValid)
            return blank;

        let projected;
        try {
            projected = GeometryUtils.reprojectPoint(positioning.projectedPosition, positioning.coordinateTransformer.destinationCrs, qgisProject.crs);
        } catch (error) {
            console.warn("COGO Surveyor: could not reproject the GNSS position - " + error);
            return blank;
        }

        let elevation = null;
        // The vertical grid shift (geoid) is applied to projectedPosition only;
        // positionInformation.elevation is still the uncorrected receiver height.
        if (information.elevationValid) {
            elevation = Cogo.fromMetres(positioning.projectedPosition.z, cogoState.units) - cogoState.antennaHeight;
        }

        return {
            "valid": true,
            "point": Cogo.pt(projected.x, projected.y, elevation),
            "accuracy": information.haccValid ? Cogo.fromMetres(information.hacc, cogoState.units) : null,
            "verticalAccuracy": information.vaccValid ? Cogo.fromMetres(information.vacc, cogoState.units) : null,
            "fixDescription": information.fixStatusDescription || information.qualityDescription || qsTr("Position")
        };
    }

    // Tell the user when a captured position is worse than their own threshold.
    function reportAccuracy(position) {
        if (!position || !position.valid || position.accuracy === null)
            return;
        if (position.accuracy > cogoState.accuracyWarning) {
            toast(qsTr("Captured at ±%1 %2, worse than the %3 %2 threshold.").arg(position.accuracy.toFixed(3)).arg(cogoState.distanceUnit).arg(cogoState.accuracyWarning.toFixed(3)));
        }
    }

    /**
     * Arm map picking. The next tap on the canvas is consumed and delivered to
     * `callback` as a point in project coordinates.
     */
    function pickFromMap(callback) {
        pendingPick = callback;
        toast(qsTr("Tap the point on the map."));
    }

    function cancelPick() {
        pendingPick = null;
    }

    function flashPoint(point) {
        flashGeometry(`POINT(${point.x} ${point.y})`);
    }

    function flashLine(points) {
        const usable = (points || []).filter(p => p && isFinite(p.x) && isFinite(p.y));
        if (usable.length === 0)
            return;
        if (usable.length === 1) {
            flashPoint(usable[0]);
            return;
        }
        flashGeometry(`LINESTRING(${usable.map(p => `${p.x} ${p.y}`).join(", ")})`);
    }

    function flashGeometry(wkt) {
        if (!geometryHighlighter) {
            toast(qsTr("The map highlighter is unavailable in this QField build."));
            return;
        }
        try {
            geometryHighlighter.geometryWrapper.qgsGeometry = GeometryUtils.createGeometryFromWkt(wkt);
            geometryHighlighter.geometryWrapper.crs = qgisProject.crs;
        } catch (error) {
            console.warn("COGO Surveyor: could not highlight the geometry - " + error);
        }
    }

    // Centre the map on a point so the crew can walk in on it.
    function navigateTo(point) {
        if (!point)
            return;
        mapCanvas.mapSettings.center = GeometryUtils.point(point.x, point.y);
        flashPoint(point);
    }

    /**
     * Hand a point to QField's own feature form on the active layer, so the
     * attributes are filled in exactly as they are for any other capture.
     */
    function addFeature(point) {
        if (!dashBoard || !overlayFeatureFormDrawer) {
            toast(qsTr("Adding features is unavailable in this QField build."));
            return;
        }
        dashBoard.ensureEditableLayerSelected();
        const layer = dashBoard.activeLayer;
        if (!layer) {
            toast(qsTr("Select an editable point layer first."));
            return;
        }
        if (layer.geometryType() !== Qgis.GeometryType.Point) {
            toast(qsTr("The active layer is not a point layer."));
            return;
        }

        try {
            const reprojected = GeometryUtils.reprojectPoint(GeometryUtils.point(point.x, point.y), qgisProject.crs, layer.crs);
            const wkt = wktForLayer(layer, reprojected, point.z);
            if (wkt === null) {
                toast(qsTr("The active layer has an unsupported point type."));
                return;
            }
            const geometry = GeometryUtils.createGeometryFromWkt(wkt);
            const feature = FeatureUtils.createBlankFeature(layer.fields, geometry);
            overlayFeatureFormDrawer.featureModel.feature = feature;
            overlayFeatureFormDrawer.featureModel.resetAttributes(true);
            overlayFeatureFormDrawer.state = "Add";
            overlayFeatureFormDrawer.open();
        } catch (error) {
            console.warn("COGO Surveyor: could not create the feature - " + error);
            toast(qsTr("The point could not be added to the layer."));
        }
    }

    // Build WKT matching the layer's own point type, so a Z or M layer is fed
    // the coordinates it expects rather than being rejected.
    function wktForLayer(layer, point, elevation) {
        const z = (elevation === null || elevation === undefined) ? 0 : elevation;
        switch (layer.wkbType()) {
        case Qgis.WkbType.Point:
            return `POINT(${point.x} ${point.y})`;
        case Qgis.WkbType.PointZ:
            return `POINTZ(${point.x} ${point.y} ${z})`;
        case Qgis.WkbType.PointM:
            return `POINTM(${point.x} ${point.y} 0)`;
        case Qgis.WkbType.PointZM:
            return `POINTZM(${point.x} ${point.y} ${z} 0)`;
        case Qgis.WkbType.MultiPoint:
            return `MULTIPOINT((${point.x} ${point.y}))`;
        case Qgis.WkbType.MultiPointZ:
            return `MULTIPOINTZ((${point.x} ${point.y} ${z}))`;
        case Qgis.WkbType.MultiPointM:
            return `MULTIPOINTM((${point.x} ${point.y} 0))`;
        case Qgis.WkbType.MultiPointZM:
            return `MULTIPOINTZM((${point.x} ${point.y} ${z} 0))`;
        default:
            return null;
        }
    }

    // --- Dialogs -------------------------------------------------------------

    InverseDialog {
        id: inverseDialog
        mainWindow: plugin.mainWindow
        tools: plugin
    }

    TraverseDialog {
        id: traverseDialog
        mainWindow: plugin.mainWindow
        tools: plugin
    }

    CurveDialog {
        id: curveDialog
        mainWindow: plugin.mainWindow
        tools: plugin
    }

    AlignmentDialog {
        id: alignmentDialog
        mainWindow: plugin.mainWindow
        tools: plugin
    }

    CutFillDialog {
        id: cutFillDialog
        mainWindow: plugin.mainWindow
        tools: plugin
    }

    PointsDialog {
        id: pointsDialog
        mainWindow: plugin.mainWindow
        tools: plugin
    }

    SettingsDialog {
        id: settingsDialog
        mainWindow: plugin.mainWindow
        tools: plugin
    }

    // Opened from QField's plugin manager.
    function configure() {
        settingsDialog.open();
    }

    // --- Live readout --------------------------------------------------------

    LiveReadout {
        id: liveReadout
        parent: plugin.mainWindow.contentItem
        tools: plugin
        positioning: plugin.positioning
        visible: false
        // Sit clear of QField's own top chrome.
        x: 10
        y: 80
        z: 100
    }

    // --- Toolbar -------------------------------------------------------------

    QfToolButtonDrawer {
        id: pluginButtons
        objectName: "cogoSurveyorButtons"
        iconSource: Qt.resolvedUrl("resources/images/cogo.svg")
        iconColor: Theme.mainColor
        bgcolor: Theme.darkGray
        round: true

        ToolbarButton {
            objectName: "inverseButton"
            iconName: "inverse"
            tooltip: qsTr("Inverse between two points")
            onTriggered: inverseDialog.open()
        }

        ToolbarButton {
            objectName: "traverseButton"
            iconName: "traverse"
            tooltip: qsTr("Traverse, closure and adjustment")
            onTriggered: traverseDialog.open()
        }

        ToolbarButton {
            objectName: "curveButton"
            iconName: "curve"
            tooltip: qsTr("Curve layout")
            onTriggered: curveDialog.open()
        }

        ToolbarButton {
            objectName: "alignmentButton"
            iconName: "alignment"
            tooltip: qsTr("Alignment, station and offset")
            onTriggered: alignmentDialog.open()
        }

        ToolbarButton {
            objectName: "cutFillButton"
            iconName: "cutfill"
            tooltip: qsTr("Cut, fill and volumes")
            onTriggered: cutFillDialog.open()
        }

        ToolbarButton {
            objectName: "pointsButton"
            iconName: "points"
            tooltip: qsTr("COGO points")
            onTriggered: pointsDialog.open()
        }

        ToolbarButton {
            objectName: "readoutButton"
            iconName: "readout"
            tooltip: qsTr("Toggle the live survey readout")
            highlighted: liveReadout.visible
            onTriggered: liveReadout.visible = !liveReadout.visible
        }
    }

    // --- Lifecycle -----------------------------------------------------------

    Component.onCompleted: {
        iface.addItemToPluginsToolbar(pluginButtons);

        // Registered once for the life of the plugin. The handler only consumes
        // a tap while a dialog is actually waiting for one, so normal map
        // interaction is untouched the rest of the time.
        if (pointHandler) {
            pointHandler.registerHandler(pointHandlerName, (point, type, interactionType) => {
                if (plugin.pendingPick === null || interactionType !== "clicked")
                    return false;
                const callback = plugin.pendingPick;
                plugin.pendingPick = null;
                try {
                    const coordinate = plugin.mapCanvas.mapSettings.screenToCoordinate(point);
                    callback(Cogo.pt(coordinate.x, coordinate.y));
                } catch (error) {
                    console.warn("COGO Surveyor: could not read the tapped coordinate - " + error);
                    plugin.toast(qsTr("That tap could not be read as a coordinate."));
                }
                return true;
            });
        } else {
            console.warn("COGO Surveyor: the map canvas point handler is unavailable; map picking is disabled.");
        }

        cogoState.restore();
    }

    Component.onDestruction: {
        if (pointHandler)
            pointHandler.deregisterHandler(pointHandlerName);
    }

    // A newly opened project carries its own COGO data.
    Connections {
        target: iface

        function onLoadProjectEnded() {
            // Clear without saving first, so the previous project's data is not
            // written over the one that just opened.
            cogoState.clearInMemory();
            cogoState.restore();
            liveReadout.visible = false;
            plugin.cancelPick();
        }
    }
}
