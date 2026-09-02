"use strict";

// Loads the plugin's QML JavaScript resources into Node so the survey maths can
// be unit tested without QField in the loop.
//
// QML JS resources use two directives Node does not understand:
//   .pragma library          -> shared, stateless library semantics
//   .import "Other.js" as X  -> namespace import of a sibling resource
//
// Both are stripped/translated here. Everything else is executed verbatim, so
// the code these tests exercise is the same code QField's QML engine runs.
//
// The script is evaluated in Node's own realm (not a vm sandbox) so the objects
// and arrays it returns are ordinary Node values that deepStrictEqual can
// compare. A QML JS library exposes every top-level declaration to its
// importers; that is reproduced by collecting the top-level `function` and
// `var` names and returning them as the namespace.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const COGO_DIR = path.join(__dirname, "..", "qfield-cogo-surveyor", "cogo");

// Top-level declarations in these files always start at column 0.
const TOP_LEVEL_FUNCTION = /^function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
const TOP_LEVEL_VAR = /^var\s+([A-Za-z_$][\w$]*)\s*=/gm;

const cache = new Map();

function collectDeclarations(source) {
  const names = new Set();
  for (const re of [TOP_LEVEL_FUNCTION, TOP_LEVEL_VAR]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(source)) !== null)
      names.add(m[1]);
  }
  return [...names];
}

function loadModule(fileName) {
  if (cache.has(fileName))
    return cache.get(fileName);

  const filePath = path.join(COGO_DIR, fileName);
  const raw = fs.readFileSync(filePath, "utf8");

  const imports = [];
  const bodyLines = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith(".pragma")) {
      bodyLines.push("");
      continue;
    }
    const m = trimmed.match(/^\.import\s+"([^"]+)"\s+as\s+([A-Za-z_$][\w$]*)$/);
    if (m) {
      imports.push({ file: m[1], alias: m[2] });
      bodyLines.push("");
      continue;
    }
    bodyLines.push(line);
  }

  const body = bodyLines.join("\n");
  const exported = collectDeclarations(body);
  if (exported.length === 0)
    throw new Error(`No top-level declarations found in ${fileName}; the loader would export nothing.`);

  const params = imports.map(i => i.alias);
  const returnLiteral = exported.map(n => `${n}: ${n}`).join(", ");
  const wrapper = `(function (${params.join(", ")}) {\n${body}\n;return { ${returnLiteral} };\n})`;

  const factory = vm.runInThisContext(wrapper, { filename: filePath });
  const args = imports.map(i => loadModule(i.file));
  const namespace = factory(...args);

  cache.set(fileName, namespace);
  return namespace;
}

module.exports = { loadModule, COGO_DIR };
