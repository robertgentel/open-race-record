"use strict";

const {inlineCompiler} = require("./validators.js");

// Inline schemas are scoped to this document. A URL is descriptive metadata.
// No remote schemas are loaded, and declarations never validate themselves.
function extensionChecks(doc, report) {
  if (!doc.extensions || !Object.keys(doc.extensions).length) return;
  const checks = new Map();
  const ajv = inlineCompiler();
  function visit(node, path) {
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      if (node === doc && key === "extensions") continue;
      const field = path + "/" + key;
      if (key.startsWith("x-")) {
        if (!checks.has(key)) {
          const declaration = doc.extensions[key];
          const schema = declaration?.schema;
          let check;
          if (!declaration) report(70, field + " has no declaration");
          if (typeof schema === "object" || typeof schema === "boolean") {
            const blocked = () => report(121, key + ": inline schema not checked, because this entry point or page can't generate code");
            if (!ajv) blocked();
            else try { check = ajv.compile(schema); }
            catch (error) {
              // A page or worker can forbid generated code. The schema may be fine.
              if (error instanceof EvalError) blocked();
              else report(71, key + ": invalid inline schema: " + error.message);
            }
          }
          checks.set(key, check);
        }
        const check = checks.get(key);
        if (check) {
          try {
            if (!check(value)) report(71, field + ": " + ajv.errorsText(check.errors));
          } catch (error) {
            report(71, field + ": cannot apply inline schema: " + error.message);
          }
        }
      }
      visit(value, field);
    }
  }
  visit(doc, "");
}
module.exports = {extensionChecks};
