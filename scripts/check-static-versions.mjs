// Guards the immutable browser cache of /community/rnc/*.js|css?v=<version>.
//
// next.config.ts serves those URLs with `max-age=31536000, immutable`, so a file
// whose bytes change while its `?v=` string stays the same would stay stale in
// every browser that already has it. This script records a content hash per
// `file?v=version` in lib/community-static-versions.json and fails when the same
// key now points at different bytes. New or retired versions are recorded
// automatically, so the normal workflow (edit file, bump ?v=) needs no extra step.
import { createHash } from "node:crypto";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const assetDir = join(root, "public", "community", "rnc");
const manifestPath = join(root, "lib", "community-static-versions.json");
// Files that name rnc scripts/styles: HTML pages, the page route and JS loaders.
const scanRoots = ["community-pages", "app/community", "public/community"];
const reference = /([a-z0-9-]+\.(?:js|css))\?v=([A-Za-z0-9._-]+)/g;

async function* walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.(?:html|js|css|ts)$/.test(entry.name)) yield path;
  }
}

const hashCache = new Map();
async function hashOf(file) {
  if (!hashCache.has(file)) {
    const text = (await readFile(join(assetDir, file), "utf8")).replace(/\r\n/g, "\n");
    hashCache.set(file, createHash("sha256").update(text).digest("hex").slice(0, 16));
  }
  return hashCache.get(file);
}

const current = {};
for (const scanRoot of scanRoots) {
  for await (const path of walk(join(root, scanRoot))) {
    const text = await readFile(path, "utf8");
    for (const [, file, version] of text.matchAll(reference)) {
      // Ignore references that are not files shipped from public/community/rnc.
      if (!(await stat(join(assetDir, file)).catch(() => null))?.isFile()) continue;
      current[file + "?v=" + version] = await hashOf(file);
    }
  }
}

const recorded = JSON.parse(await readFile(manifestPath, "utf8").catch(() => "{}"));
const changed = Object.keys(current).filter(key => recorded[key] && recorded[key] !== current[key]);
if (changed.length) {
  console.error("Static files changed without a new ?v= version (they are cached as immutable):");
  for (const key of changed.sort()) console.error("  - " + key);
  console.error("Change the ?v= value wherever these files are referenced "
    + "(community-pages/*.html, feature-loader.js, ...) and run again.");
  process.exit(1);
}

const sorted = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
const output = JSON.stringify(sorted, null, 2) + "\n";
if (await readFile(manifestPath, "utf8").catch(() => "") !== output) await writeFile(manifestPath, output);
console.log("Static version check: " + Object.keys(sorted).length + " versioned files, "
  + relative(root, manifestPath) + " up to date");
