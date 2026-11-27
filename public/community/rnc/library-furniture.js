(() => {
  "use strict";
  // Furniture uses the same scene clock/lifecycle as the residents, with no polling.
  function decorateExtra(prop,image,element) {
    const layout=prop.interaction||{}, doc=element.ownerDocument;
    const parts=[];
    function part(className,rect,alwaysVisible=false) {
      const node=doc.createElement("span");node.className=className;node.setAttribute("aria-hidden","true");
      const activeOnly=Boolean(layout.activeOnly&&!alwaysVisible);
      if(activeOnly)node.style.display="none";
      element.append(node);parts.push({node,rect,activeOnly});return node;
    }
    let book,stamp,sphere,globeImage,record,indicator,recordScreen,folder;
    if(layout.book) {
      const [x,y]=layout.book,[bw,bh]=layout.bookSize||[46,12];
      book=part("library-table-book",[x-bw/2,y-bh*.5833,x+bw/2,y+bh*.4167]);
      for(const side of (layout.leafOnly?["leaf"]:["left","right","leaf"])) {
        const page=doc.createElement("span");page.className="library-book-"+side;book.append(page);
      }
      if(layout.type==="checkout") stamp=part("library-checkout-stamp",[x+14,y-28,x+30,y-6]);
    }
    if(layout.type==="globe") {
      sphere=part("library-globe-sphere",layout.sphere);
      globeImage=doc.createElement("img");globeImage.src=image.src;globeImage.alt="";globeImage.draggable=false;globeImage.dataset.sceneAsset="";
      sphere.append(globeImage);
    }
    if(layout.type==="record") {
      record=part("library-record-label",layout.label);
      const mark=doc.createElement("span");mark.className="library-record-mark";record.append(mark);
    }
    if(layout.indicator) {
      indicator=part("research-instrument-light research-instrument-"+layout.type,layout.indicator);
      if(layout.indicatorClip)indicator.style.clipPath=layout.indicatorClip;
    }
    if(layout.type==="medical-records") {
      // Both effects belong to this furniture node, so passing Chibis occlude
      // them exactly like the painted screen and files. No new clock or fetch.
      folder=part("infirmary-record-folder",layout.folder);
      for(const name of ["cover","paper"]) {
        const node=doc.createElement("span");node.className="infirmary-record-"+name;folder.append(node);
      }
      recordScreen=part("infirmary-record-screen",layout.screen.indicator);
      recordScreen.style.clipPath=layout.screen.indicatorClip;
      for(const name of ["rows","cursor","saved"]) {
        const node=doc.createElement("span");node.className="infirmary-record-"+name;recordScreen.append(node);
      }
    }
    if(prop.nightScreen) {
      const surface=part("library-screen-surface",prop.nightScreen.indicator,true);
      surface.style.clipPath=prop.nightScreen.indicatorClip;
      surface.dataset.screenLight=prop.nightScreen.id;
    }
    function place(sx,sy,left,top) {
      for(const {node,rect:[l,t,r,b]} of parts) {
        node.style.left=(l-left)*sx+"px";node.style.top=(t-top)*sy+"px";
        node.style.width=(r-l)*sx+"px";node.style.height=(b-t)*sy+"px";
      }
      if(globeImage) {
        const [l,t,r,b]=layout.sphere;
        globeImage.style.left=-l*sx+"px";globeImage.style.top=-t*sy+"px";
        globeImage.style.width=prop.sourceCanvas.width*sx+"px";globeImage.style.height=prop.sourceCanvas.height*sy+"px";
        globeImage.style.transformOrigin=(l+r)/2*sx+"px "+(t+b)/2*sy+"px";
      }
      if(stamp) stamp.style.setProperty("--stamp-press",7*sy+"px");
    }
    function sync(phase,activityId="") {
      if(element.dataset.usePhase===phase&&element.dataset.useActivity===activityId)return;
      element.dataset.usePhase=phase;element.dataset.useActivity=activityId;
      for(const {node,activeOnly} of parts)if(activeOnly)node.style.display=phase==="using"||phase==="seated"?"":"none";
      book?.classList.toggle("is-reading",phase==="seated"||phase==="using");
      for(const node of [stamp,sphere,record])node?.classList.toggle("is-active",phase==="using");
      indicator?.classList.toggle("is-active",phase==="using"||phase==="seated");
      folder?.classList.toggle("is-active",phase==="using");
      if(recordScreen) {
        const recording=phase==="using"&&activityId===layout.activity;
        recordScreen.style.display=recording?"":"none";
        recordScreen.classList.toggle("is-active",recording);
      }
    }
    return {place,sync};
  }
  function decorate(prop,image,element,scene) {
    if(prop.interaction||prop.nightScreen)return decorateExtra(prop,image,element);
    const layout=prop.readingFurniture;
    if(!layout)return null;
    const doc=element.ownerDocument, [cl,ct,cr,cb]=layout.chair;
    const chair=doc.createElement("span");chair.className="library-reading-chair";chair.setAttribute("aria-hidden","true");
    const chairImage=doc.createElement("img");chairImage.src=image.src;chairImage.alt="";chairImage.draggable=false;chairImage.dataset.sceneAsset="";
    chair.append(chairImage);element.prepend(chair);
    // Reuse the existing transparent furniture image; only the rear chair back moves.
    const w=scene.canvas.width,h=scene.canvas.height;
    const mask='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'"><path fill="white" fill-rule="evenodd" d="M0 0H'+w+'V'+h+'H0Z M'+cl+' '+ct+'H'+cr+'V'+cb+'H'+cl+'Z"/></svg>';
    image.style.maskImage='url("data:image/svg+xml,'+encodeURIComponent(mask)+'")';image.style.maskSize="100% 100%";
    const book=doc.createElement("span");book.className="library-table-book";book.setAttribute("aria-hidden","true");
    for(const side of ["left","right","leaf"]) {
      const page=doc.createElement("span");page.className="library-book-"+side;book.append(page);
    }
    element.append(book);
    function place(sx,sy,left,top) {
      chair.style.left=(cl-left)*sx+"px";chair.style.top=(ct-top)*sy+"px";
      chair.style.width=(cr-cl)*sx+"px";chair.style.height=(cb-ct)*sy+"px";
      chair.style.setProperty("--chair-pull",-5*sy+"px");
      chairImage.style.left=-cl*sx+"px";chairImage.style.top=-ct*sy+"px";
      chairImage.style.width=w*sx+"px";chairImage.style.height=h*sy+"px";
      book.style.left=(layout.book[0]-left-23)*sx+"px";book.style.top=(layout.book[1]-top-7)*sy+"px";
      book.style.width=46*sx+"px";book.style.height=12*sy+"px";
    }
    function sync(phase) {
      if(element.dataset.usePhase===phase)return;
      element.dataset.usePhase=phase;
      book.classList.toggle("is-reading",phase==="seated");
    }
    return {place,sync};
  }
  window.RNCRoomFurniture={decorate};
})();
