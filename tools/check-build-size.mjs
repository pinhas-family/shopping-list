// Build-size budget (#44, under #21): fail CI when the shipped web files
// grow past the budget, so the app stays fast on the family's phones.
// Free, no dependencies. Run: npm run size
import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Files actually sent to the browser from this repository.
export const SHIPPED_FILES = [
  "index.html",
  "reset.html",
  "pilot.html",
  "pilot.js",
  "sw.js",
  "manifest.webmanifest",
  "firebase-config.js",
  "household-client.js",
  "voice-split.js",
  "duplicate-merge.js",
  "install-video-0.js",
  "install-video-1.js",
  "install-video-2.js",
  "install-video-3.js",
];

// Current size when set (2026-12-28): ~251KB total, ~115KB gzipped,
// largest file ~93KB. Budgets leave headroom but catch real bloat.
export const BUDGET = {
  totalBytes: 300 * 1024,
  gzipBytes: 140 * 1024,
  singleFileBytes: 120 * 1024,
};

export function measureBuildSize(rootDir, files = SHIPPED_FILES) {
  const perFile = [];
  let totalBytes = 0;
  let gzipBytes = 0;
  for (const file of files) {
    const path = join(rootDir, file);
    if (!existsSync(path)) continue;
    const data = readFileSync(path);
    const gz = gzipSync(data).length;
    perFile.push({ file, bytes: data.length, gzipBytes: gz });
    totalBytes += data.length;
    gzipBytes += gz;
  }
  return { perFile, totalBytes, gzipBytes };
}

export function checkBuildSize(rootDir, budget = BUDGET, files = SHIPPED_FILES) {
  const measured = measureBuildSize(rootDir, files);
  const violations = [];
  if (measured.totalBytes > budget.totalBytes) {
    violations.push(
      `total ${measured.totalBytes} bytes exceeds budget ${budget.totalBytes}`,
    );
  }
  if (measured.gzipBytes > budget.gzipBytes) {
    violations.push(
      `gzipped ${measured.gzipBytes} bytes exceeds budget ${budget.gzipBytes}`,
    );
  }
  for (const { file, bytes } of measured.perFile) {
    if (bytes > budget.singleFileBytes) {
      violations.push(
        `${file} ${bytes} bytes exceeds single-file budget ${budget.singleFileBytes}`,
      );
    }
  }
  return { ...measured, violations, ok: violations.length === 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rootDir = process.argv[2] || process.cwd();
  const result = checkBuildSize(rootDir);
  for (const { file, bytes, gzipBytes } of result.perFile) {
    console.log(`${file}: ${bytes} bytes (${gzipBytes} gzipped)`);
  }
  console.log(
    `Total: ${result.totalBytes} bytes (${result.gzipBytes} gzipped), ` +
      `budget ${BUDGET.totalBytes} / ${BUDGET.gzipBytes} gzipped, ` +
      `single file ${BUDGET.singleFileBytes}`,
  );
  if (!result.ok) {
    for (const violation of result.violations) console.error(`OVER BUDGET: ${violation}`);
    process.exit(1);
  }
  console.log("Build size within budget.");
}
