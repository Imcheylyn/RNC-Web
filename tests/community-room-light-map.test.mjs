import test from "node:test";
import assert from "node:assert/strict";
import scene from "../public/community/rnc/library-scene.js";
import lightMap from "../public/community/rnc/library-light-map.js";

const library=scene.rooms.library;
function svgStub(){return {attributes:{},innerHTML:"stale",setAttribute(k,v){this.attributes[k]=v;},replaceChildren(){this.innerHTML="";}};}

test("lamp targets stay on the painted tables and preserve image coordinates at every viewport size",()=>{
  for(const [width,height]of [[1200,400],[1810,600],[1086,362]]) {
    const projected=lightMap.projectRig(library,width,height);
    for(const lamp of projected.lamps) {
      const source=library.lightRig.lamps.find(item=>item.id===lamp.id);
      assert.ok(Math.abs(lamp.x/projected.sx-source.x)<1e-8);
      assert.ok(Math.abs(lamp.coreY/projected.sy-source.bulbY)<1e-8);
      assert.ok(Math.abs(lamp.targetY/projected.sy-source.targetY)<1e-8);
      assert.ok(lamp.targetY>lamp.y,"every cone shines downwards");
      assert.ok(lamp.targetY/height<library.platform.targetTop,"no beam lights the platform fascia");
      if(source.id.startsWith("table-")||source.id==="counter")assert.ok(source.targetY<=503,"desk light stops on the tabletop");
      if(lamp.spill)assert.ok(lamp.spill[1]>lamp.targetY,"floor spill stays below its table");
    }
  }
});

test("the night overlay shades the same panorama and retains a bounded pool for every real lamp",()=>{
  const svg=svgStub();lightMap.render(svg,library,1617,539);
  assert.equal(svg.attributes.viewBox,"0 0 1617 539");
  assert.equal((svg.innerHTML.match(/data-lamp="/g)||[]).length,7);
  assert.equal((svg.innerHTML.match(/data-lamp-glow="/g)||[]).length,7);
  for(const path of library.lightRig.windows)assert.ok(svg.innerHTML.includes(path));
  assert.doesNotMatch(svg.innerHTML,/NaN|Infinity|undefined|<image|<filter/);
  assert.match(svg.innerHTML,/mask-type:luminance/);
});

test("each room keeps its own local lighting rig when switching scenes",()=>{
  const svg=svgStub();
  try {
    scene.selectRoom("library");lightMap.render(svg,scene,1200,400);
    assert.match(svg.innerHTML,/data-night-windows/);
    scene.selectRoom("laboratory");
    assert.notEqual(scene.lightRig,library.lightRig);
    assert.ok(scene.lightRig.lamps.length>0,"the laboratory has its own ceiling and workstation lamps");
    assert.deepEqual(scene.lightRig.windows,[],"the laboratory does not reuse the library's arched-window mask");
    lightMap.render(svg,scene,1200,400);
    assert.doesNotMatch(svg.innerHTML,/data-night-windows/);
    assert.match(svg.innerHTML,/data-lamp-glow/);
    assert.match(svg.innerHTML,/rnc-night-room-mask/);
    scene.selectRoom("infirmary");lightMap.render(svg,scene,1200,400);
    assert.match(svg.innerHTML,/data-lamp-glow="infirmary-ceiling-center"/);
    assert.doesNotMatch(svg.innerHTML,/data-screen-light="arcane-screen"/,"infirmary screens belong to furniture depth, not the top lighting layer");
    assert.doesNotMatch(svg.innerHTML,/data-night-windows/,"door tint belongs behind residents");
    assert.doesNotMatch(svg.innerHTML,/data-lamp-glow="wall-left"|NaN|Infinity/);
    scene.selectRoom("library");lightMap.render(svg,scene,1200,400);
    assert.match(svg.innerHTML,/data-night-windows/);
  } finally { scene.selectRoom("library"); }
});

test("a zero-sized hidden room clears old light geometry until it is visible again",()=>{
  const svg=svgStub();lightMap.render(svg,library,0,400);assert.equal(svg.innerHTML,"");
  lightMap.render(svg,library,1200,400);assert.match(svg.innerHTML,/rnc-night-room-mask/);
});

test("research task lights remain attached to the resized drafting desk and laboratory bench",()=>{
  const research=scene.rooms.laboratory;
  assert.equal(research.lightRig.style,"research");
  for(const id of ["drafting-desk","desk"]) {
    const lamp=research.lightRig.lamps.find(item=>item.id===id);
    const prop=research.props.find(item=>item.id===lamp.fixture);
    const [x,y]=lamp.sourceBulb;
    assert.ok(Math.abs(lamp.x-(prop.x*2172+(x-prop.anchor[0])*prop.scale))<1e-8);
    assert.ok(Math.abs(lamp.bulbY-(prop.y*724+(y-prop.anchor[1])*prop.scale))<1e-8);
    assert.equal(lamp.tone,"warm");
    assert.ok(lamp.targetY>lamp.bulbY);
    for(const [width,height] of [[1200,400],[2172,724],[2400,600]]) {
      const projected=lightMap.projectRig(research,width,height).lamps.find(item=>item.id===id);
      assert.ok(Math.abs(projected.x/width-lamp.x/2172)<1e-8);
      assert.ok(Math.abs(projected.coreY/height-lamp.bulbY/724)<1e-8);
      assert.ok(projected.targetY<height*research.platform.targetTop);
    }
  }
});

test("research night lighting feathers the beams and gives screens their own static glow",()=>{
  const svg=svgStub(),research=scene.rooms.laboratory;
  lightMap.render(svg,research,1617,539);
  assert.equal((svg.innerHTML.match(/data-lamp="/g)||[]).length,research.lightRig.lamps.length);
  assert.equal((svg.innerHTML.match(/data-light-tone="warm"/g)||[]).length,2);
  assert.equal((svg.innerHTML.match(/data-screen-light="/g)||[]).length,research.lightRig.emissions.length);
  assert.match(svg.innerHTML,/mask="url\(#rnc-lab-beam-fade\)"/);
  assert.match(svg.innerHTML,/rnc-lab-height-fade/);
  assert.doesNotMatch(svg.innerHTML,/NaN|Infinity|undefined|<image|<filter|<animate/);
  lightMap.render(svg,library,1617,539);
  assert.doesNotMatch(svg.innerHTML,/rnc-lab-|data-screen-light/);
});

test("ceiling beams meet the measured diffuser faces on their center axes at every panorama size",()=>{
  const research=scene.rooms.laboratory;
  // Bright diffuser bounds measured from 01-background.webp, not the metal rim.
  const faces={
    "atrium-left":[338,118,391,130],"atrium-center":[722,55,823,81],
    "atrium-right":[1220,146,1281,160],"ceiling-right":[1929,54,2015,75],
  };
  for(const [id,[left,top,right,bottom]] of Object.entries(faces)) {
    const source=research.lightRig.lamps.find(lamp=>lamp.id===id);
    assert.ok(Math.abs(source.x-(left+right)/2)<=1,id+" is centered on the painted light");
    assert.ok(Math.abs(source.bulbY-(top+bottom)/2)<=1);
    assert.ok(Math.abs(source.aperture[0]-(right-left)/2)<=1);
    for(const [width,height] of [[1200,400],[2172,724],[2400,600]]) {
      const {sx,sy,lamps}=lightMap.projectRig(research,width,height),lamp=lamps.find(lamp=>lamp.id===id);
      assert.equal(lamp.y,lamp.coreY,"no neck gap separates the beam from its diffuser");
      assert.equal(lamp.aperture[0],source.aperture[0]*sx);
      assert.equal(lamp.aperture[1],source.aperture[1]*sy);
      const svg=svgStub();lightMap.render(svg,research,width,height);
      const path=new RegExp('<g data-lamp="'+id+'">[\\s\\S]*?<path d="([^"]+)"').exec(svg.innerHTML)[1];
      const cap=/^M([^,]+),([^Q]+)Q([^,]+),([^ ]+) ([^,]+),([^L]+)/.exec(path).slice(1).map(Number);
      const [x1,y1,cx,cy,x2,y2]=cap;
      assert.ok(Math.abs((x1+2*cx+x2)/4-lamp.x)<1e-8,"the curved origin is symmetric below the lamp");
      assert.ok(Math.abs((y1+2*cy+y2)/4-(lamp.coreY+lamp.aperture[1]))<1e-8,"the beam meets the lower edge of the face");
    }
  }
});

test("fixture CRT surfaces never paint green light or shade cutouts over foreground Chibis",()=>{
  const infirmary=scene.rooms.infirmary;
  for(const [width,height] of [[1200,400],[2172,724],[2400,600]]) {
    const svg=svgStub();lightMap.render(svg,infirmary,width,height);
    assert.doesNotMatch(svg.innerHTML,/data-screen-light/);
    for(const source of infirmary.lightRig.emissions) {
      const facePath=source.face.map(([x,y],i)=>(i?"L":"M")+x*width/2172+","+y*height/724).join("")+"Z";
      assert.ok(!svg.innerHTML.includes('d="'+facePath+'"'),"the ambient mask cannot leave a screen-shaped bright patch on a passing character");
      const prop=infirmary.props.find(prop=>prop.id===source.fixture);
      assert.equal(prop.nightScreen.id,source.id);
    }
  }
});

test("infirmary entrance uses one continuous night plate without separate pane filters or overlays on residents",()=>{
  const infirmary=scene.rooms.infirmary,background=svgStub(),foreground=svgStub();
  lightMap.renderWindows(background,infirmary);
  assert.equal(background.innerHTML,"");
  assert.equal(infirmary.nightFloor.region,"entrance");
  assert.match(infirmary.nightFloor.asset,/04-entrance-night\.webp$/);
  assert.ok(infirmary.nightFloor.fadeY[1]*724<=160,"all glass is inside the full-opacity area of one plate");
  assert.ok(infirmary.nightFloor.fade[0]*2172>320,"no per-pane edge or right-hand fade passes through the door");
  for(const [width,height] of [[1200,400],[2172,724],[2400,600]]) {
    lightMap.render(foreground,infirmary,width,height);
    assert.doesNotMatch(foreground.innerHTML,/data-night-windows|rnc-night-glazing-mask/);
  }
  lightMap.renderWindows(background,scene.rooms.laboratory);
  assert.equal(background.innerHTML,"");
});

test("infirmary lights reveal receiving surfaces without cone edges and align the examination diffuser",()=>{
  const room=scene.rooms.infirmary,exam=room.lightRig.lamps.find(lamp=>lamp.id==="infirmary-exam-lamp");
  // The underside is x1815..1883, y284..290 on the exported furniture plate.
  assert.ok(Math.abs(exam.x-(1815+1883)/2)<=1);
  assert.ok(Math.abs(exam.bulbY-(284+290)/2)<=1);
  for(const [width,height]of [[1200,400],[2172,724],[2400,600]]) {
    const svg=svgStub();lightMap.render(svg,room,width,height);
    assert.equal((svg.innerHTML.match(/data-lamp="/g)||[]).length,room.lightRig.lamps.length);
    assert.doesNotMatch(svg.innerHTML,/<path|<filter|<animate|<image|NaN|Infinity|undefined/,
      "lighting has no air-cone edges, animated filters or additional raster request");
    const {lamps}=lightMap.projectRig(room,width,height);
    for(const lamp of lamps) {
      assert.ok(lamp.targetY+lamp.depth<room.platform.targetTop*height,"surface light stops above the platform fascia");
      const source=new RegExp('<g data-lamp-glow="'+lamp.id+'"[^>]*>([\\s\\S]*?)</g>').exec(svg.innerHTML)[1];
      assert.ok(source.includes('cx="'+lamp.x+'" cy="'+lamp.coreY+'"'),"glow follows the diffuser when resized");
    }
  }
  const svg=svgStub();lightMap.render(svg,scene.rooms.laboratory,1200,400);
  assert.doesNotMatch(svg.innerHTML,/rnc-infirmary-/,"laboratory lighting keeps its own geometry");
});

test("all six ceiling diffuser faces match the painted light instead of the displaced metal housing",()=>{
  const room=scene.rooms.infirmary;
  // Bright-face bounds measured on the original approved raster, in pixels.
  const bounds={
    "infirmary-ceiling-left":[336,119,389,131],"infirmary-ceiling-center":[722,55,822,81],
    "infirmary-ceiling-rear":[1225,146,1283,160],"infirmary-ceiling-ward":[1026,183,1076,193],
    "infirmary-ceiling-right":[1895,54,1987,79],"infirmary-treatment-ceiling":[1704,210,1775,221],
  };
  for(const [width,height]of [[1200,400],[2172,724],[2400,600]]) {
    const {sx,sy,lamps}=lightMap.projectRig(room,width,height),svg=svgStub();
    lightMap.render(svg,room,width,height);
    for(const [id,[l,t,r,b]]of Object.entries(bounds)) {
      const lamp=lamps.find(lamp=>lamp.id===id);
      assert.ok(Math.abs(lamp.x/sx-(l+r)/2)<.01,id+": diffuser is centered horizontally");
      assert.ok(Math.abs(lamp.coreY/sy-(t+b)/2)<.01,id+": diffuser is centered vertically");
      assert.equal(lamp.aperture[0],(r-l)/2*sx);
      assert.equal(lamp.aperture[1],(b-t)/2*sy);
      assert.ok(lamp.halo.rim[1]<lamp.coreY/sy,"metal housing is above its luminous face");
      assert.ok(svg.innerHTML.includes('mask="url(#rnc-infirmary-housing-'+id+')"'),"spill does not whiten the metal housing");
    }
  }
});
