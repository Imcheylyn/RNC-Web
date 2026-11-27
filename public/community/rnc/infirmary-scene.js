(() => {
  "use strict";
  const W = 2172, H = 724, root = "infirmary-approved-v1/";
  const furniture = root + "02-furniture.webp", background = root + "01-background.webp";
  const point = ([x, y]) => ({ x: x / W, y: y / H });

  function create({ assetRoot }) {
    const props = [];
    // Measure the exported furniture plate, whose CRT faces differ slightly
    // from the concept image. These quadrilaterals exclude the bezel/casing.
    const screenFaces = {
      triage: [[883, 351], [917, 349], [919, 370], [885, 373]],
      observation: [[1410, 402], [1448, 403], [1446, 425], [1407, 423]],
      arcane: [[1792, 325], [1835, 324], [1835, 348], [1792, 347]],
    };
    function screenIndicator(face) {
      const xs=face.map(p=>p[0]),ys=face.map(p=>p[1]);
      const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys);
      return { indicator:[l,t,r,b], indicatorClip:"polygon("+face.map(([x,y])=>((x-l)/(r-l)*100)+"% "+((y-t)/(b-t)*100)+"%").join(",")+")" };
    }
    // All masks use the original full-size plates. Furniture remains aligned
    // with the approved scene while its near edges can occlude a passing Chibi.
    function part(id, points, feet, options = {}) {
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const crop = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      const [l, t, r, b] = crop, [fl, ft, fr, fb] = feet;
      const anchor = [(fl + fr) / 2, options.depth ?? fb];
      const prop = {
        id, asset: furniture, crop, anchor, sourceCanvas: { width: W, height: H },
        ...point(anchor), scale: 1, shadow: false,
        footprint: [fl - anchor[0], ft - anchor[1], fr - anchor[0], fb - anchor[1]],
        clip: "polygon(" + points.map(([x, y]) => (x - l) / (r - l) * 100 + "% " + (y - t) / (b - t) * 100 + "%").join(",") + ")",
        ...options,
      };
      props.push(prop);
      return prop;
    }
    const rect = (id, [l, t, r, b], feet, options) => part(id, [[l, t], [r, t], [r, b], [l, b]], feet, options);

    const stretcher = rect("infirmary-stretcher", [333, 345, 501, 463], [344, 410, 491, 454]);
    const cabinet = rect("infirmary-medical-cabinet", [476, 265, 583, 460], [486, 424, 575, 452]);
    rect("infirmary-record-drawers", [688, 269, 790, 403], [696, 412, 789, 438]);
    rect("infirmary-wall-cabinet", [773, 235, 892, 329], [779, 385, 885, 401]);
    const counter = part("infirmary-triage-counter", [
      [584, 397], [620, 383], [621, 325], [661, 308], [697, 326], [697, 378],
      [778, 378], [778, 398], [844, 398], [844, 363], [851, 338], [930, 332],
      [950, 385], [964, 382], [976, 376], [1045, 377], [1054, 410],
      [1070, 422], [1069, 512], [1048, 526], [619, 526], [584, 514],
    ], [594, 465, 1065, 520], {
      interaction: {
        type: "medical-records", activity: "triage-rear", activeOnly: true,
        folder: [702, 387, 760, 405], screen: screenIndicator(screenFaces.triage),
      },
      nightScreen: { id:"triage-screen", ...screenIndicator(screenFaces.triage) },
    });

    const benchFeet = [157, 541, 459, 589];
    const bench = rect("infirmary-waiting-bench", [143, 456, 471, 612], benchFeet, { depth: 587 });
    part("infirmary-waiting-bench-front", [
      [160, 531], [181, 531], [192, 542], [423, 541], [445, 524],
      [457, 534], [451, 552], [431, 564], [185, 568], [161, 553],
    ], benchFeet, { depth: 600, depthTie: 2 });
    part("infirmary-waiting-bench-left-arm", [
      [143, 491], [172, 481], [189, 489], [194, 510], [179, 518],
      [179, 553], [169, 578], [176, 599], [162, 611], [143, 602], [149, 567],
    ], benchFeet, { depth: 600, depthTie: 2 });
    part("infirmary-waiting-bench-right-arm", [
      [419, 478], [442, 475], [466, 488], [470, 511], [456, 543],
      [458, 582], [447, 607], [426, 610], [428, 591], [440, 573], [436, 537], [445, 507],
    ], benchFeet, { depth: 600, depthTie: 2 });

    // A rectangular atlas crop also contains the observation chair behind this
    // desk. Follow the desk/equipment silhouette so those pixels cannot be
    // copied onto the foreground and hide a seated resident.
    const monitor = part("infirmary-monitoring-station", [
      [1365,440],[1397,424],[1399,405],[1408,390],[1456,389],[1468,394],[1476,413],
      [1482,410],[1493,413],[1498,416],[1498,437],[1508,438],[1508,422],
      [1516,418],[1543,418],[1556,422],[1557,435],[1571,445],[1571,536],
      [1562,549],[1508,552],[1505,544],[1450,546],[1457,559],[1443,570],
      [1427,567],[1416,556],[1395,554],[1387,538],[1381,462],[1365,451],
    ], [1401, 548, 1600, 563], {
      interaction: { type: "medical", ...screenIndicator(screenFaces.observation), activeOnly: true },
      nightScreen: { id:"observation-screen", ...screenIndicator(screenFaces.observation) },
    });
    const armchair = rect("infirmary-observation-chair", [1466, 359, 1607, 483], [1488, 422, 1601, 453], {depth:420});
    part("infirmary-observation-chair-front", [
      [1482,399],[1495,395],[1518,400],[1574,399],[1593,407],[1593,429],
      [1570,438],[1520,430],[1480,429],
    ], [1488,422,1601,453], {depth:457,depthTie:2,visualOnly:true});
    const diagnostics = rect("infirmary-arcane-diagnostics", [1586, 288, 1689, 475], [1588, 417, 1678, 440], {
      interaction: { type: "arcane", indicator: [1603, 302, 1656, 355], indicatorClip:"ellipse(44% 44% at 50% 50%)", activeOnly: true },
    });
    const bed = rect("infirmary-treatment-bed", [1642, 313, 1970, 504], [1662, 431, 1957, 470], {
      nightScreen: { id:"arcane-screen", ...screenIndicator(screenFaces.arcane) },
    });
    rect("infirmary-examination-lamp", [1770, 207, 1914, 310], [1780, 383, 1912, 400], { foreground: true });
    rect("infirmary-left-medical-pipe", [1460, 211, 1557, 383], [1480, 391, 1546, 415]);
    rect("infirmary-bedside-trolley", [1851, 390, 1965, 504], [1863, 459, 1957, 489], { footClearance:[1,.28] });
    const canister = rect("infirmary-medical-canister", [1971, 213, 2128, 506], [1991, 473, 2111, 496], {
      ...point([1918, 425]), scale:.55,
      interaction: { type: "medical", indicator: [2021, 362, 2061, 404], indicatorClip:"ellipse(44% 44% at 50% 50%)", activeOnly: true },
    });

    // The glass wall is solid; the right-hand sliding doorway is the entrance.
    // Lift only architectural frame pixels, not an opaque rectangle of glass.
    part("infirmary-glass-left-frame", [
      [1382, 218], [1393, 210], [1393, 427], [1399, 441],
      [1388, 446], [1382, 433],
    ], [1383, 400, 1438, 540], { asset: background });
    rect("infirmary-glass-side-mullion", [1443, 200, 1455, 467], [1443, 462, 1455, 515], { asset:background, visualOnly:true, depth:548 });
    part("infirmary-glass-curved-curb-left", [
      [1381,421],[1387,435],[1400,447],[1425,458],[1450,466],
      [1450,517],[1420,505],[1398,494],[1381,477],
    ], [1383,446,1450,517], {asset:background,depth:548});
    part("infirmary-glass-curved-curb-middle", [
      [1450,466],[1475,475],[1500,480],[1500,530],[1475,524],[1450,517],
    ], [1450,472,1500,530], {asset:background,depth:548});
    part("infirmary-glass-curved-curb-right", [
      [1500,480],[1525,485],[1550,489],[1550,537],[1525,534],[1500,530],
    ], [1500,488,1550,537], {asset:background,depth:548});
    part("infirmary-glass-front-curb", [
      [1550,489],[1600,492],[1700,495],[1969,496],
      [1969,541],[1700,541],[1600,540],[1550,537],
    ], [1550,508,1969,548], {asset:background});
    rect("infirmary-glass-door-left-frame", [1965, 176, 1995, 545], [1970, 536, 1982, 547], { asset: background });
    rect("infirmary-glass-door-right-frame", [2123, 169, 2151, 547], [2126, 428, 2148, 548], { asset: background });
    // A translucent material sits in front of interior occupants but behind
    // the outside workstation and walkers. No opaque room pixels cover them.
    part("infirmary-glass-main-pane", [
      [1455,204],[1550,191],[1720,183],[1965,179],[1965,494],
      [1700,492],[1600,489],[1550,485],[1455,463],
    ], [1455,496,1965,548], {material:"glass",visualOnly:true,depthTie:-2});
    part("infirmary-glass-side-pane", [
      [1394,217],[1410,208],[1442,202],[1442,459],[1407,445],[1394,431],
    ], [1394,446,1442,548], {material:"glass",visualOnly:true,depthTie:-2});
    part("infirmary-glass-door-pane", [
      [1997,211],[2115,210],[2115,504],[1997,502],
    ], [1997,496,2115,548], {material:"glass",visualOnly:true,depthTie:-2});

    const seat = (id, x) => ({
      id, ...point([x, 609]), kind: "resting", label: "นั่งพักรอตรวจ", prop: bench.id,
      seated: true, facing: 1, seatFloorX: x / W, seatFloorY: 604 / H, seatDepthY: 597 / H,
    });
    const activities = [
      { id: "triage-front", ...point([782, 558]), kind: "checking", label: "ตรวจแฟ้มคัดกรอง", prop: counter.id, facing: -1 },
      { id: "triage-rear", ...point([850, 449]), kind: "checking", label: "บันทึกเวชระเบียน", prop: counter.id, facing: 1 },
      seat("waiting-seat-left", 229), seat("waiting-seat-middle", 309), seat("waiting-seat-right", 388),
      { id: "prepare-stretcher", ...point([436, 484]), kind: "preparing", label: "เตรียมรถเข็นผู้ป่วย", prop: stretcher.id, facing: -1 },
      { id: "check-medical-supplies", ...point([531, 486]), kind: "checking", label: "ตรวจเวชภัณฑ์", prop: cabinet.id, facing: -1 },
      { id: "monitor-treatment", ...point([1455, 596]), kind: "monitoring", label: "อ่านผลตรวจ Arcane", prop: monitor.id, facing: 1 },
      { id: "observe-treatment", ...point([1555, 474]), kind: "observing", label: "สังเกตอาการ", prop: armchair.id, facing: 1,
        seated:true,seatFloorX:1528/W,seatFloorY:456/H,seatDepthY:447/H },
      { id: "inspect-arcane-instrument", ...point([1610, 475]), kind: "examining", label: "ตรวจเครื่องวินิจฉัย Arcane", prop: diagnostics.id, facing: 1 },
      { id: "check-patient-bed", ...point([1807, 494]), kind: "examining", label: "ตรวจอุปกรณ์ข้างเตียง", prop: bed.id, facing: -1 },
      { id: "check-medical-canister", ...point([1840, 494]), kind: "checking", label: "ตรวจเครื่องมือรักษา", prop: canister.id, facing: 1 },
    ];

    // The shared furniture plate already contains the foot/caster contacts.
    // Additional coordinate-based CSS patches duplicated them as detached dots.
    // Retain the painted shadows and the separate dynamic Chibi shadows.

    return {
      id: "infirmary", title: "Infirmary", name: "ห้องพยาบาล", department: "Medic", eyebrow: "MEDIC QUARTERS",
      assetRoot, canvas: { width: W, height: H }, fit: "panorama", lighting: true, spriteScale: 1,
      temporary: false, foreground: [], robots: [],
      floor: { left: .035, right: .985, back: .58, front: .864 },
      navigation: { perspectiveEdges: true, edgePadding: 0, waypoints: [
        point([2027,562]),point([2029,520]),point([2029,483]),
        point([2029,494]),point([1920,494]),point([1807,494]),point([1700,494]),point([1610,483]),point([1555,474]),
      ] },
      platform: { sourceTop: 628 / H, targetTop: 628 / H },
      nightFloor: {
        asset:root+"04-entrance-night.webp",region:"entrance",
        // One continuous plate relights the garden, glass, threshold and floor.
        // Blend only the outer perimeter, never individual glass-pane edges.
        polygon:[[0,110],[550,110],[550,628],[0,628]],
        fade:[380/W,550/W],
        fadeY:[110/H,150/H,615/H,628/H],
      },
      layers: [["library-wall", background], ["library-furnishings", furniture]], props, activities,
      // Group the tall apparatus behind the patient's headboard, leaving the
      // whole doorway clear. Remove its original pixels from the shared plate.
      layerMasks: { "library-furnishings": 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2172 724"><path fill="white" fill-rule="evenodd" d="M0 0H2172V724H0Z M1971 212H2130V516H1971Z"/></svg>')+'")' },
      lightRig: {
        characterLighting:{interior:[1375,0,2151,548],feather:40},
        style: "infirmary", diffusion: 1.08, windows: [],
        lamps: [
          // Diffuser bounds and metal housing centers are measured separately:
          // the luminous face hangs below its housing in this perspective.
          { id: "infirmary-ceiling-left", x: 362.5, bulbY: 125, beamStartY: 125, aperture: [26.5, 6], targetY: 580, spread: 175, depth: 24, neck: 13, halo:{rim:[363,118,40,11]} },
          { id: "infirmary-ceiling-center", x: 772, bulbY: 68, beamStartY: 68, aperture: [50, 13], targetY: 592, spread: 240, depth: 30, neck: 17, halo:{rim:[772,56,77,20]} },
          { id: "infirmary-ceiling-rear", x: 1254, bulbY: 153, beamStartY: 153, aperture: [29, 7], targetY: 570, spread: 170, depth: 24, neck: 13, halo:{rim:[1253,147,45,12]} },
          { id: "infirmary-ceiling-ward", x: 1051, bulbY: 188, beamStartY: 188, aperture: [25, 5], targetY: 520, spread: 140, depth: 22, neck: 12, halo:{rim:[1051,182,40,11]} },
          { id: "infirmary-ceiling-right", x: 1941, bulbY: 66.5, beamStartY: 66.5, aperture: [46, 12.5], targetY: 583, spread: 220, depth: 28, neck: 17, halo:{rim:[1940,54,78,21]} },
          { id: "infirmary-treatment-ceiling", x: 1739.5, bulbY: 215.5, beamStartY: 215.5, aperture: [35.5, 5.5], targetY: 486, spread: 145, depth: 21, neck: 13, characterZone:"interior", halo:{rim:[1739,205,57,14]} },
          { id: "infirmary-exam-lamp", x: 1849, bulbY: 287, beamStartY: 287, aperture: [34, 3], targetY: 416, spread: 71, depth: 12, neck: 10, sourceStrength:.35, characterZone:"interior",characterStrength:.65 },
          { id: "infirmary-triage-lamp", x: 662, bulbY: 344, beamStartY: 344, aperture: [23, 2], targetY: 402, spread: 67, depth: 12, neck: 6, tone: "warm" },
          { id: "infirmary-entry-lantern", x: 34, bulbY: 264, beamStartY: 292, aperture: [7, 2], glowAperture: [8, 26], targetY: 502, spread: 66, depth: 14, neck: 6, tone: "warm", wallWash:[34,304,29,89] },
          { id: "infirmary-stretcher-lantern", x: 353, bulbY: 271, beamStartY: 298, aperture: [7, 2], glowAperture: [7, 25], targetY: 477, spread: 69, depth: 13, neck: 6, tone: "warm", wallWash:[353,311,32,89] },
          { id: "infirmary-reception-lantern", x: 629, bulbY: 268, beamStartY: 295, aperture: [7, 2], glowAperture: [7, 25], targetY: 395, spread: 56, depth: 11, neck: 6, tone: "warm", wallWash:[629,307,33,86] },
        ],
        emissions: [
          { id: "triage-screen", face:screenFaces.triage, fixture:counter.id },
          { id: "observation-screen", face:screenFaces.observation, fixture:monitor.id },
          { id: "arcane-screen", face:screenFaces.arcane, fixture:bed.id },
        ],
      },
    };
  }
  if (typeof module === "object" && module.exports) module.exports = { create };
  else window.RNCInfirmaryScene = { create };
})();
