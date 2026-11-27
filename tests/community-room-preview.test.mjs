import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { createPreview } = createRequire(import.meta.url)("../public/community/rnc/library-preview.js");

const timekeeper=Object.freeze({id:"a",name:"Keeper",position:"Timekeeper",image:"/chibi/a",seed:1,isVisitor:false});
const intern=Object.freeze({id:"b",name:"Intern",position:"Intern",image:"/chibi/b",seed:2,isVisitor:false});
const medic=Object.freeze({id:"c",name:"Medic",position:"Medic",image:"/chibi/c",seed:3,isVisitor:false});
const snapshot=Object.freeze({rooms:Object.freeze({
  library:Object.freeze({characters:Object.freeze([timekeeper,intern])}),
  laboratory:Object.freeze({characters:Object.freeze([])}),
  infirmary:Object.freeze({characters:Object.freeze([])}),
})});
const options={enabled:true,hostname:"localhost",search:"?chibiPreview=1",snapshot};

test("local preview copies existing Chibis into the infirmary without mutating roster or character positions",()=>{
  const original=JSON.stringify(snapshot), preview=createPreview(options);
  const visitors=preview.charactersFor("infirmary",[]);
  assert.deepEqual(visitors.map(c=>[c.id,c.position,c.image]),[
    ["a","Timekeeper","/chibi/a"],["b","Intern","/chibi/b"],
  ]);
  assert.ok(visitors.every(c=>c.isVisitor));
  assert.notEqual(visitors[0],timekeeper);
  assert.equal(JSON.stringify(snapshot),original,"shared and cached data remains unchanged");
  const actual=[timekeeper];
  assert.equal(preview.charactersFor("library",actual),actual);
  assert.equal(preview.charactersFor("laboratory",actual),actual);
});

test("browser hostname and opt-in cannot activate preview without the server's development capability",()=>{
  const actual=[medic];
  for(const override of [
    {enabled:false},{enabled:undefined},{hostname:"example.vercel.app"},
    {hostname:"localhost.example.com"},{search:""},{search:"?chibiPreview=0"},
  ]) {
    const preview=createPreview({...options,...override});
    assert.equal(preview.active,false);
    assert.equal(preview.charactersFor("infirmary",actual),actual);
  }
});

test("preview deduplicates natural residents and does not invent Chibis when no samples exist",()=>{
  const preview=createPreview(options);
  assert.deepEqual(preview.charactersFor("infirmary",[intern,medic]).map(c=>c.id),["b","c","a"]);
  assert.equal(preview.charactersFor("infirmary",[medic])[0].isVisitor,false);
  assert.deepEqual(createPreview({...options,snapshot:null}).charactersFor("infirmary",[]),[]);
  const many=Array.from({length:20},(_,i)=>({...intern,id:"visitor-"+i}));
  assert.equal(preview.charactersFor("infirmary",many).length,12);
});

test("a local focus link can start beside a real activity without moving other residents or creating overlaps",()=>{
  const positions=[{x:.2,y:.8},{x:.8,y:.8}];
  const activities=[{id:"waiting-seat-left",x:.1,y:.84}];
  const preview=createPreview({...options,search:"?chibiPreview=1&previewSpot=waiting-seat-left"});
  let checks=0;
  const focused=preview.positionsFor("infirmary",activities,positions,(point,others)=>{
    checks++;assert.equal(point,activities[0]);assert.deepEqual(others,[positions[1]]);return true;
  });
  assert.deepEqual(focused,[{x:.1,y:.84},positions[1]]);
  assert.deepEqual(positions,[{x:.2,y:.8},{x:.8,y:.8}]);
  assert.equal(preview.positionsFor("infirmary",activities,positions,()=>false),positions);
  assert.equal(preview.positionsFor("library",activities,positions,()=>true),positions);
  assert.equal(createPreview({...options,enabled:false,search:"?chibiPreview=1&previewSpot=waiting-seat-left"}).positionsFor("infirmary",activities,positions,()=>true),positions);
  assert.equal(checks,1);
});

test("focused character/activity review remains local and can only reuse a character already present in the roster",()=>{
  const preview=createPreview({...options,search:"?chibiPreview=1&previewSpot=observe-treatment&previewCharacter=b"});
  assert.deepEqual(preview.charactersFor("infirmary",[]).map(c=>c.id),["b","a"]);
  assert.equal(preview.firstActivityFor("infirmary",0),"observe-treatment");
  assert.equal(preview.firstActivityFor("infirmary",1),null);
  assert.equal(preview.firstActivityFor("library",0),null);
  const normal=createPreview({...options,enabled:false,search:"?chibiPreview=1&previewSpot=observe-treatment&previewCharacter=b"});
  assert.equal(normal.firstActivityFor("infirmary",0),null);
  assert.equal(normal.charactersFor("infirmary",[timekeeper])[0],timekeeper);
  const solo=createPreview({...options,search:"?chibiPreview=1&previewSpot=observe-treatment&previewCharacter=b&previewSolo=1"});
  assert.deepEqual(solo.charactersFor("infirmary",[]).map(c=>c.id),["b"]);
  assert.equal(solo.charactersFor("library",[timekeeper,intern]).length,2);
});
