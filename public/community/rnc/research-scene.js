(() => {
  "use strict";
  const W=2172,H=724,root="research-approved-v5/";
  const studyArt=root+"05-lab-matched-furniture.webp";
  const point=([x,y])=>({x:x/W,y:y/H});
  function create({assetRoot}) {
    const props=[];
    function part(id,points,feet,options={}) {
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      const crop=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
      const [l,t,r,b]=crop,[fl,ft,fr,fb]=feet,anchor=[(fl+fr)/2,options.depth??fb];
      const prop={id,asset:root+"02-furniture.webp",sourceCanvas:{width:W,height:H},crop,anchor,
        ...point(anchor),scale:1,shadow:false,sourcePoints:points,
        footprint:[fl-anchor[0],ft-anchor[1],fr-anchor[0],fb-anchor[1]],
        clip:"polygon("+points.map(([x,y])=>(x-l)/(r-l)*100+"% "+(y-t)/(b-t)*100+"%").join(",")+")",...options};
      props.push(prop);return prop;
    }
    const rect=(id,[l,t,r,b],feet,options)=>part(id,[[l,t],[r,t],[r,b],[l,b]],feet,options);
    function placeGroup(items,sourceCenter,destination,scale){
      for(const prop of items){
        prop.x=(destination[0]+(prop.x*W-sourceCenter[0])*scale)/W;
        prop.y=(destination[1]+(prop.y*H-sourceCenter[1])*scale)/H;
        prop.scale*=scale;
        prop.underlay=false;
      }
    }
    const tank=part("research-botanical-tank",[[49,469],[48,209],[64,174],[87,156],[139,156],[165,174],[181,208],[181,469]],
      [55,437,178,466],{interaction:{type:"botanical",indicator:[74,235,155,384],activeOnly:true}});
    const cabinet=rect("research-specimen-cabinet",[165,323,245,469],[167,443,245,469]);
    // The equipment and bench use one silhouette so the small jars and lamp shade keep their edges.
    const bench=part("research-bench-middle",[[226,411],[242,411],[245,329],[265,304],[325,304],[337,370],[356,366],[377,324],[418,320],[437,350],[437,373],[570,361],[604,405],[610,414],[610,506],[226,506]],
      [230,464,610,504],{interaction:{type:"microscope",indicator:[393,344,413,353],activeOnly:true}});
    rect("research-stool-left",[309,436,381,525],[313,496,379,525]);
    rect("research-stool-right",[469,436,542,525],[473,496,540,525]);
    const cart=part("research-sample-cart",[[607,420],[611,402],[656,400],[667,414],[680,424],[680,510],[668,522],[612,522],[607,507]],
      [609,488,679,521]);
    // Keep the worktop, stools and equipment at one scale and one floor depth.
    placeGroup(props,[420,504],[570,555],1.12);
    Object.assign(cart,point([325,580]));
    const restGroupStart=props.length;
    const sofa=rect("research-rest-bench",[763,379,980,462],[765,437,980,462]);
    part("research-rest-bench-front",[[762,400],[779,398],[787,432],[958,432],[963,400],[979,399],[982,455],[966,462],[959,444],[787,444],[780,462],[764,458]],
      [765,437,980,462],{depthTie:2,activityProp:sofa.id});
    rect("research-rest-plant-left",[708,351,786,464],[737,446,771,464]);
    rect("research-rest-plant-right",[977,357,1038,463],[978,443,1036,463]);
    placeGroup(props.slice(restGroupStart),[872.5,462],[1160,501],1.35);
    const specimenArchive=rect("research-specimen-archive",[197,20,543,706],[203,655,539,702],{
      asset:studyArt,...point([90,512]),scale:.4,shadow:true,
    });
    const draftingDesk=rect("research-drafting-desk",[1115,176,1900,706],[1130,600,1885,702],{
      asset:root+"06-drafting-desk-angled.webp",...point([935,580]),scale:.37,shadow:true,
      groundShadow:{
        bounds:[1115,591,1899,712],
        contacts:[[1202,696,30,9],[1149,651,24,7],[1762,618,24,7],[1859,662,30,9]],
      },
      interaction:{
        type:"drafting",indicator:[1653,250,1760,276],activeOnly:true,
        book:[1420,377],bookSize:[200,22],leafOnly:true,
      },
    });
    const draftingChairOptions={
      asset:root+"08-drafting-chair-seating.webp",...point([935,590]),scale:.3,
      activityProp:draftingDesk.id,
    };
    rect("research-drafting-chair",[827,100,1242,666],[875,529,1197,660],{
      ...draftingChairOptions,shadow:true,
      groundShadow:{
        bounds:[864,528,1208,666],
        contacts:[[1013,650,29,9],[901,617,25,8],[1172,617,25,8]],
      },
    });
    // The full backrest stays behind the Chibi. Only the cushion lip and near arm cover its lower body.
    part("research-drafting-chair-front",[
      [864,366],[901,390],[972,401],[1084,401],[1178,372],
      [1175,405],[1141,425],[1058,442],[957,437],[883,417],[862,395],
    ],[875,529,1197,660],{
      ...draftingChairOptions,depthTie:2,
    });
    part("research-drafting-chair-arm",[
      [1101,277],[1185,262],[1213,269],[1210,294],[1143,324],
      [1130,422],[1106,441],[1098,431],[1115,412],[1120,325],[1101,316],
    ],[875,529,1197,660],{
      ...draftingChairOptions,depthTie:2,
    });
    const bank=part("research-control-bank",[[1440,294],[1934,294],[1934,446],[1842,447],[1826,402],[1814,394],[1664,393],[1662,447],[1440,447]],
      [1444,417,1933,446],{interaction:{type:"console",indicator:[1490,331,1511,343],activeOnly:true}});
    const console=part("research-control-console",[[1663,369],[1812,369],[1844,397],[1838,472],[1665,476]],
      [1665,434,1843,477],{interaction:{type:"console",indicator:[1704,381,1723,390],activeOnly:true}});
    rect("research-control-chair-left",[1540,366,1616,462],[1544,433,1616,462]);
    rect("research-control-chair-middle",[1762,403,1836,488],[1768,461,1835,488]);
    rect("research-control-chair-right",[1847,365,1927,457],[1850,427,1927,457]);
    // The extracted rack is fitted back inside the concrete control-room shell.
    const rack=rect("research-electronics-rack",[1943,244,2060,478],[1946,444,2059,478],{underlay:false});
    rack.x-=48/W;
    part("research-control-entry-column",[[1383,176],[1447,166],[1448,464],[1384,454]],
      [1386,433,1445,465],{asset:root+"01-background.webp",underlay:false});
    part("research-control-side-wall",[[1985,144],[2172,144],[2172,514],[2090,514],[1985,504]],
      [1990,439,2172,511],{asset:root+"01-background.webp",underlay:false});
    const seat=(id,nav,visual,depth,prop,label,facing=1)=>({id,...point(nav),kind:"researching",label,prop,seated:true,
      seatFloorX:visual[0]/W,seatFloorY:visual[1]/H,seatDepthY:depth/H,facing});
    const activities=[
      {id:"bench-rear",...point([570,489]),kind:"researching",label:"ตรวจตัวอย่างหลังโต๊ะ",prop:bench.id,facing:-1},
      {id:"bench-front",...point([570,606]),kind:"researching",label:"ตรวจตัวอย่างทดลอง",prop:bench.id,facing:-1},
      seat("microscope-seat",[486,608],[486,542],579,bench.id,"ส่องตัวอย่างด้วยกล้องจุลทรรศน์",-1),
      seat("specimen-seat",[671,608],[667,542],579,bench.id,"บันทึกผลตัวอย่าง",-1),
      {id:"botanical-tank",...point([220,550]),kind:"observing",label:"สังเกตตัวอย่างพืช",prop:tank.id,facing:-1},
      {id:"specimen-cabinet",...point([390,600]),kind:"observing",label:"เลือกตัวอย่างจากตู้",prop:cabinet.id,facing:-1},
      {id:"sample-cart",...point([330,607]),kind:"researching",label:"จัดอุปกรณ์บนรถเข็น",prop:cart.id,facing:-1},
      // Seat the hips on the cushion, with the feet below it, as in the library.
      // This sofa has room for one full Chibi silhouette without overlapping visitors.
      seat("rest-middle",[1190,565],[1163,534],501,sofa.id,"นั่งพักในโถงวิจัย"),
      {id:"specimen-archive",...point([190,570]),kind:"observing",label:"สำรวจตัวอย่างในตู้",prop:specimenArchive.id,facing:-1},
      seat("drafting-desk",[935,608],[913,560],590,draftingDesk.id,"นั่งตรวจแบบแปลน",-1),
      {id:"control-switches",...point([1482,501]),kind:"researching",label:"ตรวจแผงควบคุม",prop:bank.id,facing:1},
      seat("control-left-seat",[1581,511],[1581,469],462,bank.id,"อ่านผลจากจอควบคุม",-1),
      seat("control-center-seat",[1804,536],[1804,490],488,console.id,"บันทึกผลที่แผงควบคุม",-1),
      {id:"electronics-rack",...point([1911,550]),kind:"researching",label:"ตรวจสถานะอุปกรณ์",prop:rack.id,facing:1},
      {id:"service-robot",...point([1940,607]),kind:"observing",label:"ดูหุ่นยนต์ตรวจอุปกรณ์",prop:"research-service-dock",facing:1},
    ];
    const underlay=props.filter(p=>p.asset===root+"02-furniture.webp"&&p.underlay!==false);
    const mask='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'">'+underlay.map(p=>'<polygon fill="white" points="'+p.sourcePoints.map(p=>p.join(',')).join(' ')+'"/>').join('')+'</svg>';
    const robots=[
      {id:"cleaner",kind:"cleaner",asset:root+"03-robots.webp",crop:[1889,464,1984,514],anchor:[1936,512],lamp:[1936,491,15],
        home:point([1953,527]),speed:.019,
        stops:[[1770,590],[1230,574],[930,604],[690,608],[1145,520],[1610,574]].map(point)},
      {id:"service",kind:"service",asset:root+"03-robots.webp",crop:[1982,367,2067,513],anchor:[2023,511],lamp:[2018,397,13],
        neck:[2026,458],home:point([2023,538]),speed:.008,
        stops:[[1850,574],[1770,538],[1970,593]].map(point)},
    ];
    // Work lights follow the same source anchor/scale as their furniture.
    // Moving a table therefore cannot leave its night light floating elsewhere.
    function fixtureLamp(id,prop,bulb,targetY,spread,depth,neck,spill) {
      const at=([x,y])=>[prop.x*W+(x-prop.anchor[0])*prop.scale,prop.y*H+(y-prop.anchor[1])*prop.scale];
      const [x,bulbY]=at(bulb);
      return {id,fixture:prop.id,sourceBulb:bulb,x,bulbY,targetY:at([bulb[0],targetY])[1],
        spread:spread*prop.scale,depth:depth*prop.scale,neck:neck*prop.scale,tone:"warm",
        ...(spill?{spill:[...at(spill),spill[2]*prop.scale,spill[3]*prop.scale]}:{})};
    }
    return {id:"laboratory",title:"Laboratory",name:"ห้องวิจัย",department:"Researcher",eyebrow:"RESEARCHER QUARTERS",assetRoot,
      canvas:{width:W,height:H},fit:"panorama",lighting:true,spriteScale:1,temporary:false,foreground:[],
      floor:{left:.035,right:.975,back:.588,front:.864},platform:{sourceTop:650/H,targetTop:628/H},
      layers:[["library-wall",root+"01-background.webp"],["research-furnishings",root+"02-furniture.webp"]],
      layerMasks:{"research-furnishings":'url("data:image/svg+xml,'+encodeURIComponent(mask)+'")'},props,activities,robots,
      lightRig:{style:"research",diffusion:1.08,windows:[],lamps:[
        // Centers and apertures measured on the actual background's lit faces.
        {id:"atrium-left",x:365,bulbY:124,beamStartY:124,aperture:[27,6],targetY:575,spread:210,depth:32,neck:16},
        {id:"atrium-center",x:773,bulbY:69,beamStartY:69,aperture:[51,13],targetY:595,spread:280,depth:38,neck:20},
        {id:"atrium-right",x:1250,bulbY:153,beamStartY:153,aperture:[31,7],targetY:588,spread:190,depth:30,neck:15},
        fixtureLamp("drafting-desk",draftingDesk,[1705,254],390,205,43,17,[1577,685,240,48]),
        {id:"ceiling-right",x:1972,bulbY:65,beamStartY:65,aperture:[43,11],targetY:587,spread:205,depth:30,neck:18},
        {id:"control-left",x:1512,bulbY:259,beamStartY:259,aperture:[8,3],targetY:472,spread:90,depth:17,neck:7},
        {id:"control-center",x:1700,bulbY:266,beamStartY:266,aperture:[7,3],targetY:503,spread:105,depth:21,neck:7},
        {id:"control-right",x:1870,bulbY:266,beamStartY:266,aperture:[7,3],targetY:478,spread:100,depth:18,neck:7},
        fixtureLamp("desk",bench,[294,340],416,80,14,6,[294,504,96,15]),
      ],emissions:[
        {id:"control-monitor-left",x:1480,y:341,width:37,height:22},
        {id:"control-monitor-middle",x:1548,y:341,width:37,height:22},
        {id:"control-monitor-right",x:1760,y:340,width:36,height:23},
        {id:"hanging-monitor",x:1616,y:269,width:48,height:34},
      ]}};
  }
  if(typeof module==="object"&&module.exports)module.exports={create};
  else window.RNCResearchScene={create};
})();
