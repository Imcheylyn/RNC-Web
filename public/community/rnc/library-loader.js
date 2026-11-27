(() => {
  "use strict";
  const CACHE_TTL_MS = 30 * 60_000;
  // Private, tab-local metadata only; never cache credentials or image bytes here.
  function createRoomLoader(fetcher, { userId = "", storage = null, now = Date.now, bootstrap = null } = {}) {
    const scope = String(userId);
    const memory = new Map();
    let version = 0, controller;
    const key = room => "rnc:room-roster:v4:" + encodeURIComponent(scope) + ":" + encodeURIComponent(room);
    function cancel() { version++; controller?.abort(); }
    function valid(data, room) {
      return data?.room?.id === room && Array.isArray(data.characters) && Number.isFinite(data.period);
    }
    function forget(room) {
      memory.delete(room);
      if (scope) try { storage?.removeItem(key(room)); } catch { /* Storage can be disabled. */ }
    }
    function cached(room) {
      let record = memory.get(room);
      const inPage = Boolean(record);
      if (!record && scope) {
        try { record = JSON.parse(storage?.getItem(key(room)) || "null"); } catch { /* Use the API if storage is unavailable. */ }
      }
      const time = now();
      if (!record || record.userId !== scope || !valid(record.data, room)
        || !Number.isFinite(record.savedAt) || !Number.isFinite(record.expiresAt) || !Number.isFinite(record.refreshAt)
        || time < record.savedAt || (!inPage && time >= record.expiresAt) || time >= record.refreshAt) {
        forget(room); return null;
      }
      memory.set(room, record);
      // Keep the tab-local roster through its assignment period. The browser
      // storage is user-scoped and expires at that same period boundary.
      return { ...record.data, refreshAfterMs: record.refreshAt - time, cacheForMs: Math.max(0, record.expiresAt - time) };
    }
    function remember(room, data) {
      const delay = data.refreshAfterMs;
      if (!valid(data, room) || !Number.isFinite(delay) || delay <= 0) return;
      const lifetime = Number.isFinite(data.cacheForMs) ? Math.min(CACHE_TTL_MS, data.cacheForMs) : CACHE_TTL_MS;
      if (lifetime <= 0) return;
      const savedAt = now(), refreshAt = savedAt + delay;
      const record = { userId: scope, savedAt, refreshAt, expiresAt: Math.min(savedAt + lifetime, refreshAt), data };
      memory.set(room, record);
      if (scope) try { storage?.setItem(key(room), JSON.stringify(record)); } catch { /* The in-page cache still works. */ }
    }
    // Each selection invalidates its predecessor, even if transport ignores abort.
    async function load(room, { fresh = false } = {}) {
      cancel();
      const request = version;
      if (fresh) forget(room);
      else {
        const data = cached(room);
        if (data) return data;
      }
      controller = new AbortController();
      try {
        const response = await fetcher("/api/community/rooms/" + encodeURIComponent(room), {
          credentials: "same-origin", cache: "no-store", signal: controller.signal,
        });
        const data = await response.json();
        if (request !== version) return null;
        if (!response.ok) throw new Error(data.error || "เปิดห้องไม่สำเร็จ");
        if (!valid(data, room)) throw new Error("ข้อมูลห้องไม่ครบ กรุณาลองอีกครั้ง");
        const { roomSnapshot, ...roomData } = data;
        // Cache each compact roster once; never nest an entire snapshot in it.
        if (roomSnapshot?.period === roomData.period) prime(roomSnapshot);
        remember(room, roomData);
        return roomData;
      } catch (error) {
        if (request !== version || error.name === "AbortError") return null;
        throw error;
      }
    }
    function prime(snapshot) {
      if (!scope || !snapshot || !Number.isFinite(snapshot.period) || !Number.isFinite(snapshot.cacheForMs)
        || snapshot.cacheForMs <= 0 || !snapshot.rooms || typeof snapshot.rooms !== "object") return 0;
      let count = 0;
      for (const [room, data] of Object.entries(snapshot.rooms)) {
        if (!valid(data, room) || data.period !== snapshot.period || !Number.isFinite(data.refreshAfterMs) || data.refreshAfterMs <= 0) continue;
        remember(room, { ...data, cacheForMs: snapshot.cacheForMs });
        count++;
      }
      return count;
    }
    return { load, cancel, seededRooms: prime(bootstrap) };
  }
  if (typeof module === "object" && module.exports) module.exports = { createRoomLoader, CACHE_TTL_MS };
  else window.RNCRoomLoader = { createRoomLoader };
})();
