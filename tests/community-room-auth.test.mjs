import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import ts from "typescript";

function load(file, dependencies, environment = "test") {
  const source=ts.transpileModule(readFileSync(new URL(file,import.meta.url),"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText;
  const module={exports:{}};
  vm.runInNewContext(source,{module,exports:module.exports,URL,Headers,Response,console,
    process:{cwd:()=>"/workspace",env:{NODE_ENV:environment}},
    require(name){assert.ok(Object.hasOwn(dependencies,name),name);return dependencies[name];},
  });
  return module.exports;
}
class NextResponse extends Response {
  static json(value,init={}) {return new NextResponse(JSON.stringify(value),{...init,headers:{"Content-Type":"application/json",...init.headers}});}
  static redirect(url,status) {return new NextResponse(null,{status,headers:{Location:String(url)}});}
}
function request(route, origin = "http://localhost:3002") {
  const url=origin+route;
  return {url,nextUrl:new URL(url),method:"GET",headers:new Headers()};
}
function harness(environment = "test", options = {}) {
  const wardrobeCalls=[];
  let user=null,checks=0,snapshots=0,rosters=0,contentReads=0;
  const snapshot={period:1,cacheForMs:30_000,rooms:{}};
  for(const id of ["library","laboratory","infirmary"])snapshot.rooms[id]={
    room:{id,name:id},period:1,cacheForMs:30_000,refreshAfterMs:60_000,total:1,
    characters:[{id:"chibi-"+id,name:"</script><script>untrusted character name</script>",position:"Timekeeper",image:"/image/chibi",seed:1}],
  };
  const auth={async getCommunitySession(){checks++;return {session:user?{userId:user,name:user,isStaff:false}:null};},hasStaffUnlock(){return false;}};
  const roomService={async listCommunityRooms(){snapshots++;return snapshot;},async listCommunityRoom(id){rosters++;return snapshot.rooms[id];}};
  const page=load("../app/community/[[...segments]]/route.ts",{
    "node:fs/promises":{async readFile(file){return file.endsWith("app-shell.html")
      ? '<html><head></head><body><script>window.initial=__RNC_BOOT_URL_JSON__;</script></body></html>'
      : '<html><head><script src="/community/rnc/library.js?v=old"></script></head><body></body></html>';}},
    "node:path":path,"next/server":{NextResponse},"@/lib/community-auth":auth,
    "@/lib/community-management":{async getCommunityContent(){contentReads++;return {};}},
    "@/lib/community-gallery":{async listCommunityGallery(){return [];}},"@/lib/db":{prisma:{}},
    "@/lib/community-collection":{async listCharacterThemeSongs(){return [];}},
    "@/lib/community-characters":{async listCommunityCharacters(){return [];},async findCommunityCharacter(){return options.character?[options.character][0]:null;}},
    "@/lib/community-wardrobe":{async listCharacterWardrobe(id,actor,staff){wardrobeCalls.push([id,actor.userId,staff]);if(options.wardrobeFails)throw new Error("wardrobe down");return {canEdit:true,canHaveMedium:false,characterName:"Hero",skins:[{id:"default"}]};}},
    "@/lib/community-rooms":roomService,
    "@/lib/community-room-assets.json":{default:{"/community/rnc/library.js":"0123456789abcdef"}},
  }, environment);
  class CollectionError extends Error {constructor(message,status=400){super(message);this.status=status;}}
  const http=load("../lib/community-collection-http.ts",{
    "next/server":{NextResponse},"@/lib/community-auth":auth,
    "@/lib/community-collection-policy":{CollectionError,object:value=>value},
  });
  const api=load("../app/api/community/rooms/[room]/route.ts",{
    "@/lib/community-collection-http":http,"@/lib/community-collection-policy":{CollectionError},
    "@/lib/community-room-policy":{COMMUNITY_ROOMS:{library:{},laboratory:{},infirmary:{}}},
    "@/lib/community-rooms":roomService,
  });
  return {page,api,snapshot,wardrobeCalls,login(id){user=id;},counts(){return {checks,snapshots,rosters,contentReads};}};
}
function bootstrap(html) {
  const match=/window\.__RNC_BOOTSTRAP__ = (.*?);<\/script>/.exec(html);
  assert.ok(match,"authenticated page embeds bootstrap data");return JSON.parse(match[1]);
}

test("unauthenticated room pages redirect before reading even a warm snapshot",async()=>{
  const h=harness();h.login("member-a");
  await h.page.GET(request("/community/rnc/rooms/library?rnc_inner=1"));
  assert.equal(h.counts().snapshots,1);h.login(null);
  for(const route of ["/community/rnc/rooms/library","/community/rnc/rooms/library?rnc_inner=1"]){
    const response=await h.page.GET(request(route));
    assert.equal(response.status,302);assert.equal(new URL(response.headers.get("location")).pathname,"/community");
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.ok(!(await response.text()).includes("untrusted character name"));
  }
  assert.equal(h.counts().snapshots,1,"a warm snapshot cannot bypass login");
});

test("authenticated members receive all room rosters while sessions stay personal and HTML is not publicly cached",async()=>{
  const h=harness();
  for(const member of ["member-a","member-b"]){
    h.login(member);
    const response=await h.page.GET(request("/community/rnc/rooms/library?rnc_inner=1"));
    assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"no-store");
    const html=await response.text(),data=bootstrap(html);
    assert.equal(data.currentUser.id,member);
    assert.deepEqual(Object.keys(data.roomSnapshot.rooms),["library","laboratory","infirmary"]);
    assert.ok(!html.includes("</script><script>untrusted character name"),"user-authored character names cannot break out of bootstrap JSON");
    assert.equal(data.roomSnapshot.rooms.library.characters[0].name,"</script><script>untrusted character name</script>");
  }
  assert.equal(h.counts().checks,2,"each viewer's login is checked separately");
});

test("the outer shell and unrelated pages do not fetch room snapshots",async()=>{
  const h=harness();h.login("member");
  const shell=await h.page.GET(request("/community/rnc/rooms/library"));assert.equal(shell.status,200);
  const profiles=await h.page.GET(request("/community/rnc/profiles?rnc_inner=1"));
  assert.equal(bootstrap(await profiles.text()).roomSnapshot,undefined);
  assert.equal(h.counts().snapshots,0);
});

test("room API still authorizes every request and rejects invalid rooms before accessing cached data",async()=>{
  const h=harness();h.login("member");
  const url=request("/api/community/rooms/library");
  const response=await h.api.GET(url,{params:Promise.resolve({room:"library"})});
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");
  const body=await response.json();
  assert.equal(body.room.id,"library");
  assert.deepEqual(body.roomSnapshot,h.snapshot,"one authorized refresh primes all rooms");
  assert.equal(h.counts().snapshots,1);
  h.login(null);
  assert.equal((await h.api.GET(url,{params:Promise.resolve({room:"library"})})).status,401);
  assert.equal(h.counts().snapshots,1);
  h.login("member-b");
  assert.equal((await h.api.GET(request("/api/community/rooms/unknown"),{params:Promise.resolve({room:"unknown"})})).status,404);
  assert.equal(h.counts().snapshots,1);
  assert.equal(h.counts().checks,3);
});

test("local Chibi preview requires login, an explicit opt-in, a loopback URL and development mode",async()=>{
  const route="/community/rnc/rooms/infirmary?rnc_inner=1&chibiPreview=1";
  const anonymous=harness("development");
  assert.equal((await anonymous.page.GET(request(route))).status,302);
  assert.equal(anonymous.counts().snapshots,0);
  for(const [environment,origin,query,allowed] of [
    ["development","http://localhost:3002","&chibiPreview=1",true],
    ["development","http://127.0.0.1:3002","&chibiPreview=1",true],
    ["development","http://[::1]:3002","&chibiPreview=1",true],
    ["development","http://localhost:3002","",false],
    ["development","https://preview.example.com","&chibiPreview=1",false],
    ["production","http://localhost:3002","&chibiPreview=1",false],
    ["production","https://example.vercel.app","&chibiPreview=1",false],
  ]) {
    const h=harness(environment);h.login("member");
    const response=await h.page.GET(request("/community/rnc/rooms/infirmary?rnc_inner=1"+query,origin));
    const data=bootstrap(await response.text());
    assert.equal(data.localRoomPreview===true,allowed,environment+" "+origin+query);
    assert.deepEqual(data.roomSnapshot,h.snapshot,"preview cannot modify the cached real roster");
    assert.equal(h.counts().snapshots,1,"preview reuses the normal snapshot read");
  }
});


test("Rooms skip unused content reads while the announcement/profile pages still receive content", async()=>{
  const h=harness();h.login("member");
  for(const id of ["library","laboratory","infirmary"]) {
    const response=await h.page.GET(request("/community/rnc/rooms/"+id+"?rnc_inner=1"));
    const data=bootstrap(await response.text());
    assert.equal(data.content,null);
    assert.ok(data.roomSnapshot);
  }
  assert.equal(h.counts().contentReads,0,"no announcement, settings, role or frame queries for Rooms");
  const response=await h.page.GET(request("/community/rnc/profiles?rnc_inner=1"));
  assert.ok(bootstrap(await response.text()).content);
  assert.equal(h.counts().contentReads,1);
});


test("Rooms fingerprint public script URLs while authenticated HTML remains no-store",async()=>{
  const h=harness();h.login("member");
  const response=await h.page.GET(request("/community/rnc/rooms/library?rnc_inner=1"));
  const html=await response.text();
  assert.match(html,/src="\/community\/rnc\/library\.js\?roomv=0123456789abcdef"/);
  assert.equal(bootstrap(html).roomAssetRevisions["/community/rnc/library.js"],"0123456789abcdef");
  assert.equal(response.headers.get("cache-control"),"no-store");
});

test("a character page ships the wardrobe list with its data, queried for the same viewer",async()=>{
  const h=harness("test",{character:{id:"hero",name:"Hero"}});h.login("member-a");
  const data=bootstrap(await (await h.page.GET(request("/community/rnc/character?id=hero&rnc_inner=1"))).text());
  assert.equal(data.characters.length,1);
  assert.equal(data.wardrobe.characterId,"hero");assert.equal(data.wardrobe.skins[0].id,"default");
  assert.deepEqual([...h.wardrobeCalls[0]],["hero","member-a",false]);
});

test("pages that do not show a wardrobe never query it",async()=>{
  const h=harness("test",{character:{id:"hero",name:"Hero",ownerId:"member-a"}});h.login("member-a");
  for(const route of ["/community/rnc/profiles?rnc_inner=1","/community/rnc/editor?id=hero&rnc_inner=1","/community/rnc/character?id=oc-local&rnc_inner=1","/community/rnc/character?rnc_inner=1"]){
    assert.equal(bootstrap(await (await h.page.GET(request(route))).text()).wardrobe,undefined,route);
  }
  assert.equal(h.wardrobeCalls.length,0);
});

test("a failing wardrobe preload leaves the character page working so the browser can retry",async()=>{
  const h=harness("test",{character:{id:"hero",name:"Hero"},wardrobeFails:true});h.login("member-a");
  const response=await h.page.GET(request("/community/rnc/character?id=hero&rnc_inner=1"));
  assert.equal(response.status,200);
  const data=bootstrap(await response.text());
  assert.equal(data.characters.length,1);assert.equal(data.wardrobe,undefined);
});

test("a character the viewer cannot open gets no wardrobe data",async()=>{
  const h=harness("test");h.login("member-a");
  const response=await h.page.GET(request("/community/rnc/character?id=hidden&rnc_inner=1"));
  assert.equal(bootstrap(await response.text()).wardrobe,undefined);
});
