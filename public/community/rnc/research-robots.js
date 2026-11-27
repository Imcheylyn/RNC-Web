(() => {
  "use strict";
  function createSimulation(scene,movement,random=Math.random,initialState=null) {
    let time=Number.isFinite(initialState?.time)?Math.max(0,initialState.time):0;
    const savedModels=new Map((initialState?.models||[]).map(model=>[model.id,model]));
    const models=(scene.robots||[]).map((config,index)=>{
      const saved=savedModels.get(config.id);
      return {...config,x:Number.isFinite(saved?.x)?saved.x:config.home.x,y:Number.isFinite(saved?.y)?saved.y:config.home.y,
        phase:saved?.phase||(config.kind==="cleaner"?"docked":"idle"),resumeAt:Number.isFinite(saved?.resumeAt)?saved.resumeAt:1.5+index,
        pauseUntil:Number.isFinite(saved?.pauseUntil)?saved.pauseUntil:0,
        path:Array.isArray(saved?.path)?saved.path.map(point=>({x:point.x,y:point.y})):[],speed:config.speed,
        targetX:Number.isFinite(saved?.targetX)?saved.targetX:config.home.x,targetY:Number.isFinite(saved?.targetY)?saved.targetY:config.home.y,
        visits:Number.isFinite(saved?.visits)?saved.visits:0,trips:Number.isFinite(saved?.trips)?saved.trips:0,
        travelled:Number.isFinite(saved?.travelled)?saved.travelled:0,waiting:false,blockedAt:saved?.blockedAt??null,
        replanAt:Number.isFinite(saved?.replanAt)?saved.replanAt:0,direction:saved?.direction===-1?-1:1,
        lastStop:Number.isInteger(saved?.lastStop)?saved.lastStop:-1,yielding:Boolean(saved?.yielding),
        motionSpeed:Number.isFinite(saved?.motionSpeed)?saved.motionSpeed:0,headAngle:saved?.headAngle??0};
    });
    function route(robot,to,width,height) {
      const path=movement.findPath(robot,to,width*2,height*2);
      if(!path.length)return false;
      robot.path=path;robot.targetX=to.x;robot.targetY=to.y;return true;
    }
    function nextRoute(robot,width,height) {
      if(robot.phase==="returning")return route(robot,robot.home,width,height);
      const start=Math.floor(random()*robot.stops.length);
      for(let offset=0;offset<robot.stops.length;offset++) {
        const index=(start+offset)%robot.stops.length;
        if(index===robot.lastStop&&robot.stops.length>1)continue;
        if(route(robot,robot.stops[index],width,height)){robot.lastStop=index;return true;}
      }
      return false;
    }
    function nearby(point,other,rx,ry,width,height) {
      return ((point.x-other.x)*width/rx)**2+((point.y-other.y)*height/ry)**2<1;
    }
    function step(dt,residents,width,height) {
      dt=Math.max(0,Math.min(.05,dt));time+=dt;
      if(!dt||!width||!height)return;
      for(const robot of models) {
        robot.waiting=false;
        if(time<robot.pauseUntil||time<robot.resumeAt){movement.stop(robot);continue;}
        if(["docked","charging","idle"].includes(robot.phase)) {
          robot.phase=robot.kind==="cleaner"?"cleaning":"inspecting";robot.visits=0;
        }
        if(!robot.path.length&&!nextRoute(robot,width,height)){robot.pauseUntil=time+2;movement.stop(robot);continue;}
        const next=movement.advance(robot,[],width*2,height*2,dt);
        const radius=(robot.crop[2]-robot.crop[0])*width/scene.canvas.width*.4;
        const robotInWay=models.find(other=>other!==robot&&nearby(next,other,
          radius+(other.crop[2]-other.crop[0])*width/scene.canvas.width*.4,
          29*height/scene.canvas.height,width,height));
        const blocked=residents.some(person=>!person.disabled&&nearby(next,person,
          radius+movement.spriteSize(width)*movement.scaleAt(person.y)*.43,
          17*height/scene.canvas.height+movement.spriteSize(width)*.08,width,height))
          ||Boolean(robotInWay);
        if(blocked) {
          robot.waiting=true;movement.stop(robot);
          if(robot.blockedAt===null)robot.blockedAt=time;
          // The service robot makes room for the cleaner instead of both waiting forever.
          if(robotInWay&&robot.kind==="service"&&time-robot.blockedAt>.8&&time>=robot.replanAt) {
            const choices=[robot.home,{x:robot.x,y:scene.floor.front-.025},{x:robot.x+.04,y:robot.y-.08},{x:robot.x-.04,y:robot.y+.08}];
            for(const target of choices) {
              const away=(target.x-robot.x)*(robot.x-robotInWay.x)*width*width+(target.y-robot.y)*(robot.y-robotInWay.y)*height*height;
              if(away>0&&route(robot,target,width,height)){robot.yielding=true;break;}
            }
            robot.replanAt=time+2;
          }
          if(time-robot.blockedAt>3&&time>=robot.replanAt) {
            const others=residents.filter(person=>!person.disabled);
            const path=movement.findPath(robot,{x:robot.targetX,y:robot.targetY},width*2,height*2,others);
            if(path.length)robot.path=path;
            if(time-robot.blockedAt>7&&robot.phase!=="returning")nextRoute(robot,width,height);
            robot.replanAt=time+3;
          }
          continue;
        }
        robot.blockedAt=null;
        const dx=(next.x-robot.x)*width,dy=(next.y-robot.y)*height;
        robot.travelled+=Math.hypot(dx,dy);if(Math.abs(dx)>.001)robot.direction=Math.sign(dx);
        robot.x=next.x;robot.y=next.y;
        if(next.blocked){robot.path=[];robot.pauseUntil=time+1;continue;}
        if(next.arrived) {
          robot.path=[];movement.stop(robot);
          if(robot.yielding){robot.yielding=false;robot.pauseUntil=time+1;continue;}
          if(robot.phase==="returning") {
            robot.trips++;robot.phase=robot.kind==="cleaner"?"charging":"idle";
            robot.resumeAt=time+8+random()*8;
          } else {
            robot.visits++;
            if(robot.visits>=(robot.kind==="cleaner"?3:2))robot.phase="returning";
            robot.pauseUntil=time+(robot.kind==="cleaner"?1.2:3)+random()*2;
          }
        }
      }
    }
    function snapshot(){return {time,models:models.map(robot=>({id:robot.id,x:robot.x,y:robot.y,phase:robot.phase,
      resumeAt:robot.resumeAt,pauseUntil:robot.pauseUntil,path:robot.path.map(point=>({x:point.x,y:point.y})),
      targetX:robot.targetX,targetY:robot.targetY,visits:robot.visits,trips:robot.trips,travelled:robot.travelled,
      blockedAt:robot.blockedAt,replanAt:robot.replanAt,direction:robot.direction,lastStop:robot.lastStop,
      yielding:robot.yielding,motionSpeed:robot.motionSpeed,headAngle:robot.headAngle}))};}
    return {models,step,snapshot,get time(){return time;}};
  }
  function mount(world,scene,movement,random=Math.random,initialState=null) {
    const simulation=createSimulation(scene,movement,random,initialState),doc=world.ownerDocument,images=[];
    const container=doc.createElement("div");container.className="research-robots";container.setAttribute("aria-hidden","true");
    const items=simulation.models.map(model=>{
      const element=doc.createElement("div");element.className="research-robot research-robot-"+model.kind;element.dataset.robot=model.id;
      const visual=doc.createElement("div");visual.className="research-robot-visual";
      function piece(className){const part=doc.createElement("span");part.className=className;
        const image=doc.createElement("img");image.src=typeof window==="object"&&window.RNCRoomSceneAssets?window.RNCRoomSceneAssets.assetUrl(scene.assetRoot+model.asset):scene.assetRoot+model.asset;image.alt="";image.draggable=false;image.dataset.sceneAsset="";
        part.append(image);visual.append(part);images.push(image);return {part,image};}
      const body=piece("research-robot-piece"),head=model.neck?piece("research-robot-head"):null;
      const led=doc.createElement("span");
      led.className="research-robot-led";
      (head?.part||visual).append(led);
      element.append(visual);container.append(element);
      return {model,element,body,head,led,transform:"",headTransform:"",depth:0};
    });
    world.append(container);
    let width=0,height=0;
    function resize(w,h){width=w;height=h;const sx=w/scene.canvas.width,sy=h/scene.canvas.height;
      for(const item of items){const m=item.model,[l,t,r,b]=m.crop;
        item.element.style.width=(r-l)*sx+"px";item.element.style.height=(b-t)*sy+"px";
        for(const {part,image}of [item.body,item.head].filter(Boolean)) {
          part.style.width=(r-l)*sx+"px";part.style.height=(b-t)*sy+"px";
          image.style.width=scene.canvas.width*sx+"px";image.style.height=scene.canvas.height*sy+"px";
          image.style.left=-l*sx+"px";image.style.top=-t*sy+"px";
        }
        if(item.head){
          const [neckX,neckY]=m.neck;
          const joint=(neckY-t)*sy;
          // The dark collar gives the two pieces enough overlap to swivel without a gap.
          item.head.part.style.height=joint+3*sy+"px";
          item.head.part.style.transformOrigin=(neckX-l)*sx+"px "+joint+"px";
          item.body.part.style.clipPath="inset("+(joint-3*sy)+"px 0 0 0)";
        }
        const [lampX,lampY,diameter]=m.lamp;
        item.led.style.left=(lampX-l)*sx+"px";
        item.led.style.top=(lampY-t)*sy+"px";
        item.led.style.width=diameter*sx+"px";
        item.led.style.height=diameter*sy+"px";
        item.element.style.setProperty("--robot-foot-x",(m.anchor[0]-l)*sx+"px");
        item.element.style.setProperty("--robot-foot-y",(m.anchor[1]-t)*sy+"px");
      }
      paint();
    }
    function paint(){const sx=width/scene.canvas.width,sy=height/scene.canvas.height;
      for(const item of items){const m=item.model,[l,t]=m.crop;
        const transform="translate3d("+(m.x*width+(l-m.anchor[0])*sx).toFixed(3)+"px,"+(m.y*height+(t-m.anchor[1])*sy).toFixed(3)+"px,0)";
        if(item.transform!==transform){item.element.style.transform=transform;item.transform=transform;}
        const depth=scene.depthAt(m.y,2);if(item.depth!==depth){item.element.style.zIndex=String(depth);item.depth=depth;}
        const phase=m.waiting?"waiting":m.phase;if(item.element.dataset.robotPhase!==phase)item.element.dataset.robotPhase=phase;
        item.element.classList.toggle("is-robot-moving",m.motionSpeed>0&&!m.waiting);
        if(item.head){
          const headTransform="rotate("+m.headAngle.toFixed(2)+"deg)";
          if(item.headTransform!==headTransform){
            item.head.part.style.transform=headTransform;
            item.headTransform=headTransform;
          }
        }
        const trips=String(m.trips);
        if(item.element.dataset.trips!==trips)item.element.dataset.trips=trips;
      }
    }
    function tick(dt,residents){
      simulation.step(dt,residents,width,height);
      for(const {model,head} of items){
        if(!head)continue;
        let distanceToTarget=200;
        let horizontalOffset=0;
        for(const person of residents){
          if(person.disabled)continue;
          const dx=(person.x-model.x)*width;
          const distance=Math.hypot(dx,(person.y-model.y)*height);
          if(distance>=distanceToTarget)continue;
          distanceToTarget=distance;
          horizontalOffset=dx;
        }
        const look=distanceToTarget<200
          ? Math.max(-4,Math.min(4,horizontalOffset/26))
          : Math.sin(simulation.time*.55)*2;
        model.headAngle+=(look-model.headAngle)*(1-Math.exp(-Math.min(dt,.05)/.22));
      }
      paint();
    }
    return {models:simulation.models,images,snapshot:simulation.snapshot,resize,tick,
      destroy(){container.remove();}};
  }
  if(typeof module==="object"&&module.exports)module.exports={createSimulation};
  else window.RNCResearchRobots={mount};
})();
