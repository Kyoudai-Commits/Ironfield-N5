#!/usr/bin/env node
// Bundle the ESM rules engine (src/rules/*.js) into a single classic
// <script> that runs inside Ironfield's sandboxed guest iframe.
//
// The guest is a classic script (no import/export). The rules modules are
// ES modules that only import each other via relative './x.js' specifiers,
// use `import * as X`, named imports, `export {...}` re-exports, and one
// `import.meta`. There are no dynamic imports and no top-level await, so a
// dependency-ordered transform is safe:
//
//   * every module becomes an IIFE `(function(NS){ ... })(N5Rules['key'])`
//     so cross-module same-named top-level declarations never collide;
//   * `import * as X from './y.js'`  ->  `const X = N5Rules['y'];`
//   * `import {a, b as c} from './y.js'` -> `const a = N5Rules['y'].a; ...`
//   * `export` keywords are stripped; exported names are attached to NS.
//   * `import.meta` -> ({url:'n5rules-bundle'}).
//
// Output: build/n5-rules.js  (assigned to globalThis.window.N5Rules).

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES_DIR = join(ROOT, 'src', 'rules');
const OUT_DIR = join(ROOT, 'build');
const OUT_FILE = join(OUT_DIR, 'n5-rules.js');

const keyOf = (spec) => spec.replace(/^\.\//, '').replace(/\.js$/, '');

function parseImports(code) {
  const imports = []; // { alias, key, binding }
  const re = /^\s*import\s+(?:(\*\s+as\s+([A-Za-z_$][\w$]*))|([A-Za-z_$][\w$]*)\s*,?\s*|\{([^}]*)\})\s+from\s+['"](\.\/[\w.-]+\.js)['"];?/gm;
  let m;
  while ((m = re.exec(code))) {
    const nsAlias = m[2];
    const defAlias = m[3];
    const named = m[4];
    const spec = m[5];
    const key = keyOf(spec);
    if (nsAlias) {
      imports.push({ alias: nsAlias, key, binding: null });
    } else if (defAlias) {
      imports.push({ alias: defAlias, key, binding: '__default' });
    } else if (named) {
      for (const part of named.split(',')) {
        const t = part.trim();
        if (!t) continue;
        const [local, aliasName] = t.split(/\s+as\s+/);
        imports.push({ alias: (aliasName || local).trim(), key, binding: local.trim() });
      }
    }
  }
  // `export { a, b as c } from './x.js'` — re-export: import into this module.
  const reRe = /export\s*\{([^}]+)\}\s*from\s*['"](\.\/[\w.-]+\.js)['"]/g;
  while ((m = reRe.exec(code))) {
    const key = keyOf(m[2]);
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t) continue;
      const [local, aliasName] = t.split(/\s+as\s+/);
      imports.push({ alias: (aliasName || local).trim(), key, binding: local.trim() });
    }
  }
  // `export * as X from './x.js'` — namespace re-export: import whole module.
  const reNs = /export\s*\*\s*as\s+([A-Za-z_$][\w$]*)\s+from\s*['"](\.\/[\w.-]+\.js)['"]/g;
  while ((m = reNs.exec(code))) {
    imports.push({ alias: m[1], key: keyOf(m[2]), binding: null });
  }
  return imports;
}

// Collect top-level declarator names from an `export const/let/var ...`
// initializer, ignoring names that appear inside parentheses/brackets
// (i.e. function parameters like `(p, t, pad = 0)`).
function declaratorNames(src) {
  const names = [];
  let depth = 0;
  let expectName = true;
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '(' || c === '[' || c === '{') { depth++; expectName = false; i++; continue; }
    if (c === ')' || c === ']' || c === '}') { depth--; expectName = false; i++; continue; }
    if (depth === 0 && c === ',') { expectName = true; i++; continue; }
    if (expectName && depth === 0 && /[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < n && /[\w$]/.test(src[j])) j++;
      const name = src.slice(i, j);
      let k = j;
      while (k < n && /\s/.test(src[k])) k++;
      if (src[k] === '=') names.push(name);
      expectName = false;
      i = j;
      continue;
    }
    i++;
  }
  return names;
}

function parseExports(code) {
  const exports = {}; // localName -> exportName
  // export { a, b as c }
  const reBlock = /export\s*\{([^}]+)\}/g;
  let m;
  while ((m = reBlock.exec(code))) {
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t) continue;
      const [local, aliasName] = t.split(/\s+as\s+/);
      exports[(aliasName || local).trim()] = local.trim();
    }
  }
  // export (async )?(function|class|const|let|var) NAME
  const reDecl = /export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g;
  while ((m = reDecl.exec(code))) exports[m[1]] = m[1];
  // export const A = .., B = .., C = ..  (multi-name, depth-aware)
  const reConst = /export\s+const\s+([A-Za-z_$][\w$]*)([\s\S]*?)(?:;|$)/g;
  while ((m = reConst.exec(code))) {
    for (const name of declaratorNames(m[1] + m[2])) exports[name] = name;
  }
  // export default
  if (/export\s+default/.test(code)) exports.__default = '__default';
  return exports;
}

function stripModuleSyntax(code) {
  let out = code.replace(/import\.meta/g, "({url:'n5rules-bundle'})");
  // Remove import statements entirely (single- or multi-line). Anchored
  // to line starts and bounded by ';' so prose in comments (e.g.
  // army-importer.js JSDoc "summary of an import result … from …")
  // can never be eaten across statements.
  out = out.replace(/^[ \t]*import[ \t]+[^;]*?from\s+['"]\.?\/[\w.-]+\.js['"];?/gm, '');
  // Remove `export { ... };`, `export { ... } from './x.js';`, and
  // `export * as X from './x.js';` / `export * from './x.js';` blocks.
  out = out.replace(/^[ \t]*export\s*\{[^}]*\}\s*(?:from\s*['"]\.?\/[\w.-]+\.js['"])?\s*;?/gm, '');
  out = out.replace(/^[ \t]*export\s*\*\s*(?:as\s+[A-Za-z_$][\w$]*)?\s*from\s*['"]\.?\/[\w.-]+\.js['"];?/gm, '');
  // `export default` -> a default-binding assignment.
  out = out.replace(/^([ \t]*)export[ \t]+default[ \t]+/gm, '$1var __default = ');
  // Strip the `export` keyword from declarations, keeping the keyword.
  out = out.replace(
    /^([ \t]*)export\s+(async\s+)?(function|class|const|let|var)\b/gm,
    (m, indent, asyncPart, keyword) => indent + (asyncPart ? asyncPart : '') + keyword
  );
  // Safety net: a leftover module statement means the transform missed
  // a shape — fail loudly instead of emitting a silently broken bundle.
  if (/^[ \t]*(import|export)\s/m.test(out)) {
    const bad = out.split('\n').find((l) => /^[ \t]*(import|export)\s/.test(l));
    throw new Error('bundle_rules: leftover module statement after strip: ' + bad.trim().slice(0, 120));
  }
  return out;
}

function build() {
  const files = readdirSync(RULES_DIR).filter((f) => f.endsWith('.js'));
  const modules = {};
  for (const f of files) {
    const key = f.replace(/\.js$/, '');
    const code = readFileSync(join(RULES_DIR, f), 'utf8');
    modules[key] = { key, code, imports: parseImports(code), exports: parseExports(code) };
  }

  // Topological sort (dependencies first).
  const order = [];
  const seen = new Set();
  const visiting = new Set();
  function visit(key) {
    if (seen.has(key)) return;
    if (visiting.has(key)) throw new Error(`Cycle detected at module '${key}'`);
    visiting.add(key);
    for (const imp of modules[key].imports) {
      if (modules[imp.key]) visit(imp.key);
    }
    visiting.delete(key);
    seen.add(key);
    order.push(key);
  }
  for (const key of Object.keys(modules)) visit(key);

  const parts = [];
  parts.push('// Ironfield N5 rules engine bundle (built by scripts/bundle_rules.mjs).');
  parts.push('// Classic script: exposes window.N5Rules = { engine, combat, states, movement, ... }.');
  parts.push('(function (global) {');
  parts.push('  const N5Rules = global.N5Rules = global.N5Rules || {};');

  for (const key of order) {
    const mod = modules[key];
    const inject = mod.imports
      .map((imp) => {
        if (imp.binding === null) return `    const ${imp.alias} = N5Rules['${imp.key}'];`;
        return `    const ${imp.alias} = N5Rules['${imp.key}']${imp.binding === '__default' ? '.__default' : '.' + imp.binding};`;
      })
      .join('\n');
    const body = stripModuleSyntax(mod.code);
    const trailer = Object.entries(mod.exports)
      .map(([exportName, localName]) => `    NS['${exportName}'] = ${localName};`)
      .join('\n');
    parts.push(`  (function (NS) {\n${inject}\n${body}\n${trailer}\n  })(N5Rules['${key}'] = N5Rules['${key}'] || {});`);
  }

  parts.push('  if (typeof global.console !== "undefined") {');
  parts.push('    global.console.log("[N5Rules] engine bundle ready: " + Object.keys(N5Rules).join(", "));');
  parts.push('  }');
  parts.push('})(typeof window !== "undefined" ? window : globalThis);');

  const out = parts.join('\n');
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT_FILE, out, 'utf8');
  const modCount = order.length;
  const symCount = Object.values(modules).reduce((n, m) => n + Object.keys(m.exports).length, 0);
  process.stdout.write(`bundled ${modCount} modules, ${symCount} exported symbols -> ${OUT_FILE} (${out.length} bytes)\n`);
  return { OUT_FILE, modCount, symCount };
}

build();
