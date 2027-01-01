// React build-size budget (#87): measure the real Vite output in app/dist,
// not the legacy shipped files. Install-guide videos/posters are lazy assets
// opened only from the install dialog, so they are reported separately and
// excluded from the initial-load budget.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const LAZY_INSTALL_ASSETS = new Set([
  "install-android-guide.mp4",
  "install-android-guide.png",
  "install-iphone-guide.mp4",
  "install-iphone-guide.png",
]);

// Set from the live build moved into the repository on 2026-12-31, with
// headroom for small features but not for a bloated bundle.
export const REACT_BUDGET = {
  totalBytes: 900 * 1024,
  gzipBytes: 300 * 1024,
  singleFileBytes: 800 * 1024,
};

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

export function measureReactBuildSize(distDir) {
  if (!existsSync(distDir)) {
    throw new Error(`React build output not found: ${distDir} (run npm run build first)`);
  }
  const perFile = [];
  const lazyFiles = [];
  let totalBytes = 0;
  let gzipBytes = 0;
  for (const path of walk(distDir).sort()) {
    const file = relative(distDir, path);
    const bytes = statSync(path).size;
    if (LAZY_INSTALL_ASSETS.has(file)) {
      lazyFiles.push({ file, bytes });
      continue;
    }
    const gz = gzipSync(readFileSync(path)).length;
    perFile.push({ file, bytes, gzipBytes: gz });
    totalBytes += bytes;
    gzipBytes += gz;
  }
  return { perFile, lazyFiles, totalBytes, gzipBytes };
}

export function checkReactBuildSize(distDir, budget = REACT_BUDGET) {
  const measured = measureReactBuildSize(distDir);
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
  const distDir = process.argv[2] || join(process.cwd(), "app", "dist");
  const result = checkReactBuildSize(distDir);
  for (const { file, bytes, gzipBytes } of result.perFile) {
    console.log(`${file}: ${bytes} bytes (${gzipBytes} gzipped)`);
  }
  for (const { file, bytes } of result.lazyFiles) {
    console.log(`${file}: ${bytes} bytes (lazy install asset, excluded)`);
  }
  console.log(
    `React total: ${result.totalBytes} bytes (${result.gzipBytes} gzipped), ` +
      `budget ${REACT_BUDGET.totalBytes} / ${REACT_BUDGET.gzipBytes} gzipped, ` +
      `single file ${REACT_BUDGET.singleFileBytes}`,
  );
  if (!result.ok) {
    for (const violation of result.violations) console.error(`OVER BUDGET: ${violation}`);
    process.exit(1);
  }
  console.log("React build size within budget.");
}
