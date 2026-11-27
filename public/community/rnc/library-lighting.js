(() => {
  "use strict";
  const STORAGE_KEY = "rnc:library-lighting:v1";
  const modes = ["auto", "day", "night"];
  const sliderModes = ["day", "auto", "night"];
  const modeLabels = { day: "กลางวัน", auto: "ออโต้ตามเวลาไทย", night: "กลางคืน" };
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  function bangkokMinutes(date) {
    const parts = formatter.formatToParts(date);
    return Number(parts.find(part => part.type === "hour").value) * 60
      + Number(parts.find(part => part.type === "minute").value);
  }
  function smooth(value) { return value * value * (3 - 2 * value); }
  function nightLevel(minutes) {
    if (minutes < 330 || minutes >= 1110) return 1;
    if (minutes < 390) return 1 - smooth((minutes - 330) / 60);
    if (minutes < 1050) return 0;
    return smooth((minutes - 1050) / 60);
  }
  function createLighting(world, win, { controls, storage = null, now = () => new Date(), roomId = "library", prepare = null } = {}) {
    const doc = world.ownerDocument;
    const buttons = Array.from(controls.querySelectorAll("[data-lighting-mode]"));
    const status = controls.querySelector("[data-lighting-status]");
    const slider = controls.querySelector("[data-lighting-slider]");
    const listeners = [];
    let mode = "auto", room = roomId, timer = 0, disposed = false, initialFrame = 0, revision = 0, requestedLevel = 0;
    try { const stored = storage?.getItem(STORAGE_KEY); if (modes.includes(stored)) mode = stored; } catch { /* Keep automatic lighting if storage is unavailable. */ }
    function on(node, type, handler) {
      node.addEventListener(type, handler);
      listeners.push(() => node.removeEventListener(type, handler));
    }
    function update() {
      win.clearTimeout(timer); timer = 0;
      if (disposed) return;
      const date = now(), minutes = bangkokMinutes(date);
      const level = mode === "auto" ? nightLevel(minutes) : mode === "night" ? 1 : 0;
      const phase = level === 0 ? "day" : level === 1 ? "night" : minutes < 720 ? "dawn" : "dusk";
      const phaseLabel = { day: "กลางวัน", night: "กลางคืน", dawn: "แสงยามเช้า", dusk: "แสงยามเย็น" }[phase];
      const current = ++revision;
      requestedLevel = level;
      function paint() {
        if (disposed || current !== revision) return;
        world.style.setProperty("--room-night", String(Number(level.toFixed(4))));
        world.dataset.lightingMode = mode;
        world.dataset.lighting = phase;
      }
      // Keep the previous look until optional night artwork is loaded. A newer
      // choice or room invalidates a pending paint, so fast toggles cannot flash.
      const pending = prepare?.({ level, room });
      if (pending) pending.then(paint, () => {
        if (!disposed && current === revision) status.textContent = "โหลดภาพกลางคืนไม่สำเร็จ กรุณาเลือกอีกครั้ง";
      });
      else paint();
      const litRoom = room === "library" || room === "laboratory" || room === "infirmary";
      controls.hidden = !litRoom;
      for (const button of buttons) {
        button.setAttribute("aria-pressed", String(button.dataset.lightingMode === mode));
        if (button.dataset.lightingMode === "auto") button.title = "เปลี่ยนแสงตามเวลาไทย " + formatter.format(date);
      }
      if (slider) {
        slider.value = String(sliderModes.indexOf(mode));
        slider.setAttribute("aria-valuetext", modeLabels[mode]);
        slider.title = modeLabels[mode];
      }
      const description = (mode === "auto" ? "แสงอัตโนมัติตามเวลาไทย · " : "เลือกแสงเอง · ") + phaseLabel;
      if (status.textContent !== description) status.textContent = description;
      // Clock changes are local and checked only while a finished room is visible.
      if (mode === "auto" && litRoom && !doc.hidden) {
        const delay = 60_000 - (date.getTime() % 60_000) + 25;
        timer = win.setTimeout(update, delay);
      }
    }
    function setMode(value) {
      if (disposed || !modes.includes(value)) return false;
      mode = value;
      try { storage?.setItem(STORAGE_KEY, mode); } catch { /* The controls still work without saving a preference. */ }
      update(); return true;
    }
    for (const button of buttons) on(button, "click", () => setMode(button.dataset.lightingMode));
    if (slider) {
      on(slider, "input", () => setMode(sliderModes[Number(slider.value)]));
      // The transparent range retains dragging/touch/keyboard behavior while
      // its tooltip describes the icon underneath the pointer.
      on(slider, "pointermove", event => {
        if (event.pointerType === "touch") return;
        const rect = slider.getBoundingClientRect();
        if (!rect.width) return;
        const index = Math.max(0, Math.min(2, Math.floor((event.clientX - rect.left) / rect.width * 3)));
        const label = modeLabels[sliderModes[index]];
        if (slider.title !== label) slider.title = label;
      });
      on(slider, "pointerleave", () => { slider.title = modeLabels[sliderModes[Number(slider.value)]]; });
    }
    on(doc, "visibilitychange", update);
    function destroy() {
      if (disposed) return;
      disposed = true;
      win.clearTimeout(timer); win.cancelAnimationFrame(initialFrame);
      listeners.splice(0).forEach(remove => remove());
    }
    on(win, "pagehide", event => {
      win.clearTimeout(timer); timer = 0;
      if (!event.persisted) destroy();
    });
    on(win, "pageshow", event => { if (event.persisted) update(); });
    // Apply the saved/automatic look before enabling transitions, avoiding a flash
    // of daylight on every page load at night. Later changes ease with CSS opacity.
    world.classList.add("is-lighting-initial");
    update();
    world.classList.remove("is-lighting-pending");
    initialFrame = win.requestAnimationFrame(() => {
      initialFrame = win.requestAnimationFrame(() => world.classList.remove("is-lighting-initial"));
    });
    return { setMode, getLevel: () => requestedLevel, setRoom(id) { room = id; update(); }, destroy };
  }
  if (typeof module === "object" && module.exports) module.exports = { createLighting, bangkokMinutes, nightLevel, STORAGE_KEY };
  else window.RNCLibraryLighting = { createLighting };
})();
