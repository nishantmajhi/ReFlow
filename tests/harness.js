"use strict";

// Loads js/parser.js the way index.html does -- as a classic script, into one
// global scope -- and hands back the functions it declares.
//
// parser.js exports nothing: the page reaches formatSQL and tokenizeRaw as
// globals. Running it in a node:vm context gives the tests the same globals
// without changing how the page loads it.
//
// Nothing here reads git. An earlier version also loaded parser.js out of the
// commit called "Initial commit", to show each regression test failing
// against the unfixed code; once the repository was re-created from the fixed
// code, that commit held the fix and every such test failed. See review.md,
// "Web pass, 2026-12-04".

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const PARSER = path.join(ROOT, "js", "parser.js");

function load(source, filename) {
  const ctx = vm.createContext({});
  vm.runInContext(source, ctx, { filename });
  // Top-level `const`s live in the context's lexical scope, not on the
  // context object, so read everything by evaluating its name.
  const get = (name) => vm.runInContext(name, ctx);
  return {
    formatSQL: get("formatSQL"),
    tokenizeRaw: get("tokenizeRaw"),
    tokenize: get("tokenize"),
    KEYWORDS: get("KEYWORDS"),
    source,
  };
}

let current = null;
function loadParser() {
  if (!current) current = load(fs.readFileSync(PARSER, "utf8"), PARSER);
  return current;
}

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");
}

module.exports = { ROOT, loadParser, fixture };
