import test from "node:test";
import assert from "node:assert/strict";
import scene from "../public/community/rnc/library-scene.js";
import {createSampler} from "../public/community/rnc/library-character-light.js";

const point=(x,y)=>({x:x/2172,y:y/724});

test("a character brightens near a diffuser and its shadow turns continuously away from the source",()=>{
  const sample=createSampler({canvas:{width:1000,height:500},lightRig:{characterLighting:{},lamps:[
    {x:500,bulbY:40,targetY:430,spread:220,depth:30},
  ]}});
  const left=sample({x:.4,y:.86}),right=sample({x:.6,y:.86}),center=sample({x:.5,y:.86});
  assert.ok(left.shadowX<0&&right.shadowX>0);
  assert.ok(Math.abs(center.shadowX)<1e-8);
  assert.ok(center.light>left.light);
  assert.ok(center.shadowScale<left.shadowScale,"light directly above gives a more compact contact shadow");
  let previous=sample({x:0,y:.86});
  for(let x=.002;x<=1;x+=.002) {
    const next=sample({x,y:.86});
    assert.ok(Math.abs(next.light-previous.light)<.02);
    assert.ok(Math.abs(next.shadowX-previous.shadowX)<.005,"there is no nearest-lamp direction snap");
    previous=next;
  }
});

test("warm desk and wall lamps affect color locally while the ceiling remains neutral",()=>{
  const sample=createSampler(scene.rooms.infirmary);
  const warm=sample(point(353,477)),neutral=sample(point(774,592));
  assert.ok(warm.warmth>.2);
  assert.ok(warm.warmth>neutral.warmth+.15);
  assert.ok(neutral.light>.5);
  for(const spot of scene.rooms.infirmary.activities) {
    const result=sample({x:spot.seatFloorX??spot.x,y:spot.seatFloorY??spot.y});
    for(const value of Object.values(result))assert.ok(Number.isFinite(value));
    assert.ok(result.light>=0&&result.light<=1&&result.warmth>=0&&result.warmth<=1);
    assert.ok(Math.abs(result.shadowX)<=.18);
  }
  assert.equal(createSampler(scene.rooms.library),null);
  assert.equal(createSampler(scene.rooms.laboratory),null);
});

test("treatment-room lamps do not light a character outside the glass",()=>{
  const room=scene.rooms.infirmary;
  const privateOnly=createSampler({...room,lightRig:{...room.lightRig,
    lamps:room.lightRig.lamps.filter(lamp=>lamp.characterZone==="interior"),
  }});
  assert.equal(privateOnly(point(1741,590)).light,0);
  assert.ok(privateOnly(point(1741,494)).light>.5);
  let previous=privateOnly(point(2029,500));
  for(let y=501;y<=570;y++) {
    const next=privateOnly(point(2029,y));
    assert.ok(Math.abs(next.light-previous.light)<.05,"light blends through the doorway rather than switching zones abruptly");
    previous=next;
  }
});
