import test from "node:test";
import assert from "node:assert/strict";
import camera from "../public/community/rnc/library-camera.js";

function emitter() {
  const listeners = new Map();
  return {
    addEventListener(type, handler) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(handler); },
    removeEventListener(type, handler) { listeners.get(type)?.delete(handler); },
    emit(type, values = {}) {
      const event = { type, target: this, button: 0, isPrimary: true, pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0,
        buttons: 0, detail: 1, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...values };
      for (const listener of listeners.get(type) || []) { listener(event); if (event.stopped) break; }
      return event;
    },
  };
}
function setup(width = 1000, contentWidth = 1250, reduced = false) {
  const classes = new Set(), captures = new Set(), observers = [], frames = new Map();
  let frameId = 0, offset = 0;
  const doc = Object.assign(emitter(), { activeElement: null, hidden: false });
  const world = { style: { transform: "" } };
  const space = { getBoundingClientRect() { return { width: viewport.scrollWidth }; } };
  const viewport = Object.assign(emitter(), {
    clientWidth: width, scrollWidth: contentWidth, scrollWrites: 0, ownerDocument: doc,
    getBoundingClientRect() { return { left: 0, width: this.clientWidth }; }, closest() { return null; },
    querySelector(selector) { return selector === ".library-world" ? world : space; },
    classList: { add(name) { classes.add(name); }, remove(name) { classes.delete(name); }, toggle(name, on) { if (on) classes.add(name); else classes.delete(name); } },
    hasPointerCapture(id) { return captures.has(id); }, setPointerCapture(id) { captures.add(id); }, releasePointerCapture(id) { captures.delete(id); },
    focus() { this.ownerDocument.activeElement = this; },
  });
  Object.defineProperty(viewport, "scrollLeft", {
    get() { return offset; },
    set(value) { viewport.scrollWrites++; offset = Math.max(0, Math.min(viewport.actualMaximum ?? viewport.scrollWidth - viewport.clientWidth, value)); },
  });
  const win = Object.assign(emitter(), {
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; }, cancelAnimationFrame(id) { frames.delete(id); },
    matchMedia() { return { matches: reduced }; },
    ResizeObserver: class { constructor(fn) { this.fn = fn; this.disconnected = false; observers.push(this); } observe() { this.disconnected = false; } disconnect() { this.disconnected = true; } },
  });
  const moves = [];
  const api = camera.createCamera(viewport, win, position => moves.push(position));
  return { viewport, win, doc, world, classes, captures, frames, moves, api, observer: observers[0],
    step(time) { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(time)); },
  };
}
function settle(s, start = 0) {
  for (let i = 0; i < 240 && s.frames.size; i++) s.step(start + i * 1000 / 60);
  assert.equal(s.frames.size, 0, "animation stops once the camera arrives");
}
const profile = { closest(selector) { return selector.split(",").includes("a") ? this : null; } };

test("the mouse chooses a view throughout the room without an edge-only dead zone", () => {
  const rect = { left: 20, width: 1000 };
  assert.equal(camera.pointerFraction(520, rect), .5);
  assert.equal(camera.pointerFraction(-100, rect), 0);
  assert.equal(camera.pointerFraction(1200, rect), 1);
  assert.ok(camera.pointerFraction(530, rect) > .5);
  const s = setup(1000, 1500), writes = s.viewport.scrollWrites;
  s.viewport.emit("pointermove", { clientX: 700 });
  s.step(0);
  const goal = camera.pointerFraction(700, { left: 0, width: 1000 }) * 500;
  assert.ok(s.api.getOffset() > 250 && s.api.getOffset() < goal, "camera flows towards the mouse without snapping");
  assert.equal(s.viewport.scrollWrites, writes, "automatic animation uses transforms instead of rounded scrolling");
  assert.match(s.world.style.transform, /translate3d\(-[\d.]+px,0,0\)/);
  settle(s, 17);
  assert.ok(Math.abs(s.api.getOffset() - goal) < .001);
  assert.equal(s.viewport.scrollLeft, s.api.getOffset(), "native scrolling is committed at rest");
});

test("damping stays consistent across frame rates and reverses without overshooting", () => {
  const positions = [30, 60, 120].map(fps => {
    const s = setup(1000, 1500);
    s.viewport.emit("pointermove", { clientX: 1000 });
    for (let i = 0; i <= fps / 2; i++) s.step(i * 1000 / fps);
    return s.api.getOffset();
  });
  assert.ok(Math.max(...positions) - Math.min(...positions) < .001);
  const s = setup(1000, 1500);
  s.viewport.emit("pointermove", { clientX: 1000 });
  for (let i = 0; i < 10; i++) s.step(i * 16.67);
  let previous = s.api.getOffset();
  s.viewport.emit("pointermove", { clientX: 0 });
  for (let i = 10; i < 150; i++) {
    s.step(i * 16.67);
    assert.ok(s.api.getOffset() <= previous && s.api.getOffset() >= 0);
    previous = s.api.getOffset();
  }
  assert.equal(previous, 0); assert.equal(s.frames.size, 0);
  s.viewport.emit("pointermove", { clientX: 500 }); settle(s, 3000);
  assert.equal(s.api.getOffset(), 250, "holding the mouse in the middle settles on the middle view");
});

test("leaving the scene eases to rest while profile targets and room controls stay still", () => {
  const s = setup();
  s.viewport.emit("pointermove", { clientX: 1000 }); s.step(0);
  const first = s.api.getOffset();
  s.viewport.emit("pointerleave"); settle(s, 17);
  assert.ok(s.api.getOffset() > first); assert.equal(s.api.getOffset(), 250);
  s.viewport.emit("pointermove", { clientX: 0 }); s.step(2000);
  s.viewport.emit("pointerover", { target: profile });
  const held = s.api.getOffset();
  s.viewport.emit("pointermove", { target: profile, clientX: 300 });
  assert.equal(s.frames.size, 0); assert.equal(s.api.getOffset(), held);
  s.viewport.emit("pointerdown", { target: profile, clientX: 300 });
  s.viewport.emit("pointerup", { target: profile, clientX: 300 });
  assert.equal(s.viewport.emit("click", { target: profile }).defaultPrevented, false);
  s.viewport.emit("pointermove", { clientX: 0 }); s.step(3000);
  s.viewport.emit("pointerleave", { relatedTarget: { closest() { return true; } } });
  assert.equal(s.frames.size, 0);
});

test("dragging clamps at both edges and suppresses only the drag's accidental profile click", () => {
  const s = setup();
  s.viewport.emit("pointerdown", { target: profile, clientX: 400, clientY: 50 });
  s.viewport.emit("pointermove", { clientX: 100, clientY: 52 });
  assert.equal(s.api.getOffset(), 250); assert.ok(s.classes.has("is-camera-dragging")); assert.ok(s.captures.has(1));
  s.viewport.emit("pointerup", { clientX: 100 });
  assert.equal(s.captures.size, 0); assert.equal(s.classes.has("is-camera-dragging"), false);
  assert.equal(s.viewport.emit("click", { target: profile }).defaultPrevented, true);
  s.viewport.emit("pointermove", { clientX: 100 });
  assert.equal(s.frames.size, 0, "releasing a drag does not immediately pull the camera elsewhere");
  s.viewport.emit("pointerdown", { clientX: 100, clientY: 50 });
  s.viewport.emit("pointermove", { clientX: 900, clientY: 50 });
  assert.equal(s.api.getOffset(), 0);
  s.win.emit("blur");
  s.viewport.emit("pointerdown", { target: profile, clientX: 100 }); s.viewport.emit("pointerup", { target: profile, clientX: 100 });
  assert.equal(s.viewport.emit("click", { target: profile }).defaultPrevented, false);
});

test("wheel and touch take over from a partially animated camera without snapping back", () => {
  const s = setup(390, 1125);
  s.viewport.emit("pointermove", { clientX: 390 }); s.step(0);
  const held = s.api.getOffset();
  s.viewport.emit("pointerdown", { pointerType: "touch", clientX: 200 });
  assert.equal(s.viewport.scrollLeft, held); assert.equal(s.frames.size, 0);
  s.viewport.scrollLeft = 220; s.viewport.emit("scroll");
  s.viewport.emit("pointermove", { pointerType: "touch", clientX: 20 }); s.viewport.emit("pointerup", { pointerType: "touch" });
  assert.equal(s.api.getOffset(), 220); assert.equal(s.frames.size, 0); assert.equal(s.captures.size, 0);
  s.viewport.emit("pointermove", { clientX: 390 }); s.step(1000);
  s.viewport.emit("wheel"); assert.equal(s.frames.size, 0);
  s.viewport.scrollLeft = 300; s.viewport.emit("scroll");
  assert.equal(s.api.getOffset(), 300); assert.equal(s.world.style.transform, "translate3d(0px,0,0)");
});

test("resizing preserves the focal view and unchanged observations do not cancel animation", () => {
  const s = setup();
  s.viewport.scrollLeft = 200; s.viewport.emit("scroll");
  s.viewport.clientWidth = 800; s.viewport.scrollWidth = 1000; s.observer.fn();
  assert.equal(s.api.getOffset(), 160);
  s.viewport.emit("pointermove", { clientX: 700 }); s.step(0);
  const current = s.api.getOffset(), writes = s.viewport.scrollWrites;
  s.observer.fn();
  assert.equal(s.api.getOffset(), current); assert.equal(s.viewport.scrollWrites, writes); assert.equal(s.frames.size, 1);
});

test("keyboard controls use the same camera and respect reduced motion", () => {
  const s = setup(1000, 1250, true);
  assert.equal(s.viewport.emit("keydown", { key: "End" }).defaultPrevented, true);
  assert.equal(s.api.getOffset(), 250); assert.equal(s.frames.size, 0);
  s.viewport.emit("keydown", { key: "Home" }); assert.equal(s.api.getOffset(), 0);
  s.viewport.emit("keydown", { key: "ArrowRight" }); assert.equal(s.api.getOffset(), 120);
  const child = s.viewport.emit("keydown", { key: "ArrowLeft", target: {} });
  assert.equal(child.defaultPrevented, false); assert.equal(s.api.getOffset(), 120);
  s.viewport.emit("pointermove", { clientX: 500 }); assert.equal(s.api.getOffset(), 125); assert.equal(s.frames.size, 0);
});

test("hidden tabs, room transitions, BFCache and teardown do not leave an animation running", () => {
  const s = setup();
  s.viewport.closest = () => ({}); s.viewport.emit("pointermove", { clientX: 990 }); assert.equal(s.frames.size, 0);
  s.viewport.closest = () => null; s.viewport.emit("pointermove", { clientX: 990 });
  s.doc.hidden = true; s.doc.emit("visibilitychange"); assert.equal(s.frames.size, 0);
  s.doc.hidden = false; s.viewport.emit("pointermove", { clientX: 990 }); s.win.emit("blur"); assert.equal(s.frames.size, 0);
  s.viewport.emit("pointermove", { clientX: 990 }); s.api.center(); assert.equal(s.api.getOffset(), 125); assert.equal(s.frames.size, 0);
  s.viewport.emit("pointermove", { clientX: 990 }); s.win.emit("pagehide", { persisted: true });
  assert.equal(s.frames.size, 0); assert.equal(s.observer.disconnected, true);
  s.win.emit("pageshow", { persisted: true }); assert.equal(s.observer.disconnected, false);
  s.viewport.emit("pointermove", { clientX: 990 }); s.api.destroy();
  assert.equal(s.frames.size, 0); assert.equal(s.observer.disconnected, true); assert.equal(s.world.style.transform, "");
});

test("rounded native scroll limits keep subpixel positioning without an idle animation loop", () => {
  const s = setup(1000, 1251); s.viewport.actualMaximum = 250;
  s.viewport.emit("pointermove", { clientX: 1000 }); settle(s);
  assert.equal(s.api.getOffset(), 251); assert.equal(s.viewport.scrollLeft, 250);
  assert.equal(s.world.style.transform, "translate3d(-1px,0,0)");
  const callbacks = s.moves.length; s.step(6000); assert.equal(s.moves.length, callbacks);
});
