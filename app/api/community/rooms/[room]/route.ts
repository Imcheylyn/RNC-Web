import type { NextRequest } from "next/server"
import { collectionRequest } from "@/lib/community-collection-http"
import { CollectionError } from "@/lib/community-collection-policy"
import { COMMUNITY_ROOMS, type CommunityRoomId } from "@/lib/community-room-policy"
import { listCommunityRooms } from "@/lib/community-rooms"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(request: NextRequest, context: { params: Promise<{ room: string }> }) {
  return collectionRequest(request, async () => {
    const { room } = await context.params
    if (!Object.hasOwn(COMMUNITY_ROOMS, room)) throw new CollectionError("ไม่พบห้องนี้", 404)
    // All rooms already share this snapshot. Prime the other rooms in the
    // same authenticated response instead of fetching each one after expiry.
    const roomSnapshot = await listCommunityRooms()
    return { ...roomSnapshot.rooms[room as CommunityRoomId], roomSnapshot }
  })
}
