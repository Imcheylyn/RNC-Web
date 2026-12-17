import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"
import ts from "typescript"

function load(file, dependencies) {
  const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(source, {
    module, exports: module.exports, Date, Number, Array, Promise, console,
    require(name) {
      assert.ok(Object.hasOwn(dependencies, name), name)
      return dependencies[name]
    },
  })
  return module.exports
}

function harness() {
  const reads = { settings: 0, announcements: 0, frames: 0, roles: 0 }
  const cacheOptions = []
  const revalidated = []
  const store = new Map()
  const tx = {
    communitySettings: { findUnique: async () => null, upsert: async ({ create }) => ({ ...create }) },
    communityAnnouncement: { findUnique: async () => null, create: async ({ data }) => ({ id: "a1", ...data }), update: async ({ data }) => data },
    communityRole: { findUnique: async () => null, create: async ({ data }) => ({ id: "r1", ...data }), update: async ({ data }) => data },
    communityFrameStyle: { findMany: async () => [], upsert: async () => ({}) },
    communityCharacter: { findUnique: async () => ({ id: "c1", name: "C", mediaAssets: [] }), delete: async () => ({}) },
  }
  const prisma = {
    communitySettings: { findUnique: async () => { reads.settings++; return { name: "RNC" } } },
    communityAnnouncement: { findMany: async () => { reads.announcements++; return [] } },
    communityFrameStyle: { findMany: async () => { reads.frames++; return [] } },
    communityRole: { findMany: async () => { reads.roles++; return [] } },
    $transaction: async callback => callback(tx),
  }
  const management = load("../lib/community-management.ts", {
    "next/cache": {
      // Same contract as Next: one stored value per key until its tag is expired.
      unstable_cache: (fn, keyParts, options) => {
        cacheOptions.push({ keyParts, options })
        return async () => {
          const key = keyParts.join("|")
          if (!store.has(key)) store.set(key, await fn())
          return store.get(key)
        }
      },
      revalidateTag: (tag, profile) => {
        revalidated.push([tag, profile])
        if (options().tags.includes(tag)) store.clear()
      },
    },
    "@/lib/db": { prisma },
    "@/lib/community-auth": {},
    "@/lib/community-staff": { audit: async () => {}, CommunityHttpError: class extends Error {} },
    "@/lib/community-characters": { listCommunityCharacters: async () => [] },
    "@/lib/community-frames": { COMMUNITY_FRAMES: [], frameStylesWithDefaults: frames => frames },
    "@/lib/r2-media-storage": { deleteMediaObject: async () => {} },
  })
  const options = () => cacheOptions[0].options
  return { management, reads, cacheOptions, revalidated }
}

const actor = { userId: "staff" }

test("community content is read from the database once while it stays cached", async () => {
  const h = harness()
  await h.management.getCommunityContent()
  await h.management.getCommunityContent()
  await h.management.getCommunityContent()
  assert.deepEqual(h.reads, { settings: 1, announcements: 1, frames: 1, roles: 1 })
  assert.equal(h.cacheOptions.length, 1)
  assert.deepEqual([...h.cacheOptions[0].options.tags], ["community-content"])
  assert.ok(h.cacheOptions[0].options.revalidate > 0 && h.cacheOptions[0].options.revalidate <= 120,
    "scheduled announcements must still appear within a couple of minutes")
})

for (const [action, body] of [
  ["settings", { name: "RNC", state: "OPEN" }],
  ["announcement", { title: "T", body: "B", kind: "NOTICE", state: "PUBLISHED" }],
  ["role", { name: "R", color: "#aabbcc", sortOrder: 1, isActive: true }],
  ["frameStyles", { styles: [] }],
]) {
  test("saving " + action + " expires the cached content immediately", async () => {
    const h = harness()
    await h.management.getCommunityContent()
    await h.management.manageCommunity(actor, { action, ...body })
    // JSON compare: the call args come from the vm realm used to load the module.
    assert.equal(JSON.stringify(h.revalidated), JSON.stringify([["community-content", { expire: 0 }]]))
    await h.management.getCommunityContent()
    assert.equal(h.reads.announcements, 2, "the next read must reach the database")
  })
}

test("deleting a character and rejected saves leave the content cache alone", async () => {
  const h = harness()
  await h.management.getCommunityContent()
  await h.management.manageCommunity(actor, { action: "deleteCharacter", id: "c1" })
  await assert.rejects(h.management.manageCommunity(actor, { action: "unknown" }))
  await assert.rejects(h.management.manageCommunity(actor, { action: "role", name: "R", color: "red", sortOrder: 1 }))
  assert.deepEqual(h.revalidated, [])
  await h.management.getCommunityContent()
  assert.equal(h.reads.announcements, 1)
})
