// Functions passed to chrome.scripting.executeScript are serialized with toString() and run inside the
// job board page. They cannot see the module they were written in, so any reference to a module-level
// helper or import fails only at runtime in the browser. This test finds such references statically.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import ts from "typescript";
import { loadWorker } from "./support/worker.mjs";
import { readJobPage } from "../src/job-boards/capture.mjs";
import { readKalibrrApplications, readLinkedInTrackerJobs } from "../src/job-boards/readers.mjs";
import { readKalibrrPostingLocation } from "../src/job-boards/board-readers.mjs";
import { readIndeedFields } from "../src/job-boards/indeed-posting.mjs";

await loadWorker();
const { readGlintsCaptureDetails } = await import("../src/background/worker.mjs");

const injected = {
  readJobPage,
  readKalibrrApplications,
  readLinkedInTrackerJobs,
  readKalibrrPostingLocation,
  readIndeedFields,
  readGlintsCaptureDetails,
};

// Page globals the functions may use in addition to the JavaScript built-ins Node also has.
const pageGlobals = new Set([
  "document",
  "location",
  "window",
  "history",
  "navigator",
  "performance",
  "DOMParser",
  "HTMLElement",
  "Node",
  "getComputedStyle",
  "MutationObserver",
  "_rootProps",
]);

function declaredNames(node, names = new Set()) {
  const addBinding = (name) => {
    if (ts.isIdentifier(name)) names.add(name.text);
    else for (const element of name.elements) if (!ts.isOmittedExpression(element)) addBinding(element.name);
  };
  if (ts.isVariableDeclaration(node) || ts.isParameter(node)) addBinding(node.name);
  if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node)) && node.name) {
    names.add(node.name.text);
  }
  if (ts.isCatchClause(node) && node.variableDeclaration) addBinding(node.variableDeclaration.name);
  // forEachChild stops at the first truthy return value, so the callback must not return the set.
  ts.forEachChild(node, (child) => {
    declaredNames(child, names);
  });
  return names;
}

function isReference(identifier) {
  const parent = identifier.parent;
  if ((ts.isPropertyAccessExpression(parent) || ts.isPropertyAccessChain?.(parent)) && parent.name === identifier) {
    return false;
  }
  if ((ts.isPropertyAssignment(parent) || ts.isMethodDeclaration(parent)) && parent.name === identifier) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === identifier) return false;
  if (ts.isLabeledStatement(parent) || ts.isBreakOrContinueStatement(parent)) return false;
  return true;
}

/** Names a function reads that it neither declares nor gets from the page or the language. */
function freeIdentifiers(fn) {
  const source = ts.createSourceFile("injected.js", "(" + fn.toString() + ")", ts.ScriptTarget.Latest, true);
  const declared = declaredNames(source);
  const free = new Set();
  const visit = (node) => {
    if (ts.isIdentifier(node) && isReference(node)) {
      const name = node.text;
      if (!declared.has(name) && !pageGlobals.has(name) && !(name in globalThis) && name !== "arguments") {
        free.add(name);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...free];
}

for (const [name, fn] of Object.entries(injected)) {
  test(name + " only uses its own code and page globals", () => {
    assert.deepEqual(freeIdentifiers(fn), []);
  });
}

test("the free-identifier check catches a reference to a module helper", () => {
  const helper = () => 1;
  assert.deepEqual(
    freeIdentifiers(() => helper()),
    ["helper"],
  );
});

test("every function passed to executeScript is checked here", async () => {
  const files = (await readdir("src", { recursive: true })).filter((file) => /\.(m?js|ts)$/.test(file));
  const passed = new Set();
  for (const file of files) {
    const text = await readFile(join("src", file), "utf8");
    for (const match of text.matchAll(
      /\bfunc:\s*([A-Za-z_$][\w$]*)|(?<!function )scriptResult\(\s*\w+,\s*([A-Za-z_$][\w$]*)/g,
    )) {
      passed.add(match[1] ?? match[2]);
    }
  }
  // Every injected function must be listed above, and every listed function must still be injected.
  assert.deepEqual([...passed].sort(), Object.keys(injected).sort());
});
