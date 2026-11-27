(() => {
  "use strict";
  function glazingWindows(scene,sx=1,sy=1) {
    const rig=scene.lightRig;
    if(!rig?.windows?.length)return "";
    const panes=rig.windows.map(path=>`<path d="${path}"/>`).join("");
    const handles=(rig.windowOccluders||[]).map(path=>`<path d="${path}" fill-rule="evenodd"/>`).join("");
    return `<g transform="scale(${sx} ${sy})" style="mix-blend-mode:multiply" data-night-windows="">
      <defs><mask id="rnc-night-glazing-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${scene.canvas.width}" height="${scene.canvas.height}" style="mask-type:luminance"><g fill="white">${panes}</g><g fill="black">${handles}</g></mask></defs>
      <rect width="${scene.canvas.width}" height="${scene.canvas.height}" fill="#152a45" opacity="${rig.windowOpacity??.8}" mask="url(#rnc-night-glazing-mask)"/></g>`;
  }
  function renderWindows(svg,scene) {
    if(!scene.lighting||scene.lightRig?.windowsLayer!=="background"){svg.replaceChildren();return;}
    svg.setAttribute("viewBox",`0 0 ${scene.canvas.width} ${scene.canvas.height}`);
    svg.innerHTML=glazingWindows(scene);
  }
  function projectRig(scene,width,height) {
    const sx=width/scene.canvas.width,sy=height/scene.canvas.height;
    const diffusion=scene.lightRig.diffusion??1.2;
    return {sx,sy,lamps:scene.lightRig.lamps.map(lamp=>({...lamp,
      x:lamp.x*sx,coreY:lamp.bulbY*sy,y:(lamp.beamStartY??lamp.bulbY+lamp.neck)*sy,
      glowY:(lamp.glowY??lamp.bulbY)*sy,
      targetY:lamp.targetY*sy,spread:lamp.spread*sx*diffusion,
      depth:lamp.depth*sy*diffusion,neck:lamp.neck*sx,
      aperture:lamp.aperture?.map((radius,index)=>radius*(index?sy:sx)),
      glowAperture:lamp.glowAperture?.map((radius,index)=>radius*(index?sy:sx)),
      spill:lamp.spill?.map((value,i)=>value*(i%2?sy:sx)),
    }))};
  }
  function approvedNight(scene,width,height) {
    const {sx,sy,lamps}=projectRig(scene,width,height);
    const cone=lamp=>{
      const [rx,ry]=lamp.aperture||[lamp.neck,0];
      return `M${lamp.x-rx},${lamp.y}Q${lamp.x},${lamp.y+ry*2} ${lamp.x+rx},${lamp.y}L${lamp.x+lamp.spread},${lamp.targetY}L${lamp.x-lamp.spread},${lamp.targetY}Z`;
    };
    const source=lamp=>lamp.aperture
      ?`cx="${lamp.x}" cy="${lamp.glowY}" rx="${lamp.aperture[0]*1.3}" ry="${lamp.aperture[1]*1.3}"`
      :`cx="${lamp.x}" cy="${lamp.coreY}" r="${lamp.neck*2.5}"`;
    const bulb=lamp=>lamp.aperture
      ?`cx="${lamp.x}" cy="${lamp.glowY}" rx="${lamp.aperture[0]}" ry="${lamp.aperture[1]}"`
      :`cx="${lamp.x}" cy="${lamp.coreY}" r="${lamp.neck*1.7}"`;
    const surface=lamp=>`cx="${lamp.x}" cy="${lamp.targetY}" rx="${lamp.spread}" ry="${lamp.depth}"`;
    const spill=lamp=>lamp.spill?`<ellipse cx="${lamp.spill[0]}" cy="${lamp.spill[1]}" rx="${lamp.spill[2]}" ry="${lamp.spill[3]}" fill="url(#rnc-night-cutout-pool)" opacity=".26"/>`:"";
    const cutouts=lamps.map(lamp=>`<g data-lamp="${lamp.id}">
      <${lamp.aperture?"ellipse":"circle"} ${source(lamp)} fill="url(#rnc-night-cutout-pool)"/>
      <path d="${cone(lamp)}" fill="url(#rnc-night-cutout-cone)"/>
      <ellipse ${surface(lamp)} fill="url(#rnc-night-cutout-pool)"/>${spill(lamp)}</g>`).join("");
    const lights=lamps.map(lamp=>`<g data-lamp-glow="${lamp.id}">
      <path d="${cone(lamp)}" fill="url(#rnc-night-warm-cone)"/>
      <ellipse ${surface(lamp)} fill="url(#rnc-night-warm-pool)"/>
      <${lamp.aperture?"ellipse":"circle"} ${bulb(lamp)} fill="url(#rnc-night-bulb)"/></g>`).join("");
    const windows=scene.lightRig.windows.length?`<g transform="scale(${sx} ${sy})" style="mix-blend-mode:multiply" data-night-windows="">${scene.lightRig.windows.map(path=>`<path d="${path}" fill="#152a45" opacity=".80"/>`).join("")}</g>`:"";
    // One opacity transition composites the entire rig, including residents.
    // No filters, frame loops, alternate room image or network clock is needed.
    return `<defs>
      <linearGradient id="rnc-night-ambient" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#09121e" stop-opacity=".49"/><stop offset=".72" stop-color="#0d1b29" stop-opacity=".34"/><stop offset="1" stop-color="#09141f" stop-opacity=".40"/></linearGradient>
      <linearGradient id="rnc-night-cutout-cone"><stop stop-color="black" stop-opacity="0"/><stop offset=".16" stop-color="black" stop-opacity=".18"/><stop offset=".36" stop-color="black" stop-opacity=".86"/><stop offset=".5" stop-color="black" stop-opacity=".98"/><stop offset=".64" stop-color="black" stop-opacity=".86"/><stop offset=".84" stop-color="black" stop-opacity=".18"/><stop offset="1" stop-color="black" stop-opacity="0"/></linearGradient>
      <radialGradient id="rnc-night-cutout-pool"><stop stop-color="black"/><stop offset=".35" stop-color="black" stop-opacity=".98"/><stop offset=".72" stop-color="black" stop-opacity=".62"/><stop offset="1" stop-color="black" stop-opacity="0"/></radialGradient>
      <linearGradient id="rnc-night-warm-cone"><stop stop-color="#f4d49b" stop-opacity="0"/><stop offset=".5" stop-color="#f4d49b" stop-opacity=".10"/><stop offset="1" stop-color="#f4d49b" stop-opacity="0"/></linearGradient>
      <radialGradient id="rnc-night-warm-pool"><stop stop-color="#f4d49b" stop-opacity=".20"/><stop offset=".65" stop-color="#f4d49b" stop-opacity=".07"/><stop offset="1" stop-color="#f4d49b" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-night-bulb"><stop stop-color="#fff9e7" stop-opacity=".94"/><stop offset=".25" stop-color="#ffe8ad" stop-opacity=".65"/><stop offset="1" stop-color="#ffe8ad" stop-opacity="0"/></radialGradient>
      <mask id="rnc-night-room-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" style="mask-type:luminance"><rect width="${width}" height="${height}" fill="white"/>${cutouts}</mask>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#rnc-night-ambient)" mask="url(#rnc-night-room-mask)"/>
    ${windows}
    ${lights}`;
  }
  function researchNight(scene,width,height) {
    const {sx,sy,lamps}=projectRig(scene,width,height);
    const cone=lamp=>{
      const [rx,ry]=lamp.aperture||[lamp.neck,0];
      // Follow the lower ellipse of the painted diffuser, with no detached neck.
      // The quadratic's midpoint is coreY + ry, exactly at the face's lower edge.
      return `M${lamp.x-rx},${lamp.y}Q${lamp.x},${lamp.y+ry*2} ${lamp.x+rx},${lamp.y}L${lamp.x+lamp.spread},${lamp.targetY}L${lamp.x-lamp.spread},${lamp.targetY}Z`;
    };
    const bulb=(lamp,scale)=>{
      const face=lamp.glowAperture||lamp.aperture;
      return `cx="${lamp.x}" cy="${lamp.coreY}" rx="${face?face[0]*scale:lamp.neck*2.1}" ry="${face?face[1]*scale:lamp.neck}"`;
    };
    const pool=lamp=>`cx="${lamp.x}" cy="${lamp.targetY}" rx="${lamp.spread}" ry="${lamp.depth}"`;
    const cutouts=lamps.map(lamp=>`<g data-lamp="${lamp.id}">
      <ellipse ${bulb(lamp,1.2)} fill="url(#rnc-lab-cutout-pool)"/>
      <path d="${cone(lamp)}" fill="url(#rnc-lab-cutout-cone)" mask="url(#rnc-lab-beam-fade)"/>
      <ellipse ${pool(lamp)} fill="url(#rnc-lab-cutout-pool)"/>
      ${lamp.spill?`<ellipse cx="${lamp.spill[0]}" cy="${lamp.spill[1]}" rx="${lamp.spill[2]}" ry="${lamp.spill[3]}" fill="url(#rnc-lab-cutout-pool)" opacity=".28"/>`:""}</g>`).join("");
    const lights=lamps.map(lamp=>{
      const tone=lamp.tone==="warm"?"warm":"neutral";
      return `<g data-lamp-glow="${lamp.id}" data-light-tone="${tone}">
        <path d="${cone(lamp)}" fill="url(#rnc-lab-${tone}-beam)" mask="url(#rnc-lab-beam-fade)"/>
        <ellipse ${pool(lamp)} fill="url(#rnc-lab-${tone}-pool)"/>
        <ellipse ${bulb(lamp,.98)} fill="url(#rnc-lab-${tone}-bulb)"/></g>`;
    }).join("");
    const facePath=source=>source.face.map(([x,y],index)=>(index?"L":"M")+x*sx+","+y*sy).join("")+"Z";
    const emissions=(scene.lightRig.emissions||[]).map(source=>{
      // Fixture surfaces compose with their own furniture depth. Painting them
      // here would put a green patch on any Chibi walking in front of the CRT.
      if(source.fixture)return "";
      if(source.face) return `<g data-screen-light="${source.id}" data-screen-surface=""><path d="${facePath(source)}" fill="url(#rnc-lab-screen-face)"/></g>`;
      const x=source.x*sx,y=source.y*sy,w=source.width*sx,h=source.height*sy;
      return `<g data-screen-light="${source.id}"><ellipse cx="${x}" cy="${y}" rx="${w*1.2}" ry="${h*1.4}" fill="url(#rnc-lab-screen-halo)"/>
        <rect x="${x-w/2}" y="${y-h/2}" width="${w}" height="${h}" rx="${3*sx}" fill="#b4cfa0" opacity=".12"/></g>`;
    }).join("");
    const emissionCutouts=(scene.lightRig.emissions||[]).filter(source=>!source.fixture).map(source=>source.face
      ?`<path d="${facePath(source)}" fill="url(#rnc-lab-cutout-pool)" opacity=".72"/>`
      :`<ellipse cx="${source.x*sx}" cy="${source.y*sy}" rx="${source.width*sx}" ry="${source.height*sy}" fill="url(#rnc-lab-cutout-pool)" opacity=".6"/>`).join("");
    const windows=scene.lightRig.windowsLayer==="background"?"":glazingWindows(scene,sx,sy);
    const palettes=[["neutral","#dce8e6","#fff9e7"],["warm","#f0d09a","#ffe5ac"]].map(([id,tint,bulb])=>`
      <linearGradient id="rnc-lab-${id}-beam"><stop stop-color="${tint}" stop-opacity="0"/><stop offset=".5" stop-color="${tint}" stop-opacity="${id==="warm"?.09:.045}"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></linearGradient>
      <radialGradient id="rnc-lab-${id}-pool"><stop stop-color="${tint}" stop-opacity=".13"/><stop offset=".55" stop-color="${tint}" stop-opacity=".045"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-lab-${id}-bulb"><stop stop-color="${bulb}" stop-opacity=".85"/><stop offset=".3" stop-color="${bulb}" stop-opacity=".45"/><stop offset="1" stop-color="${bulb}" stop-opacity="0"/></radialGradient>`).join("");
    // Static gradients only: feather along the beam as well as across it. A
    // ceiling lamp reaches the floor without a solid triangle or a fog overlay.
    return `<defs>
      <linearGradient id="rnc-lab-ambient" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0b1723" stop-opacity=".57"/><stop offset=".45" stop-color="#102331" stop-opacity=".45"/><stop offset=".84" stop-color="#11232c" stop-opacity=".35"/><stop offset="1" stop-color="#0b1822" stop-opacity=".44"/></linearGradient>
      <linearGradient id="rnc-lab-cutout-cone"><stop stop-color="black" stop-opacity="0"/><stop offset=".2" stop-color="black" stop-opacity=".18"/><stop offset=".5" stop-color="black" stop-opacity=".62"/><stop offset=".8" stop-color="black" stop-opacity=".18"/><stop offset="1" stop-color="black" stop-opacity="0"/></linearGradient>
      <radialGradient id="rnc-lab-cutout-pool"><stop stop-color="black" stop-opacity=".92"/><stop offset=".38" stop-color="black" stop-opacity=".82"/><stop offset=".73" stop-color="black" stop-opacity=".38"/><stop offset="1" stop-color="black" stop-opacity="0"/></radialGradient>
      <linearGradient id="rnc-lab-height-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="white" stop-opacity=".32"/><stop offset=".2" stop-color="white" stop-opacity=".4"/><stop offset=".65" stop-color="white" stop-opacity=".8"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
      <mask id="rnc-lab-beam-fade" maskUnits="objectBoundingBox" maskContentUnits="objectBoundingBox" x="0" y="0" width="1" height="1" style="mask-type:luminance"><rect width="1" height="1" fill="url(#rnc-lab-height-fade)"/></mask>
      <radialGradient id="rnc-lab-screen-halo"><stop stop-color="#aec5a0" stop-opacity=".22"/><stop offset="1" stop-color="#aec5a0" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-lab-screen-face"><stop stop-color="#b8d39b" stop-opacity=".18"/><stop offset=".65" stop-color="#a9c38d" stop-opacity=".10"/><stop offset="1" stop-color="#a9c38d" stop-opacity="0"/></radialGradient>
      ${palettes}
      <mask id="rnc-night-room-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" style="mask-type:luminance"><rect width="${width}" height="${height}" fill="white"/>${cutouts}${emissionCutouts}</mask>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#rnc-lab-ambient)" mask="url(#rnc-night-room-mask)"/>
    ${windows}${lights}${emissions}`;
  }
  function infirmaryNight(scene,width,height) {
    const {sx,sy,lamps}=projectRig(scene,width,height);
    const source=(lamp,scale=1)=>{
      const face=lamp.glowAperture||lamp.aperture||[lamp.neck*2,lamp.neck];
      return `cx="${lamp.x}" cy="${lamp.coreY}" rx="${face[0]*scale}" ry="${face[1]*scale}"`;
    };
    const surface=lamp=>`cx="${lamp.x}" cy="${lamp.targetY}" rx="${lamp.spread}" ry="${lamp.depth}"`;
    const housing=(lamp,scale=1)=>{
      const [x,y,rx,ry]=lamp.halo.rim;
      return `cx="${x*sx}" cy="${y*sy}" rx="${rx*sx*scale}" ry="${ry*sy*scale}"`;
    };
    const haloMask=lamp=>`rnc-infirmary-housing-${lamp.id}`;
    // The housing sits above the diffuser. Preserve its metal/reflections while
    // the soft spill falls on the surrounding ceiling rather than over the rim.
    const fixtures=lamps.filter(lamp=>lamp.halo);
    const fixtureMasks=fixtures.map(lamp=>`<mask id="${haloMask(lamp)}" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" style="mask-type:luminance">
      <rect width="${width}" height="${height}" fill="white"/>
      <ellipse ${housing(lamp,1.12)} fill="url(#rnc-infirmary-housing-occlusion)"/>
      <ellipse ${source(lamp,1.1)} fill="url(#rnc-infirmary-housing-occlusion)"/></mask>`).join("");
    const wall=lamp=>{
      if(!lamp.wallWash)return "";
      const [x,y,rx,ry]=lamp.wallWash;
      return `<ellipse cx="${x*sx}" cy="${y*sy}" rx="${rx*sx}" ry="${ry*sy}" fill="url(#rnc-infirmary-cutout)" opacity=".48"/>`;
    };
    // Reveal the painted material at the diffuser, wall and receiving surface.
    // No polygon spans the air, so the narrow top of a cone cannot leave a hard
    // triangular edge across a wall, cabinet or resident. All geometry is static.
    const cutouts=lamps.map(lamp=>`<g data-lamp="${lamp.id}">
      <ellipse ${source(lamp,lamp.halo?1.08:1.65)} fill="url(#${lamp.halo?"rnc-infirmary-lens-cutout":"rnc-infirmary-cutout"})" opacity="${lamp.halo ? .98 : .82}"/>
      <ellipse ${surface(lamp)} fill="url(#rnc-infirmary-cutout)" opacity=".86"/>${wall(lamp)}</g>`).join("");
    const lights=lamps.map(lamp=>{
      const tone=lamp.tone==="warm"?"warm":"neutral";
      return `<g data-lamp-glow="${lamp.id}" data-light-tone="${tone}">
        <ellipse ${surface(lamp)} fill="url(#rnc-infirmary-${tone}-pool)"/>
        ${lamp.halo?`<ellipse data-lamp-halo="${lamp.id}" ${housing(lamp,1.8)} fill="url(#rnc-infirmary-ceiling-halo)" mask="url(#${haloMask(lamp)})"/>
        <ellipse data-diffuser-bloom="${lamp.id}" ${source(lamp,1.45)} fill="url(#rnc-infirmary-diffuser-bloom)" mask="url(#${haloMask(lamp)})" style="mix-blend-mode:screen"/>`:""}
        <ellipse ${source(lamp,.98)} fill="url(#rnc-infirmary-${lamp.halo?"ceiling-core":tone+"-bulb"})" opacity="${lamp.sourceStrength??.85}" ${lamp.halo?'style="mix-blend-mode:screen"':""}/></g>`;
    }).join("");
    const palettes=[["neutral","#dce8e6","#fff5dc"],["warm","#f0d09a","#ffe5ac"]].map(([id,tint,bulb])=>`
      <radialGradient id="rnc-infirmary-${id}-pool"><stop stop-color="${tint}" stop-opacity="${id==="warm"?.085:.04}"/><stop offset=".48" stop-color="${tint}" stop-opacity=".025"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-infirmary-${id}-bulb"><stop stop-color="${bulb}" stop-opacity=".72"/><stop offset=".38" stop-color="${bulb}" stop-opacity=".25"/><stop offset="1" stop-color="${bulb}" stop-opacity="0"/></radialGradient>`).join("");
    return `<defs>
      <linearGradient id="rnc-infirmary-ambient" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0d1925" stop-opacity=".50"/><stop offset=".45" stop-color="#142631" stop-opacity=".38"/><stop offset=".85" stop-color="#14252d" stop-opacity=".29"/><stop offset="1" stop-color="#0d1b25" stop-opacity=".40"/></linearGradient>
      <radialGradient id="rnc-infirmary-cutout"><stop stop-color="black" stop-opacity=".94"/><stop offset=".30" stop-color="black" stop-opacity=".76"/><stop offset=".66" stop-color="black" stop-opacity=".27"/><stop offset="1" stop-color="black" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-infirmary-lens-cutout"><stop stop-color="black"/><stop offset=".72" stop-color="black"/><stop offset=".90" stop-color="black" stop-opacity=".75"/><stop offset="1" stop-color="black" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-infirmary-housing-occlusion"><stop stop-color="black"/><stop offset=".85" stop-color="black"/><stop offset="1" stop-color="black" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-infirmary-ceiling-halo"><stop stop-color="#fff0cc" stop-opacity=".50"/><stop offset=".48" stop-color="#f8e5be" stop-opacity=".32"/><stop offset=".72" stop-color="#f4deb0" stop-opacity=".13"/><stop offset="1" stop-color="#f4deb0" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-infirmary-diffuser-bloom"><stop stop-color="#fff8e4" stop-opacity=".40"/><stop offset=".70" stop-color="#fff1ce" stop-opacity=".30"/><stop offset="1" stop-color="#ffe7b6" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-infirmary-ceiling-core"><stop stop-color="#fffdf2" stop-opacity=".44"/><stop offset=".68" stop-color="#fff5d9" stop-opacity=".25"/><stop offset="1" stop-color="#ffe7b6" stop-opacity="0"/></radialGradient>
      ${palettes}
      ${fixtureMasks}
      <mask id="rnc-night-room-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" style="mask-type:luminance"><rect width="${width}" height="${height}" fill="white"/>${cutouts}</mask>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#rnc-infirmary-ambient)" mask="url(#rnc-night-room-mask)"/>
    ${scene.lightRig.windowsLayer==="background"?"":glazingWindows(scene,sx,sy)}${lights}`;
  }
  // Remove shade where a lamp reaches the room, rather than painting a pale wash
  // over its textures. Geometry is rebuilt only when the room is resized/mounted.
  function render(svg, scene, width, height) {
    if (!scene.lighting || !width || !height) { svg.replaceChildren(); return; }
    if(scene.lightRig) {
      svg.setAttribute("viewBox",`0 0 ${width} ${height}`);
      svg.innerHTML=scene.lightRig.style==="infirmary"?infirmaryNight(scene,width,height)
        :scene.lightRig.style==="research"?researchNight(scene,width,height):approvedNight(scene,width,height);
      return;
    }
    const scale = height / scene.canvas.height;
    const sx = width / scene.canvas.width;
    const diffusion = 1.2;
    const lamps = scene.lamps.map(([x,bulbY,floorY,spread,depth,neck]) => ({
      x:x*sx, y:(bulbY+neck)*scale, coreY:bulbY*scale, floorY:floorY*scale,
      spread:spread*sx*diffusion, poolDepth:depth*scale*diffusion, neck:neck*sx,
    }));
    const cone = lamp => {
      const { x, y, floorY, spread, neck } = lamp;
      return `M${x-neck},${y} L${x+neck},${y} L${x+spread},${floorY} L${x-spread},${floorY}Z`;
    };
    const cutouts = lamps.map(lamp => `
      <circle cx="${lamp.x}" cy="${lamp.coreY}" r="${lamp.neck*2.5}" fill="url(#rnc-light-pool)"/>
      <path d="${cone(lamp)}" fill="url(#rnc-light-cone)"/>
      <ellipse cx="${lamp.x}" cy="${lamp.floorY}" rx="${lamp.spread}" ry="${lamp.poolDepth}" fill="url(#rnc-light-pool)"/>`).join("");
    const warmBeams = lamps.map(lamp => `
      <circle cx="${lamp.x}" cy="${lamp.coreY}" r="${lamp.neck*1.15}" fill="url(#rnc-bulb-core)"/>
      <path d="${cone(lamp)}" fill="url(#rnc-beam-warmth)"/>
      <ellipse cx="${lamp.x}" cy="${lamp.floorY}" rx="${lamp.spread}" ry="${lamp.poolDepth}" fill="url(#rnc-floor-warmth)"/>`).join("");
    const windows = (scene.windows || []).map(([x,y,w,h]) => {
      const d=`M${x},${y+h}V${y+h*.65}C${x},${y+h*.2} ${x+w*.22},${y} ${x+w*.5},${y}S${x+w},${y+h*.2} ${x+w},${y+h*.65}V${y+h}Z`;
      return `<path d="${d}" fill="#25384c" opacity=".5"/>`;
    }).join("");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML = `<defs>
      <linearGradient id="rnc-night-tint" x2="0" y2="1"><stop stop-color="#101b22" stop-opacity=".52"/><stop offset=".76" stop-color="#17242a" stop-opacity=".38"/><stop offset="1" stop-color="#101b22" stop-opacity=".52"/></linearGradient>
      <linearGradient id="rnc-light-cone"><stop stop-color="black" stop-opacity="0"/><stop offset=".13" stop-color="black" stop-opacity=".20"/><stop offset=".32" stop-color="black" stop-opacity=".86"/><stop offset=".5" stop-color="black" stop-opacity=".96"/><stop offset=".68" stop-color="black" stop-opacity=".86"/><stop offset=".87" stop-color="black" stop-opacity=".20"/><stop offset="1" stop-color="black" stop-opacity="0"/></linearGradient>
      <radialGradient id="rnc-light-pool"><stop stop-color="black"/><stop offset=".45" stop-color="black" stop-opacity=".96"/><stop offset=".77" stop-color="black" stop-opacity=".5"/><stop offset="1" stop-color="black" stop-opacity="0"/></radialGradient>
      <radialGradient id="rnc-bulb-core"><stop stop-color="#fff9ec" stop-opacity=".8"/><stop offset=".3" stop-color="#ebe8db" stop-opacity=".5"/><stop offset="1" stop-color="#ebe8db" stop-opacity="0"/></radialGradient>
      <linearGradient id="rnc-beam-warmth"><stop stop-color="#dce4df" stop-opacity="0"/><stop offset=".5" stop-color="#dce4df" stop-opacity=".066"/><stop offset="1" stop-color="#dce4df" stop-opacity="0"/></linearGradient>
      <radialGradient id="rnc-floor-warmth"><stop stop-color="#d1ddd6" stop-opacity=".096"/><stop offset="1" stop-color="#d1ddd6" stop-opacity="0"/></radialGradient>
      <mask id="rnc-lamp-shade" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" style="mask-type:luminance"><rect width="${width}" height="${height}" fill="white"/>${cutouts}</mask>
    </defs>
    <g transform="scale(${sx} ${scale})" style="mix-blend-mode:multiply">${windows}</g>
    <rect width="${width}" height="${height}" fill="url(#rnc-night-tint)" mask="url(#rnc-lamp-shade)"/>
    ${warmBeams}`;
  }
  if(typeof module==="object"&&module.exports)module.exports={render,renderWindows,projectRig};
  else window.RNCLibraryLightMap={render,renderWindows};
})();
