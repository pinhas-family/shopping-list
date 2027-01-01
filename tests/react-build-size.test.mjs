import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkReactBuildSize,
  REACT_BUDGET,
} from "../tools/check-react-build-size.mjs";

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), "react-build-size-"));
  for (const [name, size] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "x".repeat(size));
  }
  return dir;
}

test("react build size measures dist and excludes lazy install assets", () => {
  const dir = fixture({
    "index.html": 1000,
    "assets/index.js": 2000,
    "install-iphone-guide.mp4": 500000,
  });
  const result = checkReactBuildSize(dir, REACT_BUDGET);
  assert.equal(result.ok, true);
  assert.equal(result.totalBytes, 3000);
  assert.deepEqual(result.lazyFiles, [
    { file: "install-iphone-guide.mp4", bytes: 500000 },
  ]);
});

test("react build size fails over budget", () => {
  const dir = fixture({ "assets/index.js": 5000 });
  const budget = { totalBytes: 3000, gzipBytes: 100000, singleFileBytes: 4000 };
  const result = checkReactBuildSize(dir, budget);
  assert.equal(result.ok, false);
  assert.match(result.violations.join(" "), /total/);
  assert.match(result.violations.join(" "), /assets\/index\.js/);
});
