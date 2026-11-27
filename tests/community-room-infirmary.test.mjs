import test from "node:test";
import assert from "node:assert/strict";
import scene from "../public/community/rnc/library-scene.js";
import movement from "../public/community/rnc/library-movement.js";
import { createPlanner } from "../public/community/rnc/library-activities.js";

const at = (x, y) => ({ x: x / 2172, y: y / 724 });

function walk(from, to, width, height) {
  const path = movement.findPath(from, to, width, height);
  assert.ok(path.length, "a route exists");
  const actor = { ...from, path, targetX: to.x, targetY: to.y, speed: .07 };
  for (let frame = 0; frame < 12000; frame++) {
    const next = movement.advance(actor, [actor], width, height, 1 / 30);
    assert.equal(next.blocked, false, "walking stays clear of furniture and glass");
    actor.x = next.x; actor.y = next.y;
    if (next.arrived) return actor;
  }
  assert.fail("the route finishes");
}

test("infirmary activities can be reached and exited around the installed furniture", () => {
  try {
    scene.selectRoom("infirmary");
    for (const width of [1200, 1746, 2400]) {
      const height = width / 3;
      const origin = at(1185, 590);
      assert.ok(movement.isFree(origin, [], width, height));
      for (const spot of scene.activities) {
        assert.ok(movement.isFree(spot, [], width, height), `${spot.id}: usable at width ${width}`);
        const actor = walk(origin, spot, width, height);
        walk(actor, origin, width, height);
      }
    }
  } finally { scene.selectRoom("library"); }
});

test("the glass suite is entered through its right doorway instead of crossing the observation pane", () => {
  try {
    scene.selectRoom("infirmary");
    for (const width of [1200, 1746, 2400]) {
      const outside = at(1790, 591), inside = scene.activities.find(spot=>spot.id==="check-patient-bed"), height = width / 3;
      assert.equal(movement.canTravel(outside, inside, [], width, height), false);
      const path = movement.findPath(outside, inside, width, height);
      assert.ok(path.length);
      assert.ok(path.some(point => point.x * 2172 > 1991), "the route reaches the sliding doorway");
      walk(outside, inside, width, height);
    }
  } finally { scene.selectRoom("library"); }
});

test("the triage counter requires walking around it to reach the rear working position", () => {
  try {
    scene.selectRoom("infirmary");
    const front = scene.activities.find(spot => spot.id === "triage-front");
    const rear = scene.activities.find(spot => spot.id === "triage-rear");
    assert.equal(movement.canTravel(front, rear, [], 1746, 582), false);
    walk(front, rear, 1746, 582);
    walk(rear, front, 1746, 582);
  } finally { scene.selectRoom("library"); }
});

test("interior standing positions stay on the glass room floor while the metal base blocks walking",()=>{
  try {
    scene.selectRoom("infirmary");
    for(const width of [1200,1746,2400]) {
      const height=width/3;
      assert.equal(movement.isFree(at(1807,523),[],width,height),false,"the solid metal base is not a standing area");
      assert.ok(movement.isFree(at(1910,494),[],width,height),"the narrow floor in front of the trolley remains usable");
      for(const id of ["observe-treatment","inspect-arcane-instrument","check-patient-bed","check-medical-canister"]) {
        const spot=scene.activities.find(item=>item.id===id);
        assert.ok(spot.y*724<=494,"interior Chibis stand above the painted glazing sill");
        assert.ok(movement.isFree(spot,[],width,height));
      }
    }
    const pane=scene.props.find(prop=>prop.id==="infirmary-glass-main-pane");
    const inside=scene.activities.find(spot=>spot.id==="check-patient-bed");
    const outside=scene.activities.find(spot=>spot.id==="monitor-treatment");
    assert.ok(pane.visualOnly,"translucent glazing does not become another floor obstacle");
    assert.ok(scene.depthAt(inside.y)<scene.depthAt(pane.y,pane.depthTie));
    assert.ok(scene.depthAt(outside.y)>scene.depthAt(pane.y,pane.depthTie));
  } finally {scene.selectRoom("library");}
});

test("a waiting seat remains reserved while sitting, then releases for another visitor", () => {
  try {
    scene.selectRoom("infirmary");
    const spot = scene.activities.find(spot => spot.id === "waiting-seat-middle");
    const planner = createPlanner({ ...scene, activities: [spot] }, movement);
    const actor = { ...at(1185, 590), random: () => .3, speed: .07 };
    const other = { ...at(1250, 585), random: () => .3 };
    const goal = planner.choose(actor, [actor], 1746, 582, 0);
    assert.ok(goal);
    Object.assign(actor, walk(actor, goal, 1746, 582));
    assert.ok(planner.arrive(actor, 1000));
    assert.ok(planner.isUsing(actor, actor.activity.readAt + 1));
    assert.equal(actor.activity.phase, "seated");
    assert.equal(planner.choose(other, [other], 1746, 582, 2000), null, "the seat stays claimed");
    const standAt = actor.activity.standAt;
    planner.isUsing(actor, standAt);
    planner.isUsing(actor, standAt + 850);
    assert.equal(planner.isUsing(actor, standAt + 1200), false);
    assert.ok(planner.choose(other, [other], 1746, 582, standAt + 1201));
    walk(actor, at(1185, 590), 1746, 582);
  } finally { scene.selectRoom("library"); }
});

test("glass doorway and ward opening remain clear of apparatus and stationary activity poses",()=>{
  try {
    scene.selectRoom("infirmary");
    const device=scene.props.find(p=>p.id==="infirmary-medical-canister");
    const deviceRight=device.x*2172+(device.crop[2]-device.anchor[0])*device.scale;
    assert.ok(deviceRight<1965,"the whole device is on the treatment-room side of the doorway");
    const rear=scene.activities.find(a=>a.id==="triage-rear");
    assert.ok(rear.x*2172<900,"staff work behind the desk rather than in the ward threshold");
    const deviceActivity=scene.activities.find(a=>a.id==="check-medical-canister");
    assert.ok(deviceActivity.x*2172<1900,"using the device does not occupy the sliding doorway");
    for(const width of [1200,1746,2400])assert.ok(movement.isFree(at(2029,483),[],width,width/3));
    for(const seat of scene.activities.filter(a=>a.id.startsWith("waiting-seat-"))) {
      assert.ok(seat.seatFloorY*724>=595,"seated feet hang below the seat edge rather than standing on its cushion");
      assert.ok(seat.seatFloorY<=seat.y,"the transition remains close to the approach floor");
    }
  } finally {scene.selectRoom("library");}
});

test("observation seating places the character between the chair back and front arm without using its standing depth",()=>{
  const room=scene.rooms.infirmary;
  const seat=room.activities.find(a=>a.id==="observe-treatment");
  const back=room.props.find(p=>p.id===seat.prop),front=room.props.find(p=>p.id==="infirmary-observation-chair-front");
  assert.equal(seat.seated,true);
  assert.ok(back.y<seat.seatDepthY&&seat.seatDepthY<front.y);
  assert.ok(seat.seatFloorY<seat.y);
  assert.ok(seat.seatFloorX*2172<1540,"the seated pose leaves room before the adjacent instrument table");
});

test("infirmary preserves painted furniture contacts without detached CSS shadow duplicates",()=>{
  const room=scene.rooms.infirmary;
  for(const id of ["infirmary-waiting-bench","infirmary-stretcher","infirmary-medical-cabinet",
    "infirmary-triage-counter","infirmary-monitoring-station","infirmary-observation-chair",
    "infirmary-treatment-bed","infirmary-bedside-trolley"]) {
    const prop=room.props.find(p=>p.id===id);
    assert.match(prop.asset,/02-furniture\.webp$/,"the existing artwork retains its foot contacts");
    assert.equal(prop.shadow,false,id+": do not add a second floor shadow");
  }
  for(const prop of room.props) {
    assert.equal(prop.groundShadow,undefined,"no independently positioned dark patches remain in the infirmary");
  }
});
