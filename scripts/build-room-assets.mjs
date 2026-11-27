import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const scene = require("../public/community/rnc/library-scene.js");
const sources = new Set();
for (const room of Object.values(scene.rooms)) {
  for (const [, file] of room.layers) sources.add(room.assetRoot + file);
  for (const item of [...room.props, ...(room.robots || [])]) {
    sources.add(room.assetRoot + item.asset);
    if (item.cutoutAsset) sources.add(room.assetRoot + item.cutoutAsset);
  }
  if (room.nightFloor) sources.add(room.assetRoot + room.nightFloor.asset);
}
// Also fingerprint scripts/styles actually shipped by the Rooms document and its
// shared page injections. Nothing under authenticated API/HTML routes is cached.
for (const file of ["../community-pages/library.html", "../app/community/[[...segments]]/route.ts"]) {
  const html = await readFile(new URL(file, import.meta.url), "utf8");
  for (const match of html.matchAll(/(?:src|href)=["'](\/community\/rnc\/[^"'?]+\.(?:js|css))(?:\?[^"']*)?["']/g)) {
    sources.add(match[1]);
  }
}
const revisions = {};
for (const source of [...sources].sort()) {
  const bytes = await readFile(new URL("../public" + source, import.meta.url));
  // Git checkouts on Windows may use CRLF. Canonical text hashes stay stable
  // across local development and Linux builds; image bytes remain untouched.
  const contents = /\.(?:js|css)$/.test(source) ? bytes.toString("utf8").replace(/\r\n/g, "\n") : bytes;
  revisions[source] = createHash("sha256").update(contents).digest("hex").slice(0, 16);
}
// Content fingerprints change automatically with the artwork. Only these URLs
// receive immutable browser caching; protected HTML, API and Chibi routes do not.
const output = JSON.stringify(revisions, null, 2) + "\n";
const target = new URL("../lib/community-room-assets.json", import.meta.url);
if (await readFile(target, "utf8").catch(() => "") !== output) await writeFile(target, output);
console.log("Room static cache revisions: " + sources.size + " assets");
