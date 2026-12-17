import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"
import ts from "typescript"

async function headersFor(nodeEnv) {
  const source = ts.transpileModule(readFileSync(new URL("../next.config.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(source, { module, exports: module.exports, process: { env: { NODE_ENV: nodeEnv } } })
  return module.exports.default.headers()
}

// Mirrors how Next matches a rule: path pattern plus a `has` query condition.
function matches(rule, pathname, query) {
  const pattern = rule.source.replace(":file(", "(").replace(":path*", ".*")
  if (!new RegExp("^" + pattern + "$").test(pathname)) return false
  return rule.has.every(condition => new RegExp("^(?:" + condition.value + ")$").test(query[condition.key] ?? "\0"))
}
const cacheControl = (rules, pathname, query) => [...rules]
  .filter(rule => matches(rule, pathname, query))
  .flatMap(rule => [...rule.headers].filter(header => header.key === "Cache-Control").map(header => header.value))

const IMMUTABLE = "public, max-age=31536000, immutable"

test("versioned RNC scripts and styles are immutable, whichever version query they use", async () => {
  const rules = await headersFor("production")
  assert.deepEqual(cacheControl(rules, "/community/rnc/wardrobe.js", { v: "wardrobe-medium-roles-20261117-v1" }), [IMMUTABLE])
  assert.deepEqual(cacheControl(rules, "/community/rnc/character-theme.css", { v: "lazy-features-20261117-v1" }), [IMMUTABLE])
  assert.deepEqual(cacheControl(rules, "/community/rnc/library.js", { roomv: "0123456789abcdef" }), [IMMUTABLE])
  assert.deepEqual(cacheControl(rules, "/assets/rooms/library/01-background.webp", { roomv: "0123456789abcdef" }), [IMMUTABLE])
})

test("unversioned files, other types and other folders keep the default revalidation", async () => {
  const rules = await headersFor("production")
  assert.deepEqual(cacheControl(rules, "/community/rnc/frame-art.js", {}), [], "no ?v= means it can change at any time")
  assert.deepEqual(cacheControl(rules, "/community/rnc/wardrobe.js", { v: "" }), [])
  assert.deepEqual(cacheControl(rules, "/community/rnc/wardrobe.js", { v: "a b" }), [])
  assert.deepEqual(cacheControl(rules, "/community/rnc/data.json", { v: "x1" }), [])
  assert.deepEqual(cacheControl(rules, "/community/other/wardrobe.js", { v: "x1" }), [])
  assert.deepEqual(cacheControl(rules, "/assets/rooms/library/01-background.webp", { v: "x1" }), [],
    "room artwork only trusts content fingerprints")
})

test("development never gets immutable caching", async () => {
  assert.equal((await headersFor("development")).length, 0)
})
