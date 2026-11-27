import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import scene from "../public/community/rnc/library-scene.js";
import movement from "../public/community/rnc/library-movement.js";
import {createPlanner} from "../public/community/rnc/library-activities.js";

test("the approved room keeps furniture pixels aligned with its independent background",()=>{
  assert.deepEqual(scene.canvas,{width:2172,height:724});
  assert.deepEqual(scene.layers.map(layer=>layer[1]),["library-approved-v6/01-background.webp","library-approved-v6/02-furniture.webp"]);
  for(const [,file]of scene.layers)assert.ok(existsSync(new URL("../public/assets/rooms/"+file,import.meta.url)));
  assert.equal(scene.props.filter(p=>p.id.startsWith("chair-")).length,12);
  assert.equal(scene.props.filter(p=>p.id.startsWith("backrest-")).length,4);
  assert.equal(scene.props.some(p=>p.id.startsWith("book-island-")),false,"the rejected islands are absent");
  assert.equal(scene.platform.sourceTop,scene.platform.targetTop,"the approved image is not vertically warped");
  for(const prop of scene.props) {
    assert.equal(prop.scale,1);
    const [left,top]=prop.crop;
    assert.ok(Math.abs(prop.x*2172+(left-prop.anchor[0])-left)<1e-8,prop.id+" keeps its original x");
    assert.ok(Math.abs(prop.y*724+(top-prop.anchor[1])-top)<1e-8,prop.id+" keeps its original y");
  }
});

test("each reading seat is between its chair and backrest, with the table in front of its lap",()=>{
  const seats={"table-left-outer-seat":"left-outer-near","table-left-inner-seat":"left-inner-near","table-right-inner-seat":"right-inner-near","table-right-outer-seat":"right-outer-near"};
  for(const [id,chairId]of Object.entries(seats)) {
    const seat=scene.activities.find(a=>a.id===id);
    const chair=scene.props.find(p=>p.id==="chair-"+chairId);
    const back=scene.props.find(p=>p.id==="backrest-"+chairId);
    const table=scene.props.find(p=>p.id===seat.prop);
    const residentDepth=scene.depthAt(seat.seatDepthY,1);
    assert.ok(scene.depthAt(chair.y)<residentDepth);
    assert.ok(residentDepth<scene.depthAt(back.y,back.depthTie));
    assert.ok(residentDepth<scene.depthAt(table.y));
    assert.ok(seat.seatFloorY<seat.y);
    assert.ok(Math.abs(seat.seatFloorX-seat.x)*2172<120,"a short move enters the chair");
  }
});

function travel(actor,to,width,height) {
  actor.path=movement.findPath(actor,to,width,height);assert.ok(actor.path.length);
  actor.targetX=to.x;actor.targetY=to.y;
  for(let frame=0;frame<10000;frame++) {
    const next=movement.advance(actor,[actor],width,height,1/30);
    assert.equal(next.blocked,false);actor.x=next.x;actor.y=next.y;
    if(next.arrived)return frame*1000/30;
  }
  assert.fail("the route finishes");
}

test("every approved chair and sofa can be reached, used, stood up from and exited",()=>{
  for(const seat of scene.activities.filter(a=>a.seated)) {
    const width=1200,height=400,spawn=movement.layout(1,width,height)[0];
    const actor={...spawn,speed:.06,random:()=>.2};
    const planner=createPlanner({...scene,activities:[seat]},movement);
    const goal=planner.choose(actor,[actor],width,height,0);assert.ok(goal);
    const arrivedAt=travel(actor,goal,width,height);
    assert.ok(planner.arrive(actor,arrivedAt));
    assert.ok(planner.isUsing(actor,actor.activity.readAt+1));assert.equal(actor.activity.phase,"seated");
    const standAt=actor.activity.standAt;
    planner.isUsing(actor,standAt);assert.equal(actor.activity.phase,"stand-up");
    planner.isUsing(actor,standAt+850);assert.equal(actor.activity.phase,"depart");
    assert.equal(planner.isUsing(actor,standAt+1200),false);
    travel(actor,spawn,width,height);
    assert.ok(Math.abs(actor.x-spawn.x)*width<1.2&&Math.abs(actor.y-spawn.y)*height<1.2);
  }
});
