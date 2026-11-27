(() => {
  "use strict";
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  function pointerFraction(clientX, rect) {
    // Reach both ends before the pointer touches the room-change controls.
    const margin = Math.min(64, rect.width * 0.08);
    return clamp((clientX - rect.left - margin) / Math.max(1, rect.width - margin * 2), 0, 1);
  }
  function createCamera(viewport, win, onMove = () => {}) {
    const space = viewport.querySelector(".library-camera-space");
    const world = viewport.querySelector(".library-world");
    const doc = viewport.ownerDocument;
    const motion = win.matchMedia("(prefers-reduced-motion: reduce)");
    const listeners = [];
    let drag = null, suppressClick = false, destroyed = false, manualPointer = false;
    let maximum = -1, fraction = 0.5, position = 0, target = 0, anchor = viewport.scrollLeft;
    let frame = 0, previous = null;
    function on(node, type, handler, options) {
      node.addEventListener(type, handler, options);
      listeners.push(() => node.removeEventListener(type, handler, options));
    }
    function paint() {
      // Animate subpixels on the compositor. Native scrollLeft is rounded at some
      // browser zoom levels, so it is committed only at rest or during manual input.
      world.style.transform = "translate3d(" + (anchor - position) + "px,0,0)";
      if (maximum > 0) fraction = position / maximum;
      onMove(position);
    }
    function commit() {
      viewport.scrollLeft = position;
      anchor = viewport.scrollLeft;
      paint();
    }
    function stop() {
      win.cancelAnimationFrame(frame); frame = 0; previous = null; target = position;
    }
    function jump(value) {
      stop(); position = target = clamp(value, 0, maximum); commit();
    }
    function tick(time) {
      frame = 0;
      if (destroyed || doc.hidden || maximum <= 1 || drag || viewport.closest("[aria-busy='true']")) { stop(); return; }
      const dt = previous === null ? 1 / 60 : Math.min(0.05, Math.max(0, (time - previous) / 1000));
      previous = time;
      // Time-based damping behaves the same on 60 Hz and high-refresh displays.
      position += (target - position) * -Math.expm1(-dt / 0.16);
      if (Math.abs(target - position) < 0.08) {
        position = target; commit(); previous = null; return;
      }
      paint();
      frame = win.requestAnimationFrame(tick);
    }
    function follow(value) {
      target = clamp(value, 0, maximum);
      if (motion.matches) { jump(target); return; }
      if (!frame && Math.abs(target - position) > 0.08) frame = win.requestAnimationFrame(tick);
    }
    function hover(event) {
      if (destroyed || drag || manualPointer || event.pointerType === "touch" || event.buttons || doc.hidden || maximum <= 1 || viewport.closest("[aria-busy='true']")) return;
      if (event.target.closest("a,button,input,select,textarea")) { stop(); return; }
      follow(pointerFraction(event.clientX, viewport.getBoundingClientRect()) * maximum);
    }
    function measure() {
      if (destroyed) return;
      const rect = viewport.getBoundingClientRect();
      const next = Math.max(0, (space.getBoundingClientRect?.().width ?? viewport.scrollWidth) - rect.width);
      if (maximum !== next) {
        const focal = fraction;
        maximum = next; jump(maximum * focal);
      }
      viewport.classList.toggle("is-camera-pannable", maximum > 1);
    }
    function finish() {
      const previousDrag = drag;
      drag = null;
      viewport.classList.remove("is-camera-dragging");
      if (!previousDrag) return;
      suppressClick = previousDrag.moved;
      if (viewport.hasPointerCapture(previousDrag.id)) viewport.releasePointerCapture(previousDrag.id);
    }
    on(viewport, "pointerenter", event => { manualPointer = false; hover(event); });
    on(viewport, "pointerdown", event => {
      suppressClick = false; stop(); commit();
      if (destroyed || maximum <= 1 || event.button !== 0 || event.isPrimary === false || event.pointerType === "touch" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target.closest("button,input,select,textarea")) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, scroll: position, moved: false };
    });
    on(viewport, "pointermove", event => {
      if (!drag) { hover(event); return; }
      if (drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
        drag.moved = true; manualPointer = true;
        viewport.setPointerCapture(event.pointerId);
        viewport.classList.add("is-camera-dragging");
        viewport.focus({ preventScroll: true });
      }
      event.preventDefault(); jump(drag.scroll - dx);
    });
    // Let the last view ease to rest when leaving the room. Navigation buttons
    // and profile links pause it immediately so interactive targets stay put.
    on(viewport, "pointerleave", event => {
      manualPointer = false;
      if (!drag && event.relatedTarget?.closest?.(".library-room-nav")) stop();
    });
    on(viewport, "pointerover", event => { if (event.target.closest("a,button")) stop(); });
    on(viewport, "pointerup", event => {
      const moved = drag?.moved;
      if (drag?.id === event.pointerId) finish();
      if (!moved) hover(event);
    });
    on(viewport, "pointercancel", event => { if (drag?.id === event.pointerId) finish(); stop(); });
    on(viewport, "lostpointercapture", event => { if (drag?.id === event.pointerId) finish(); stop(); });
    on(viewport, "click", event => {
      if (!suppressClick || event.detail === 0) return;
      suppressClick = false; event.preventDefault(); event.stopImmediatePropagation();
    }, true);
    on(viewport, "dragstart", event => event.preventDefault());
    on(viewport, "wheel", () => { stop(); commit(); }, { passive: true });
    on(viewport, "scroll", () => {
      // Wheel and touch take over from the animated camera without snapping back.
      if (viewport.scrollLeft === anchor) return;
      stop(); anchor = viewport.scrollLeft;
      position = target = clamp(anchor, 0, maximum); paint();
    }, { passive: true });
    on(viewport, "keydown", event => {
      if (event.target !== viewport || event.ctrlKey || event.metaKey || event.altKey) return;
      const step = Math.min(120, viewport.clientWidth * 0.2);
      let destination;
      if (event.key === "ArrowLeft") destination = target - step;
      else if (event.key === "ArrowRight") destination = target + step;
      else if (event.key === "Home") destination = 0;
      else if (event.key === "End") destination = maximum;
      else return;
      event.preventDefault(); follow(destination);
    });
    on(win, "blur", () => { finish(); stop(); commit(); });
    on(doc, "visibilitychange", () => { if (doc.hidden) { finish(); stop(); commit(); } });
    const observer = new win.ResizeObserver(measure);
    function observe() { observer.observe(viewport); observer.observe(space); measure(); }
    function destroy() {
      if (destroyed) return;
      finish(); stop(); commit(); destroyed = true; observer.disconnect();
      listeners.splice(0).forEach(remove => remove());
      viewport.classList.remove("is-camera-pannable");
      world.style.transform = "";
    }
    on(win, "pagehide", event => { finish(); stop(); commit(); observer.disconnect(); if (!event.persisted) destroy(); });
    on(win, "pageshow", event => { if (event.persisted && !destroyed) observe(); });
    observe();
    return { destroy, stop, getOffset() { return position; }, center() { jump(maximum / 2); } };
  }
  if (typeof module === "object" && module.exports) module.exports = { createCamera, pointerFraction };
  else window.RNCRoomCamera = { createCamera };
})();
