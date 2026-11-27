(() => {
  "use strict";
  const approvedLibrary=typeof module==="object"&&module.exports?require("./library-approved-scene.js"):window.RNCApprovedLibrary;
  const approvedResearch=typeof module==="object"&&module.exports?require("./research-scene.js"):window.RNCResearchScene;
  const approvedInfirmary=typeof module==="object"&&module.exports?require("./infirmary-scene.js"):window.RNCInfirmaryScene;
  const assetRoot="/assets/rooms/",canvas={width:2172,height:724};
  const rooms={
    library:approvedLibrary.create({canvas,assetRoot}),
    laboratory:approvedResearch.create({assetRoot}),
    infirmary:approvedInfirmary.create({assetRoot}),
  };
  function footprint(prop,width=scene.canvas.width,height=scene.canvas.height) {
    const [left,back,right,front]=prop.footprint;
    const sx=scene.fit==="panorama"?prop.scale/scene.canvas.width:prop.scale*height/scene.canvas.height/width;
    return {left:prop.x+left*sx,right:prop.x+right*sx,top:prop.y+back*prop.scale/scene.canvas.height,bottom:prop.y+front*prop.scale/scene.canvas.height};
  }
  function depthAt(y,tie=0){return Math.round(y*10000)*10+tie;}
  const ids=Object.keys(rooms);
  function adjacent(id,step){return ids[(ids.indexOf(id)+step+ids.length)%ids.length];}
  const defaults={canvas:{width:1672,height:941},fit:"repeat",foreground:[],platform:null,lighting:false,lightRig:null,
    spriteScale:1,lamps:[],windows:[],activities:[],robots:[],layerMasks:{},navigation:null,nightFloor:null,temporary:false};
  const scene={...defaults,...rooms.library,rooms,footprint,depthAt,adjacent};
  scene.selectRoom=id=>{if(!Object.hasOwn(rooms,id))return false;Object.assign(scene,defaults,rooms[id]);return true;};
  if(typeof module==="object"&&module.exports)module.exports=scene;
  else window.RNCLibraryScene=scene;
})();
