import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assets from "../public/community/rnc/library-scene-assets.js";
import scene from "../public/community/rnc/library-scene.js";

const revisions=JSON.parse(readFileSync(new URL("../lib/community-room-assets.json",import.meta.url),"utf8"));
test("every runtime room image is fingerprinted from its current contents, including robot atlases and night artwork",()=>{
  const sources=new Set();
  for(const room of Object.values(scene.rooms)) {
    for(const [,file] of room.layers)sources.add(room.assetRoot+file);
    for(const item of [...room.props,...room.robots||[]])sources.add(room.assetRoot+item.asset);
    if(room.nightFloor)sources.add(room.assetRoot+room.nightFloor.asset);
  }
  assert.equal(sources.size,11);
  for(const source of sources)assert.ok(revisions[source],source);
  for(const [source,revision]of Object.entries(revisions)) {
    const bytes=readFileSync(new URL("../public"+source,import.meta.url));
    const contents=/\.(?:js|css)$/.test(source)?bytes.toString("utf8").replace(/\r\n/g,"\n"):bytes;
    assert.equal(revision,createHash("sha256").update(contents).digest("hex").slice(0,16),source);
    assert.equal(assets.assetUrl(source,revisions),source+"?roomv="+revision);
  }
});

test("private images, API requests and unknown assets never gain a public cache revision",()=>{
  for(const source of ["/api/community/assets/private?display=1","/community/rnc/rooms/library","/assets/unknown.webp"])
    assert.equal(assets.assetUrl(source,revisions),source);
  const source="/assets/rooms/image.webp";
  assert.equal(assets.assetUrl(source,null),source);
  assert.equal(assets.assetUrl(source,{[source]:"invalid"}),source);
  assert.notEqual(assets.assetUrl(source,{[source]:"0123456789abcdef"}),assets.assetUrl(source,{[source]:"fedcba9876543210"}));
});

function imageHarness() {
  const listeners=new Map(),requests=[];
  const image={complete:false,naturalWidth:0,
    addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
    removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
    set src(value){this.complete=false;this.naturalWidth=0;requests.push(value);},
    emit(type){this.complete=true;this.naturalWidth=type==="load"?100:0;for(const fn of [...listeners.get(type)||[]])fn();},
  };
  const element={style:{}};
  return {image,requests,element,art:assets.createNightArtwork(element,"/night.webp",()=>image)};
}

test("optional night imagery makes no request before use and deduplicates toggles while loading",async()=>{
  const h=imageHarness();
  assert.deepEqual(h.requests,[]);assert.equal(h.element.style.backgroundImage,undefined);
  const first=h.art.load();assert.equal(h.art.load(),first);assert.equal(h.requests.length,1);
  h.image.emit("load");await first;
  assert.equal(h.art.ready,true);assert.equal(h.element.style.backgroundImage,'url("/night.webp")');
  assert.equal(h.art.load(),null);assert.equal(h.requests.length,1);
});

test("a failed night image does not paint a broken plate and a later selection can retry",async()=>{
  const h=imageHarness(),first=h.art.load();h.image.emit("error");
  await assert.rejects(first,/unavailable/);
  assert.equal(h.art.ready,false);assert.equal(h.element.style.backgroundImage,undefined);
  const retry=h.art.load();assert.equal(h.requests.length,2);
  h.image.emit("load");await retry;assert.equal(h.art.ready,true);
});
