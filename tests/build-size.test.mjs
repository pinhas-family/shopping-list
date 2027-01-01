import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkBuildSize, BUDGET } from "../tools/check-build-size.mjs";

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), "build-size-"));
  for (const [name, size] of Object.entries(files)) {
    writeFileSync(join(dir, name), "x".repeat(size));
  }
  return dir;
}

test("build size passes under budget", () => {
  const dir = fixture({ "index.html": 1000, "sw.js": 500 });
  const result = checkBuildSize(dir, BUDGET, ["index.html", "sw.js"]);
  assert.equal(result.ok, true);
  assert.equal(result.totalBytes, 1500);
});

test("build size fails when total exceeds budget", () => {
  const dir = fixture({ "index.html": 2000, "sw.js": 2000 });
  const budget = { totalBytes: 3000, gzipBytes: 100000, singleFileBytes: 100000 };
  const result = checkBuildSize(dir, budget, ["index.html", "sw.js"]);
  assert.equal(result.ok, false);
  assert.match(result.violations.join(" "), /total/);
});

test("build size fails when one file exceeds single-file budget", () => {
  const dir = fixture({ "index.html": 5000 });
  const budget = { totalBytes: 100000, gzipBytes: 100000, singleFileBytes: 4000 };
  const result = checkBuildSize(dir, budget, ["index.html"]);
  assert.equal(result.ok, false);
  assert.match(result.violations.join(" "), /index\.html/);
});

test("real shipped files are within the current budget", () => {
  const result = checkBuildSize(process.cwd());
  assert.equal(result.ok, true, result.violations.join("; "));
  assert.ok(result.totalBytes > 0);
});
