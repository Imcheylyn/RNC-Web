(() => {
  "use strict";
  function createPlanner(scene,movement) {
    const claims=new Map();
    function release(actor) {
      for(const [id,owner] of claims) if(owner===actor) claims.delete(id);
      actor.activityGoal=null;actor.activity=null;
    }
    function cancel(actor,time=0,blocked=false) {
      if(blocked&&actor.activityGoal){actor.failedActivity=actor.activityGoal.id;actor.failedActivityUntil=time+5000;}
      release(actor);
    }
    function claim(actor,spot,others,width,height) {
      if(!spot||claims.has(spot.id)||!movement.isFree(spot,others,width,height,actor))return null;
      const path=movement.findPath(actor,spot,width,height,others,actor);
      if(!path.length)return null;
      claims.set(spot.id,actor);actor.activityGoal=spot;
      return {x:spot.x,y:spot.y,path};
    }
    // Used by the local review link. It retains all normal collision checks
    // and reservations, and cannot steal an occupied chair.
    function chooseAt(actor,id,others,width,height) {
      release(actor);
      return claim(actor,(scene.activities||[]).find(spot=>spot.id===id),others,width,height);
    }
    function choose(actor,others,width,height,time) {
      release(actor);
      if(time<(actor.nextActivityAt||0)) return null;
      if(actor.activityVisits&&actor.random()>.6) return null;
      const available=(scene.activities||[]).filter(spot=>!claims.has(spot.id)&&!(spot.id===actor.failedActivity&&time<actor.failedActivityUntil));
      const ranked=available.map(spot=>({spot,cost:Math.hypot((spot.x-actor.x)*width,(spot.y-actor.y)*height)+actor.random()*80+(spot.id===actor.lastActivity?180:0)-(spot.seated?100:0)})).sort((a,b)=>a.cost-b.cost);
      for(const {spot} of ranked) {
        const goal=claim(actor,spot,others,width,height);
        if(goal)return goal;
      }
      return null;
    }
    function arrive(actor,time) {
      const spot=actor.activityGoal;
      if(!spot||claims.get(spot.id)!==actor) return false;
      actor.activityGoal=null;
      if(spot.seated) {
        const sitAt=time+450, readAt=sitAt+850, standAt=readAt+12000+actor.random()*8000;
        actor.activity={...spot,phase:"settle",sitAt,readAt,standAt,until:standAt+850};
      } else {
        const [minimum,maximum]=spot.duration||[4500,8500];
        actor.activity={...spot,phase:"using",until:time+minimum+actor.random()*(maximum-minimum)};
      }
      actor.activityVisits=(actor.activityVisits||0)+1;
      actor.lastActivity=spot.id;
      return true;
    }
    function isUsing(actor,time) {
      if(!actor.activity)return false;
      const action=actor.activity;
      if(action.seated) {
        if(action.phase==="depart") {
          if(time<action.until)return true;
        } else {
          if(time<action.sitAt){action.phase="settle";return true;}
          if(time<action.readAt){action.phase="sit-down";return true;}
          if(time<action.standAt){action.phase="seated";return true;}
          // A resumed tab still shows a complete stand and a short pause before walking.
          if(action.phase!=="stand-up"){action.phase="stand-up";action.until=time+850;return true;}
          if(time<action.until)return true;
          action.phase="depart";action.until=time+350;return true;
        }
      } else if(time<action.until)return true;
      release(actor);actor.nextActivityAt=time+7000+actor.random()*8000;
      return false;
    }
    function reset(){for(const actor of new Set(claims.values()))release(actor);}
    return {choose,chooseAt,arrive,isUsing,cancel,reset};
  }
  if(typeof module==="object"&&module.exports)module.exports={createPlanner};
  else window.RNCRoomActivities={createPlanner};
})();
