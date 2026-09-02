"use strict";

// Generates the plugin's toolbar icons. They are plain stroked SVGs sized to
// QField's 24px tool button grid, drawn in currentColor so QfToolButton's
// iconColor tints them.

const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "qfield-cogo-surveyor", "resources", "images");

const wrap = body => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
${body}
</svg>
`;

const icons = {
  // Surveyor's tripod and target: the plugin itself.
  "cogo": `  <circle cx="12" cy="5.5" r="2.5"/>
  <path d="M12 8v3"/>
  <path d="M12 11 5 21"/>
  <path d="M12 11l7 10"/>
  <path d="M12 11v10"/>
  <path d="M8.4 17h7.2"/>`,

  // Two points joined by a measured line: inverse.
  "inverse": `  <circle cx="5" cy="19" r="2"/>
  <circle cx="19" cy="5" r="2"/>
  <path d="M6.5 17.5 17.5 6.5"/>
  <path d="M13 4h6v6" opacity="0.55"/>`,

  // A chain of legs closing on itself: traverse.
  "traverse": `  <circle cx="4" cy="18" r="1.6"/>
  <circle cx="10" cy="6" r="1.6"/>
  <circle cx="19" cy="11" r="1.6"/>
  <circle cx="14" cy="20" r="1.6"/>
  <path d="M4.7 16.5 9.3 7.5"/>
  <path d="M11.4 6.9 17.6 10.2"/>
  <path d="M18.4 12.5 15 18.6"/>
  <path d="M12.5 19.8 5.5 18.3" stroke-dasharray="2 2"/>`,

  // Tangent, arc and radius: curve layout.
  "curve": `  <path d="M4 20V9a5 5 0 0 1 5-5h11"/>
  <circle cx="9" cy="9" r="1.4"/>
  <path d="M9 9 4 9" stroke-dasharray="2 2" opacity="0.6"/>
  <path d="M9 9v-5" stroke-dasharray="2 2" opacity="0.6"/>`,

  // Centreline with offset ticks: alignment and station/offset.
  "alignment": `  <path d="M3 12h18"/>
  <path d="M6 8v8"/>
  <path d="M12 8v8"/>
  <path d="M18 8v8"/>
  <path d="M3 5h18" opacity="0.45" stroke-dasharray="3 2"/>
  <path d="M3 19h18" opacity="0.45" stroke-dasharray="3 2"/>`,

  // Existing ground crossing a design grade: cut and fill.
  "cutfill": `  <path d="M3 16h18"/>
  <path d="M3 19 9 8l5 6 7-9" />
  <path d="M9 8v8" opacity="0.5" stroke-dasharray="2 2"/>
  <path d="M18 4.5V16" opacity="0.5" stroke-dasharray="2 2"/>`,

  // A numbered stake: the point store.
  "points": `  <circle cx="12" cy="9" r="3"/>
  <path d="M12 12v9"/>
  <path d="M5 6.5 12 3l7 3.5"/>
  <path d="M9 21h6"/>`,

  // A live gauge: the real-time readout.
  "readout": `  <path d="M4 17a8 8 0 1 1 16 0"/>
  <path d="M12 17 16 11"/>
  <circle cx="12" cy="17" r="1.4"/>
  <path d="M4 20h16"/>`
};

fs.mkdirSync(OUT, { recursive: true });
for (const [name, body] of Object.entries(icons))
  fs.writeFileSync(path.join(OUT, `${name}.svg`), wrap(body), "utf8");

console.log(`Wrote ${Object.keys(icons).length} icons to ${OUT}`);
