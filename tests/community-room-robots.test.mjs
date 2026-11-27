import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import scene from "../public/community/rnc/library-scene.js";
import movement from "../public/community/rnc/library-movement.js";
import {createSimulation} from "../public/community/rnc/research-robots.js";

function seeded(seed){return()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x1_0000_0000);}

test("the research room keeps its furniture and robot atlas on registered separate layers",()=>{
  try {
    scene.selectRoom("laboratory");
    assert.deepEqual(scene.layers.map(([,file])=>file),[
      "research-approved-v5/01-background.webp",
      "research-approved-v5/02-furniture.webp",
    ]);
    assert.ok(scene.layers.every(([,file])=>existsSync(new URL("../public/assets/rooms/"+file,import.meta.url))));
    const [cleaner,service]=scene.robots;
    assert.equal(cleaner.kind,"cleaner");assert.equal(service.kind,"service");
    assert.ok(existsSync(new URL("../public/assets/rooms/"+cleaner.asset,import.meta.url)));
    assert.equal(cleaner.asset,service.asset,"both animated robots use one transparent atlas");
    assert.ok(scene.activities.some(activity=>activity.id==="service-robot"));
    for(const prop of scene.props)assert.ok(prop.crop[2]<=scene.canvas.width&&prop.crop[3]<=scene.canvas.height,prop.id);
  } finally {scene.selectRoom("library");}
});

test("the cleaner patrols around furniture, returns to its dock, and pauses clear of Chibis",()=>{
  try {
    scene.selectRoom("laboratory");
    const width=1200,height=400,simulation=createSimulation(scene,movement,seeded(5));
    const residents=movement.layout(3,width,height).map((point,id)=>({...point,id,disabled:false}));
    for(let frame=0;frame<2400;frame++) {
      simulation.step(.05,residents,width,height);
      for(const robot of simulation.models) {
        assert.ok(robot.y>=scene.floor.back&&robot.y<=scene.floor.front,robot.id+" stays on the room floor");
        assert.ok(movement.isFree(robot,[],width*2,height*2),robot.id+" avoids furniture and the platform edge");
        const radius=(robot.crop[2]-robot.crop[0])*width/scene.canvas.width*.4;
        for(const person of residents) {
          const personRadius=movement.spriteSize(width)*movement.scaleAt(person.y)*.43;
          const halfHeight=17*height/scene.canvas.height+movement.spriteSize(width)*.08;
          const overlaps=((robot.x-person.x)*width/(radius+personRadius))**2
            +((robot.y-person.y)*height/halfHeight)**2<1;
          assert.equal(overlaps,false,robot.id+" waits instead of overlapping a Chibi");
        }
      }
    }
    const cleaner=simulation.models.find(robot=>robot.kind==="cleaner");
    const service=simulation.models.find(robot=>robot.kind==="service");
    assert.ok(cleaner.travelled>400,"the vacuum robot leaves its dock and patrols the atrium");
    assert.ok(service.travelled>200,"the standing robot visits nearby stations");
    assert.ok(cleaner.trips+service.trips>0,"robots complete a route and return to their station");
  } finally {scene.selectRoom("library");}
});
