import test from "node:test";
import assert from "node:assert/strict";
import loader from "../public/community/rnc/library-loader.js";
import scene from "../public/community/rnc/library-scene.js";
import movement from "../public/community/rnc/library-movement.js";

function pending() { let resolve; const promise=new Promise(done=>resolve=done); return {promise,resolve}; }
function response(room,characters=[]) {return {ok:true,async json(){return {room:{id:room},characters,period:1,refreshAfterMs:60000};}};}

test("a late previous-room response cannot overwrite the new room, including same-period data", async()=>{
  const requests=[];
  const api=loader.createRoomLoader((url,options)=>{const request=pending();requests.push({...request,url,options});return request.promise;});
  const old=api.load("library");const next=api.load("laboratory");
  assert.equal(requests[0].options.signal.aborted,true);
  requests[1].resolve(response("laboratory",[{id:"researcher"}]));
  assert.equal((await next).characters[0].id,"researcher");
  requests[0].resolve(response("library",[{id:"timekeeper"}]));
  assert.equal(await old,null);
  const hidden=api.load("infirmary");api.cancel();requests[2].resolve(response("infirmary"));
  assert.equal(await hidden,null);
});

test("room loading reports failures, rejects mismatched payloads and allows retry", async()=>{
  let count=0;
  const api=loader.createRoomLoader(async()=>{
    if(!count++)return {ok:false,async json(){return {error:"Temporary failure"};}};
    return response("library");
  });
  await assert.rejects(api.load("library"),/Temporary failure/);
  assert.equal((await api.load("library")).room.id,"library");
  await assert.rejects(api.load("laboratory"),/ข้อมูลห้องไม่ครบ/);
});

test("triangles cycle rooms while changing room geometry clears the Library obstacle cache",()=>{
  assert.equal(scene.adjacent("library",1),"laboratory");
  assert.equal(scene.adjacent("library",-1),"infirmary");
  assert.equal(scene.adjacent("infirmary",1),"library");
  const from={x:588/2172,y:570/724},to={x:1062/2172,y:570/724},width=1400,height=800;
  scene.selectRoom("library");assert.equal(movement.canTravel(from,to,[],width,height),false);
  for(const id of ["infirmary"]) {
    scene.selectRoom(id);assert.equal(movement.canTravel(from,to,[],width,height),true);
    const actors=movement.layout(12,width,height);
    assert.ok(actors.length>=6);
    for(const actor of actors) assert.ok(movement.isFree(actor,actors,width,height,actor));
  }
  assert.equal(scene.selectRoom("unknown"),false);
  scene.selectRoom("library");assert.equal(scene.temporary,false);assert.equal(movement.canTravel(from,to,[],width,height),false);
});


function tabStorage() {
  const records = new Map();
  return { getItem:key=>records.get(key)||null, setItem:(key,value)=>records.set(key,value), removeItem:key=>records.delete(key) };
}

test("reopening and switching back reuse room metadata through the assignment period", async()=>{
  const storage=tabStorage();let time=1000,calls=0;
  const fetcher=async url=>{calls++;const result=response(url.split("/").pop(),[{id:"member"}]);const data=await result.json();data.refreshAfterMs=20*60_000;return {ok:true,async json(){return data;}};};
  const options={userId:"member-a",storage,now:()=>time};
  const first=loader.createRoomLoader(fetcher,options);
  await first.load("library");await first.load("laboratory");await first.load("library");
  assert.equal(calls,2,"only the first visit to each room calls the API");
  time+=6*60_000;
  const reopened=loader.createRoomLoader(fetcher,options);
  const cached=await reopened.load("library");
  assert.equal(calls,2,"normal page reload reuses the same tab's cache beyond five minutes");
  assert.equal(cached.refreshAfterMs,14*60_000,"retains the roster deadline for the assignment period");
  await reopened.load("library");assert.equal(calls,2,"session metadata remains reusable until its assignment boundary");
  time=1000+20*60_000;
  await reopened.load("library");assert.equal(calls,3,"a new assignment period refreshes the roster");
  await reopened.load("library",{fresh:true});assert.equal(calls,4,"explicit retry bypasses cache");
});

test("cached rosters expire at the server-provided room boundary and never cross accounts",async()=>{
  const storage=tabStorage();let time=1000,calls=0;
  const fetcher=async()=>{calls++;return response("library");};
  const options={userId:"member-a",storage,now:()=>time};
  await loader.createRoomLoader(fetcher,options).load("library");
  await loader.createRoomLoader(fetcher,{...options,userId:"member-b"}).load("library");
  assert.equal(calls,2,"a different Discord account cannot reuse the previous account's roster");
  time=61_000;
  await loader.createRoomLoader(fetcher,options).load("library");
  assert.equal(calls,3,"the expired account-scoped roster is fetched again");
});

test("unavailable tab storage still permits in-page caching and cached navigation cancels a stale request",async()=>{
  const requests=[];
  const blocked={getItem(){throw new Error("blocked");},setItem(){throw new Error("blocked");},removeItem(){throw new Error("blocked");}};
  const api=loader.createRoomLoader((url,options)=>{const item=pending();requests.push({...item,url,options});return item.promise;},{userId:"member",storage:blocked,now:()=>1000});
  const first=api.load("library");requests[0].resolve(response("library"));await first;
  const loading=api.load("laboratory");
  const cached=await api.load("library");assert.equal(cached.room.id,"library");assert.equal(requests.length,2);
  assert.equal(requests[1].options.signal.aborted,true);
  requests[1].resolve(response("laboratory"));assert.equal(await loading,null);
});

test("failures and corrupt stored entries are not reused as successful rosters",async()=>{
  let calls=0;const storage=tabStorage();
  const fetcher=async()=>{calls++;if(calls===1)return {ok:false,async json(){return {error:"Temporary failure"};}};return response("library");};
  const options={userId:"member",storage,now:()=>1000};
  const api=loader.createRoomLoader(fetcher,options);
  await assert.rejects(api.load("library"),/Temporary failure/);
  await api.load("library");assert.equal(calls,2);
  storage.setItem("rnc:room-roster:v4:member:library","invalid json");
  await loader.createRoomLoader(fetcher,options).load("library");assert.equal(calls,3);
});

test("the attendance policy does not reuse an older always-present roster from tab storage",async()=>{
  const storage=tabStorage();let calls=0;
  const oldData=await response("library",[{id:"previously-always-present"}]).json();
  storage.setItem("rnc:room-roster:v3:member:library",JSON.stringify({
    userId:"member",savedAt:1000,expiresAt:61000,refreshAt:61000,data:oldData,
  }));
  const api=loader.createRoomLoader(async()=>{calls++;return response("library",[]);},
    {userId:"member",storage,now:()=>2000});
  assert.deepEqual((await api.load("library")).characters,[],"a newly absent character is not restored by the previous policy cache");
  await api.load("library");assert.equal(calls,1,"the replacement roster is still cached normally");
});

test("a fresh tab uses authenticated HTML's three room rosters without any API requests",async()=>{
  let time=1000,calls=0
  const roomEntries=await Promise.all(["library","laboratory","infirmary"].map(async room=>[room,await response(room).json()]))
  const bootstrap={period:1,cacheForMs:45_000,rooms:Object.fromEntries(roomEntries)}
  const storage=tabStorage()
  const api=loader.createRoomLoader(async url=>{calls++;return response(url.split("/").pop());},{userId:"member-a",storage,now:()=>time,bootstrap})
  assert.equal(api.seededRooms,3)
  for(const room of Object.keys(bootstrap.rooms)) assert.equal((await api.load(room)).room.id,room)
  assert.equal(calls,0,"the first visit and both room switches use server-embedded data")
  const sameTab=loader.createRoomLoader(async()=>{calls++;return response("library");},{userId:"member-a",storage,now:()=>time})
  await sameTab.load("library");assert.equal(calls,0)
  time+=45_000
  await sameTab.load("library");assert.equal(calls,0,"the open document keeps its already authenticated roster")
  const reopened=loader.createRoomLoader(async()=>{calls++;return response("library");},{userId:"member-a",storage,now:()=>time})
  await reopened.load("library");assert.equal(calls,1,"a new document still honors the server snapshot's remaining lifetime")
})

test("switching rooms throughout the assignment period performs no requests until its deadline",async()=>{
  let time=1000,calls=0;
  const fetcher=async url=>{
    calls++;
    return {ok:true,async json(){return {room:{id:url.split("/").pop()},characters:[],period:Math.floor(time/1_800_000),refreshAfterMs:1_800_000-time};}};
  };
  const api=loader.createRoomLoader(fetcher,{userId:"member",storage:tabStorage(),now:()=>time});
  await api.load("library");await api.load("laboratory");
  for(time=6*60_000;time<30*60_000;time+=60_000) {
    await api.load("library");await api.load("laboratory");
  }
  assert.equal(calls,2,"repeated room navigation does not add API requests during the same period");
  await api.load("library");assert.equal(calls,3,"the next assignment period is fetched");
});

test("expired, mismatched or unauthenticated bootstrap data falls back to the protected API",async()=>{
  let calls=0
  const fetcher=async()=>{calls++;return response("library");}
  const good=await response("library").json()
  for(const options of [
    {userId:"member",bootstrap:{period:1,cacheForMs:0,rooms:{library:good}}},
    {userId:"member",bootstrap:{period:2,cacheForMs:10_000,rooms:{library:good}}},
    {userId:"",bootstrap:{period:1,cacheForMs:10_000,rooms:{library:good}}},
  ]) {
    const api=loader.createRoomLoader(fetcher,{...options,now:()=>1000})
    assert.equal(api.seededRooms,0)
    await api.load("library")
  }
  assert.equal(calls,3)
})

test("room panoramas retain their own furniture and platform coordinates when cycling rooms",()=>{
  try {
    scene.selectRoom("laboratory");
    assert.equal(scene.temporary,false);assert.equal(scene.fit,"panorama");
    assert.deepEqual(scene.canvas,{width:2172,height:724});
    assert.equal(scene.floor.front,scene.rooms.library.floor.front,"the research hall shares the Library's front walking boundary");
    assert.ok(scene.floor.back<scene.rooms.library.floor.back,"the research hall uses a deeper walkable floor");
    assert.equal(scene.platform.targetTop,scene.rooms.library.platform.targetTop,"both maps share the same platform level");
    assert.equal(scene.platform.sourceTop,650/724,"the registered source art stays aligned while its platform is raised");
    assert.equal(scene.layers[0][1],"research-approved-v5/01-background.webp");
    assert.equal(scene.layers[1][1],"research-approved-v5/02-furniture.webp");
    for(const [width,height] of [[1617,539],[1746,582],[2400,600]]) {
      const actors=movement.layout(12,width,height);
      assert.ok(actors.length>=3);
      for(const actor of actors) assert.ok(movement.isFree(actor,actors,width,height,actor));
      const stool=scene.props.find(prop=>prop.id==="research-stool-left");
      const stoolBounds=scene.footprint(stool,width,height);
      const stoolCenter={x:(stoolBounds.left+stoolBounds.right)/2,y:(stoolBounds.top+stoolBounds.bottom)/2};
      assert.equal(movement.isFree(stoolCenter,[],width,height),false,"the microscope stool occupies its real floor footprint");
      const from=scene.activities.find(activity=>activity.id==="bench-rear");
      const to=scene.activities.find(activity=>activity.id==="bench-front");
      assert.equal(movement.canTravel(from,to,[],width,height),false,"the lab bench blocks a direct walk between the rear and front floor");
      const path=movement.findPath(from,to,width,height);
      assert.ok(path.length>1,"there is a way around the bench and stool");
      let start=from;for(const end of path){assert.ok(movement.canTravel(start,end,[],width,height));start=end;}
    }
    scene.selectRoom("infirmary");assert.deepEqual(scene.canvas,{width:2172,height:724});assert.equal(scene.fit,"panorama");
    assert.equal(scene.temporary,false);assert.equal(scene.platform.targetTop,scene.rooms.library.platform.targetTop);
    assert.equal(scene.layers[0][1],"infirmary-approved-v1/01-background.webp");
    assert.equal(scene.layers[1][1],"infirmary-approved-v1/02-furniture.webp");
    scene.selectRoom("library");assert.deepEqual(scene.canvas,{width:2172,height:724});assert.equal(scene.fit,"panorama");assert.equal(scene.spriteScale,1);
    assert.equal(scene.foreground.length,0);assert.equal(scene.platform.targetTop,628/724);assert.equal(scene.platform.sourceTop,scene.platform.targetTop);assert.equal(scene.props[0].id,"shelves-left");assert.equal(scene.layers[0][1],"library-approved-v6/01-background.webp");
    assert.equal(scene.navigation,null,"returning to the Library restores its original navigation defaults");
  } finally { scene.selectRoom("library"); }
});


test("one protected refresh primes all three rooms without nesting the full snapshot in tab storage",async()=>{
  let calls=0,time=1000;
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  const make=id=>({room:{id},period:4,characters:[],cacheForMs:30_000,refreshAfterMs:30_000});
  const snapshot={period:4,cacheForMs:30_000,rooms:Object.fromEntries(["library","laboratory","infirmary"].map(id=>[id,make(id)]))};
  const api=loader.createRoomLoader(async()=>{calls++;return {ok:true,async json(){return {...make("library"),roomSnapshot:snapshot};}};},
    {userId:"member",storage,now:()=>time});
  const first=await api.load("library");
  assert.equal(first.roomSnapshot,undefined);
  await api.load("laboratory");await api.load("infirmary");
  assert.equal(calls,1);
  assert.equal(values.size,3);
  for(const record of values.values())assert.equal(JSON.parse(record).data.roomSnapshot,undefined);
  time+=30_001;await api.load("library");assert.equal(calls,2,"expiry still refreshes through the authenticated API");
});
