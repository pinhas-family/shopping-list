// Install-guide videos/posters are binary. The GitHub connector used for
// this repository uploads UTF-8 text only, so the exact bytes are kept in
// app/assets/*.b64 and restored into app/public before dev/build.
// The hashes below are the live files published on 2026-12-29 (#75).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");

export const INSTALL_ASSETS = {
  "install-android-guide.mp4":
    "443bedf51c5eed3a7a919c8aa6b9d5b34572fd5cb660c58c4229907788038ccd",
  "install-android-guide.png":
    "f3c9dec94a4cbf009c597edc92651cc97ccba697e61922685db7ed3129f0786f",
  "install-iphone-guide.mp4":
    "d78523f4020c8041b6b737494251a16a0d047c194b8342b7d939a77ed38c0ed6",
  "install-iphone-guide.png":
    "0200af7cb76b0b8e6ac333533ac5455a63aa1f53f85318be9378ed720ea6e70f",
};

export function prepareAssets(rootDir = appDir) {
  const publicDir = join(rootDir, "public");
  mkdirSync(publicDir, { recursive: true });
  for (const [name, expectedHash] of Object.entries(INSTALL_ASSETS)) {
    const encoded = readFileSync(join(rootDir, "assets", `${name}.b64`), "utf8");
    const bytes = Buffer.from(encoded.replace(/\s+/g, ""), "base64");
    const hash = createHash("sha256").update(bytes).digest("hex");
    if (hash !== expectedHash) {
      throw new Error(`${name}: sha256 mismatch (${hash} != ${expectedHash})`);
    }
    writeFileSync(join(publicDir, name), bytes);
  }
  return Object.keys(INSTALL_ASSETS);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = prepareAssets();
  console.log(`Prepared install assets: ${names.join(", ")}`);
}
