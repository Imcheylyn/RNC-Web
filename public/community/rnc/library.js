(() => {
  "use strict";
  const world = document.querySelector(".library-world");
  const viewport = document.querySelector(".library-viewport");
  let crowd = document.querySelector(".library-residents");
  let tooltips = document.querySelector(".library-tooltips");
  const status = document.getElementById("libraryStatus");
  const retry = document.querySelector(".library-retry");
  const scene = window.RNCLibraryScene;
  const movement = window.RNCLibraryMovement;
  let activities = window.RNCRoomActivities.createPlanner(scene,movement);
  const smallViewport = window.matchMedia("(max-width:700px)");
  function updateCameraHint() {
    document.getElementById("libraryCameraHint").textContent = smallViewport.matches ? "ปัดเพื่อแพนกล้อง · กดสามเหลี่ยมเพื่อเปลี่ยนห้อง" : "เลื่อนเมาส์เพื่อมองไปรอบห้อง · กดสามเหลี่ยมเพื่อเปลี่ยนห้อง";
  }
  smallViewport.addEventListener("change", updateCameraHint);
  updateCameraHint();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let residents = [];
  let roomCharacters = [];
  let width = world.clientWidth;
  let height = world.clientHeight;
  let animationFrame = 0;
  let previousTime = 0;
  // Local-only diagnostics: no telemetry or extra requests.
  const motionAudit=["localhost","127.0.0.1"].includes(location.hostname)?{started:0,frames:0,slow:0,samples:0,repeats:0}:null;
  let renderStartedAt = 0, firstMoveAt = 0;
  let refreshTimer = 0;
  let refreshAt = 0;
  let loading = false;
  let visible = true;
  let disposed = false;
  const stage = document.querySelector(".library-stage");
  let propsContainer = document.querySelector(".library-props");
  const previousButton = document.querySelector(".library-room-prev");
  const nextButton = document.querySelector(".library-room-next");
  let roomStorage = null;
  try { roomStorage = window.sessionStorage; } catch { /* Private browser modes may block storage. */ }
  // A local diagnostic counter makes duplicate roster requests visible in DevTools.
  // It stays in this document and sends no telemetry.
  world.dataset.rosterRequests = "0";
  const fetchRoster = (url, options) => {
    world.dataset.rosterRequests = String(Number(world.dataset.rosterRequests) + 1);
    return window.fetch(url, options);
  };
  const loader = window.RNCRoomLoader.createRoomLoader(fetchRoster, {
    userId: window.__RNC_BOOTSTRAP__?.currentUser?.id || "", storage: roomStorage,
    bootstrap: window.__RNC_BOOTSTRAP__?.roomSnapshot,
  });
  world.dataset.rosterSeedRooms = String(loader.seededRooms);
  const preview = window.RNCRoomPreview.createPreview({
    enabled: window.__RNC_BOOTSTRAP__?.localRoomPreview,
    hostname: location.hostname, search: location.search,
    snapshot: window.__RNC_BOOTSTRAP__?.roomSnapshot,
  });
  const previewExit = document.getElementById("libraryPreviewExit");
  if (preview.active) {
    const normalUrl = new URL(location.href);
    normalUrl.searchParams.delete("chibiPreview");
    normalUrl.searchParams.delete("previewSpot");
    normalUrl.searchParams.delete("previewCharacter");
    normalUrl.searchParams.delete("previewSolo");
    previewExit.href = normalUrl.pathname + normalUrl.search + normalUrl.hash;
    previewExit.hidden = false;
  }
  let paintRatio=window.devicePixelRatio||1;
  function updatePixelRatio() { paintRatio=window.devicePixelRatio||1; }
  const camera=window.RNCRoomCamera.createCamera(viewport,window,offset=>residents.filter(resident=>resident.hovered).forEach(resident=>place(resident,offset)));
  let loadVersion = 0, sceneVersion = 0, changeTimer = 0;
  let propElements = [], sceneImages = [];
  let nightShade = null, nightArtwork = null;
  const sceneAssets = window.RNCRoomSceneAssets;
  const sceneAssetUrl = file => sceneAssets.assetUrl(scene.assetRoot + file);
  let robotActors = null;
  const robotStates = new Map();
  // At most the three visited rooms. Keep original DOM/images and planner claims
  // in this document only; hidden rooms have no timers, fetches or animation loop.
  const roomStates = new Map();
  const initialId = location.pathname.split("/").filter(Boolean).pop();
  scene.selectRoom(Object.hasOwn(scene.rooms, initialId) ? initialId : "library");
  let robotSceneId = scene.id;
  let period = null;
  let failedImages = 0;
  let sceneReady = false;
  let characterLights = null;
  let sceneFailed = false;
  let rosterReady = false;
  let lightingStorage = null;
  try { lightingStorage = window.localStorage; } catch { /* Lighting works without persistent preferences. */ }
  const lighting = window.RNCLibraryLighting.createLighting(world, window, {
    controls: document.querySelector(".library-lighting-controls"), storage: lightingStorage, roomId: scene.id,
    prepare: ({ level, room }) => level > 0 && nightArtwork?.room === room ? nightArtwork.load() : null,
  });

  function random(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 0x1_0000_0000;
    };
  }
  function paintCharacterLight(resident,size,seated) {
    if(!characterLights)return;
    const time=performance.now();
    if(resident.lightSampler!==characterLights||time>=(resident.lightSampleAt||0)||resident.lightSeated!==seated) {
      resident.lightSample=characterLights(seated?{
        x:resident.activity.seatFloorX??resident.x,y:resident.activity.seatFloorY??resident.y,
      }:resident);
      resident.lightSampler=characterLights;resident.lightSeated=seated;
      resident.lightSampleAt=time+100;
    }
    const sample=resident.lightSample,paint=resident.lightPaint||(resident.lightPaint={});
    const px=value=>(Math.round(value*size*4)/4)+"px";
    for(const [key,value]of [
      ["--chibi-light",sample.light.toFixed(3)],["--chibi-warmth",sample.warmth.toFixed(3)],
      ["--chibi-shadow-x",px(sample.shadowX)],["--chibi-shadow-y",px(sample.shadowY)],
      ["--chibi-shadow-scale",sample.shadowScale.toFixed(2)],["--chibi-shadow-opacity",sample.shadowOpacity.toFixed(2)],
    ])if(paint[key]!==value){resident.element.style.setProperty(key,value);paint[key]=value;}
  }
  function place(resident,viewOffset=camera.getOffset()) {
    const snap=value=>Math.round(value*paintRatio)/paintRatio;
    // Paint at the actual display size, instead of scaling a cached bitmap layer.
    const size=snap(movement.spriteSize(width)*movement.scaleAt(resident.y));
    const bodyWidth=snap(size*1.1), halfWidth=snap(bodyWidth/2);
    if(resident.paintSize!==size||resident.paintWidth!==bodyWidth) {
      resident.link.style.width=bodyWidth+"px";resident.link.style.height=size+"px";
      resident.link.style.left=-halfWidth+"px";

      resident.paintSize=size;resident.paintWidth=bodyWidth;
    }
    const seatFloorX=resident.activity?.seatFloorX;
    const seatShift=snap(seatFloorX==null?0:(seatFloorX-resident.x)*width);
    if(seatShift!==resident.paintSeatShift){resident.element.style.setProperty("--seat-shift-x",seatShift+"px");resident.paintSeatShift=seatShift;}
    const seatFloorY=resident.activity?.seatFloorY;
    const seatDrop=snap(seatFloorY==null?size*(resident.activity?.seatOffset??.16):(seatFloorY-resident.y)*height);
    if(seatDrop!==resident.paintSeatDrop){resident.element.style.setProperty("--seat-drop",seatDrop+"px");resident.paintSeatDrop=seatDrop;}
    // Keep the established slide-and-small-bob motion continuous between pixels.
    // The image is still painted at its real size, without nested scaling/rotation.
    const x=resident.x*width, y=resident.y*height+(resident.gaitLift||0);
    const transform="translate3d("+x.toFixed(3)+"px,"+y.toFixed(3)+"px,0)";
    if(transform!==resident.paintTransform){resident.element.style.transform=transform;resident.paintTransform=transform;}
    const sittingLayer=resident.activity?.seatDepthY;
    const inSeat=sittingLayer!=null&&["sit-down","seated","stand-up"].includes(resident.activity.phase);
    paintCharacterLight(resident,size,inSeat);
    const depth=scene.depthAt(inSeat?sittingLayer:resident.y,1);
    if(depth!==resident.paintDepth){resident.element.style.zIndex=String(depth);resident.paintDepth=depth;}
    if(resident.captionVisible!==resident.hovered) {
      resident.caption.hidden=!resident.hovered;
      resident.caption.classList.toggle("is-visible",resident.hovered);
      resident.captionVisible=resident.hovered;
    }
    if(resident.hovered) {
      const seated=resident.activity&&["sit-down","seated"].includes(resident.activity.phase);
      const captionX=seated?(resident.activity.seatFloorX??resident.x):resident.x;
      const captionY=seated?(resident.activity.seatFloorY??resident.y):resident.y;
      resident.caption.style.left=Math.max(viewOffset+110,Math.min(viewOffset+viewport.clientWidth-110,captionX*width))+"px";
      resident.caption.style.top=captionY*height-size-10+"px";
    }
  }
  function target(resident,time=performance.now()) {
    const previewId=resident.previewActivityId;
    resident.previewActivityId=null;
    const next=(previewId&&activities.chooseAt(resident,previewId,residents,width,height))
      ||activities.choose(resident,residents,width,height,time)||movement.destination(resident,residents,width,height);
    resident.path=next.path;resident.targetX=next.x;resident.targetY=next.y;
  }
  function syncFurniture() {
    for(const item of propElements) {
      if(!item.furniture)continue;
      const activityProp=item.prop.activityProp||item.prop.id;
      const preferredActivity=item.prop.interaction?.activity;
      const user=(preferredActivity&&residents.find(resident=>resident.activity?.id===preferredActivity&&resident.activity.prop===activityProp))
        ||residents.find(resident=>resident.activity?.seated&&resident.activity.prop===activityProp)||residents.find(resident=>resident.activity?.prop===activityProp);
      item.furniture.sync(user?.activity.phase||"",user?.activity.id||"");
    }
  }
  function syncActivity(resident) {
    const action=resident.activity;
    resident.element.classList.toggle("is-using",Boolean(action));
    resident.element.classList.toggle("is-positioned-seat",Boolean(action&&(action.seatFloorX!=null||action.seatFloorY!=null)));
    resident.element.dataset.activity=action?.kind||"";
    resident.element.dataset.pose=action?.phase||"";
    resident.activityBadge.hidden=!action||resident.hovered;
    resident.activityBadge.textContent=action?.label||"";
    resident.link.setAttribute("aria-label",resident.baseLabel+(action?" · "+action.label:""));
    syncFurniture();
  }
  function face(resident,direction,time) {
    if(resident.turn&&resident.turn.direction!==direction)resident.turn=null;
    if(!resident.turn&&resident.direction===direction)return true;
    if(!resident.turn)resident.turn={direction,flipAt:time+90,until:time+210,applied:false};
    const turn=resident.turn;
    resident.element.classList.add("is-turning");
    if(time>=turn.flipAt&&!turn.applied) {
      resident.facing.style.transform="scaleX("+direction+")";
      resident.direction=direction;turn.applied=true;
    }
    if(time<turn.until)return false;
    resident.turn=null;resident.element.classList.remove("is-turning");return true;
  }
  function gait(resident,pixels,elapsed) {
    const intensity=elapsed?Math.min(1,pixels/(elapsed*resident.speed*width)):0;
    resident.gaitWeight+=(intensity-resident.gaitWeight)*(1-Math.exp(-elapsed/.14));
    resident.gaitPhase+=pixels/38*Math.PI*2;
    resident.gaitLift=-(Math.sin(resident.gaitPhase)**2)*resident.gaitWeight*1.25;
    const lift=resident.gaitLift.toFixed(3)+"px";
    if(lift!==resident.lastLift){resident.element.style.setProperty("--gait-lift",lift);resident.lastLift=lift;}
    const shadow=(Math.sin(resident.gaitPhase)*resident.gaitWeight*.8).toFixed(2)+"px";
    if(shadow!==resident.lastShadow){resident.element.style.setProperty("--gait-shadow",shadow);resident.lastShadow=shadow;}
  }
  function rest(resident,elapsed) {
    movement.stop(resident);gait(resident,0,elapsed);
    resident.element.classList.remove("is-walking");
  }
  function canMove() {
    return !disposed&&sceneReady&&stage.getAttribute("aria-busy")!=="true"&&visible&&!document.hidden&&!reducedMotion.matches&&(residents.length>0||Boolean(robotActors?.models.length));
  }
  function tickResident(resident,time,elapsed) {
    if(resident.disabled){rest(resident,elapsed);return;}
    if(resident.activity) {
      const phase=resident.activity.phase;
      if(activities.isUsing(resident,time)) {
        if(phase!==resident.activity.phase)syncActivity(resident);
        if(Number.isFinite(resident.activity.facing))face(resident,resident.activity.facing,time);
        rest(resident,elapsed);return;
      }
      syncActivity(resident);target(resident,time);
    }
    if(resident.hovered||time<resident.pauseUntil){rest(resident,elapsed);return;}
    const aim=resident.path?.find(point=>Math.hypot((point.x-resident.x)*width,(point.y-resident.y)*height)>.5)||{x:resident.targetX};
    const direction=Math.abs(aim.x-resident.x)>.0005?Math.sign(aim.x-resident.x):resident.direction;
    if(!face(resident,direction,time)){rest(resident,elapsed);return;}
    const next=movement.advance(resident,residents,width,height,elapsed);
    if(next.arrived||next.blocked) {
      rest(resident,elapsed);
      if(next.arrived){resident.x=next.x;resident.y=next.y;}
      if(next.arrived&&activities.arrive(resident,time)){syncActivity(resident);return;}
      if(next.blocked)activities.cancel(resident,time,true);
      resident.pauseUntil=time+(next.blocked?150+resident.random()*250:800+resident.random()*1700);
      target(resident,time);return;
    }
    const travelled=Math.hypot((next.x-resident.x)*width,(next.y-resident.y)*height);
    if(!firstMoveAt&&travelled>.00001) {
      firstMoveAt=time;world.dataset.firstMoveMs=String(Math.max(0,Math.round(time-renderStartedAt)));
    }
    resident.x=next.x;resident.y=next.y;
    resident.element.classList.toggle("is-walking",travelled>.00001);
    gait(resident,travelled,elapsed);
  }
  function tick(time) {
    animationFrame=0;if(!canMove())return;
    const gap=previousTime?time-previousTime:0;
    const elapsed=Math.min(.05,gap/1000);
    previousTime=time;updatePixelRatio();
    for(const resident of residents) {
      const before=resident.paintTransform;
      tickResident(resident,time,elapsed);place(resident);
      if(motionAudit&&resident.element.classList.contains("is-walking")&&resident.motionSpeed>resident.speed*.8) {
        motionAudit.samples++;if(before===resident.paintTransform)motionAudit.repeats++;
      }
    }
    robotActors?.tick(elapsed,residents);
    if(motionAudit&&gap>0) {
      if(!motionAudit.started)motionAudit.started=time-gap;
      motionAudit.frames++;if(gap>34)motionAudit.slow++;
      if(time-motionAudit.started>=2000) {
        world.dataset.motionFps=(motionAudit.frames*1000/(time-motionAudit.started)).toFixed(1);
        world.dataset.motionSlowFrames=String(motionAudit.slow);
        world.dataset.motionRepeatedFrames=motionAudit.repeats+"/"+motionAudit.samples;
        Object.assign(motionAudit,{started:time,frames:0,slow:0,samples:0,repeats:0});
      }
    }
    const usingCount=String(residents.filter(resident=>Boolean(resident.activity)).length);
    if(world.dataset.usingCount!==usingCount)world.dataset.usingCount=usingCount;
    animationFrame=requestAnimationFrame(tick);
  }
  function updateMotion() {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    previousTime = 0;
    if(motionAudit)Object.assign(motionAudit,{started:0,frames:0,slow:0,samples:0,repeats:0});
    const moving = canMove();
    world.classList.toggle("is-paused", !moving);
    if (moving) animationFrame = requestAnimationFrame(tick);
  }
  function reportImages() {
    if (sceneFailed) {
      status.textContent = "โหลดฉาก" + scene.name + "ไม่ครบ กรุณาลองอีกครั้ง";
      status.dataset.error = "true";
      retry.hidden = false;
      return;
    }
    if (!sceneReady) { status.textContent = "กำลังเตรียมฉาก" + scene.name + "…"; return; }
    if (!rosterReady) { status.textContent = "กำลังโหลดตัวละครใน" + scene.name + "…"; return; }
    const count = residents.length - failedImages;
    status.textContent = count > 0 ? "มี " + count + " ตัวละครอยู่ใน" + scene.name : "ยังไม่มีตัวละครที่มีจิบิใน" + scene.name + "รอบนี้";
    if (preview.isActive(scene.id)) status.textContent = "ทดสอบจิบิบน localhost · " + status.textContent;
    if (failedImages) {
      status.textContent += " · โหลดจิบิไม่ได้ " + failedImages + " ตัว";
      retry.hidden = false;
    }
  }
  function render(characters) {
    // A new assignment period need not recreate images for the same occupants.
    // Seeds only choose an initial route; existing walkers keep their current one.
    const fields = ["name", "position", "image", "isVisitor"];
    const previous = new Map(roomCharacters.map(character => [character.id, character]));
    if (rosterReady && !failedImages && characters.length === roomCharacters.length
      && characters.every(character => {
        const old = previous.get(character.id);
        return old && fields.every(field => old[field] === character[field]);
      })) {
      roomCharacters = characters;
      reportImages();
      return;
    }
    renderStartedAt = performance.now(); firstMoveAt = 0;
    world.dataset.firstMoveMs = "pending";
    roomCharacters = characters;
    rosterReady = true;updatePixelRatio();
    activities.reset();
    for(const item of propElements)item.furniture?.sync("");
    const positions = preview.positionsFor(scene.id,scene.activities,movement.layout(characters.length,width,height),
      (point,others)=>movement.isFree(point,others,width,height));
    const residentPlanner = activities;
    cancelAnimationFrame(animationFrame);
    crowd.replaceChildren();
    tooltips.replaceChildren();
    failedImages = 0;
    residents = characters.slice(0, positions.length).map((character, index) => {
      const element = document.createElement("div");
      element.className = "library-resident";
      const link = document.createElement("a");
      link.className = "library-resident-link";
      link.href = "/community/rnc/character?id=" + encodeURIComponent(character.id) + "&from=" + encodeURIComponent(scene.id);
      link.setAttribute("aria-label", character.name + " · " + character.position + " · เปิดโปรไฟล์");
      const shadow = document.createElement("span");
      shadow.className = "library-chibi-shadow";
      shadow.setAttribute("aria-hidden", "true");
      const facing = document.createElement("span");
      facing.className = "library-chibi-facing";
      const step = document.createElement("span");
      step.className = "library-chibi-step";
      const image = document.createElement("img");
      image.className = "library-chibi";
      image.alt = "";
      image.decoding = "async";
      image.draggable = false;
      image.addEventListener("error", () => {
        if (resident.disabled) return;
        resident.disabled = true;
        residentPlanner.cancel(resident);
        element.hidden = true;
        if (residents.includes(resident)) {
          syncActivity(resident);
          failedImages = residents.filter(person => person.disabled).length;
          reportImages();
        }
      }, { once: true });
      image.src = character.image;
      step.append(image);
      const pose=document.createElement("span");
      pose.className="library-chibi-pose";
      pose.append(step);facing.append(pose);
      const caption = document.createElement("span");
      caption.className = "library-resident-caption";
      const name = document.createElement("strong");
      name.textContent = character.name;
      const department = document.createElement("small");
      department.textContent = character.position + (character.isVisitor ? " · ผู้มาเยือน" : "");
      caption.append(name, department);
      const activityBadge=document.createElement("span");
      activityBadge.className="library-activity-badge";activityBadge.hidden=true;activityBadge.setAttribute("aria-hidden","true");
      link.append(shadow, facing,activityBadge);
      tooltips.append(caption);
      element.append(link);
      crowd.append(element);
      const generator = random(character.seed);
      const resident = {
        element, facing, caption, link, activityBadge, baseLabel:link.getAttribute("aria-label"), random: generator, hovered: false,
        previewActivityId:preview.firstActivityFor(scene.id,index),
        x: positions[index].x, y: positions[index].y,
        targetX: positions[index].x, targetY: positions[index].y, speed: 0.011 + generator() * 0.008,
        pauseUntil:0,direction:1,turn:null,gaitPhase:generator()*Math.PI*2,gaitWeight:0,gaitLift:0,
      };
      function hover(value) {
        resident.hovered = value;
        syncActivity(resident);place(resident);
      }
      link.addEventListener("pointerenter", () => hover(true));
      link.addEventListener("pointerleave", () => hover(link === document.activeElement));
      link.addEventListener("focus", () => hover(true));
      link.addEventListener("blur", () => hover(false));
      return resident;
    });
    for (const resident of residents) {
      target(resident);
      place(resident);
    }
    reportImages();
    updateMotion();
  }
  async function load({ fresh = false } = {}) {
    if (loading || disposed || document.hidden || !visible) return;
    const version = ++loadVersion, room = scene.id;
    loading = true;
    retry.hidden = true;
    status.removeAttribute("data-error");
    try {
      const data = await loader.load(room, { fresh });
      if (!data || disposed || room !== scene.id || version !== loadVersion) return;
      world.dataset.chibiPreview = String(preview.isActive(room));
      if (fresh || !rosterReady || data.period !== period) render(preview.charactersFor(room, data.characters));
      period = data.period;
      const delay = Number.isFinite(data.refreshAfterMs) ? Math.max(1000, data.refreshAfterMs) : 60_000;
      refreshAt = Date.now() + delay;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => load(), delay + 200);
      reportImages();
    } catch (error) {
      if (disposed || room !== scene.id || version !== loadVersion) return;
      status.textContent = error instanceof Error ? error.message : "เปิดห้องไม่สำเร็จ";
      status.dataset.error = "true";
      retry.hidden = false;
    } finally {
      if (version === loadVersion) loading = false;
    }
  }
  function placeProps() {
    for (const { prop, element, image, shadow, furniture } of propElements) {
      const [left, top, right, bottom] = prop.crop;
      const [anchorX, anchorY] = prop.anchor;
      const sx = (scene.fit === "panorama" ? width / scene.canvas.width : height / scene.canvas.height) * prop.scale;
      const sy = height * prop.scale / scene.canvas.height;
      element.style.left = prop.x * width + (left - anchorX) * sx + "px";
      element.style.top = prop.y * height + (top - anchorY) * sy + "px";
      element.style.width = (right - left) * sx + "px";
      element.style.height = (bottom - top) * sy + "px";
      element.style.zIndex = String(prop.foreground ? 100001 : scene.depthAt(prop.y,prop.depthTie||0));
      image.style.left = -left * sx + "px";
      image.style.top = -top * sy + "px";
      image.style.width = (prop.sourceCanvas?.width||scene.canvas.width)*sx+"px";
      image.style.height = (prop.sourceCanvas?.height||scene.canvas.height)*sy+"px";
      furniture?.place(sx,sy,left,top);
      const footprint = scene.footprint(prop, width, height);
      shadow.style.left = prop.x * width + "px";
      shadow.style.top = prop.y * height + "px";
      shadow.style.width = (footprint.right - footprint.left) * width * 0.85 + "px";
      shadow.style.height = Math.max(4, height * 0.012) + "px";
      shadow.style.zIndex = String(scene.depthAt(prop.y) - 1);
      if (prop.groundShadow) {
        const [shadowLeft, shadowTop, shadowRight, shadowBottom] = prop.groundShadow.bounds;
        shadow.style.left = prop.x * width + (shadowLeft - anchorX) * sx + "px";
        shadow.style.top = prop.y * height + (shadowTop - anchorY) * sy + "px";
        shadow.style.width = (shadowRight - shadowLeft) * sx + "px";
        shadow.style.height = (shadowBottom - shadowTop) * sy + "px";
        const contacts = prop.groundShadow.contacts.map(([x, y, radiusX, radiusY]) =>
          "radial-gradient(ellipse " + radiusX * sx + "px " + radiusY * sy +
          "px at " + (x - shadowLeft) * sx + "px " + (y - shadowTop) * sy +
          "px, #18201dc4 0%, #18201d75 30%, transparent 100%)"
        );
        if(prop.groundShadow.ambient!==false)contacts.push("radial-gradient(ellipse 48% 48% at 50% 44%, #1b211f55 0%, #1b211f30 55%, transparent 100%)");
        shadow.style.background = contacts.join(",");
      }
    }
    robotActors?.resize(width,height);
    if (nightShade) window.RNCLibraryLightMap.render(nightShade, scene, width, height);
  }
  function updateHeading() {
    lighting.setRoom(scene.id);
    document.querySelector(".library-heading h1").textContent = scene.title;
    document.querySelector(".library-eyebrow").textContent = scene.eyebrow;
    document.getElementById("libraryRoomName").textContent = scene.name;
    document.getElementById("libraryRoomNumber").textContent = String(Object.keys(scene.rooms).indexOf(scene.id) + 1).padStart(2, "0") + " / 03";
    document.querySelector(".library-scene-note").hidden = !scene.temporary;
    viewport.setAttribute("aria-label", scene.name);
    crowd.setAttribute("aria-label", "ตัวละครใน" + scene.name);
    document.title = scene.title + " | Reverse : Noir Chronicle";
    for (const [button, direction] of [[previousButton, -1], [nextButton, 1]]) {
      const destination = scene.rooms[scene.adjacent(scene.id, direction)];
      button.setAttribute("aria-label", "เปลี่ยนไป" + destination.name);
      button.title = destination.name;
      button.querySelector(".library-nav-name").textContent = destination.name;
    }
  }
  function unlock() {
    stage.classList.remove("is-changing");
    stage.setAttribute("aria-busy", "false");
    previousButton.disabled = nextButton.disabled = false;
    updateMotion();
  }
  function configureRoom() {
    world.dataset.room = scene.id;
    characterLights=window.RNCRoomCharacterLight?.createSampler(scene)||null;
    const space = viewport.querySelector(".library-camera-space");
    space.dataset.room = scene.id;
    space.dataset.fit = scene.fit;
    space.style.setProperty("--room-aspect", String(scene.canvas.width / scene.canvas.height));
    width = world.clientWidth; height = world.clientHeight;updatePixelRatio();
    world.style.setProperty("--library-sprite-size", movement.spriteSize(width) + "px");
    updateHeading();
  }
  function saveRoom() {
    if (!sceneReady) return;
    for (const resident of residents) {
      resident.hovered = false;
      syncActivity(resident);place(resident);
    }
    roomStates.set(scene.id, {
      nodes: [...world.childNodes], crowd, tooltips, propsContainer,
      residents, roomCharacters, activities, period, rosterReady, refreshAt,
      propElements, sceneImages, nightShade, nightArtwork, robotActors,
      width, height, renderStartedAt, firstMoveAt, pausedAt: performance.now(),
    });
  }
  function restoreRoom() {
    const saved = roomStates.get(scene.id);
    if (!saved) return false;
    ++sceneVersion;
    ({ crowd, tooltips, propsContainer, residents, roomCharacters, activities,
      period, rosterReady, refreshAt, propElements, sceneImages, nightShade, nightArtwork,
      robotActors, renderStartedAt, firstMoveAt } = saved);
    robotSceneId = scene.id;
    const pause = Math.max(0, performance.now() - saved.pausedAt);
    for (const resident of residents) {
      for (const key of ["pauseUntil", "nextActivityAt", "failedActivityUntil"]) {
        if (resident[key] > 0) resident[key] += pause;
      }
      for (const clock of [resident.activity, resident.turn].filter(Boolean)) {
        for (const key of ["sitAt", "readAt", "standAt", "until", "flipAt"]) {
          if (Number.isFinite(clock[key])) clock[key] += pause;
        }
      }
    }
    configureRoom();
    world.replaceChildren(...saved.nodes);
    failedImages = residents.filter(resident => resident.disabled).length;
    sceneReady = true; sceneFailed = false;
    world.classList.remove("is-scene-loading");
    world.dataset.firstMoveMs = firstMoveAt ? String(Math.max(0, Math.round(firstMoveAt-renderStartedAt))) : "pending";
    placeProps();
    if (width !== saved.width || height !== saved.height) reflowResidents();
    residents.forEach(resident => { syncActivity(resident);place(resident); });
    reportImages();unlock();
    return true;
  }
  function reflowResidents() {
    if (width <= 0 || height <= 0) return;
    const positions = movement.layout(residents.length, width, height);
    for (const [index, resident] of residents.entries()) {
      if (resident.disabled) continue;
      if (!movement.isFree(resident, residents, width, height, resident)) {
        activities.cancel(resident);
        if (positions[index]) Object.assign(resident, positions[index]);
        syncActivity(resident);
      }
      if (resident.activity) continue;
      const goal = resident.activityGoal || { x:resident.targetX, y:resident.targetY };
      const path = movement.findPath(resident, goal, width, height, residents, resident);
      if (path.length) resident.path = path;
      else { activities.cancel(resident);target(resident); }
    }
  }
  function mountScene() {
    const version = ++sceneVersion;
    if(robotActors){robotStates.set(robotSceneId,robotActors.snapshot());robotActors.destroy();robotActors=null;}
    robotSceneId=scene.id;
    sceneReady = false; sceneFailed = false;
    nightArtwork = null;
    configureRoom();
    world.classList.add("is-scene-loading");
    // Fit every source layer to the room's height. Repeat architecture across the
    // wider world instead of enlarging the whole canvas and cropping its ceiling.
    const extraSceneImages = [];
    const planes = scene.layers.map(([className, file]) => {
      const plane = document.createElement("div");
      let backgroundTint = null;
      let backgroundFloor = null;
      plane.className = "library-scene-layer " + className;
      if(scene.layerMasks[className]){plane.style.maskImage=scene.layerMasks[className];plane.style.maskSize="100% 100%";}
      plane.style.backgroundImage = 'url("' + sceneAssetUrl(file) + '")';
      if (scene.fit === "panorama") { plane.style.backgroundSize = "100% 100%"; plane.style.backgroundRepeat = "no-repeat"; }
      if (className === "library-wall") {
        plane.setAttribute("role", "img");
        plane.setAttribute("aria-label", scene.name);
        if(scene.nightFloor) {
          const floor=document.createElement("div"),patch=scene.nightFloor;
          floor.className="library-night-floor"+(patch.region==="entrance"?" library-night-entrance":"");
          floor.setAttribute("aria-hidden","true");
          nightArtwork = sceneAssets.createNightArtwork(floor, sceneAssetUrl(patch.asset), () => document.createElement("img"));
          nightArtwork.room = scene.id;
          floor.style.clipPath="polygon("+patch.polygon.map(([x,y])=>x/scene.canvas.width*100+"% "+y/scene.canvas.height*100+"%").join(",")+")";
          floor.style.maskImage="linear-gradient(90deg,#000 "+patch.fade[0]*100+"%,transparent "+patch.fade[1]*100+"%)";
          if(patch.fadeY) {
            const [start,full,end,bottom]=patch.fadeY.map(value=>value*100+"%");
            floor.style.maskImage+=",linear-gradient(180deg,transparent "+start+",#000 "+full+",#000 "+end+",transparent "+bottom+")";
            floor.style.maskComposite="intersect";
          }
          // Daytime does not request the 1.32 MB night plate. At night it joins
          // scene readiness; later toggles prepare it before changing the light.
          if (lighting.getLevel() > 0) {
            nightArtwork.load().catch(() => {});
            extraSceneImages.push(nightArtwork.image);
          }
          backgroundFloor=floor;
        }
        if(scene.lightRig?.windowsLayer === "background") {
          const tint=document.createElementNS("http://www.w3.org/2000/svg","svg");
          tint.classList.add("library-window-tint");
          tint.setAttribute("aria-hidden","true");
          tint.setAttribute("preserveAspectRatio","none");
          window.RNCLibraryLightMap.renderWindows(tint,scene);
          backgroundTint = tint;
        }
      } else plane.setAttribute("aria-hidden", "true");
      // Keep the existing load/error readiness check for the painted resource.
      const image = document.createElement("img");
      image.hidden = true; image.alt = ""; image.dataset.sceneAsset = "";
      image.src = sceneAssetUrl(file);
      plane.append(image);
      if(backgroundFloor)plane.append(backgroundFloor);
      if(backgroundTint)plane.append(backgroundTint);
      return plane;
    });
    propsContainer.replaceChildren();
    propElements = scene.props.map(prop => {
      const element = document.createElement("div");
      element.className = "library-prop";
      element.dataset.prop = prop.id;
      if (prop.clip) element.style.clipPath = prop.clip;
      const image = document.createElement("img");
      image.src = sceneAssetUrl(prop.asset);
      if (prop.cutoutAsset) sceneAssets.maskBackground(image, sceneAssetUrl(prop.cutoutAsset));
      image.alt = ""; image.draggable = false; image.dataset.sceneAsset = "";
      element.append(image);
      if (prop.material === "glass") {
        element.classList.add("library-glass-pane");
        image.style.visibility = "hidden";
      }
      const furniture=window.RNCRoomFurniture.decorate(prop,image,element,scene);
      const shadow = document.createElement("span");
      shadow.className = "library-prop-shadow";
      shadow.classList.toggle("is-grounded", Boolean(prop.groundShadow));
      shadow.dataset.prop = prop.id;
      shadow.setAttribute("aria-hidden", "true");
      shadow.hidden = prop.shadow === false;
      propsContainer.append(shadow, element);
      return { prop, element, image, shadow, furniture };
    });
    nightShade = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    nightShade.classList.add("library-night-shade");
    nightShade.setAttribute("aria-hidden", "true");
    nightShade.setAttribute("preserveAspectRatio", "none");
    const foreground = scene.foreground.map(points => {
      const layer = document.createElement("div");
      layer.className = "library-scene-layer library-front-edge";
      layer.setAttribute("aria-hidden", "true");
      layer.style.backgroundImage = 'url("' + sceneAssetUrl(scene.layers[0][1]) + '")';
      layer.style.backgroundSize = "100% 100%";
      layer.style.backgroundRepeat = "no-repeat";
      layer.style.clipPath = "polygon(" + points.map(([x,y]) => (x / scene.canvas.width * 100) + "% " + (y / scene.canvas.height * 100) + "%").join(",") + ")";
      return layer;
    });
    if (scene.platform) {
      const platform = document.createElement("div");
      platform.className = "library-scene-layer library-front-edge";
      platform.setAttribute("aria-hidden", "true");
      platform.style.inset = "auto 0 0";
      platform.style.height = ((1 - scene.platform.targetTop) * 100) + "%";
      platform.style.backgroundImage = 'url("' + sceneAssetUrl(scene.layers[0][1]) + '")';
      platform.style.backgroundSize = "100% " + (100 / (1 - scene.platform.sourceTop)) + "%";
      platform.style.backgroundPosition = "center bottom";
      platform.style.backgroundRepeat = "no-repeat";
      foreground.push(platform);
    }
    world.replaceChildren(...planes, propsContainer, crowd, ...foreground, nightShade, tooltips);
    if(scene.robots.length)robotActors=window.RNCResearchRobots.mount(world,scene,movement,Math.random,robotStates.get(scene.id));
    placeProps();
    sceneImages = [...planes.map(plane => plane.firstElementChild), ...extraSceneImages, ...propElements.map(item => item.image),...(robotActors?.images||[])];
    function check() {
      if (disposed || version !== sceneVersion || sceneFailed || !sceneImages.every(image => image.complete && image.naturalWidth > 0)) return;
      sceneReady = true;
      world.classList.remove("is-scene-loading");
      unlock();
      if (!status.dataset.error) reportImages();
    }
    function fail() {
      if (disposed || version !== sceneVersion) return;
      sceneFailed = true; sceneReady = false;
      unlock(); reportImages();
    }
    for (const image of sceneImages) {
      image.addEventListener("load", check, { once: true });
      image.addEventListener("error", fail, { once: true });
      if (image.complete && !image.naturalWidth) fail();
    }
    check();
  }
  function switchRoom(direction) {
    if (disposed || stage.getAttribute("aria-busy") === "true") return;
    const id = scene.adjacent(scene.id, direction);
    camera.stop(); loader.cancel(); ++loadVersion;
    loading = false;
    clearTimeout(refreshTimer);
    stage.setAttribute("aria-busy", "true");
    stage.classList.add("is-changing");
    previousButton.disabled = nextButton.disabled = true;
    updateMotion();
    saveRoom();
    changeTimer = setTimeout(() => {
      if (disposed) return;
      world.dataset.usingCount="0";
      scene.selectRoom(id);
      status.removeAttribute("data-error"); retry.hidden = true;
      status.textContent = "กำลังเปิด" + scene.name + "…";
      camera.center();
      if (!restoreRoom()) {
        activities = window.RNCRoomActivities.createPlanner(scene,movement);
        residents = []; roomCharacters = []; rosterReady = false; period = null; failedImages = 0;
        refreshAt = 0; robotActors = null;
        crowd = document.createElement("div");crowd.className = "library-residents";
        tooltips = document.createElement("div");tooltips.className = "library-tooltips";
        propsContainer = document.createElement("div");propsContainer.className = "library-props";
        mountScene();
      }
      load();
    }, reducedMotion.matches ? 0 : 200);
  }
  previousButton.addEventListener("click", () => switchRoom(-1));
  nextButton.addEventListener("click", () => switchRoom(1));
  retry.addEventListener("click", () => { if (sceneFailed) mountScene(); load({ fresh: true }); });
  reducedMotion.addEventListener("change", updateMotion);
  document.addEventListener("visibilitychange", () => {
    updateMotion();
    clearTimeout(refreshTimer);
    if (!document.hidden) {
      if (Date.now() >= refreshAt || !rosterReady) load();
      else refreshTimer = setTimeout(() => load(), Math.max(1000, refreshAt - Date.now()));
    }
  });
  viewport.addEventListener("scroll", () => residents.filter(resident => resident.hovered).forEach(resident=>place(resident)), { passive: true });
  const resize = new ResizeObserver(() => {
    const resized = width !== world.clientWidth || height !== world.clientHeight;
    width = world.clientWidth; height = world.clientHeight;updatePixelRatio();
    world.style.setProperty("--library-sprite-size", movement.spriteSize(width) + "px");
    placeProps();
    if (resized) reflowResidents();
    residents.forEach(resident=>place(resident));
  });
  resize.observe(world);
  const intersection = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting; updateMotion();
    clearTimeout(refreshTimer);
    if (visible) {
      if (!rosterReady || Date.now() >= refreshAt) load();
      else refreshTimer = setTimeout(() => load(), Math.max(1000, refreshAt - Date.now()));
    }
  });
  intersection.observe(viewport);
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    disposed = false;
    resize.observe(world); intersection.observe(viewport);
    // BFCache already holds the scene, images and walking paths. Resume those
    // instead of rebuilding them and making another roster request on every back.
    if (!sceneReady && !sceneFailed) mountScene();
    if (stage.getAttribute("aria-busy") === "true") unlock();
    residents.forEach(resident => { resident.pauseUntil = 0; resident.hovered = false; syncActivity(resident);place(resident); });
    updateMotion();
    clearTimeout(refreshTimer);
    if (!rosterReady || Date.now() >= refreshAt) load();
    else refreshTimer = setTimeout(() => load(), Math.max(1000, refreshAt - Date.now()));
  });
  window.addEventListener("pagehide", () => {
    disposed = true;
    loader.cancel(); ++loadVersion; loading = false;
    clearTimeout(changeTimer); clearTimeout(refreshTimer);
    cancelAnimationFrame(animationFrame);
    resize.disconnect(); intersection.disconnect();
  });
  mountScene(); load();
})();
