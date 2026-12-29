// Optional rules-module loader.
//
// PR #3 (928a4ec, merged into main as cf87fb0) landed the controller layer
// without the `src/rules/` tree it imports: `src/controller/index.js` and
// `action-handlers.js` statically imported 19 rules modules that are not in
// this repository on any branch, so importing the controller crashed with
// ERR_MODULE_NOT_FOUND and no test could run.
//
// This loader makes that missing dependency explicit instead of fatal at
// import time: a present rules module is loaded normally; an absent one
// yields `null`, and call sites must check and return
// `missingRulesError(name)`. No stub rules are substituted — movement,
// combat, deployment, etc. report the missing module rather than
// fabricating a result. See docs/prompt-audit.md (2026-12-29 correction).

/**
 * Load `../rules/<name>.js` if it exists in this repo, else return null.
 * @param {string} name - rules module name without extension, e.g. 'combat'
 * @returns {Promise<object|null>}
 */
export async function loadOptionalRulesModule(name) {
  try {
    return await import(`../rules/${name}.js`);
  } catch {
    return null;
  }
}

/**
 * Load several optional rules modules by name.
 * @param {string[]} names
 * @returns {Promise<object[]>} parallel to `names`; null where missing
 */
export async function loadOptionalRulesModules(names) {
  return Promise.all(names.map((name) => loadOptionalRulesModule(name)));
}

/**
 * Human-readable error for a rules-dependent action whose module is absent.
 * @param {string} name
 * @returns {string}
 */
export function missingRulesError(name) {
  return (
    `Rules module missing: src/rules/${name}.js is not present in this build. ` +
    `Restore src/rules/${name}.js to enable this action.`
  );
}

/**
 * Build a status map { name: 'present' | 'missing' } for diagnostics/tests.
 * @param {string[]} names
 * @param {object[]} modules parallel to `names`
 * @returns {Record<string, string>}
 */
export function rulesStatusOf(names, modules) {
  const status = {};
  names.forEach((name, i) => {
    status[name] = modules[i] ? 'present' : 'missing';
  });
  return status;
}
