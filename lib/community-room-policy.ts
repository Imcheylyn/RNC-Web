import { createHash } from "node:crypto"

export const ROOM_PERIOD_MS = 30 * 60_000
export const ROOM_CHARACTER_LIMIT = 12
export const ROOM_POLICY_VERSION = "v2-attendance-staff"
export const ROOM_SPAWN_RATES = {
  memberPresence: .85, memberVisit: .15, npcPresence: .50,
  directorHome: .25, directorVisit: .05,
} as const
export const ROOM_STAFF_CHARACTER_TYPES = ["NPC", "Director"] as const
export const COMMUNITY_ROOMS = {
  library: { name: "ห้องสมุด", department: "Timekeeper" },
  laboratory: { name: "ห้องวิจัย", department: "Researcher" },
  infirmary: { name: "ห้องพยาบาล", department: "Medic" },
} as const
export type CommunityRoomId = keyof typeof COMMUNITY_ROOMS

const roomIds = Object.keys(COMMUNITY_ROOMS) as CommunityRoomId[]
// Add a room here only after its scene is available to members.
export const OPEN_COMMUNITY_ROOMS: readonly CommunityRoomId[] = ["library", "laboratory", "infirmary"]
export const ROOM_POSITIONS = ["Timekeeper", "Researcher", "Medic", "Intern"]

// One deterministic attendance decision and at most one room per character and
// period. A null result means absent this round; viewers never reroll it.
export function assignCharacterRoom(
  id: string, position: string, period: number,
  availableRooms: readonly CommunityRoomId[] = OPEN_COMMUNITY_ROOMS,
  characterType: string = "Character",
) {
  const staff = (ROOM_STAFF_CHARACTER_TYPES as readonly string[]).includes(characterType)
  if (!staff && !["Character", "Human"].includes(characterType)) return null
  if (!staff && !ROOM_POSITIONS.includes(position)) return null
  const openRooms = roomIds.filter(room => availableRooms.includes(room))
  if (!openRooms.length) return null
  const digest = createHash("sha256").update("rnc-rooms-" + ROOM_POLICY_VERSION + "\0" + period + "\0" + id).digest()
  const roll = digest.readUInt32BE(0) / 0x1_0000_0000
  const destinationRoll = digest.readUInt32BE(4) / 0x1_0000_0000
  const home = roomIds.find(room => COMMUNITY_ROOMS[room].department === position)
  let room: CommunityRoomId
  if (characterType === "Director") {
    if (!home) return null
    if (roll < ROOM_SPAWN_RATES.directorHome) {
      if (!openRooms.includes(home)) return null
      room = home
    } else if (roll < ROOM_SPAWN_RATES.directorHome + ROOM_SPAWN_RATES.directorVisit) {
      const destinations = openRooms.filter(candidate => candidate !== home)
      if (!destinations.length) return null
      room = destinations[Math.floor(destinationRoll * destinations.length)]
    } else return null
  } else if (characterType === "NPC") {
    if (roll >= ROOM_SPAWN_RATES.npcPresence) return null
    room = openRooms[Math.floor(destinationRoll * openRooms.length)]
  } else {
    if (roll >= ROOM_SPAWN_RATES.memberPresence) return null
    if (!home) {
      room = openRooms[Math.floor(destinationRoll * openRooms.length)]
      return { room, isVisitor: false, priority: digest.readUInt32BE(12) }
    }
    const destinations = openRooms.filter(candidate => candidate !== home)
    if (destinationRoll < ROOM_SPAWN_RATES.memberVisit && destinations.length) {
      room = destinations[digest.readUInt32BE(8) % destinations.length]
    } else if (openRooms.includes(home)) {
      room = home
    } else {
      return null
    }
  }
  return { room, isVisitor: Boolean(home && home !== room), priority: digest.readUInt32BE(12) }
}
