import { unstable_cache } from "next/cache"
import { metric } from "@vercel/functions"
import { prisma } from "@/lib/db"
import { communityAssetDisplayUrl, communityAssetSelect } from "@/lib/community-asset-urls"
import { USER_CHARACTER_TYPES } from "@/lib/community-policy"
import { wardrobeAssetKind } from "@/lib/community-wardrobe-policy"
import {
  assignCharacterRoom, COMMUNITY_ROOMS, OPEN_COMMUNITY_ROOMS, ROOM_CHARACTER_LIMIT, ROOM_PERIOD_MS,
  ROOM_POSITIONS, ROOM_POLICY_VERSION, ROOM_STAFF_CHARACTER_TYPES, type CommunityRoomId,
} from "@/lib/community-room-policy"

// Room membership only changes once per assignment period, so build and share
// the all-room roster once for that whole period instead of querying every 5m.
export const ROOM_SNAPSHOT_CACHE_MS = ROOM_PERIOD_MS

type RoomCharacter = {
  id: string; name: string; characterType: string; position: string; image: string; isVisitor: boolean; seed: number
}
type SnapshotRoom = {
  room: { id: CommunityRoomId; name: string; department: string }
  period: number; total: number; characters: RoomCharacter[]
}
type RoomSnapshot = {
  period: number; expiresAt: number; rooms: Record<CommunityRoomId, SnapshotRoom>
}

async function buildRoomSnapshot(period: number): Promise<RoomSnapshot> {
  const started = performance.now()
  try {
    // Shared metadata only: session checks remain outside this cache, and image
    // bytes and unpublished characters are never included. Member characters
    // still require an owner; published NPC/Directors may be organization-owned.
    const records = await prisma.communityCharacter.findMany({
      where: {
        publicationState: "PUBLISHED",
        OR: [
          { characterType: { in: [...USER_CHARACTER_TYPES] }, ownerId: { not: null }, position: { in: ROOM_POSITIONS } },
          { characterType: { in: [...ROOM_STAFF_CHARACTER_TYPES] } },
        ],
        assets: { some: { kind: { endsWith: "-chibi" } } },
      },
      select: {
        id: true, name: true, characterType: true, position: true, updatedAt: true,
        assets: { where: { kind: { endsWith: "-chibi" } }, select: communityAssetSelect },
        wardrobeSkins: { select: { id: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] },
      },
    })
    const rooms = Object.fromEntries((Object.keys(COMMUNITY_ROOMS) as CommunityRoomId[]).map((id): [CommunityRoomId, SnapshotRoom] => [id, {
      room: { id, ...COMMUNITY_ROOMS[id] }, period, total: 0, characters: [],
    }])) as Record<CommunityRoomId, SnapshotRoom>
    for (const record of records) {
      const assignment = assignCharacterRoom(record.id, record.position, period, OPEN_COMMUNITY_ROOMS, record.characterType)
      if (!assignment) continue
      const skinIds = ["default", ...record.wardrobeSkins.filter(skin => skin.id !== "default").map(skin => skin.id)]
      const chibi = skinIds.map(id => record.assets.find(asset => asset.kind === wardrobeAssetKind(id, "chibi"))).find(Boolean)
      if (!chibi) continue
      rooms[assignment.room].characters.push({
        id: record.id, name: record.name, characterType: record.characterType, position: record.position || record.characterType,
        image: communityAssetDisplayUrl(chibi, record.updatedAt),
        isVisitor: assignment.isVisitor, seed: assignment.priority,
      })
    }
    for (const room of Object.values(rooms)) {
      room.characters.sort((left, right) => left.seed - right.seed || left.id.localeCompare(right.id))
      room.total = room.characters.length
      room.characters = room.characters.slice(0, ROOM_CHARACTER_LIMIT)
    }
    metric("community.rooms.snapshot_build", 1, { outcome: "success" })
    return { period, expiresAt: (period + 1) * ROOM_PERIOD_MS, rooms }
  } catch (error) {
    metric("community.rooms.snapshot_build", 1, { outcome: "error" })
    throw error
  } finally {
    // Emit only on a snapshot build, not once per viewer or animation frame.
    metric("community.rooms.snapshot_build_ms", performance.now() - started)
  }
}

// The assignment period is part of the key, so the first request in a new period
// builds its roster once. Every room shares the same snapshot; auth remains outside
// this cache. A new key prevents older five-minute snapshots from being reused.
const cachedSnapshot = unstable_cache(buildRoomSnapshot,
  ["rnc-community-room-snapshot-v3", ROOM_POLICY_VERSION, OPEN_COMMUNITY_ROOMS.join(",")],
  { revalidate: ROOM_SNAPSHOT_CACHE_MS / 1000, tags: ["community-rooms"] })
const inFlight = new Map<number, Promise<RoomSnapshot>>()

function sharedSnapshot(slot: number): Promise<RoomSnapshot> {
  const pending = inFlight.get(slot)
  if (pending) return pending
  // Collapse simultaneous cold reads in this worker as well as sharing warm data
  // through Next's cache. Failed reads are released so a later request can retry.
  const request = (async () => {
    try { return await cachedSnapshot(slot) }
    finally { inFlight.delete(slot) }
  })()
  inFlight.set(slot, request)
  return request
}

export async function listCommunityRooms(now = Date.now()) {
  const snapshot = await sharedSnapshot(Math.floor(now / ROOM_PERIOD_MS))
  const cacheForMs = Math.max(0, snapshot.expiresAt - now)
  const refreshAfterMs = (snapshot.period + 1) * ROOM_PERIOD_MS - now
  const rooms = Object.fromEntries((Object.keys(snapshot.rooms) as CommunityRoomId[])
    .map(id => [id, { ...snapshot.rooms[id], cacheForMs, refreshAfterMs }])) as Record<CommunityRoomId, SnapshotRoom & {
      cacheForMs: number; refreshAfterMs: number
    }>
  return { period: snapshot.period, cacheForMs, rooms }
}

export async function listCommunityRoom(room: CommunityRoomId, now = Date.now()) {
  return (await listCommunityRooms(now)).rooms[room]
}
