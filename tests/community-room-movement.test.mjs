import test from "node:test";
import assert from "node:assert/strict";
import movement from "../public/community/rnc/library-movement.js";
import scene from "../public/community/rnc/library-scene.js";

function random(seed) {
  let value = seed >>> 0;
  return () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
function walkers(count, width) {
  return movement.layout(count, width).map((point, index) => ({
    ...point, targetX: point.x, targetY: point.y,
    speed: 0.018, random: random(index + 81),
  }));
}
function assertClear(actors, width, height) {
  for (let index = 0; index < actors.length; index++) {
    assert.ok(movement.isFree(actors[index], actors, width, height, actors[index]), "walker " + index + " stays clear of neighbours and room edges");
  }
}
function target(actor, actors, width, height) {
  const point = movement.destination(actor, actors, width, height);
  actor.path = point.path;
  actor.targetX = point.x;
  actor.targetY = point.y;
}

test("Chibi start spread across the floor and large crowds keep the larger artwork size", () => {
  for (const width of [746, 900, 1175, 1432]) {
    const height = width * scene.canvas.height / scene.canvas.width;
    assert.equal(movement.layout(0, width).length, 0);
    const pair = movement.layout(2, width);
    assert.ok(pair[1].x - pair[0].x > 0.4);
    for (const count of [1, 2, 6, 12]) {
      const actors = walkers(count, width);
      assert.ok(actors.length > 0 && actors.length <= count);
      assertClear(actors, width, height);
    }
    assert.ok(movement.spriteSize(width) >= 80);
  }
});

test("walkers stop before a head-on collision and cannot walk through a paused neighbour", () => {
  const width = 1000, height = width * scene.canvas.height / scene.canvas.width;
  const actors = walkers(2, width);
  Object.assign(actors[0], {x: 0.49, y:.675, targetX: 0.65, targetY:.675, speed: 0.08});
  Object.assign(actors[1], {x: 0.65, y:.675, targetX: 0.49, targetY:.675, speed: 0.08});
  let blocked = 0;
  for (let frame = 0; frame < 400; frame++) {
    for (const actor of actors) {
      const next = movement.advance(actor, actors, width, height, 0.05);
      if (next.blocked) blocked++;
      actor.x = next.x; actor.y = next.y;
      assertClear(actors, width, height);
    }
  }
  assert.ok(blocked > 0);
  assert.ok(actors[0].x < actors[1].x);
  const stationary = {...actors[1]};
  for (let frame = 0; frame < 100; frame++) {
    Object.assign(actors[0], movement.advance(actors[0], actors, width, height, 0.05));
  }
  assert.equal(actors[1].x, stationary.x);
  assert.equal(actors[1].y, stationary.y);
  assertClear(actors, width, height);
});

test("four minutes of wandering stays separated at different screen sizes and frame rates", () => {
  for (const [width, fps] of [[746, 20], [900, 60], [1432, 30]]) {
    const height = width * scene.canvas.height / scene.canvas.width;
    const actors = walkers(12, width);
    actors.forEach(actor => target(actor, actors, width, height));
    let travelled = 0;
    for (let frame = 0; frame < fps * 240; frame++) {
      for (const actor of actors) {
        const next = movement.advance(actor, actors, width, height, 1 / fps);
        travelled += Math.abs(next.x - actor.x) * width + Math.abs(next.y - actor.y) * height;
        actor.x = next.x; actor.y = next.y;
        if (next.blocked || next.arrived) target(actor, actors, width, height);
      }
      assertClear(actors, width, height);
    }
    assert.ok(travelled > width, "crowd continues walking instead of freezing");
  }
});


test("routes go around the approved reading table and chairs and keep furniture feet occupied", () => {
  for (const width of [1050, 1617, 2400]) {
    const height = width * scene.canvas.height / scene.canvas.width;
    assert.equal(movement.isFree({x:830/2172,y:560/724},[],width,height),false,"reading table feet are occupied");
    assert.equal(movement.isFree({x:680/2172,y:590/724},[],width,height),false,"the near chair occupies its floor space");
    assert.equal(movement.isFree({x:.50,y:.807},[],width,height),true,"the central reading aisle stays walkable");
    for (const [name, from, to] of [
      ["reading table and chairs", {x:588/2172,y:570/724}, {x:1062/2172,y:570/724}],
    ]) {
      assert.equal(movement.canTravel(from, to, [], width, height), false, name + " blocks the straight line");
      const path = movement.findPath(from, to, width, height);
      assert.ok(path.length > 1, name + " has an alternate route at " + width);
      let previous = from;
      for (const point of path) {
        assert.ok(movement.canTravel(previous, point, [], width, height), name + " route avoids every footprint");
        previous = point;
      }
      const actor = {...from, targetX:to.x, targetY:to.y, path, speed:.08};
      let arrived = false;
      for (let frame = 0; frame < 10000; frame++) {
        const next = movement.advance(actor, [actor], width, height, 1/30);
        assert.equal(next.blocked, false, name + " route remains usable while moving");
        actor.x = next.x; actor.y = next.y;
        assert.ok(movement.isFree(actor, [actor], width, height, actor));
        if (next.arrived) { arrived = true; break; }
      }
      assert.ok(arrived, name + " reaches the other side");
    }
  }
});

test("furniture depth follows its feet while the platform edge stays outside the walking area", () => {
  for (const prop of scene.props) {
    const depth = scene.depthAt(prop.y);
    if(prop.foreground) assert.ok(prop.y>scene.floor.front,"the reading table and chairs is outside the walking strip");
    else {
      assert.ok(scene.depthAt(prop.y - .01, 1) < depth, prop.id + " hides a Chibi walking behind");
      assert.ok(scene.depthAt(prop.y + .01, 1) > depth, prop.id + " stays behind a Chibi in front");
    }
    const [left, top, right, bottom] = prop.crop;
    assert.ok(left >= 0 && top >= 0 && right <= scene.canvas.width && bottom <= scene.canvas.height);
    assert.ok(left < right && top < bottom);
  }
});

test("wide rooms fitted to the screen height keep collisions aligned with the smaller furniture", () => {
  for (const [width,height] of [[1758,539],[2265,720],[1050,618]]) {
    const actors = movement.layout(12,width,height).map((point,index)=>({
      ...point,targetX:point.x,targetY:point.y,speed:.018,random:random(index+200),
    }));
    actors.forEach(actor=>target(actor,actors,width,height));
    let travelled=0;
    for(let frame=0;frame<600;frame++) {
      for(const actor of actors) {
        const next=movement.advance(actor,actors,width,height,1/20);
        travelled+=Math.abs(next.x-actor.x)*width+Math.abs(next.y-actor.y)*height;
        actor.x=next.x;actor.y=next.y;
        if(next.blocked||next.arrived)target(actor,actors,width,height);
      }
      assertClear(actors,width,height);
    }
    assert.ok(travelled>width/2,"crowd still wanders with the full ceiling visible");
    const from={x:588/2172,y:570/724},to={x:1062/2172,y:570/724};
    assert.equal(movement.canTravel(from,to,[],width,height),false,"the reading table and chairs still blocks its foot area");
    const path=movement.findPath(from,to,width,height);
    assert.ok(path.length>1,"can walk around the fitted reading table and chairs");
    let anchor=from;
    for(const point of path) {
      assert.ok(movement.canTravel(anchor,point,[],width,height));
      anchor=point;
    }
  }
});

test("walks ease into cruise speed, slow before the destination and restart gently after a stop",()=>{
  const width=1617,height=539;
  const actor={x:.49,y:.675,targetX:.65,targetY:.675,path:[{x:.65,y:.675}],speed:.04};
  const speeds=[];
  for(let frame=0;frame<1000;frame++) {
    const next=movement.advance(actor,[actor],width,height,.05);
    assert.equal(next.blocked,false);
    if(next.arrived)break;
    speeds.push(Math.hypot((next.x-actor.x)*width,(next.y-actor.y)*height)/.05);
    actor.x=next.x;actor.y=next.y;
  }
  const cruise=actor.speed*width;
  assert.ok(speeds[0]>0&&speeds[0]<cruise*.25,"starts gently instead of instantly moving at cruise speed");
  assert.ok(Math.max(...speeds)>.95*cruise&&Math.max(...speeds)<=cruise+.001);
  assert.ok(speeds.at(-2)<cruise*.5,"slows before arriving");
  assert.equal(actor.motionSpeed,0);
  Object.assign(actor,{x:.49,targetX:.65,path:[{x:.65,y:.675}],motionSpeed:actor.speed});
  movement.stop(actor);assert.equal(actor.motionSpeed,0);
  const restart=movement.advance(actor,[actor],width,height,.05);
  assert.ok((restart.x-actor.x)*width<cruise*.05*.25);
});
