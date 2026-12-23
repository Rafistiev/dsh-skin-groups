import { Temper, hitZone } from "./motion.js";
import { createRenderer, prepareHead, portraitHeight, shoulderCrop } from "./render.js";

// A completed pointer gesture yields one event, independent of pointermove rate.
// Directions are screen-relative (the model's right cheek is on our left).
export function touchAction(d,now) {
  if (!d || d.cancelled) return;
  const tap=d.path<10;
  if (d.zone==="hair") {
    if (tap) return now-d.start>=680?"hold":"head";
    return d.rub?"rub":d.stroke?"stroke":"brush";
  }
  if (d.zone==="L" || d.zone==="R") return d.zone==="R"?"cheekLeft":"cheekRight";
  if (d.zone==="fin" || d.zone==="tuft") {
    if (tap) return d.zone;
    const dx=d.lastX-d.x;
    return d.zone+(Math.abs(dx)<10?"Pull":dx<0?"Left":"Right");
  }
}

// Use the same contain box as the PNG even when max-width limits its height.
const cut = 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1724" height="3105"><path fill="white" d="M0 758H1724V3105H0Z"/></svg>')+'") center bottom / contain no-repeat';

export async function mount(controller, life, signal, fail) {
  const {image, pair, idle, gaze}=life, base=pair.portraitBase;
  if (signal.aborted) return;
  const opening=controller.entrance && window.__dshsgEntrance;
  let pointer=gaze && opening?.pointer;
  // Retain only the latest screen position while textures and the stage load.
  const remember=e=>{ if(e.isPrimary) pointer={clientX:e.clientX,clientY:e.clientY}; };
  const leave=e=>{ if(e.isPrimary && !e.relatedTarget) pointer=null; };
  if(gaze) {
    window.addEventListener("pointermove",remember,{signal,passive:true});
    window.addEventListener("pointerout",leave,{signal,passive:true});
  }
  const {canvas,compiled,pending,dispose}=opening?.takeHead?.() || prepareHead();
  signal.addEventListener("abort",dispose,{once:true});
  const [{head,error},crop]=await Promise.all([pending,opening ? shoulderCrop(base,signal) : null]);
  if(signal.aborted || error) {
    crop?.close();
    if (!signal.aborted) throw error;
    return;
  }
  const anchor=document.createElement("div");
  anchor.className="dshsg-eye-anchor dshsg-xi";
  controller.layoutImage(anchor,base.portraitLayout);
  canvas.setAttribute("aria-hidden","true");
  canvas.style.cssText="position:absolute;left:0;width:100%;height:auto;aspect-ratio:1724/"+portraitHeight+";bottom:0;transform:translateY(-"+(3205-portraitHeight)*100/portraitHeight+"%)";
  anchor.append(canvas);
  pair.append(anchor);
  const tail=controller.tail;
  // The displacement filter extends past x=1724. Cut only the body layer.
  const body=tail?.anchor.querySelector('clipPath[id$="body-clip"] path');
  const outline=body?.getAttribute("d");
  const scale=()=> {
    const width=Math.max(anchor.getBoundingClientRect().width,stage?.color.getBoundingClientRect().width||0);
    const w=Math.min(1724,Math.max(512,Math.ceil(width*devicePixelRatio*.66)*2));
    if (canvas.width!==w) { canvas.width=w; canvas.height=Math.round(w*portraitHeight/1724); }
  };
  let raf=0, timer, ownsFin=false, press, lastDraw=0, actingUntil=0;
  let stage=controller.entrance?.color ? controller.entrance : null;
  const events={capture:true,passive:true,signal};
  // Resizing a canvas clears it. Allocate and redraw in the same frame,
  // including when the window was resized during the opening.
  let resized=false;
  const resize=new ResizeObserver(()=>{resized=true; wake();});
  signal.addEventListener("abort",()=>{
    cancelAnimationFrame(raf); clearTimeout(timer);
    resize.disconnect();
    if(stage) {
      for(const copy of stage.color.querySelectorAll("img")) copy.style.mask="";
      stage.release=null;
      canvas.remove();
      stage=null;
    }
    life.activity=life.resetAction=life.perform=life.tilt=life.say=life.change=null;
    anchor.remove();
    base.style.mask=life.image.style.mask=pair.style.translate=pair.style.animationPlayState="";
    if(outline) body.setAttribute("d",outline);
    tail?.release();
  },{once:true});
  scale();
  let draw;
  try { draw=createRenderer(canvas,crop || base,head,compiled); }
  finally { crop?.close(); head.close(); }
  canvas.addEventListener("webglcontextlost",()=>fail(Error("WebGL context lost")),{signal});
  const now=performance.now();
  const pose=new Temper(now,{idle,gaze});
  pose.setPortrait(life.face||"normal",now,true);
  const local=e=>{
    const r=canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return [(e.clientX-r.left)*1724/r.width,(e.clientY-r.top)*portraitHeight/r.height-100];
  };
  const end=e=>{
    if (e.type==="blur" && e.target!==window) return;
    if (!press || (e.pointerId!=null && e.pointerId!==press.id)) return;
    const action=pose.end();
    // Annoyance ends the local drag immediately. Preserve the final contact
    // but never count an aborted pointer or a synthetic tilt.
    const now=performance.now();
    const kind=e.type==="pointerup" && touchAction(action||press.gesture,now);
    if(kind) {
      const reaction=pose.respond(kind,action||press.gesture,now);
      controller.recordTouch?.(kind,press.sessionId,reaction);
      if(kind==="fin") pose.springs.fin.speed=1270;
    }
    press=null;
    wake();
  };
  function wake() {
    if (signal.aborted || raf || stage || document.hidden) return;
    clearTimeout(timer);
    raf=requestAnimationFrame(frame);
  }
  let pausedAt=document.hidden?performance.now():null;
  document.addEventListener("visibilitychange",()=>{
    if (document.hidden) {
      pausedAt??=performance.now();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      raf=0;
      if (press) { pose.end(); press=null; life.consumed=false; }
      pair.style.animationPlayState="paused";
    } else if (pausedAt!=null) {
      // Keep the displayed head and spring state. Wall-clock cues still expire.
      const time=performance.now();
      pose.start+=time-pausedAt;
      pose.last=time;
      pose.blinkAt+=time-pausedAt;
      pausedAt=null;
      pair.style.animationPlayState="";
      lastDraw=-Infinity;
      wake();
    }
  },{signal});
  function frame(time) {
    raf=0;
    if (signal.aborted || document.hidden) return;
    try {
      if(resized) {scale(); resized=false; lastDraw=-Infinity;}
      const state=pose.frame(time);
      if (!pose.action && canvas.hasAttribute("data-action")) delete canvas.dataset.action;
      if (!Number.isFinite(state.roll+state.x+state.y)) throw Error('Invalid head transform');
      if (!ownsFin && tail && Math.abs(state.wave)>.5) {
        pose.springs.fin.value=state.bend=tail.hold();
        ownsFin=true;
      }
      if (ownsFin) {
        const spring=pose.springs.fin;
        if (pose.drag?.zone!=="fin" && Math.abs(state.wave)<.5 && Math.abs(state.bend)<.3 && Math.abs(spring.speed)<4) {
          ownsFin=false; tail.release();
        } else tail.bend(state.bend);
      }
      const shift=state.content*pose.lean*6;
      pair.style.translate=Math.abs(shift)>.02 ? shift+"px 0" : "";
      const active=press || ownsFin || pose.action || pose.reply || time<actingUntil || time-pose.faceAt<900 || time-pose.tiltAt<2550 || time<pose.until+570 ||
        (gaze && (time-pose.lastMove<4200 || pose.peekWeight>0 || time-pose.caughtAt<2100)) || time-pose.lastTouch<2100 || time<pose.ignoreUntil+2300 ||
        time-pose.rough<1850 || Math.abs(state.tuftX)+Math.abs(state.tuftY)>.1 ||
        Math.max(Math.abs(state.curlLeft),Math.abs(state.curlRight))>.008 ||
        Math.abs(pose.springs.tuftX.speed)+Math.abs(pose.springs.tuftY.speed)>2 || state.content>.002;
      // Draw idle motion at a lower rate but keep blink and touch at display speed.
      const moving=active || time-pose.blinkAt<270;
      if (moving || time-lastDraw>29) {
        draw(state);
        lastDraw=time;
      }
      if (moving) wake();
      else if (idle) timer=setTimeout(wake,Math.max(0,28-(performance.now()-lastDraw)));
    } catch(error) { fail(error); }
  }
  function aim(x,y,t) {
    const dx=x-910,dy=405-y;
    pose.aim(dx/Math.hypot(dx,330),dy/Math.hypot(dy,430),t,hitZone(x,y,pose),Math.hypot(dx,dy)<225);
  }
  function track() {
    window.removeEventListener("pointermove",remember);
    window.removeEventListener("pointerout",leave);
    const point=pointer && local(pointer);
    if (point) aim(...point,performance.now());
    pointer=null;
  }
  const first=pose.frame(now);
  draw(first);
  if (stage) {
    // Move the actual animated surface at landing. Only the background
    // fades out, so there is no second copy of the face to crossfade.
    for(const copy of stage.color.querySelectorAll("img")) copy.style.mask=cut;
    stage.color.append(canvas);
    stage.color.dataset.xi="ready";
    stage.release=()=>{
      stage=null;
      anchor.append(canvas);
      pose.start=pose.last=pose.lastMove=performance.now();
      pair.classList.toggle("dshsg-breath",idle);
      resize.observe(anchor);
      track();
      wake();
    };
  } else {
    pair.classList.toggle("dshsg-breath",idle);
    resize.observe(anchor);
    track();
  }
  base.style.mask=image.style.mask=cut;
  if(outline) body.setAttribute("d",outline.replace(/^M0 0H1724/,"M0 758H1724"));
  document.addEventListener("selectstart",e=>{
    if (press) e.preventDefault();
  },{capture:true,signal});
  window.addEventListener("pointerdown",e=>{
    life.consumed=false;
    if (stage || !e.isPrimary || e.button!==0 || press || !controller.canTouchPortrait(e)) return;
    const point=local(e);
    if (!point) return;
    const [x,y]=point;
    const zone=tail?.hit(e.clientX,e.clientY) ? "fin" : hitZone(x,y,pose);
    if (!zone) return;
    life.consumed=true;
    if (!pose.begin(zone,x,y,performance.now())) return;
    if (zone==="fin" && pose.drag) {
      pose.springs.fin.value=tail.hold();
      pose.drag.offset=pose.springs.fin.value;
      ownsFin=true;
    }
    press={id:e.pointerId,gesture:pose.drag||{zone,path:0,x,y},sessionId:controller.sessionId?.()};
    wake();
  },events);
  window.addEventListener("pointermove",e=>{
    if (stage || !e.isPrimary || (press && e.pointerId!==press.id) || (!press && !gaze)) return;
    const point=local(e);
    if (!point) return;
    const t=performance.now(), [x,y]=point;
    aim(x,y,t);
    if (press) {
      if (!e.buttons) end(e);
      else pose.move(x,y,t);
    }
    wake();
  },events);
  for (const event of ["pointercancel","pointerup","blur","lostpointercapture"]) window.addEventListener(event,end,events);
  window.addEventListener("pointerout",e=>{
    if (e.relatedTarget || !e.isPrimary) return;
    end(e);
    pose.aim(0,0,performance.now());
    pose.peekUntil=-Infinity;
    wake();
  },events);
  window.addEventListener("dshsg:viseme",event=>{
    if (pose.say(event.detail?.vowel,event.detail?.duration,performance.now())) wake();
  },events);
  life.change=(next,name,source)=>{
    if (signal.aborted || !pose.setPortrait(name,performance.now(),false,source)) return false;
    life.image.style.mask="";
    life.image=next;
    life.face=name;
    next.style.mask=cut;
    wake();
    return true;
  };
  let phase="";
  life.perform=(cue,automatic=false)=>{
    const now=performance.now();
    if (signal.aborted || document.hidden || stage || !pose.perform(cue,now,automatic)) return false;
    canvas.dataset.action=cue.pose || cue.expression;
    actingUntil=now+pose.action.durationMs+1100;
    wake();
    return true;
  };
  life.activity=(next,turn)=>{
    const key=next?turn+":"+next:"";
    if (phase===key) return;
    phase=key;
    if (pose.drag || pose.reply || (pose.action && !pose.action.automatic)) return;
    if (next) life.perform({pose:next,durationMs:next==="answer"?1580:3400},true);
    else if (pose.action?.automatic && pose.action.pose!=="answer") {
      // Sample the visible pose before releasing a short-lived phase.
      const now=performance.now();
      pose.action={automatic:true,start:now,durationMs:600,from:pose.acting(now)||{face:pose.portrait(now)}};
      actingUntil=now+1150;
      wake();
    }
  };
  life.resetAction=()=>{
    phase="";
    press=null;
    life.consumed=false;
    pose.resetInteraction(performance.now());
    actingUntil=performance.now()+1000;
    wake();
  };
  life.tilt=()=>{pose.tilt(performance.now());wake();};
  life.say=(vowel,duration)=>{if(pose.say(vowel,duration,performance.now())) wake();};
  wake();
}
