import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import loader from "../public/community/rnc/library-loader.js";
import sceneAssets from "../public/community/rnc/library-scene-assets.js";
import preview from "../public/community/rnc/library-preview.js";
import {createPlanner} from "../public/community/rnc/library-activities.js";

// Execute the real page controller with a DOM/clock harness. Image src assignments
// stand in for browser resource requests; moving an existing node must not assign src.
async function page({ localPreview = false, backgroundTint = false, nightFloor = false, initialNight = 1 } = {}) {
  let time=1000,sequence=0,width=1500,height=500,requests=0;
  const timers=new Map(),frames=new Map(),observers=[],sources=[],robots=[];
  function emitter() {
    const listeners=new Map();
    return {addEventListener(type,fn,options){
      if(!listeners.has(type))listeners.set(type,[]);
      listeners.get(type).push({fn,once:options?.once});
    },emit(type,event={}){
      for(const entry of [...listeners.get(type)||[]]) {
        entry.fn(event);
        if(entry.once)listeners.set(type,listeners.get(type).filter(item=>item!==entry));
      }
    }};
  }
  const doc={...emitter(),hidden:false,activeElement:null};
  class Element {
    constructor(tag="div") {
      Object.assign(this,emitter());
      this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attributes={};
      this.hidden=false;this.style={setProperty(key,value){this[key]=value;}};
      this.classes=new Set();this.classList={
        add:(...names)=>names.forEach(name=>this.classes.add(name)),
        remove:(...names)=>names.forEach(name=>this.classes.delete(name)),
        toggle:(name,force)=>{const on=force??!this.classes.has(name);on?this.classes.add(name):this.classes.delete(name);},
        contains:name=>this.classes.has(name),
      };
      if(tag==="img"){this.complete=true;this.naturalWidth=200;}
    }
    set className(value){this.classes=new Set(value.split(/\s+/).filter(Boolean));}
    get className(){return [...this.classes].join(" ");}
    set src(value){this._src=value;sources.push(value);}
    get src(){return this._src;}
    get clientWidth(){return width;}
    get clientHeight(){return height;}
    get childNodes(){return this.children;}
    get firstElementChild(){return this.children[0];}
    append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);}}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
    replaceChildren(...nodes){for(const node of [...this.children])node.remove();this.append(...nodes);}
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key]??null;}
    removeAttribute(key){delete this.attributes[key];}
    querySelector(selector){
      for(const child of this.children){
        if(selector.startsWith(".")&&child.classes.has(selector.slice(1)))return child;
        const found=child.querySelector(selector);if(found)return found;
      }
      return null;
    }
  }
  doc.createElement=tag=>new Element(tag);doc.createElementNS=(_,tag)=>new Element(tag);
  const make=className=>{const element=new Element();element.className=className;return element;};
  const world=make("library-world"),crowd=make("library-residents"),tooltips=make("library-tooltips"),props=make("library-props");
  const viewport=make("library-viewport"),space=make("library-camera-space"),stage=make("library-stage");
  world.append(props,crowd,tooltips);space.append(world);viewport.append(space);stage.append(viewport);
  const previous=make("library-room-prev"),next=make("library-room-next"),retry=make("library-retry");
  for(const button of [previous,next])button.append(make("library-nav-name"));
  const status=new Element(),heading=new Element(),eyebrow=new Element(),note=new Element(),controls=new Element();
  const selectors={".library-world":world,".library-viewport":viewport,".library-residents":crowd,
    ".library-tooltips":tooltips,".library-props":props,".library-stage":stage,
    ".library-room-prev":previous,".library-room-next":next,".library-retry":retry,
    ".library-heading h1":heading,".library-eyebrow":eyebrow,".library-scene-note":note,
    ".library-lighting-controls":controls};
  const ids={libraryStatus:status,libraryCameraHint:new Element(),libraryRoomName:new Element(),libraryRoomNumber:new Element(),libraryPreviewExit:new Element()};
  ids.libraryPreviewExit.hidden=true;
  doc.querySelector=selector=>selectors[selector];doc.getElementById=id=>ids[id];
  const rooms=Object.fromEntries(["library","laboratory","infirmary"].map(id=>[id,{
    id,title:id,name:id,canvas:{width:1500,height:500},assetRoot:"/assets/rooms/",fit:"panorama",floor:{back:.5,front:.9},
    layers:[["library-wall",id+".webp"]],layerMasks:{},foreground:[],temporary:false,
    props:[{id:"desk",asset:id+"-desk.webp",crop:[0,0,100,100],anchor:[50,100],x:.5,y:.7,scale:1,shadow:false}],
    activities:[{id:"seat",x:.5,y:.8,seated:true,seatFloorX:.5,seatFloorY:.75,seatDepthY:.7,kind:"reading",prop:"desk",label:"Sit",facing:1}],
    robots:id==="laboratory"?[{id:"cleaner"}]:[],nightFloor:null,
  }]));
  if(backgroundTint)rooms.infirmary.lightRig={windowsLayer:"background"};
  if(nightFloor)rooms.infirmary.nightFloor={asset:"floor-artificial.webp",polygon:[[0,450],[500,450],[500,625],[0,625]],fade:[.2,.25]};
  const scene={rooms,selectRoom(id){Object.assign(this,rooms[id]);},
    adjacent(id,step){const ids=Object.keys(rooms);return ids[(ids.indexOf(id)+step+ids.length)%ids.length];},
    depthAt(y,tie=0){return y*10000+tie;},footprint(){return {left:.4,right:.6,top:.6,bottom:.7};},
  };scene.selectRoom("library");
  const movement={spriteSize:()=>100,scaleAt:()=>1,layout:count=>Array.from({length:count},()=>({x:.5,y:.8})),
    isFree:()=>true,findPath:(_,goal)=>[{x:goal.x,y:goal.y}],stop(){},
    destination:()=>({x:.6,y:.85,path:[{x:.6,y:.85}]}),
    advance:actor=>({x:actor.targetX,y:actor.targetY,arrived:true,blocked:false}),
  };
  const data=id=>({room:{id},period:Math.floor(time/1_800_000),cacheForMs:1_800_000,refreshAfterMs:1_800_000-time%1_800_000,
    characters:[{id,name:id,position:"Timekeeper",image:"/api/chibi/"+id,seed:37}]});
  let nightLevel=initialNight, prepareNight;
  const win={...emitter(),RNCRoomSceneAssets:sceneAssets,RNCLibraryScene:scene,RNCLibraryMovement:movement,RNCRoomActivities:{createPlanner},
    RNCRoomPreview:preview,
    RNCRoomLoader:{createRoomLoader:(fetcher,options)=>loader.createRoomLoader(fetcher,{...options,now:()=>time})},
    devicePixelRatio:1,matchMedia:()=>({...emitter(),matches:false}),
    __RNC_BOOTSTRAP__:{currentUser:{id:"member"},localRoomPreview:localPreview,roomSnapshot:{period:0,cacheForMs:1_800_000,rooms:Object.fromEntries(Object.keys(rooms).map(id=>[id,data(id)]))}},
    fetch:async url=>{requests++;return {ok:true,async json(){return {
      ...data(url.split("/").pop()),roomSnapshot:{period:Math.floor(time/1_800_000),cacheForMs:1_800_000-time%1_800_000,
        rooms:Object.fromEntries(Object.keys(rooms).map(id=>[id,data(id)]))},
    };}};},
    RNCRoomCamera:{createCamera:()=>({getOffset:()=>0,stop(){},center(){}})},
    RNCLibraryLighting:{createLighting:(_world,_win,options)=>{
      prepareNight=options.prepare;
      return {setRoom(id){prepareNight({level:nightLevel,room:id});},getLevel:()=>nightLevel};
    }},RNCLibraryLightMap:{render(){},renderWindows(svg){svg.dataset.backgroundTint="true";}},
    RNCRoomFurniture:{decorate:()=>({place(){},sync(){}})},
    RNCResearchRobots:{mount(parent){
      const element=make("research-robots"),image=new Element("img");image.src="/assets/robot.webp";element.append(image);parent.append(element);
      const robot={models:[{}],images:[image],resize(){},ticks:0,tick(){this.ticks++;},snapshot(){return [];},destroy(){element.remove();}};
      robots.push(robot);return robot;
    }},
  };
  class ResizeObserver {constructor(callback){this.callback=callback;observers.push(this);}observe(){}disconnect(){}}
  let intersection;
  class IntersectionObserver {constructor(callback){intersection=callback;}observe(){}disconnect(){}}
  win.ResizeObserver=ResizeObserver;
  function setTimeout(fn,delay){const id=++sequence;timers.set(id,{fn,at:time+delay});return id;}
  function requestAnimationFrame(fn){const id=++sequence;frames.set(id,fn);return id;}
  const pathname="/community/rnc/rooms/"+(localPreview?"infirmary":"library"),search=localPreview?"?chibiPreview=1":"";
  const context={window:win,document:doc,console,AbortController,URL,location:{hostname:"localhost",pathname,search,href:"http://localhost:3002"+pathname+search},
    ResizeObserver,IntersectionObserver,performance:{now:()=>time},Date:class extends Date{static now(){return time;}},
    setTimeout,clearTimeout:id=>timers.delete(id),requestAnimationFrame,cancelAnimationFrame:id=>frames.delete(id)};
  vm.runInNewContext(readFileSync(new URL("../public/community/rnc/library.js",import.meta.url),"utf8"),context);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  async function advance(ms){
    const end=time+ms;
    while(true){const item=[...timers].filter(([,timer])=>timer.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!item)break;
      time=item[1].at;timers.delete(item[0]);item[1].fn();await flush();}
    time=end;await flush();
  }
  await flush();
  return {world,status,retry,sources,robots,previewExit:ids.libraryPreviewExit,requests:()=>requests,
    async setNight(level){nightLevel=level;await prepareNight({level,room:scene.id});await flush();},
    residents:()=>world.querySelector(".library-residents").children,
    resident:()=>world.querySelector(".library-resident"),
    async next(){next.emit("click");await advance(201);},async previous(){previous.emit("click");await advance(201);},
    advance,async frame(ms=16){await advance(ms);const entries=[...frames.values()];frames.clear();entries.forEach(fn=>fn(time));await flush();},
    async resize(){width=1200;height=400;observers.forEach(observer=>observer.callback([]));await flush();},
    async visible(value){intersection([{isIntersecting:value}]);await flush();},
    async hidden(value){doc.hidden=value;doc.emit("visibilitychange");await flush();},
  };
}

test("local infirmary preview reuses real Chibis while other rooms and cached room sessions stay normal",async()=>{
  const h=await page({localPreview:true});
  assert.equal(h.world.dataset.room,"infirmary");
  assert.equal(h.world.dataset.chibiPreview,"true");
  assert.equal(h.residents().length,3);
  assert.match(h.status.textContent,/ทดสอบจิบิบน localhost/);
  assert.equal(h.previewExit.hidden,false);
  assert.equal(h.previewExit.href,"/community/rnc/rooms/infirmary");
  const original=h.resident(),image=original.querySelector(".library-chibi");
  await h.previous();
  assert.equal(h.world.dataset.room,"laboratory");
  assert.equal(h.world.dataset.chibiPreview,"false");
  assert.equal(h.residents().length,1);
  assert.doesNotMatch(h.status.textContent,/ทดสอบจิบิ/);
  const images=h.sources.length;
  await h.next();
  assert.equal(h.resident(),original);
  assert.equal(h.resident().querySelector(".library-chibi"),image);
  assert.equal(h.residents().length,3);
  assert.equal(h.sources.length,images,"returning keeps the original test images");
  assert.equal(h.requests(),0,"preview needs no separate API or snapshot query");
});

test("a decorative background glazing SVG cannot hold the room in its image-loading state",async()=>{
  const h=await page({localPreview:true,backgroundTint:true});
  assert.equal(h.world.classList.contains("is-scene-loading"),false);
  assert.equal(h.world.querySelector(".library-window-tint").dataset.backgroundTint,"true");
  assert.equal(h.residents().length,3);
  assert.doesNotMatch(h.status.textContent,/กำลังเตรียม/);
  await h.frame();await h.frame(1400);
  assert.equal(h.resident().dataset.pose,"seated","residents continue animating after the raster images are ready");
  assert.equal(h.requests(),0);
});

test("night floor relighting stays behind furniture and reuses its static image after a room switch",async()=>{
  const h=await page({localPreview:true,backgroundTint:true,nightFloor:true});
  const floor=h.world.querySelector(".library-night-floor");
  assert.ok(floor);
  assert.equal(floor.parentNode,h.world.querySelector(".library-wall"));
  assert.match(floor.style.clipPath,/^polygon\(/);
  assert.equal(h.world.classList.contains("is-scene-loading"),false);
  assert.equal(h.sources.filter(src=>src.endsWith("floor-artificial.webp")).length,1);
  await h.previous();
  assert.equal(h.world.querySelector(".library-night-floor"),null,"another room keeps its original floor");
  const sources=h.sources.length;
  await h.next();
  assert.equal(h.world.querySelector(".library-night-floor"),floor);
  assert.equal(h.sources.length,sources);
  assert.equal(h.requests(),0,"the floor needs no API or timer");
});

test("room switches keep original Chibi images, independent chair claims and a paused seated activity without API calls",async()=>{
  const h=await page();
  await h.frame();await h.frame(1400);
  const original=h.resident(),picture=original.querySelector(".library-chibi");
  assert.equal(original.dataset.pose,"seated");
  await h.next();await h.frame();await h.frame(1400);
  assert.equal(h.resident().dataset.pose,"seated","the other room owns its own chair reservation");
  const laboratory=h.resident(),robot=h.robots[0];
  const sourcesBefore=h.sources.length;
  await h.advance(6*60_000);
  await h.previous();
  assert.equal(h.resident(),original);assert.equal(h.resident().querySelector(".library-chibi"),picture);
  assert.equal(original.dataset.pose,"seated");
  await h.frame();assert.equal(original.dataset.pose,"seated","time away does not finish a paused activity");
  assert.equal(h.sources.length,sourcesBefore,"returning never assigns src again for Chibis or scenery");
  await h.resize();assert.equal(h.resident(),original);assert.equal(h.sources.length,sourcesBefore);
  const ticks=robot.ticks;await h.frame();assert.equal(robot.ticks,ticks,"inactive robots do not run");
  await h.next();assert.equal(h.resident(),laboratory);assert.equal(h.robots.length,1,"robot DOM is reused too");
  await h.frame();assert.ok(robot.ticks>ticks);
  await h.previous();await h.frame(25_000);assert.equal(original.dataset.pose,"stand-up");
  await h.frame(850);assert.equal(original.dataset.pose,"depart");
  await h.frame(350);assert.equal(original.dataset.pose,"");
  assert.equal(h.requests(),0,"switching and resizing within the assignment period require zero roster calls");
});

test("an image error in an inactive room is retained on return and explicit retry replaces only that room's residents",async()=>{
  const h=await page(),original=h.resident(),picture=original.querySelector(".library-chibi");
  await h.next();const laboratory=h.resident();
  picture.emit("error");
  await h.previous();assert.equal(h.resident(),original);assert.equal(original.hidden,true);
  assert.equal(h.retry.hidden,false);assert.match(h.status.textContent,/โหลดจิบิไม่ได้/);
  h.retry.emit("click");await h.advance(0);
  assert.notEqual(h.resident(),original);assert.equal(h.resident().hidden,false);assert.equal(h.requests(),1);
  await h.next();assert.equal(h.resident(),laboratory);
});

test("reused room views still request a new protected roster at the assignment boundary",async()=>{
  const h=await page(),resident=h.resident();await h.next();await h.previous();
  const images=h.sources.length;
  await h.advance(1_800_000);
  assert.equal(h.requests(),1,"only the visible room refreshes at the period boundary");
  assert.equal(h.resident(),resident,"unchanged occupants keep their original image and walking state");
  assert.equal(h.sources.length,images);
  await h.next();assert.equal(h.requests(),1,"the refresh already primed this room in the same response");
  await h.previous();assert.equal(h.requests(),1,"all rooms reuse the same refreshed snapshot");
});

test("hidden tabs and rooms scrolled off screen postpone roster requests until visible",async()=>{
  for(const visibility of ["visible","hidden"]) {
    const h=await page();
    await h[visibility](visibility==="hidden");
    await h.advance(1_800_000);
    assert.equal(h.requests(),0,"no background refresh when the room cannot be seen");
    await h[visibility](visibility!=="hidden");
    assert.equal(h.requests(),1,"the next view refreshes the expired protected roster once");
  }
});


test("daytime infirmary never downloads night artwork until needed and reuses it across room changes",async()=>{
  const h=await page({localPreview:true,nightFloor:true,initialNight:0});
  const floor=h.world.querySelector(".library-night-floor");
  assert.equal(h.sources.filter(src=>src.endsWith("floor-artificial.webp")).length,0);
  assert.equal(floor.style.backgroundImage,undefined);
  assert.equal(h.world.classList.contains("is-scene-loading"),false,"optional artwork cannot stall daylight residents");
  await h.frame();await h.frame(1400);
  assert.equal(h.resident().dataset.pose,"seated");
  await h.setNight(1);
  assert.equal(h.sources.filter(src=>src.endsWith("floor-artificial.webp")).length,1);
  assert.match(floor.style.backgroundImage,/floor-artificial/);
  await h.setNight(0);await h.setNight(1);
  await h.previous();await h.next();
  assert.equal(h.world.querySelector(".library-night-floor"),floor);
  assert.equal(h.sources.filter(src=>src.endsWith("floor-artificial.webp")).length,1);
  assert.equal(h.requests(),0);
});
