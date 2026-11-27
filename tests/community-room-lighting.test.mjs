import test from "node:test";
import assert from "node:assert/strict";
import lighting from "../public/community/rnc/library-lighting.js";

function emitter() {
  const listeners=new Map();
  return {
    addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
    removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
    emit(type,detail={}){for(const fn of [...listeners.get(type)||[]])fn(detail);},
  };
}
function storage() {
  const values=new Map();
  return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
}
function setup(iso="2026-11-25T15:00:00Z",saved=storage(),prepare=null) {
  let date=new Date(iso),next=0;
  const timers=new Map(),frames=new Map(),classes=new Set(),properties=new Map();
  const doc=Object.assign(emitter(),{hidden:false});
  const world={ownerDocument:doc,dataset:{},style:{setProperty:(key,value)=>properties.set(key,value)},
    classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}};
  const buttons=["auto","day","night"].map(mode=>Object.assign(emitter(),{dataset:{lightingMode:mode},attributes:{},
    setAttribute(name,value){this.attributes[name]=value;}}));
  const status={textContent:""};
  const slider=Object.assign(emitter(),{value:"1",attributes:{},setAttribute(name,value){this.attributes[name]=value;}});
  const controls={hidden:false,querySelectorAll(){return buttons;},querySelector(selector){return selector==="[data-lighting-slider]"?slider:status;}};
  const win=Object.assign(emitter(),{
    setTimeout(fn,delay){const id=++next;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id),
    requestAnimationFrame(fn){const id=++next;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),
  });
  const api=lighting.createLighting(world,win,{controls,storage:saved,now:()=>date,prepare});
  return {api,world,doc,win,controls,buttons,slider,status,timers,frames,classes,properties,
    time(iso){date=new Date(iso);},
    flush(){const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn());},
  };
}

test("automatic lighting uses Bangkok time across UTC dates and eases through dawn and dusk",()=>{
  assert.equal(lighting.bangkokMinutes(new Date("2026-11-24T17:00:00Z")),0);
  assert.equal(lighting.bangkokMinutes(new Date("2026-11-24T23:00:00Z")),360);
  assert.equal(lighting.bangkokMinutes(new Date("2026-11-25T05:00:00Z")),720);
  assert.equal(lighting.nightLevel(329),1);
  assert.equal(lighting.nightLevel(330),1);
  assert.equal(lighting.nightLevel(360),.5);
  assert.equal(lighting.nightLevel(390),0);
  assert.equal(lighting.nightLevel(1050),0);
  assert.equal(lighting.nightLevel(1080),.5);
  assert.equal(lighting.nightLevel(1110),1);
  assert.equal(lighting.nightLevel(1439),1);
  for(let minute=331;minute<390;minute++)assert.ok(lighting.nightLevel(minute)<=lighting.nightLevel(minute-1));
  for(let minute=1051;minute<1110;minute++)assert.ok(lighting.nightLevel(minute)>=lighting.nightLevel(minute-1));
});

test("manual buttons override the clock, persist locally and resume automatic lighting",()=>{
  const saved=storage(),s=setup(undefined,saved);
  assert.equal(s.world.dataset.lighting,"night");assert.equal(s.timers.size,1);
  assert.equal(s.classes.has("is-lighting-initial"),true);
  s.flush();s.flush();assert.equal(s.classes.has("is-lighting-initial"),false);
  s.buttons[1].emit("click");
  assert.equal(s.properties.get("--room-night"),"0");assert.equal(s.world.dataset.lightingMode,"day");
  assert.equal(s.buttons[1].attributes["aria-pressed"],"true");assert.equal(s.buttons[0].attributes["aria-pressed"],"false");
  assert.equal(s.timers.size,0,"manual lighting needs no polling");
  const reopened=setup(undefined,saved);assert.equal(reopened.world.dataset.lightingMode,"day");
  s.buttons[2].emit("click");assert.equal(s.properties.get("--room-night"),"1");
  s.time("2026-11-25T05:00:00Z");s.buttons[0].emit("click");
  assert.equal(s.world.dataset.lighting,"day");assert.equal(s.world.dataset.lightingMode,"auto");assert.equal(s.timers.size,1);
  assert.match(s.buttons[0].title,/12:00/);assert.match(s.status.textContent,/เวลาไทย/);
  assert.equal(s.api.setMode("invalid"),false);
});

test("clock checks stop in hidden pages and other rooms and recover after BFCache",()=>{
  const s=setup();
  s.doc.hidden=true;s.doc.emit("visibilitychange");assert.equal(s.timers.size,0);
  s.time("2026-11-25T05:00:00Z");s.doc.hidden=false;s.doc.emit("visibilitychange");
  assert.equal(s.world.dataset.lighting,"day");assert.equal(s.timers.size,1);
  const tick=[...s.timers.values()][0];assert.ok(tick.delay>0&&tick.delay<=60025);
  s.api.setRoom("laboratory");assert.equal(s.controls.hidden,false);assert.equal(s.timers.size,1);
  s.api.setRoom("infirmary");assert.equal(s.controls.hidden,false);assert.equal(s.timers.size,1);
  s.api.setRoom("unknown");assert.equal(s.controls.hidden,true);assert.equal(s.timers.size,0);
  s.api.setRoom("library");assert.equal(s.controls.hidden,false);assert.equal(s.timers.size,1);
  s.win.emit("pagehide",{persisted:true});assert.equal(s.timers.size,0);
  s.win.emit("pageshow",{persisted:true});assert.equal(s.timers.size,1);
  s.api.destroy();assert.equal(s.timers.size,0);assert.equal(s.frames.size,0);
  const before=s.world.dataset.lightingMode;s.buttons[1].emit("click");assert.equal(s.world.dataset.lightingMode,before);
});

test("blocked or invalid local storage cannot prevent lighting controls from working",()=>{
  const blocked={getItem(){throw new Error("blocked");},setItem(){throw new Error("blocked");}};
  const s=setup(undefined,blocked);s.buttons[1].emit("click");assert.equal(s.world.dataset.lighting,"day");
  const invalid=storage();invalid.setItem(lighting.STORAGE_KEY,"unknown");
  assert.equal(setup(undefined,invalid).world.dataset.lightingMode,"auto");
});

test("the three slider positions select day, automatic Bangkok time and night and restore saved choices",()=>{
  const saved=storage(),s=setup("2026-11-25T05:00:00Z",saved);
  assert.equal(s.slider.value,"1");
  assert.match(s.slider.attributes["aria-valuetext"],/เวลาไทย/);
  s.slider.value="2";s.slider.emit("input");
  assert.equal(s.world.dataset.lightingMode,"night");assert.equal(s.properties.get("--room-night"),"1");
  assert.equal(s.slider.attributes["aria-valuetext"],"กลางคืน");assert.equal(s.timers.size,0);
  const reopened=setup(undefined,saved);assert.equal(reopened.slider.value,"2");
  s.slider.value="0";s.slider.emit("input");
  assert.equal(s.world.dataset.lightingMode,"day");assert.equal(s.properties.get("--room-night"),"0");
  s.slider.value="1";s.slider.emit("input");
  assert.equal(s.world.dataset.lightingMode,"auto");assert.equal(s.world.dataset.lighting,"day");assert.equal(s.timers.size,1);
  s.buttons[2].emit("click");assert.equal(s.slider.value,"2");
  s.api.destroy();s.slider.value="0";s.slider.emit("input");assert.equal(s.world.dataset.lightingMode,"night");
});


test("night changes wait for artwork and cannot override a newer daylight or room selection",async()=>{
  let resolve;
  const pending=new Promise(done=>{resolve=done;});
  const s=setup("2026-11-25T05:00:00Z",storage(),({level,room})=>level>0&&room==="library"?pending:null);
  assert.equal(s.properties.get("--room-night"),"0");
  s.api.setMode("night");
  assert.equal(s.api.getLevel(),1);
  assert.equal(s.properties.get("--room-night"),"0","retain daylight while night artwork loads");
  s.api.setMode("day");resolve();await pending;await Promise.resolve();
  assert.equal(s.properties.get("--room-night"),"0","late artwork never restores a cancelled night choice");
  s.api.setMode("night");s.api.setRoom("laboratory");await Promise.resolve();
  assert.equal(s.world.dataset.lighting,"night");
  assert.equal(s.timers.size,0,"manual changes add no polling");
});

test("night artwork failure keeps the painted scene and permits an explicit retry",async()=>{
  let fail=true;
  const s=setup("2026-11-25T05:00:00Z",storage(),({level})=>level>0?(fail?Promise.reject(new Error("offline")):Promise.resolve()):null);
  s.api.setMode("night");await Promise.resolve();
  assert.equal(s.properties.get("--room-night"),"0");
  assert.match(s.status.textContent,/กรุณาเลือกอีกครั้ง/);
  fail=false;s.api.setMode("night");await Promise.resolve();
  assert.equal(s.properties.get("--room-night"),"1");
});
