(() => {
  "use strict";
  function assetUrl(source, revisions = typeof window === "object" ? window.__RNC_BOOTSTRAP__?.roomAssetRevisions : null) {
    const revision = revisions && Object.hasOwn(revisions, source) ? revisions[source] : null;
    return /^[a-f0-9]{16}$/.test(revision || "") ? source + "?roomv=" + revision : source;
  }
  // No src or CSS URL until night is requested. A single loaded image serves
  // every later toggle and the retained room DOM, without API calls or timers.
  function createNightArtwork(element, source, createImage) {
    const image = createImage();
    image.alt = ""; image.hidden = true;
    let ready = false, pending = null;
    function load() {
      if (ready) return null;
      if (pending) return pending;
      let succeed, fail;
      const request = new Promise((resolve, reject) => { succeed = resolve; fail = reject; });
      pending = request;
      request.then(() => { pending = null; }, () => { pending = null; });
      function cleanup() {
        image.removeEventListener?.("load", loaded);
        image.removeEventListener?.("error", failed);
      }
      function failed() { cleanup(); fail(new Error("Night artwork is unavailable")); }
      function loaded() {
        if (!image.naturalWidth) return;
        cleanup();
        ready = true;
        element.style.backgroundImage = 'url("' + source + '")';
        succeed();
      }
      image.addEventListener("load", loaded, { once: true });
      image.addEventListener("error", failed, { once: true });
      image.src = source;
      if (image.complete) {
        if (image.naturalWidth > 0) loaded();
        else failed();
      }
      return request;
    }
    return { image, load, get ready() { return ready; } };
  }
  const api = { assetUrl, createNightArtwork };
  if (typeof module === "object" && module.exports) module.exports = api;
  else window.RNCRoomSceneAssets = api;
})();
