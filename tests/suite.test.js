"use strict";

// The suite itself. It once loaded parser.js out of the commit called
// "Initial commit" to compare against; re-publishing the repository re-creates
// that commit from the fixed code, and 51 tests failed on a clean checkout.
// Whatever a test needs has to be in the working tree.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const TESTS = __dirname;

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return files(full);
    return e.name.endsWith(".js") ? [full] : [];
  });
}

test("no test reads git history", () => {
  for (const file of files(TESTS)) {
    if (file === __filename) continue;
    const source = fs.readFileSync(file, "utf8");
    const rel = path.relative(TESTS, file);
    assert.ok(!/["'`]git["'`]/.test(source), `${rel} runs git`);
    assert.ok(!/Initial commit/.test(source.replace(/^\s*\/\/.*$/gm, "")), `${rel} looks up a commit by subject`);
  }
});
