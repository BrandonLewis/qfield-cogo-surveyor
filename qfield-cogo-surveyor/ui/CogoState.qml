import QtQuick

import org.qfield
import Theme

import "../cogo/Cogo.js" as Cogo
import "../cogo/Alignment.js" as Alignment
import "../cogo/Grade.js" as Grade

/**
 * Shared survey state for the whole plugin: the stored COGO points, the active
 * alignment, the design profile and template, and the user's unit/display
 * preferences.
 *
 * Everything here is persisted into QGIS project variables so a crew picks up
 * exactly where they left off when the project is reopened, and so the data
 * travels with the project through QFieldCloud.
 */
Item {
    id: cogoState

    objectName: "cogoState"

    // --- Preferences -------------------------------------------------------

    // "ft" (US survey feet), "ift" (international feet) or "m". "ft" was the
    // only foot before 0.2.0, so a saved "ft" keeps meaning US survey feet.
    // Volumes report cubic yards only when working in feet.
    property string units: "ft"
    readonly property bool isFeet: Cogo.isFeet(units)
    property real stationInterval: isFeet ? 100 : 1000
    property real stakeoutInterval: isFeet ? 50 : 20
    // Cut/fill inside this band reads ON GRADE rather than a stray hundredth.
    property real gradeTolerance: isFeet ? 0.02 : 0.005
    // Warn when the GNSS horizontal accuracy is worse than this.
    property real accuracyWarning: isFeet ? 0.16 : 0.05
    // The plugin's own rod/pole height, in survey units. Used only while
    // QField's antenna height is off; see `rod` in main.qml.
    property real antennaHeight: 0.0

    // "US ft", "ft" or "m": every readout says which foot.
    readonly property string distanceUnit: Cogo.unitLabel(units)
    readonly property string volumeUnit: isFeet ? "cy" : "m³"

    // --- Data --------------------------------------------------------------

    // Stored points: [{ name, x, y, z, desc }]
    property var points: []

    // Alignment PIs as entered: [{ x, y, radius }]
    property var alignmentPIs: []
    property real alignmentStartStation: 0
    property string alignmentName: ""
    // Solved alignment, rebuilt whenever the PIs change. Null when undefined.
    property var alignment: null
    property var alignmentWarnings: []

    // Design profile PVIs: [{ station, elevation, curveLength }]
    property var profilePVIs: []
    property var profile: null
    property var profileErrors: []

    // Cross-section template: { left: [{width, slope}], right: [...] }
    property var template: ({
            "left": [],
            "right": []
        })

    // Flat design elevation, used when no profile is defined.
    property real flatDesignElevation: 0
    // "none" | "flat" | "profile"
    property string designMode: "none"

    readonly property bool hasAlignment: alignment !== null && alignment.elements.length > 0
    readonly property bool hasDesign: designMode === "flat" || (designMode === "profile" && profile !== null && profile.pvis.length >= 2)

    // --- Derived rebuilds --------------------------------------------------

    function rebuildAlignment() {
        if (!alignmentPIs || alignmentPIs.length < 2) {
            alignment = null;
            alignmentWarnings = [];
        } else {
            const built = Alignment.fromPIs(alignmentPIs, alignmentStartStation);
            alignment = built.elements.length > 0 ? built : null;
            alignmentWarnings = built.warnings;
        }
    }

    function rebuildProfile() {
        if (!profilePVIs || profilePVIs.length < 2) {
            profile = null;
            profileErrors = [];
        } else {
            const built = Grade.buildProfile(profilePVIs);
            profile = built.pvis.length >= 2 ? built : null;
            profileErrors = built.errors;
        }
    }

    // Design elevation under a map point, using whichever design is active.
    // Returns null when no design surface can answer for that location.
    function designElevationAt(point) {
        if (designMode === "flat")
            return flatDesignElevation;
        if (designMode !== "profile" || profile === null || !hasAlignment)
            return null;
        const so = Alignment.stationOffset(alignment, point);
        if (!so)
            return null;
        return Grade.designElevation(profile, template, so.station, so.offset);
    }

    // --- Point store -------------------------------------------------------

    // `rod`, for a GNSS shot, is { rodHeight, rodHeightSource } from
    // currentPosition(): which rod height came off, and whether it was QField's
    // antenna height ("qfield") or the plugin's own ("plugin").
    function addPoint(point, name, desc, rod) {
        const list = points.slice();
        const finalName = (name && String(name).trim() !== "") ? String(name).trim() : nextPointName();
        list.push({
            "name": finalName,
            "x": point.x,
            "y": point.y,
            "z": (point.z === undefined || point.z === null) ? null : point.z,
            "desc": desc || "",
            "rodHeight": rod ? rod.rodHeight : null,
            "rodHeightSource": rod ? rod.rodHeightSource : ""
        });
        points = list;
        save();
        return finalName;
    }

    function removePoint(index) {
        if (index < 0 || index >= points.length)
            return;
        const list = points.slice();
        list.splice(index, 1);
        points = list;
        save();
    }

    function clearPoints() {
        points = [];
        save();
    }

    // Numeric point names auto-increment; anything else is left alone.
    function nextPointName() {
        let highest = 0;
        for (const p of points) {
            const n = parseInt(p.name, 10);
            if (!isNaN(n) && n > highest)
                highest = n;
        }
        return String(highest + 1);
    }

    function pointByName(name) {
        for (const p of points) {
            if (p.name === name)
                return Cogo.pt(p.x, p.y, p.z);
        }
        return null;
    }

    function pointsAsCsv() {
        let out = "name,northing,easting,elevation,description,units,rod_height,rod_height_source\n";
        for (const p of points) {
            const rodHeight = (p.rodHeight === undefined || p.rodHeight === null) ? "" : p.rodHeight;
            out += `${p.name},${p.y},${p.x},${p.z === null ? "" : p.z},"${String(p.desc).replace(/"/g, '""')}",${distanceUnit},${rodHeight},${p.rodHeightSource || ""}\n`;
        }
        return out;
    }

    // --- Persistence -------------------------------------------------------

    readonly property string variableName: "cogo_surveyor_state"

    function serialise() {
        return JSON.stringify({
            "version": 1,
            "units": units,
            "stationInterval": stationInterval,
            "stakeoutInterval": stakeoutInterval,
            "gradeTolerance": gradeTolerance,
            "accuracyWarning": accuracyWarning,
            "antennaHeight": antennaHeight,
            "points": points,
            "alignmentName": alignmentName,
            "alignmentPIs": alignmentPIs,
            "alignmentStartStation": alignmentStartStation,
            "profilePVIs": profilePVIs,
            "template": template,
            "designMode": designMode,
            "flatDesignElevation": flatDesignElevation
        });
    }

    // Saving is best-effort: a project opened read-only, or none open at all,
    // must not take the plugin down. The state stays live in memory either way.
    function save() {
        try {
            const payload = serialise();
            ExpressionContextUtils.setProjectVariable(qgisProject, variableName, payload);
            const projectInfo = iface.findItemByObjectName("projectInfo");
            if (projectInfo)
                projectInfo.saveVariable(variableName, payload);
        } catch (error) {
            console.warn("COGO Surveyor: could not persist state - " + error);
        }
    }

    function restore() {
        let payload = "";
        try {
            const variables = ExpressionContextUtils.projectVariables(qgisProject);
            payload = variables[variableName];
        } catch (error) {
            console.warn("COGO Surveyor: could not read project variables - " + error);
            return false;
        }
        if (payload === undefined || payload === null || payload === "")
            return false;

        try {
            const data = JSON.parse(payload);
            units = Cogo.normaliseUnits(data.units);
            if (data.stationInterval !== undefined)
                stationInterval = data.stationInterval;
            if (data.stakeoutInterval !== undefined)
                stakeoutInterval = data.stakeoutInterval;
            if (data.gradeTolerance !== undefined)
                gradeTolerance = data.gradeTolerance;
            if (data.accuracyWarning !== undefined)
                accuracyWarning = data.accuracyWarning;
            if (data.antennaHeight !== undefined)
                antennaHeight = data.antennaHeight;
            points = data.points || [];
            alignmentName = data.alignmentName || "";
            alignmentPIs = data.alignmentPIs || [];
            alignmentStartStation = data.alignmentStartStation || 0;
            profilePVIs = data.profilePVIs || [];
            template = data.template || {
                "left": [],
                "right": []
            };
            designMode = data.designMode || "none";
            flatDesignElevation = data.flatDesignElevation || 0;
            rebuildAlignment();
            rebuildProfile();
            return true;
        } catch (error) {
            console.warn("COGO Surveyor: stored state could not be read - " + error);
            return false;
        }
    }

    // Drop everything held in memory WITHOUT writing to the project. Used when a
    // different project is loading: the outgoing project's data must not be
    // saved over the incoming one.
    function clearInMemory() {
        points = [];
        alignmentPIs = [];
        alignmentName = "";
        alignmentStartStation = 0;
        alignment = null;
        alignmentWarnings = [];
        profilePVIs = [];
        profile = null;
        profileErrors = [];
        template = {
            "left": [],
            "right": []
        };
        designMode = "none";
        flatDesignElevation = 0;
    }

    // Everything the plugin holds, cleared and persisted. Used when the user
    // deliberately starts a fresh job.
    function reset() {
        points = [];
        alignmentPIs = [];
        alignmentName = "";
        alignmentStartStation = 0;
        alignment = null;
        alignmentWarnings = [];
        profilePVIs = [];
        profile = null;
        profileErrors = [];
        template = {
            "left": [],
            "right": []
        };
        designMode = "none";
        flatDesignElevation = 0;
        save();
    }

    // --- Formatting helpers ------------------------------------------------

    function formatDistance(value, decimals) {
        if (value === null || value === undefined || !isFinite(value))
            return "--";
        return value.toFixed(decimals === undefined ? 2 : decimals) + " " + distanceUnit;
    }

    function formatStation(value) {
        return Cogo.formatStation(value, 2, stationInterval);
    }

    function formatAngle(value) {
        return Cogo.formatDms(value, 1);
    }
}
