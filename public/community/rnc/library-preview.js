(() => {
  "use strict";
  // Preview residents are copies of the authenticated, published room roster.
  // They never enter the roster loader, browser storage or the shared cache.
  function createPreview({ enabled = false, hostname = "", search = "", snapshot = null } = {}) {
    const active = enabled === true && ["localhost", "127.0.0.1", "[::1]"].includes(hostname)
      && new URLSearchParams(search).get("chibiPreview") === "1";
    const samples = active ? Object.values(snapshot?.rooms || {}).flatMap(room => room.characters || []) : [];
    const isActive = room => active && room === "infirmary";
    const firstActivityFor=(room,index)=>isActive(room)&&index===0?new URLSearchParams(search).get("previewSpot"):null;
    function positionsFor(room, activities, positions, canPlace) {
      const focus = active && new URLSearchParams(search).get("previewSpot");
      const spot = isActive(room) && focus && activities.find(activity=>activity.id===focus);
      if (!spot || !positions.length || !canPlace(spot,positions.slice(1))) return positions;
      return [{x:spot.x,y:spot.y},...positions.slice(1)];
    }
    function charactersFor(room, actual) {
      if (!isActive(room)) return actual;
      const unique = new Map();
      for (const character of [...actual, ...samples]) {
        if (!character.id || !character.image || unique.has(character.id)) continue;
        unique.set(character.id, { ...character, isVisitor: character.position !== "Medic" });
        if (unique.size === 12) break;
      }
      const residents=[...unique.values()];
      const focusId=new URLSearchParams(search).get("previewCharacter");
      const index=residents.findIndex(character=>character.id===focusId);
      if(index>0)residents.unshift(...residents.splice(index,1));
      return new URLSearchParams(search).get("previewSolo")==="1"?residents.slice(0,1):residents;
    }
    return { active, isActive, charactersFor, positionsFor, firstActivityFor };
  }
  if (typeof module === "object" && module.exports) module.exports = { createPreview };
  else window.RNCRoomPreview = { createPreview };
})();
