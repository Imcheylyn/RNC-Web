(() => {
  "use strict";
  const clamp=value=>Math.max(0,Math.min(1,value));
  const smooth=value=>{const t=clamp(value);return t*t*(3-2*t);};
  function createSampler(scene) {
    const config=scene.lightRig?.characterLighting;
    if(!config)return null;
    const {width,height}=scene.canvas;
    const lamps=scene.lightRig.lamps.map(lamp=>({...lamp,
      reachX:lamp.spread*1.1+16,reachY:Math.max(72,lamp.depth*3.4+48),
    }));
    // Sample source-image coordinates. Camera panning and viewport pixels never
    // affect light, and the existing walker clock controls when sampling runs.
    return point=>{
      const x=point.x*width,y=point.y*height;
      let interior=0;
      if(config.interior) {
        const [l,t,r,b]=config.interior,f=config.feather||40;
        interior=smooth((x-l)/f)*smooth((r-x)/f)*smooth((y-t)/f)*smooth((b-y)/f);
      }
      let total=0,warm=0,direction=0;
      for(const lamp of lamps) {
        const dx=(x-lamp.x)/lamp.reachX,dy=(y-lamp.targetY)/lamp.reachY;
        const distance=dx*dx+dy*dy;
        if(distance>9)continue;
        const zone=lamp.characterZone==="interior"?interior:1-interior;
        const weight=Math.exp(-1.7*distance)*zone*(lamp.characterStrength??1);
        total+=weight;if(lamp.tone==="warm")warm+=weight;
        const horizontal=x-lamp.x,vertical=Math.max(50,y-lamp.bulbY);
        direction+=weight*horizontal/Math.hypot(horizontal,vertical);
      }
      const light=1-Math.exp(-total*1.4);
      const ray=total>1e-6?direction/total:0;
      return {light,warmth:total>1e-6?warm/total*light:0,
        shadowX:ray*.18*light,shadowY:.004+(1-light)*.006,
        shadowScale:1+Math.abs(ray)*.35+(1-light)*.1,
        shadowOpacity:.45+light*.22,
      };
    };
  }
  if(typeof module==="object"&&module.exports)module.exports={createSampler};
  else window.RNCRoomCharacterLight={createSampler};
})();
