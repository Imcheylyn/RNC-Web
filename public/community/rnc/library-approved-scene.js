(() => {
  "use strict";
  const W=2172,H=724;
  const furniture="library-approved-v6/02-furniture.webp";
  const background="library-approved-v6/01-background.webp";
  const n=([x,y])=>({x:x/W,y:y/H});
  function part(id,points,feet,options={}) {
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const crop=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    const [l,t,r,b]=crop,[fl,ft,fr,fb]=feet;
    const anchor=[(fl+fr)/2,options.depth??fb];
    return {id,asset:furniture,crop,anchor,sourceCanvas:{width:W,height:H},x:anchor[0]/W,y:anchor[1]/H,scale:1,shadow:false,
      footprint:[fl-anchor[0],ft-anchor[1],fr-anchor[0],fb-anchor[1]],
      clip:"polygon("+points.map(([x,y])=>((x-l)/(r-l)*100)+"% "+((y-t)/(b-t)*100)+"%").join(",")+")",...options};
  }
  const rect=(id,bounds,feet,options={})=>{
    const [l,t,r,b]=bounds;return part(id,[[l,t],[r,t],[r,b],[l,b]],feet,options);
  };
  function create({canvas,assetRoot}) {
    const props=[];
    function add(item){props.push(item);return item;}
    // The two source plates keep every pixel at its approved scene coordinate.
    // The lower furniture plane provides the complete art; these masks only
    // lift the appropriate table/chair/arm in front of a passing resident.
    // Architecture may occlude a rear walker, but must never overwrite the
    // original furniture silhouettes, including their fine chair/table edges.
    const wall=(id,bounds,feet)=>add(rect(id,bounds,feet,{asset:background,cutoutAsset:furniture}));
    wall("shelves-left",[152,150,298,473],[152,453,298,472]);
    wall("shelves-left-bay",[294,209,777,469],[294,449,777,470]);
    wall("shelves-main",[825,203,1348,470],[825,450,1348,470]);
    wall("shelves-right-bay",[1392,208,1870,469],[1392,449,1870,470]);
    wall("shelves-right",[1864,151,2018,477],[1864,457,2018,477]);
    const desk=add(part("librarian-desk",[[48,493],[64,473],[65,447],[86,430],[134,432],[148,451],[148,430],[178,419],[204,430],[206,472],[307,472],[311,438],[395,434],[406,478],[446,479],[447,594],[420,618],[49,618]],
      [54,528,445,616],{interaction:{type:"checkout",book:[267,483],bookSize:[44,12],activeOnly:true}}));
    add(rect("librarian-chair",[213,420,303,475],[215,503,300,543]));
    const globe=add(part("library-globe",[[399,390],[410,360],[438,349],[465,350],[488,365],[497,396],[490,427],[472,447],[468,474],[481,486],[478,497],[421,497],[414,488],[438,473],[437,448],[410,434],[399,411]],
      [419,475,481,495],{interaction:{type:"globe",sphere:[408,356,489,446],activeOnly:true}}));
    // Include the table lamps in the same foreground cutout as their tables.
    // Otherwise the lifted bookshelf plane can paint over the lamps at the
    // back edge, making them look embedded in the shelves.
    const left=add(part("reading-table-left",[[704,505],[795,411],[795,346],[894,346],[894,411],[960,411],[915,511],[905,618],[874,618],[877,522],[748,522],[741,618],[706,618]],
      [709,513,953,615],{depth:618,interaction:{type:"reading",leafOnly:true,book:[792,479],bookSize:[80,22],activeOnly:true}}));
    const right=add(part("reading-table-middle",[[1212,411],[1286,411],[1286,346],[1394,346],[1394,415],[1493,499],[1491,618],[1458,618],[1450,522],[1267,522],[1271,618],[1237,618],[1233,509]],
      [1238,513,1489,615],{depth:618,interaction:{type:"reading",leafOnly:true,book:[1332,483],bookSize:[80,22],activeOnly:true}}));
    const chairs=[
      ["left-outer-near",[[650,458],[681,443],[698,449],[707,505],[710,577],[697,611],[679,612],[678,550],[659,540],[649,515]],[649,575,713,612]],
      ["left-outer-middle",[[682,429],[707,417],[722,424],[731,479],[731,551],[713,575],[703,569],[707,507],[689,499]],[681,539,739,577]],
      ["left-outer-far",[[708,413],[735,400],[752,409],[760,461],[760,516],[740,539],[728,532],[732,478],[714,472]],[708,508,764,540]],
      ["left-inner-near",[[947,447],[975,435],[992,442],[991,515],[985,613],[964,614],[961,556],[936,552],[932,508]],[931,574,992,614]],
      ["left-inner-middle",[[958,427],[982,416],[998,423],[1000,476],[995,577],[977,579],[973,520],[947,512],[944,478]],[944,538,1000,580]],
      ["left-inner-far",[[970,408],[992,399],[1008,406],[1010,454],[1003,540],[985,542],[982,487],[963,482],[960,451]],[960,506,1009,543]],
      ["right-outer-near",[[1490,445],[1517,455],[1531,466],[1526,537],[1530,614],[1508,615],[1500,555],[1477,559],[1469,516]],[1466,575,1538,615]],
      ["right-outer-middle",[[1463,424],[1487,434],[1500,446],[1509,501],[1509,581],[1489,583],[1482,529],[1459,534],[1449,490]],[1447,539,1512,584]],
      ["right-outer-far",[[1433,401],[1459,413],[1474,427],[1481,478],[1481,544],[1462,546],[1453,495],[1430,500],[1421,454]],[1427,507,1484,546]],
      ["right-inner-near",[[1174,443],[1195,450],[1213,466],[1221,517],[1230,555],[1232,615],[1212,616],[1207,563],[1187,551],[1177,515]],[1172,572,1243,616]],
      ["right-inner-middle",[[1167,424],[1184,431],[1198,443],[1209,483],[1213,531],[1216,582],[1197,584],[1189,537],[1173,528],[1164,481]],[1165,536,1225,584]],
      ["right-inner-far",[[1160,409],[1178,416],[1191,429],[1199,469],[1199,506],[1203,544],[1184,546],[1177,511],[1162,503],[1156,455]],[1156,503,1206,547]],
    ];
    for(const [id,points,feet] of chairs)add(part("chair-"+id,points,feet));
    // Backrests sit in front of the original single-image Chibi only while seated.
    const backs=[
      ["left-outer-near",[[649,458],[681,443],[698,449],[705,507],[677,521],[652,515]],[649,575,713,612]],
      ["left-inner-near",[[961,450],[975,435],[992,442],[991,503],[969,514],[958,504]],[931,574,992,614]],
      ["right-outer-near",[[1491,445],[1517,455],[1531,466],[1527,523],[1504,511],[1492,502]],[1466,575,1538,615]],
      ["right-inner-near",[[1174,443],[1195,450],[1213,466],[1219,515],[1191,515],[1177,503]],[1172,572,1243,616]],
    ];
    for(const [id,points,feet] of backs)add(part("backrest-"+id,points,feet,{depthTie:2}));
    const sofa=add(part("reading-sofa",[[1782,440],[1802,424],[1871,421],[1875,396],[1893,384],[1911,385],[1998,405],[2010,428],[2010,533],[1986,563],[1835,570],[1790,541]],
      [1787,497,2008,570]));
    add(part("reading-sofa-front",[[1783,443],[1805,432],[1824,443],[1838,498],[1955,510],[1987,497],[2009,512],[1990,560],[1834,571],[1789,540]],
      [1787,497,2008,570],{depthTie:2,activityProp:sofa.id}));
    add(part("sofa-side-table",[[1880,475],[1894,468],[1944,467],[1974,480],[1977,495],[1955,505],[1955,545],[1972,574],[1952,583],[1916,580],[1901,570],[1918,546],[1917,505],[1880,496]],
      [1897,549,1970,584],{activityProp:sofa.id,interaction:{type:"reading",leafOnly:true,book:[1928,484],bookSize:[38,12],activeOnly:true}}));
    const record=add(part("library-record-player",[[1978,440],[2001,432],[2006,375],[2026,370],[2073,384],[2100,434],[2106,449],[2108,573],[2084,588],[1973,576],[1972,461]],
      [1972,490,2107,586],{interaction:{type:"record",label:[2028,428,2060,439],activeOnly:true}}));
    const seat=(id,point,visual,depth,prop,facing,label="นั่งอ่านหนังสือ")=>({id,...n(point),kind:"reading",label,prop,facing,seated:true,seatFloorX:visual[0]/W,seatFloorY:visual[1]/H,seatDepthY:depth/H});
    const activities=[
      {id:"table-left-rear",...n([839,490]),kind:"browsing",label:"เลือกหนังสือบนโต๊ะ",prop:left.id},
      {id:"table-left-side",...n([588,575]),kind:"browsing",label:"ดูหนังสือข้างโต๊ะ",prop:left.id,facing:1},
      seat("table-left-outer-seat",[588,575],[691,553],612,left.id,1),
      seat("table-left-inner-seat",[1062,577],[956,553],614,left.id,-1),
      seat("table-right-inner-seat",[1105,577],[1210,553],616,right.id,1),
      seat("table-right-outer-seat",[1607,577],[1499,553],615,right.id,-1),
      {id:"table-right-rear",...n([1338,489]),kind:"browsing",label:"เลือกหนังสือบนโต๊ะ",prop:right.id},
      seat("sofa-reading",[1862,604],[1884,537],570,sofa.id,-1,"อ่านหนังสือบนโซฟา"),
      {id:"library-checkout",...n([493,570]),kind:"checking",label:"ยืม–คืนหนังสือ",prop:desk.id,facing:-1},
      {id:"globe-study",...n([533,514]),kind:"exploring",label:"สำรวจลูกโลก",prop:globe.id,facing:-1},
      {id:"record-listening",...n([1992,610]),kind:"listening",label:"ฟังแผ่นเสียง",prop:record.id,facing:1,duration:[9000,14000]},
      {id:"browse-shelves",...n([1084,488]),kind:"browsing",label:"เลือกหนังสือจากชั้น",prop:"shelves-main"},
    ];
    return {id:"library",title:"Library",name:"ห้องสมุด",department:"Timekeeper",eyebrow:"TIMEKEEPER QUARTERS",assetRoot,canvas,
      fit:"panorama",lighting:true,spriteScale:1,temporary:false,foreground:[],
      floor:{left:.045,right:.965,back:.647,front:.864},platform:{sourceTop:628/H,targetTop:628/H},
      layers:[["library-wall",background],["library-furnishings",furniture]],props,activities,
      // Image-space coordinates stay aligned while the panorama pans/resizes.
      lightRig:{diffusion:1.2,lamps:[
        {id:"wall-left",x:800,bulbY:282,beamStartY:282,glowY:282,aperture:[9,8],targetY:603,spread:148,depth:25,neck:9},
        {id:"wall-right",x:1375,bulbY:282,beamStartY:282,glowY:282,aperture:[9,8],targetY:603,spread:148,depth:25,neck:9},
        {id:"counter",x:175,bulbY:444,beamStartY:444,glowY:446,aperture:[22,2],targetY:492,spread:75,depth:13,neck:7,spill:[175,605,80,15]},
        {id:"table-left-front",x:832,bulbY:405,beamStartY:410,glowY:410,aperture:[24,2],targetY:503,spread:99,depth:14,neck:7,spill:[832,611,83,12]},
        {id:"table-left-back",x:865,bulbY:381,beamStartY:380,glowY:380,aperture:[21,2],targetY:440,spread:62,depth:10,neck:5},
        {id:"table-right-front",x:1358,bulbY:405,beamStartY:410,glowY:410,aperture:[24,2],targetY:503,spread:99,depth:14,neck:7,spill:[1358,611,83,12]},
        {id:"table-right-back",x:1314,bulbY:381,beamStartY:380,glowY:380,aperture:[21,2],targetY:440,spread:62,depth:10,neck:5},
      ],windows:[
        "M373 171V129C414 79 481 45 548 44C617 43 679 73 725 127V171Z",
        "M897 171V125C946 74 1012 42 1085 41C1157 41 1224 73 1273 123V171Z",
        "M1439 172V126C1483 75 1549 42 1623 42C1699 42 1763 75 1803 126V172Z",
      ]}};
  }
  if(typeof module==="object"&&module.exports)module.exports={create};
  else window.RNCApprovedLibrary={create};
})();
