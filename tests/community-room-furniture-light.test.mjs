import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import scene from "../public/community/rnc/library-scene.js";

const win={};
vm.runInNewContext(readFileSync(new URL("../public/community/rnc/library-furniture.js",import.meta.url),"utf8"),{window:win});
function element() {
  const classes=new Set();
  return {style:{setProperty(key,value){this[key]=value;}},dataset:{},children:[],
    classList:{toggle(name,on){on?classes.add(name):classes.delete(name);},contains(name){return classes.has(name);}},setAttribute(){},append(child){this.children.push(child);},
    ownerDocument:{createElement:element},
  };
}

test("CRT glow is a clipped child of its furniture and stays independent from activity flashes",()=>{
  const infirmary=scene.rooms.infirmary;
  for(const source of infirmary.lightRig.emissions) {
    const prop=infirmary.props.find(p=>p.id===source.fixture);
    for(const [width,height] of [[1200,400],[2172,724],[2400,600]]) {
      const parent=element(),image={src:prop.asset};
      const view=win.RNCRoomFurniture.decorate(prop,image,parent,infirmary);
      const [left,top]=prop.crop,sx=width/2172*prop.scale,sy=height/724*prop.scale;
      view.place(sx,sy,left,top);
      const surface=parent.children.find(node=>node.dataset.screenLight===source.id);
      assert.ok(surface,"the light lives inside the monitor's depth-sorted furniture node");
      assert.match(surface.style.clipPath,/^polygon\(/);
      const [l,t,r,b]=prop.nightScreen.indicator;
      assert.equal(surface.style.left,(l-left)*sx+"px");
      assert.equal(surface.style.top,(t-top)*sy+"px");
      assert.equal(surface.style.width,(r-l)*sx+"px");
      assert.equal(surface.style.height,(b-t)*sy+"px");
      view.sync("using");view.sync("");
      assert.notEqual(surface.style.display,"none","ending an interaction does not remove night lighting");
    }
  }
});

test("medical record entry runs only for the rear workstation and stops without removing night light",()=>{
  const infirmary=scene.rooms.infirmary,prop=infirmary.props.find(p=>p.id==="infirmary-triage-counter");
  const parent=element(),view=win.RNCRoomFurniture.decorate(prop,{src:prop.asset},parent,infirmary);
  const folder=parent.children.find(node=>node.className==="infirmary-record-folder");
  const screen=parent.children.find(node=>node.className==="infirmary-record-screen");
  const night=parent.children.find(node=>node.dataset.screenLight==="triage-screen");
  assert.equal(screen.style.display,"none");assert.equal(folder.style.display,"none");
  view.sync("using","triage-front");
  assert.equal(folder.style.display,"");assert.equal(screen.style.display,"none","checking a file does not type on the rear computer");
  view.sync("using","triage-rear");
  assert.equal(screen.style.display,"");assert.ok(screen.classList.contains("is-active"));
  assert.ok(folder.classList.contains("is-active"));
  assert.equal(screen.style.clipPath,prop.nightScreen.indicatorClip,"entry stays inside the same measured CRT face");
  for(const [sx,sy] of [[1,1],[.6,.6],[1.1,.8]]) {
    view.place(sx,sy,prop.crop[0],prop.crop[1]);
    assert.equal(screen.style.width,(prop.interaction.screen.indicator[2]-prop.interaction.screen.indicator[0])*sx+"px");
    assert.equal(folder.style.left,(prop.interaction.folder[0]-prop.crop[0])*sx+"px");
  }
  view.sync("using","triage-front");
  assert.equal(screen.style.display,"none","a handoff during the same phase stops record entry");
  view.sync("");
  assert.equal(folder.style.display,"none");assert.ok(!folder.classList.contains("is-active"));
  assert.notEqual(night.style.display,"none","ambient night illumination survives the interaction ending");
});
