"use strict";

// Generates the stub QML modules that let the plugin's QML be loaded outside
// QField.
//
// These are deliberately minimal: they exist so QQmlComponent can resolve every
// type, property and singleton the plugin references, and so a load failure
// means a defect in the plugin rather than a missing import. They are not a
// simulation of QField's behaviour, and nothing here should be relied on for
// anything but the load test.

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "tests", "qml-stubs");
const QFIELD = path.join(ROOT, "org", "qfield");
const THEME = path.join(ROOT, "Theme");
const STUBS = path.join(ROOT, "stubs");

const files = {};

// --- Module manifests ------------------------------------------------------

// Everything under tests/qml-stubs/ is generated, so the qmldir files are
// written here too rather than being committed alongside the ignored output.

files[path.join(QFIELD, "qmldir")] = `module org.qfield
QfToolButton 1.0 QfToolButton.qml
QfToolButtonDrawer 1.0 QfToolButtonDrawer.qml
QfButton 1.0 QfButton.qml
QfComboBox 1.0 QfComboBox.qml
QfSwitch 1.0 QfSwitch.qml
QfMenu 1.0 QfMenu.qml
QfDialog 1.0 QfDialog.qml
CoordinateTransformer 1.0 CoordinateTransformer.qml
`;

files[path.join(THEME, "qmldir")] = `module Theme
singleton Theme 1.0 Theme.qml
`;

// --- org.qfield controls ---------------------------------------------------

files[path.join(QFIELD, "QfToolButton.qml")] = `import QtQuick
import QtQuick.Controls

// Stands in for QField's tool button: a Button plus the icon/background
// properties the real control exposes.
Button {
    property url iconSource: ""
    property color iconColor: "black"
    property color bgcolor: "transparent"
    property bool round: false
}
`;

files[path.join(QFIELD, "QfToolButtonDrawer.qml")] = `import QtQuick
import QtQuick.Controls

// A drawer of tool buttons. Children land in the default property, exactly as
// they do in the real control.
Item {
    default property alias contentChildren: holder.data

    property url iconSource: ""
    property color iconColor: "black"
    property color bgcolor: "transparent"
    property bool round: false

    implicitWidth: 40
    implicitHeight: 40

    Item {
        id: holder
    }
}
`;

files[path.join(QFIELD, "QfButton.qml")] = `import QtQuick.Controls

Button {}
`;

files[path.join(QFIELD, "QfComboBox.qml")] = `import QtQuick.Controls

ComboBox {}
`;

files[path.join(QFIELD, "QfSwitch.qml")] = `import QtQuick.Controls

Switch {}
`;

files[path.join(QFIELD, "QfMenu.qml")] = `import QtQuick.Controls

Menu {}
`;

files[path.join(QFIELD, "QfDialog.qml")] = `import QtQuick.Controls

Dialog {}
`;

// QField's CoordinateTransformer (QgsQuickCoordinateTransformer). The two stub*
// properties are test hooks standing in for what PROJ would do: the vertical
// grid shift, and the scale a project CRS with a vertical part in feet would
// put on z when the altitude transformation is not skipped.
files[path.join(QFIELD, "CoordinateTransformer.qml")] = `import QtQuick

QtObject {
    property var destinationCrs: null
    property var transformContext: null
    property bool skipAltitudeTransformation: false
    property string verticalGrid: ""
    property real deltaZ: 0

    property real stubGridShift: 0
    property real stubVerticalFactor: 1

    function transformPosition(p) {
        let z = p.z;
        if (!skipAltitudeTransformation)
            z = z * stubVerticalFactor;
        if (verticalGrid !== "")
            z = p.z + stubGridShift;
        return { "x": p.x, "y": p.y, "z": z + deltaZ };
    }
}
`;

// --- Theme -----------------------------------------------------------------

const THEME_COLORS = ["mainColor", "mainOverlayColor", "mainBackgroundColor", "mainBackgroundColorSemiOpaque", "mainTextColor", "mainTextDisabledColor", "secondaryTextColor", "controlBackgroundColor", "controlBackgroundAlternateColor", "controlBackgroundDisabledColor", "controlBorderColor", "buttonColor", "buttonBackgroundColor", "toolButtonColor", "toolButtonBackgroundColor", "groupBoxBackgroundColor", "scrollBarBackgroundColor", "goodColor", "warningColor", "errorColor", "darkGray", "darkGraySemiOpaque", "gray", "lightGray", "lightestGray", "light", "positionColor", "accuracyBad", "accuracyTolerated", "accuracyExcellent"];

const THEME_FONTS = ["defaultFont", "tinyFont", "strongFont", "titleFont", "secondaryTitleFont", "strongTitleFont", "tipFont", "strongTipFont", "resultFont", "strongResultFont"];

files[path.join(THEME, "Theme.qml")] = `pragma Singleton
import QtQuick

QtObject {
${THEME_COLORS.map(c => `    readonly property color ${c}: "#808080"`).join("\n")}

${THEME_FONTS.map(f => `    readonly property font ${f}: Qt.font({
            "pointSize": 10
        })`).join("\n\n")}

    readonly property real fontScale: 1.0
    readonly property real toolButtonSize: 40
    readonly property bool darkTheme: false

    function getThemeVectorIcon(name) {
        return "qrc:/themes/qfield/nodpi/" + name + ".svg";
    }

    function getThemeIcon(name) {
        return "qrc:/themes/qfield/nodpi/" + name + ".png";
    }
}
`;

// --- Context-property stubs -------------------------------------------------

// Instantiated by the load test and injected as context properties, matching the
// globals QField provides to a plugin.

files[path.join(STUBS, "StubIface.qml")] = `import QtQuick

QtObject {
    property QtObject window: QtObject {
        property int width: 1080
        property int height: 1920
        property QtObject contentItem: null
        property string lastToast: ""
        function displayToast(message) {
            lastToast = message;
        }
    }

    property QtObject canvas: QtObject {
        property QtObject mapSettings: QtObject {
            property var center: null
            property var extent: null
            function screenToCoordinate(point) {
                return Qt.point(0, 0);
            }
        }
        function jumpTo(point, scale) {}
    }

    property QtObject position: QtObject {
        property bool active: false
        property var positionInformation: null
        property var projectedPosition: null
        property var sourcePosition: null
        property real antennaHeight: 0
        property int elevationCorrectionMode: 0
        property QtObject coordinateTransformer: QtObject {
            property var destinationCrs: null
            property var transformContext: null
            property bool skipAltitudeTransformation: false
            property string verticalGrid: ""
        }
    }

    // QField's positioningSettings (QfPositioningSettings.qml), found by name.
    property QtObject settings: QtObject {
        property real antennaHeight: 0
        property bool antennaHeightActivated: false
        property bool skipAltitudeCorrection: false
        property string verticalGrid: ""
        property int elevationCorrectionMode: 0
    }

    property QtObject handler: QtObject {
        function registerHandler(name, callback, priority) {
            return true;
        }
        function deregisterHandler(name) {
            return true;
        }
    }

    signal loadProjectEnded

    function mainWindow() {
        return window;
    }
    function mapCanvas() {
        return canvas;
    }
    function positioning() {
        return position;
    }
    function addItemToPluginsToolbar(item) {}
    function addItemToDashboardActionsToolbar(item) {}
    function addItemToCanvasActionsToolbar(item) {}

    function findItemByObjectName(name) {
        if (name === "pointHandler")
            return handler;
        if (name === "positioningSettings")
            return settings;
        return null;
    }
}
`;

files[path.join(STUBS, "StubProject.qml")] = `import QtQuick

QtObject {
    property var crs: null
    property var transformContext: null
    property string homePath: ""
    function mapLayersByName(name) {
        return [];
    }
}
`;

files[path.join(STUBS, "StubUtils.qml")] = `import QtQuick

// Covers GeometryUtils, FeatureUtils, ExpressionContextUtils,
// CoordinateReferenceSystemUtils, LayerUtils and platformUtilities. One object
// serves them all; the load test only needs the members to exist.
QtObject {
    property var storedVariables: ({})

    function point(x, y) {
        return Qt.point(x, y);
    }
    function reprojectPoint(p, from, to) {
        return p;
    }
    function reprojectRectangle(r, from, to) {
        return r;
    }
    function createGeometryFromWkt(wkt) {
        return wkt;
    }
    function createRectangleFromPoints(a, b) {
        return null;
    }
    function createBlankFeature(fields, geometry) {
        return null;
    }
    function projectVariables(project) {
        return storedVariables;
    }
    function setProjectVariable(project, name, value) {
        storedVariables[name] = value;
    }
    function wgs84Crs() {
        return null;
    }
    function fromDescription(description) {
        return null;
    }
    function copyTextToClipboard(text) {}
    function createDir(base, name) {}
    function renameFile(from, to) {}
}
`;

for (const [file, content] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
}

console.log(`Wrote ${Object.keys(files).length} stub files under ${ROOT}`);
