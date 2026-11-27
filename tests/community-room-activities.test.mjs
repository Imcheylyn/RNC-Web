import test from "node:test";
import assert from "node:assert/strict";
import scene from "../public/community/rnc/library-scene.js";
import movement from "../public/community/rnc/library-movement.js";
import {createPlanner} from "../public/community/rnc/library-activities.js";

function walk(from,to,width,height) {
  const path=movement.findPath(from,to,width,height);
  assert.ok(path.length>0,"a safe route to the activity exists");
  const actor={...from,path,targetX:to.x,targetY:to.y,speed:.08};
  for(let frame=0;frame<10000;frame++) {
    const next=movement.advance(actor,[actor],width,height,1/30);
    assert.equal(next.blocked,false,"each step stays clear of furniture");
    actor.x=next.x;actor.y=next.y;
    if(next.arrived) {
      assert.ok(Math.hypot((actor.x-to.x)*width,(actor.y-to.y)*height)<1.2);
      return;
    }
  }
  assert.fail("route must finish");
}

test("Chibi can reach every activity and walk from front to rear around real furniture",()=>{
  try {
    for(const room of ["library","laboratory"]) {
      scene.selectRoom(room);
      for(const [width,height] of [[1200,400],[1617,539],[1746,582],[2400,600],[1692,564]]) {
        for(const spot of scene.activities) {
          assert.ok(movement.isFree(spot,[],width,height),room+" "+spot.id+" has floor space");
          assert.ok(movement.findPath(movement.layout(1,width,height)[0],spot,width,height).length,spot.id+" is reachable");
        }
        const [back,front]=scene.activities;
        assert.equal(movement.canTravel(back,front,[],width,height),false,"a table separates front and rear");
        walk(back,front,width,height);walk(front,back,width,height);
        const prop=scene.props.find(p=>p.id===back.prop);
        assert.ok(scene.depthAt(back.y,1)<scene.depthAt(prop.y),"table hides rear Chibi");
        if(room==="laboratory")assert.ok(scene.depthAt(front.y,1)>scene.depthAt(prop.y),"front Chibi hides table");
        else assert.ok(scene.depthAt(front.y,1)<scene.depthAt(prop.y),"the approved room approaches the reading table from its side");
      }
    }
  } finally {scene.selectRoom("library");}
});

test("the approved central aisle connects the rear shelves and foreground while art stays separate",()=>{
  const tables=scene.props.filter(p=>p.id.startsWith("reading-table"));
  for(const table of tables) assert.equal(table.asset,"library-approved-v6/02-furniture.webp");
  for(const width of [1617,2400]) {
    const height=width/3;
    for(const x of [.50]) {
      assert.ok(movement.canTravel({x,y:.675},{x,y:.83},[],width,height),"walk along the approved central reading aisle");
    }
  }
});

function fixture() {
  const room={activities:[{id:"book",x:.5,y:.8,kind:"reading",label:"Read"}]};
  const nav={isFree:()=>true,findPath:(from,to)=>[{x:to.x,y:to.y}]};
  const planner=createPlanner(room,nav);
  const actor=()=>({x:.3,y:.8,random:()=>.5});
  return {room,nav,planner,actor};
}

test("focused local review claims the requested real activity and respects occupied chairs and blocked paths",()=>{
  const {planner,actor,nav}=fixture(),a=actor(),b=actor();
  assert.ok(planner.chooseAt(a,"book",[a,b],1600,540));
  assert.equal(planner.chooseAt(b,"book",[a,b],1600,540),null);
  planner.cancel(a);
  nav.findPath=()=>[];
  assert.equal(planner.chooseAt(a,"book",[a,b],1600,540),null);
  assert.equal(planner.chooseAt(a,"missing",[a,b],1600,540),null);
});

test("one Chibi reserves an activity through its full use, then releases it with a wander cooldown",()=>{
  const {planner,actor}=fixture(),a=actor(),b=actor();
  assert.ok(planner.choose(a,[a,b],1600,540,0));
  assert.equal(planner.choose(b,[a,b],1600,540,0),null,"reserved while walking to it");
  assert.equal(planner.arrive(a,1000),true);
  assert.equal(a.activity.kind,"reading");
  assert.equal(planner.isUsing(a,2000),true);
  assert.equal(planner.choose(b,[a,b],1600,540,2000),null,"reserved while reading");
  assert.equal(planner.isUsing(a,8000),false);
  assert.ok(planner.choose(b,[a,b],1600,540,8000));
  assert.equal(planner.choose(a,[a,b],1600,540,8000),null,"takes a walking break after reading");
});

test("blocked paths and occupied targets are skipped; cancelling and room switches release reservations",()=>{
  const {planner,nav,actor}=fixture(),a=actor(),b=actor();
  nav.isFree=()=>false;
  assert.equal(planner.choose(a,[],1600,540,0),null);
  nav.isFree=()=>true;nav.findPath=()=>[];
  assert.equal(planner.choose(a,[],1600,540,0),null);
  nav.findPath=(from,to)=>[to];
  planner.choose(a,[],1600,540,0);planner.cancel(a,100,true);
  assert.equal(planner.choose(a,[],1600,540,200),null,"does not retry the same blocked target immediately");
  assert.ok(planner.choose(b,[],1600,540,200),"released for another Chibi");
  planner.arrive(b,300);planner.reset();
  assert.equal(b.activity,null);
  assert.ok(planner.choose(a,[],1600,540,6000),"room reset leaves no stale reservations");
});

test("a reading seat stays reserved through settling, sitting, reading, standing and the departure pause",()=>{
  const {room,planner,actor}=fixture();Object.assign(room.activities[0],{seated:true,facing:1});
  const a=actor(),b=actor();planner.choose(a,[a,b],1600,540,0);planner.arrive(a,1000);
  assert.equal(a.activity.phase,"settle");
  assert.equal(a.activity.standAt-a.activity.readAt,16000);
  for(const [time,phase]of [[1100,"settle"],[1449,"settle"],[1450,"sit-down"],[2299,"sit-down"],[2300,"seated"],[18299,"seated"],[18300,"stand-up"],[19149,"stand-up"],[19150,"depart"],[19499,"depart"]]) {
    assert.equal(planner.isUsing(a,time),true);assert.equal(a.activity.phase,phase);
    assert.equal(planner.choose(b,[a,b],1600,540,time),null,"chair stays reserved during "+phase);
  }
  assert.equal(planner.isUsing(a,19500),false,"walking starts after standing and a short pause");
  assert.equal(a.activity,null);assert.ok(planner.choose(b,[a,b],1600,540,19500));
  assert.equal(planner.choose(a,[a,b],1600,540,19500),null);
});

test("returning after a long suspension still gives the Chibi time to stand and settle before departure",()=>{
  const {room,planner,actor}=fixture();room.activities[0].seated=true;
  const a=actor();planner.choose(a,[],1600,540,0);planner.arrive(a,0);
  planner.isUsing(a,1500);assert.equal(a.activity.phase,"seated");
  assert.equal(planner.isUsing(a,60000),true);assert.equal(a.activity.phase,"stand-up");
  assert.equal(planner.isUsing(a,60849),true);
  assert.equal(planner.isUsing(a,60850),true);assert.equal(a.activity.phase,"depart");
  assert.equal(planner.isUsing(a,61199),true);
  assert.equal(planner.isUsing(a,61200),false);
});

test("a walker follows a real route to the chair and can walk away after reading",()=>{
  const width=1617,height=539,planner=createPlanner({...scene,activities:scene.activities.filter(spot=>spot.seated)},movement);
  let seed=37;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  // Seat routing is tested on its own; stationary-neighbour blocking has a separate crowd test.
  const actors=movement.layout(1,width,height).map(point=>({...point,random,speed:.018}));
  const a=actors[0],goal=planner.choose(a,actors,width,height,0);
  assert.ok(a.activityGoal.seated,"nearby walker chooses an available reading chair");
  Object.assign(a,{targetX:goal.x,targetY:goal.y,path:goal.path});
  let time=0;
  while(time<60000&&!a.activity) {
    const next=movement.advance(a,actors,width,height,.05);
    assert.equal(next.blocked,false);a.x=next.x;a.y=next.y;time+=50;
    if(next.arrived)assert.ok(planner.arrive(a,time));
  }
  assert.equal(a.activity.phase,"settle","route reaches the real seat");
  planner.isUsing(a,time+1300);assert.equal(a.activity.phase,"seated");
  const standAt=a.activity.standAt;
  planner.isUsing(a,standAt);assert.equal(a.activity.phase,"stand-up");
  assert.equal(planner.isUsing(a,standAt+850),true);
  assert.equal(a.activity.phase,"depart");
  assert.equal(planner.isUsing(a,standAt+1200),false);
  const nextWalk=movement.destination(a,actors,width,height);
  assert.ok(nextWalk.path.length,"seated feet remain on a valid exit route");
  Object.assign(a,{path:nextWalk.path,targetX:nextWalk.x,targetY:nextWalk.y});
  const next=movement.advance(a,actors,width,height,.05);
  assert.equal(next.blocked,false);
  assert.ok(Math.hypot(next.x-a.x,next.y-a.y)>0,"starts walking again");
});


test("the drafting chair is reserved while working, then releases and the Chibi walks away",()=>{
  try {
    scene.selectRoom("laboratory");
    const width=1617,height=539;
    const spot=scene.activities.find(activity=>activity.id==="drafting-desk");
    const chair=scene.props.find(prop=>prop.id==="research-drafting-chair");
    const cushionFront=scene.props.find(prop=>prop.id==="research-drafting-chair-front");
    const nearArm=scene.props.find(prop=>prop.id==="research-drafting-chair-arm");
    assert.ok(spot.seated);
    assert.ok(scene.depthAt(chair.y)<scene.depthAt(spot.seatDepthY,1));
    assert.ok(scene.depthAt(spot.seatDepthY,1)<scene.depthAt(cushionFront.y,cushionFront.depthTie));
    assert.ok(scene.depthAt(spot.seatDepthY,1)<scene.depthAt(nearArm.y,nearArm.depthTie));
    assert.ok(cushionFront.crop[1]>300,"the front cushion mask stays below the backrest");
    assert.ok(spot.seatFloorX<chair.x,"the seated silhouette rests on the forward part of the cushion");

    const planner=createPlanner({...scene,activities:[spot]},movement);
    const actor={...movement.layout(1,width,height)[0],random:()=>.5,speed:.05};
    const visitor={...actor};
    const goal=planner.choose(actor,[actor],width,height,0);
    assert.ok(goal);
    Object.assign(actor,{path:goal.path,targetX:goal.x,targetY:goal.y});
    let time=0;
    while(time<60000&&!actor.activity){
      const next=movement.advance(actor,[actor],width,height,.05);
      assert.equal(next.blocked,false);
      actor.x=next.x;actor.y=next.y;time+=50;
      if(next.arrived)assert.ok(planner.arrive(actor,time));
    }
    assert.equal(actor.activity?.id,"drafting-desk");
    const seatedAt=actor.activity.readAt;
    const standAt=actor.activity.standAt;
    assert.equal(planner.isUsing(actor,seatedAt),true);
    assert.equal(actor.activity.phase,"seated");
    assert.ok(standAt-seatedAt>=12000&&standAt-seatedAt<=20000);
    assert.equal(planner.choose(visitor,[],width,height,seatedAt),null);

    planner.isUsing(actor,standAt);
    assert.equal(actor.activity.phase,"stand-up");
    planner.isUsing(actor,standAt+850);
    assert.equal(actor.activity.phase,"depart");
    assert.equal(planner.isUsing(actor,standAt+1200),false);
    assert.equal(planner.choose(actor,[actor],width,height,standAt+1200),null);
    assert.ok(planner.choose(visitor,[],width,height,standAt+1200));

    const nextWalk=movement.destination(actor,[actor],width,height);
    assert.ok(nextWalk.path.length);
    Object.assign(actor,{path:nextWalk.path,targetX:nextWalk.x,targetY:nextWalk.y});
    const step=movement.advance(actor,[actor],width,height,.05);
    assert.equal(step.blocked,false);
    assert.ok(Math.hypot(step.x-actor.x,step.y-actor.y)>0);
  } finally {scene.selectRoom("library");}
});

test("the research sofa seats one Chibi inside the cushion and releases it after standing",()=>{
  try {
    scene.selectRoom("laboratory");
    const sofa=scene.props.find(prop=>prop.id==="research-rest-bench");
    const front=scene.props.find(prop=>prop.id==="research-rest-bench-front");
    const seats=scene.activities.filter(spot=>spot.seated&&spot.prop===sofa.id);
    assert.equal(seats.length,1,"the narrow sofa cannot reserve overlapping body positions");
    const [spot]=seats;
    assert.ok(spot.seatFloorY>sofa.y,"feet hang below the sofa instead of resting on the cushion");
    assert.ok(spot.seatFloorY<spot.y,"sitting still raises the feet off the walking floor");
    const depth=scene.depthAt(spot.seatDepthY,1);
    assert.ok(scene.depthAt(sofa.y)<depth);
    assert.ok(depth<scene.depthAt(front.y,front.depthTie));
    const planner=createPlanner({...scene,activities:seats},movement);
    const actor={...movement.layout(1,1617,539)[0],random:()=>.5};
    const visitor={...actor};
    assert.ok(planner.choose(actor,[actor],1617,539,0));
    assert.ok(planner.arrive(actor,1000));
    const standAt=actor.activity.standAt;
    planner.isUsing(actor,actor.activity.readAt);
    assert.equal(actor.activity.phase,"seated");
    assert.equal(planner.choose(visitor,[],1617,539,2000),null);
    planner.isUsing(actor,standAt);
    assert.equal(actor.activity.phase,"stand-up");
    planner.isUsing(actor,standAt+850);
    assert.equal(planner.isUsing(actor,standAt+1200),false);
    assert.ok(planner.choose(visitor,[],1617,539,standAt+1200));
  } finally {scene.selectRoom("library");}
});

test("new library furniture remains reachable from both aisles and a sofa reader is layered inside the seat",()=>{
  const sofa=scene.props.find(p=>p.id==="reading-sofa");
  const front=scene.props.find(p=>p.id==="reading-sofa-front");
  const seat=scene.activities.find(p=>p.id==="sofa-reading");
  assert.ok(scene.depthAt(sofa.y)<scene.depthAt(seat.seatDepthY,1));
  assert.ok(scene.depthAt(seat.seatDepthY,1)<scene.depthAt(front.y,front.depthTie));
  assert.ok(scene.depthAt(seat.y,1)>scene.depthAt(front.y,front.depthTie),"walking in front stays in front");
  assert.ok(seat.seatFloorY<seat.y,"sitting raises feet onto the cushion without rescaling the Chibi");
  const spots=scene.activities.filter(s=>["sofa-reading","library-checkout","globe-study","record-listening"].includes(s.id));
  assert.equal(spots.length,4);
  for(const [width,height] of [[1200,400],[1617,539],[2400,600]]) {
    for(const spot of spots) {
      const from=movement.layout(1,width,height)[0];
      walk(from,spot,width,height);walk(spot,from,width,height);
    }
  }
});

test("the record player is reserved for a listening break then released for another resident",()=>{
  const {room,planner,actor}=fixture();
  Object.assign(room.activities[0],{kind:"listening",duration:[9000,14000]});
  const a=actor(),b=actor();
  planner.choose(a,[a,b],1600,540,0);planner.arrive(a,1000);
  assert.equal(a.activity.until,12500);
  assert.equal(planner.isUsing(a,12499),true);
  assert.equal(planner.choose(b,[a,b],1600,540,12499),null);
  assert.equal(planner.isUsing(a,12500),false);
  assert.ok(planner.choose(b,[a,b],1600,540,12500));
});
