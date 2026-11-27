import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"
import crypto from "node:crypto"
import ts from "typescript"

function load(file, dependencies) {
  const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(source, {
    module, exports: module.exports, Buffer, Date, performance,
    require(name) {
      assert.ok(Object.hasOwn(dependencies, name), name)
      return dependencies[name]
    },
  })
  return module.exports
}

const policy = load("../lib/community-room-policy.ts", { "node:crypto": crypto })
const period = 100
const now = period * policy.ROOM_PERIOD_MS + 1000
const allRooms = Object.keys(policy.COMMUNITY_ROOMS)

function idInLibrary(prefix, position = "Timekeeper", characterType = "Character") {
  for (let index = 0; index < 1000; index++) {
    const id = prefix + index
    if (policy.assignCharacterRoom(id, position, period, allRooms, characterType)?.room === "library") return id
  }
  throw new Error("No matching test character")
}

test("members have stable attendance with the existing conditional visitor rate and balanced interns", () => {
  for (const [position, home] of [["Timekeeper", "library"], ["Researcher", "laboratory"], ["Medic", "infirmary"]]) {
    let visitors = 0, absent = 0
    for (let index = 0; index < 10000; index++) {
      const id = String(index)
      const result = policy.assignCharacterRoom(id, position, period, allRooms)
      assert.deepEqual(result, policy.assignCharacterRoom(id, position, period, allRooms))
      if (!result) { absent++; continue }
      if (result.room !== home) {
        visitors++
        assert.equal(result.isVisitor, true)
      }
    }
    assert.ok(absent > 1300 && absent < 1700, position + " 15% absence rate")
    assert.ok(visitors / (10000 - absent) > .13 && visitors / (10000 - absent) < .17, position + " visitor rate among present members")
  }
  const interns = { library: 0, laboratory: 0, infirmary: 0 }, absentees = []
  for (let index = 0; index < 10000; index++) {
    const result = policy.assignCharacterRoom(String(index), "Intern", period, allRooms)
    if (!result) { absentees.push(index); continue }
    interns[result.room]++
    assert.equal(result.isVisitor, false)
  }
  assert.ok(Object.values(interns).every(count => count > 2600 && count < 3100))
  assert.ok(absentees.length > 1300 && absentees.length < 1700)
  assert.equal(policy.assignCharacterRoom("unknown", "", period), null)
})

test("only open rooms receive visitors and interns, including the previously empty Library period", () => {
  for (let round = 997500; round < 997600; round++) {
    for (const position of ["Timekeeper", "Intern"]) {
      const assignment = policy.assignCharacterRoom("member-" + position, position, round, ["library"])
      if (assignment) {
        assert.equal(assignment.room, "library")
        assert.equal(assignment.isVisitor, false)
      }
    }
    for (const position of ["Researcher", "Medic"]) {
      const assignment = policy.assignCharacterRoom("member-" + position, position, round, ["library"])
      if (assignment) {
        assert.equal(assignment.room, "library")
        assert.equal(assignment.isVisitor, true)
      }
    }
  }
  assert.equal(policy.assignCharacterRoom("member", "Intern", period, []), null)
  for (let index = 0; index < 1000; index++) {
    for (const position of policy.ROOM_POSITIONS) {
      const result = policy.assignCharacterRoom(String(index), position, period, ["library", "laboratory"])
      if (result) assert.notEqual(result.room, "infirmary")
    }
  }
})

test("NPCs can visit every open room regardless of position and are absent half of the rounds",()=>{
  for(const position of ["","Medic","Unassigned role"]) {
    const counts={library:0,laboratory:0,infirmary:0,absent:0}
    for(let index=0;index<10000;index++) {
      const id="npc-"+index,result=policy.assignCharacterRoom(id,position,period,allRooms,"NPC")
      assert.deepEqual(result,policy.assignCharacterRoom(id,position,period,allRooms,"NPC"))
      counts[result?.room||"absent"]++
    }
    assert.ok(counts.absent>4700&&counts.absent<5300)
    for(const room of allRooms)assert.ok(counts[room]>1400&&counts[room]<1900)
  }
})

test("Directors appear at home 25%, visit other rooms 5% total and are absent 70%",()=>{
  for(const [position,home]of [["Timekeeper","library"],["Researcher","laboratory"],["Medic","infirmary"]]) {
    const counts={library:0,laboratory:0,infirmary:0,absent:0}
    for(let index=0;index<10000;index++) {
      const id="director-"+index,result=policy.assignCharacterRoom(id,position,period,allRooms,"Director")
      assert.deepEqual(result,policy.assignCharacterRoom(id,position,period,allRooms,"Director"))
      counts[result?.room||"absent"]++
      if(result)assert.equal(result.isVisitor,result.room!==home)
    }
    const visitors=allRooms.filter(room=>room!==home).reduce((sum,room)=>sum+counts[room],0)
    assert.ok(counts[home]>2300&&counts[home]<2700)
    assert.ok(visitors>380&&visitors<620,"5% is shared between destinations, not applied per room")
    assert.ok(counts.absent>6700&&counts.absent<7300)
    for(const room of allRooms.filter(room=>room!==home))assert.ok(counts[room]>150)
  }
  assert.equal(policy.assignCharacterRoom("director","",period,allRooms,"Director"),null)
  assert.equal(policy.assignCharacterRoom("president","Timekeeper",period,allRooms,"President"),null)
  assert.equal(policy.assignCharacterRoom("monster","Medic",period,allRooms,"Monster"),null)
})

test("closed rooms do not receive staff or redistribute a Director's home-room chance",()=>{
  let visits=0
  for(let index=0;index<10000;index++) {
    const result=policy.assignCharacterRoom("director-"+index,"Medic",period,["library"],"Director")
    if(result){visits++;assert.equal(result.room,"library");assert.equal(result.isVisitor,true)}
    const npc=policy.assignCharacterRoom("npc-"+index,"",period,["library"],"NPC")
    if(npc)assert.equal(npc.room,"library")
  }
  assert.ok(visits>380&&visits<620,"closing the home room never increases visits from 5% to 30%")
})

function service(records, inspect = () => {}, { cacheStore = new Map(), metrics = [] } = {}) {
  return load("../lib/community-rooms.ts", {
    "next/cache": {
      unstable_cache: (fn, keyParts, options) => {
        assert.equal(options.revalidate, 1800)
        return async (...args) => {
          const key = JSON.stringify([keyParts, args])
          if (cacheStore.has(key)) return cacheStore.get(key)
          const value = await fn(...args)
          cacheStore.set(key, value)
          return value
        }
      },
    },
    "@vercel/functions": { metric: (...args) => metrics.push(args) },
    "@/lib/db": { prisma: { communityCharacter: { async findMany(query) { await inspect(query); return records } } } },
    "@/lib/community-asset-urls": {
      communityAssetSelect: { id: true, kind: true },
      communityAssetDisplayUrl: asset => "/image/" + asset.id,
    },
    "@/lib/community-policy": { USER_CHARACTER_TYPES: ["Character", "Human"] },
    "@/lib/community-wardrobe-policy": { wardrobeAssetKind: (id, slot) => "wardrobe-" + id + "-" + slot },
    "@/lib/community-room-policy": policy,
  })
}

test("room roster prefers Default Chibi and falls back to an existing outfit Chibi", async () => {
  const base = { name: "Member character", position: "Timekeeper", updatedAt: new Date(now) }
  const records = [
    { ...base, id: idInLibrary("default"), assets: [
      { id: "outfit", kind: "wardrobe-outfit-chibi" },
      { id: "default", kind: "wardrobe-default-chibi" },
    ], wardrobeSkins: [{ id: "outfit" }] },
    { ...base, id: idInLibrary("fallback"), assets: [
      { id: "fallback", kind: "wardrobe-outfit-chibi" },
    ], wardrobeSkins: [{ id: "outfit" }] },
    { ...base, id: idInLibrary("missing"), assets: [], wardrobeSkins: [] },
    { ...base, id: idInLibrary("orphan"), assets: [
      { id: "removed-outfit", kind: "wardrobe-removed-chibi" },
    ], wardrobeSkins: [] },
  ]
  const roomService = service(records, query => {
    assert.equal(query.where.publicationState, "PUBLISHED")
    const [members,staff]=query.where.OR
    assert.equal(members.ownerId.not, null)
    assert.deepEqual(Array.from(members.characterType.in),["Character","Human"])
    assert.deepEqual(Array.from(staff.characterType.in),["NPC","Director"])
    assert.equal(staff.ownerId,undefined,"published organization characters can be unowned")
    assert.ok(query.where.assets.some.kind.endsWith)
    assert.equal(query.select.assets.select.data, undefined)
  })
  const result = await roomService.listCommunityRoom("library", now)
  assert.equal(result.characters.length, 2)
  assert.deepEqual(Array.from(result.characters, item => item.image).sort(), ["/image/default", "/image/fallback"])
  assert.equal(result.refreshAfterMs, policy.ROOM_PERIOD_MS - 1000)
})

test("published NPC and Director rosters use their Chibi even without a member owner",async()=>{
  const records=[
    {id:idInLibrary("npc-blank","","NPC"),name:"Unassigned NPC",characterType:"NPC",position:"",ownerId:null},
    {id:idInLibrary("director-home","Timekeeper","Director"),name:"Director",characterType:"Director",position:"Timekeeper",ownerId:null},
    {id:idInLibrary("npc-no-image","Medic","NPC"),name:"NPC without Chibi",characterType:"NPC",position:"Medic",ownerId:null,missing:true},
  ].map((record,index)=>({...record,publicationState:"PUBLISHED",updatedAt:new Date(now),
    assets:record.missing?[]:[{id:"staff-chibi-"+index,kind:"wardrobe-default-chibi"}],wardrobeSkins:[],
  }))
  const api=service(records,query=>{
    assert.equal(query.where.publicationState,"PUBLISHED","drafts and archived staff remain private")
    assert.equal(query.select.characterType,true)
    assert.equal(query.select.assets.select.data,undefined)
  })
  const room=await api.listCommunityRoom("library",now)
  assert.equal(room.characters.length,2)
  assert.deepEqual(Array.from(room.characters,c=>c.characterType).sort(),["Director","NPC"])
  assert.equal(room.characters.find(c=>c.characterType==="NPC").position,"NPC","an unassigned NPC still has a usable caption")
})

test("each room returns a stable maximum of twelve distinct characters", async () => {
  const records = Array.from({ length: 40 }, (_, index) => ({
    id: idInLibrary("character-" + index + "-"),
    name: "Character " + index, position: "Timekeeper", updatedAt: new Date(now),
    assets: [{ id: "image-" + index, kind: "wardrobe-default-chibi" }], wardrobeSkins: [],
  }))
  const api = service(records)
  const first = await api.listCommunityRoom("library", now)
  const reordered = await service(records.toReversed()).listCommunityRoom("library", now)
  assert.equal(first.total, 40)
  assert.equal(first.characters.length, 12)
  assert.equal(new Set(first.characters.map(item => item.id)).size, 12)
  assert.deepEqual(Array.from(first.characters, item => item.id), Array.from(reordered.characters, item => item.id))
})

test("the default open map has all three rooms and each Chibi spawns in exactly one assigned room", async () => {
  assert.deepEqual(Array.from(policy.OPEN_COMMUNITY_ROOMS), allRooms)
  const records = Array.from({length:90}, (_,index) => ({
    id: "member-" + index, name:"Member " + index, position:policy.ROOM_POSITIONS[index%4], updatedAt:new Date(now),
    assets:[{id:"chibi-"+index,kind:"wardrobe-default-chibi"}],wardrobeSkins:[],
  }))
  const roomService=service(records), seen=new Set()
  for (const room of allRooms) {
    const roster=await roomService.listCommunityRoom(room, now)
    for(const character of roster.characters) {
      assert.equal(policy.assignCharacterRoom(character.id,character.position,period).room,room)
      assert.ok(!seen.has(character.id),"not duplicated between rooms")
      seen.add(character.id)
    }
  }
  assert.ok(seen.size>20)
})

test("one shared snapshot serves simultaneous viewers and all rooms, including a new worker with a warm cache", async () => {
  let reads = 0
  const cacheStore = new Map(), metrics = []
  const records = [{ id:idInLibrary("shared"),name:"Shared member",position:"Timekeeper",updatedAt:new Date(now),
    assets:[{id:"chibi",kind:"wardrobe-default-chibi"}],wardrobeSkins:[] }]
  const api = service(records,()=>{reads++},{cacheStore,metrics})
  const results = await Promise.all(Array.from({length:100},(_,index)=>api.listCommunityRoom(allRooms[index%3],now)))
  assert.equal(reads,1,"simultaneous cold reads share one database query in the worker")
  assert.equal(results.length,100)
  const newWorker = service(records,()=>{reads++},{cacheStore,metrics})
  const bootstrap = await newWorker.listCommunityRooms(now+1000)
  assert.equal(reads,1,"another worker reuses Next's persisted snapshot")
  assert.deepEqual(Object.keys(bootstrap.rooms),allRooms)
  assert.equal(bootstrap.cacheForMs,api.ROOM_SNAPSHOT_CACHE_MS-2000)
  assert.equal(bootstrap.rooms.library.refreshAfterMs,policy.ROOM_PERIOD_MS-2000)
  assert.equal(metrics.filter(item=>item[0]==="community.rooms.snapshot_build").length,1,"cache hits emit no build event")
})

test("one all-room snapshot is reused throughout the assignment period and rebuilt at its boundary",async()=>{
  let reads=0
  const api=service([],()=>{reads++})
  await api.listCommunityRooms(now)
  await api.listCommunityRooms(now+5*60_000)
  assert.equal(reads,1)
  const next=await api.listCommunityRooms((period+1)*policy.ROOM_PERIOD_MS)
  assert.equal(reads,2)
  assert.equal(next.period,period+1)
  assert.equal(next.rooms.library.refreshAfterMs,policy.ROOM_PERIOD_MS)
})

test("failed snapshot reads are not cached and release simultaneous waiters for a later retry",async()=>{
  let reads=0
  const metrics=[]
  const api=service([],()=>{if(!reads++)throw new Error("Database unavailable")},{metrics})
  const failed=await Promise.allSettled([api.listCommunityRooms(now),api.listCommunityRooms(now)])
  assert.ok(failed.every(item=>item.status==="rejected"))
  assert.equal(reads,1)
  await api.listCommunityRooms(now)
  assert.equal(reads,2)
  assert.deepEqual(metrics.filter(item=>item[0]==="community.rooms.snapshot_build").map(item=>item[2].outcome),["error","success"])
})
