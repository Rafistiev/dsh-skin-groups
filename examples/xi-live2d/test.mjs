import { buildExample } from "./build.mjs";
import { unzip } from "../../lib/zip.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { touchAction } from "./viewer/live.js";
import { Temper, Spring, hitZone, actingCue, portraitKeys, taskStep } from "./viewer/motion.js";
import { unpackHead, mouthShape } from "./viewer/render.js";

const fresh = () => new Temper(0, {idle:true,gaze:true});
const run = (pose,start,end) => {
  for(let t=start;t<end;t+=16) pose.frame(t);
  return pose.frame(end);
};

test("a stationary pointer starts upright and never yields a non-finite pose", () => {
  for (const idle of [true,false]) for (const gaze of [true,false]) {
    const pose=new Temper(0,{idle,gaze});
    assert.equal(pose.frame(0).roll,0);
    assert.ok(Math.abs(run(pose,0,440).roll)<.017);
    for(let t=440;t<20000;t+=11) {
      const {weights,...state}=pose.frame(t);
      assert.ok([...Object.values(weights),...Object.values(state)].every(Number.isFinite));
      if (t===1980) assert.ok(Math.abs(state.roll)<.15);
    }
  }
});

test("the opening is upright and a stationary pointer does not introduce a constant lean",()=>{
  const p=fresh();
  p.setPortrait("normal",0,true);
  assert.equal(p.frame(0).roll,0);
  assert.equal(mouthShape(p.frame(0).weights).height,0);
  const original=fresh();
  original.setPortrait("bright",0,true);
  assert.ok(mouthShape(original.frame(0).weights).height>30);
  assert.equal(original.frame(0).weights.lip0,1);
  for(let t=0;t<2000;t+=16) {
    const state=p.frame(t);
    assert.ok(Math.max(Math.abs(state.roll),Math.abs(state.drapeRoll))<.017);
    assert.equal(state.weights.blinkL+state.weights.blinkR,0);
  }
  run(p,2000,2500);
  let min=0,max=0,sum=0;
  for(let i=0;i<3600;i++) {
    const {roll,yaw,pitch}=p.frame(2500+i*1000/60);
    assert.equal(Math.abs(yaw)+Math.abs(pitch),0);
    min=Math.min(min,roll);max=Math.max(max,roll);
    sum+=roll;
  }
  assert.ok(min<0 && max>0 && Math.max(-min,max)<.017);
  assert.ok(Math.abs(sum/3600)<.001);
});

test("the painted gaze offset never reverses pointer tracking",()=>{
  const p=new Temper(0,{idle:false,gaze:true});
  p.setPortrait("normal",0,true);
  const offset=p.frame(0).weights.artLook;
  assert.ok(offset>0);
  for (const dir of [-1,1]) {
    const time=dir<0?500:1500;
    p.aim(dir,0,time);
    const {weights}=run(p,time,time+290);
    assert.ok(weights.artLook<.1);
    assert.ok(weights["lookX"+dir]>.98);
  }
  assert.ok(Math.abs(run(p,1790,6000).weights.artLook-offset)<.001);
});

test("tilt-aware hit regions and unilateral cheek compression", () => {
  for (const angle of [-.314,0,.14]) {
    const pose=fresh();
    pose.roll=angle;
    for(const [x,y,zone] of [[682,830,"R"],[994,830,"L"],[615,122,"tuft"],[837,480,"hair"]]) {
      const a=(x-840)*.61,b=(y-1056)*.61;
      assert.equal(hitZone(910+a*Math.cos(angle)-b*Math.sin(angle),590+b*Math.cos(angle)+a*Math.sin(angle),pose),zone);
    }
    assert.equal(hitZone(0,0,pose),undefined);
    pose.begin("L",0,0,0);
    const state=run(pose,0,150);
    assert.equal(state.pokeR,0);
    assert.equal(state.pokeL,1);
    assert.ok(state.weights.shutL>.85 && !state.weights.shutR);
  }
});

test("downward gentle strokes, reversals, brief defensive memory and cooldown", () => {
  const pose=fresh();
  pose.begin("hair",740,185,0);
  for(let i=1;i<=30;i++) {
    pose.move(740,185+i*5,i*24);
    pose.frame(i*24);
  }
  const nice=pose.frame(800);
  assert.ok(nice.weights.smile>.95 && nice.weights.shutR>.9 && nice.x<0);
  pose.end();
  pose.begin("hair",740,185,900);
  pose.move(880,185,950);
  assert.equal(pose.rough,-Infinity);
  pose.move(732,185,1000);
  pose.end();
  assert.ok(run(pose,1000,1490).weights.frown>.95);
  pose.aim(.7,.1,2010,"hair");
  assert.ok(pose.frame(2150).weights.shutR>.5);
  for(let i=0;i<4;i++) { pose.begin("R",0,0,2300+i*200); pose.end(); }
  assert.ok(pose.ignoreUntil>5000);
  assert.equal(pose.begin("hair",0,0,3000),false);
  const pout=run(pose,3000,3800);
  assert.ok(pout.puff>.98 && pose.eyeX<0);
  const recovered=run(pose,3801,pose.ignoreUntil+700);
  assert.ok(recovered.puff===0 && pose.eyeX>0);
});

test("tuft and entire fin respond to dragging and settle after release", () => {
  for(const zone of ["tuft","fin"]) {
    const pose=fresh();
    pose.begin(zone,720,200,0);
    pose.move(805,135,20);
    const amount=s=>zone==="fin"?s.bend:s.tuftX;
    assert.ok(amount(run(pose,0,330))>100);
    pose.end();
    assert.ok(amount(run(pose,331,530))<0);
    assert.ok(Math.abs(amount(run(pose,531,2450)))<.1);
  }
  const step=n=>{
    const s=new Spring();s.value=140;
    for(let i=0;i<n;i++)s.step(0,.5/n,18,.25);
    return s.value;
  };
  assert.ok(Math.abs(step(15)-step(72))<1e-8);
});

test("five visemes use different gate geometry and return to rest", () => {
  const bytes=gunzipSync(readFileSync(new URL("./model/poses.gz",import.meta.url)));
  const meshes=unpackHead(Uint8Array.from(bytes).buffer);
  assert.equal(meshes.length,32);
  const gate=meshes.find(m=>m.id===9), vowels=[..."AIUEO"];
  for (const m of meshes) {
    assert.equal(m.vertices.length,m.coords.length);
    assert.ok(m.coords.every(value=>value>=0 && value<=1));
    assert.ok(m.triangles.every(v=>v*2<m.vertices.length));
    if(m.mask!=null)assert.ok(meshes.some(other=>other.id===m.mask && other.id<m.id));
    for(const [,d] of Object.values(m.deltas)) if(d)assert.equal(m.vertices.length,d.length);
  }
  const shapes=new Set();
  for(const key of vowels){
    const pose=fresh();
    assert.equal(pose.say("__proto__",100,0),false);
    assert.ok(pose.say(key,360,0));
    assert.ok(run(pose,0,220).weights[key]>.98);
    assert.ok(run(pose,230,800).weights[key]<.001);
    shapes.add(gate.deltas[key][1].join(","));
  }
  assert.equal(shapes.size,5);
});

test("rounded, spread and open keys blend into a single resting mouth", () => {
  const [a,i,u,e,o]=[..."AIUEO"].map(k=>mouthShape({[k]:1}));
  assert.ok(a.height>e.height && e.height>i.height && i.teeth>u.teeth);
  assert.ok(u.width<o.width && o.width<e.width && u.height<o.height && o.round>.7);
  assert.equal(mouthShape({}).height,0);
  const protest=mouthShape({E:1,"brow-1":.86});
  assert.ok(protest.lift<0 && protest.width<e.width && protest.height>0);
  assert.ok(mouthShape({brow1:.8}).curl>.9 && mouthShape({"brow-1":.8}).curl<-.9);
  const pose=fresh();
  assert.equal(mouthShape(pose.frame(0).weights).height,0);
  let prev=mouthShape(run(pose,0,2100).weights);
  assert.equal(prev.height,0);
  for (const [j,k] of [..."AIUEO"].entries()) {
    const now=2100+j*400;
    pose.say(k,400,now);
    for(let f=0;f<24;f++){
      const {weights}=pose.frame(now+f*1000/60);
      const lip=mouthShape(weights);
      assert.ok(lip.width>10 && lip.height>=0 && lip.height<50);
      if(j>0) assert.ok(lip.height>4,"no false closure between vowels");
      assert.ok(Math.abs(lip.height-prev.height)<11 && Math.abs(lip.width-prev.width)<7);
      prev=lip;
    }
  }
  assert.equal(mouthShape(run(pose,4100,4900).weights).height,0);
});

test("the same articulation at 30, 60 or 144 Hz gives the same aperture", () => {
  const heights=[30,60,144].map(rate=>{
    const pose=fresh();
    run(pose,0,2200);
    pose.say("A",500,2200);
    for(let i=1;i<rate/6;i++)pose.frame(2200+i*1000/rate);
    return mouthShape(pose.frame(2200+1000/6).weights).height;
  });
  assert.ok(Math.max(...heights)-Math.min(...heights)<.001);
});

test("tilt starts from the current roll even on repeated clicks during the return", () => {
  const pose=new Temper(0,{idle:false,gaze:false});
  let last=pose.frame(0).roll, velocity=0;
  for(let i=1;i<=405;i++) {
    const t=i*1000/60;
    if ([132,201].includes(i)) pose.tilt(t);
    const state=pose.frame(t), step=state.roll-last;
    assert.ok(Math.abs(step)<.016 && Math.abs(step-velocity)<.002);
    if(i===180 || i===249) assert.ok(state.roll<-.285);
    if(i===191) assert.ok(state.weights.shutL>.9);
    last=state.roll; velocity=step;
  }
  assert.ok(Math.abs(last)<.0001);
});

test("repeated host samples cannot freeze a vowel or reset its attack", () => {
  for (const hz of [30,60,144]) {
    const pose=fresh();
    for(let i=0;i<hz;i++){
      const t=2200+i*1000/hz;
      pose.say("A",100,t);
      pose.frame(t);
    }
    assert.ok(pose.frame(3200).weights.A>.999);
    pose.say("I",60,3200);
    assert.ok(pose.frame(3260).weights.I>.6);
    assert.equal(pose.frame(6000).weights.I,0);
  }
});

test("tapping the same or opposite cheek never resets a closing eyelid",()=>{
  for (const next of ["L","R"]) {
    const pose=fresh();
    pose.begin("L",0,0,3200); pose.end();
    const old=run(pose,3200,3430);
    pose.begin(next,0,0,3430); pose.end();
    const now=pose.frame(3430);
    assert.equal(old.pokeL,now.pokeL);
    assert.equal(old.weights.shutL,now.weights.shutL);
    const mid=run(pose,3431,3560);
    assert.ok(mid["poke"+next]>.99);
    if (next==="L") assert.equal(mid.weights.shutR,0,"no immediate idle blink");
    else assert.ok(mid.pokeL>0 && mid.pokeL<1);
    assert.equal(run(pose,3570,4020).pokeL,0);
  }
});

test("interrupted faces start at the displayed shape and return to the current scene",()=>{
  const p=new Temper(0,{idle:false,gaze:false});
  run(p,0,2100);
  assert.equal(p.setPortrait("constructor",2100),false);
  p.setPortrait("shock",2100);
  const half=run(p,2100,2270);
  assert.ok(half.weights.iris<1 && half.weights.iris>.52);
  p.setPortrait("greedy",2270);
  assert.deepEqual(p.frame(2270).weights,half.weights);
  const star=run(p,2270,2700);
  assert.equal(star.weights.star,1);
  p.perform({expression:"shy",pose:"tilt"},2700);
  assert.deepEqual(p.frame(2700).weights,star.weights);
  run(p,2700,2810);
  p.say("I",580,2810);
  const speaking=run(p,2810,3060);
  assert.ok(speaking.weights.I>.98 && speaking.weights.blush>1);
  p.setPortrait("sleepy",3060);
  const rest=run(p,3060,5300);
  assert.equal(rest.weights.star,0);
  assert.ok(rest.weights.halfL>.85 && rest.weights.halfR>.85 && rest.weights.I===0);
  assert.equal(mouthShape(rest.weights).height,13);
});

test("portrait eyes lead the mouth and brief cues preserve distinctive expression details",()=>{
  const p=new Temper(0,{idle:true,gaze:true});
  run(p,0,2000);
  p.setPortrait("shock",2000);
  const half=run(p,2000,2170).weights;
  assert.ok((1-half.iris)/.5>half.height/49);
  p.setPortrait("greedy",2170);
  const star=run(p,2170,2600).weights;
  assert.equal(star.star,1);
  assert.notEqual(p.frame(2660).weights.sparkle,star.sparkle);
  p.setPortrait("buffering",2660);
  const stare=run(p,2660,3100).weights;
  assert.equal(stare.daze,1);
  assert.equal(stare.star,0);
  p.perform({expression:"flustered",durationMs:1200},3100);
  const aside=run(p,3100,3700).weights;
  assert.ok(aside.glance<-.8 && aside.blush>1 && aside.slant>0);
  assert.equal(run(p,3700,4550).weights.daze,1);
});

test("each expression selects its own rig keys and a blink does not double the authored squint",()=>{
  const p=new Temper(0,{idle:false,gaze:false});
  assert.equal(new Set(portraitKeys).size,15);
  for(const [i,name] of portraitKeys.entries()) {
    const at=2400+i*600;
    assert.ok(p.setPortrait(name,at));
    const w=run(p,at,at+475).weights;
    assert.equal(w["eye"+i],1);
    assert.equal(w["lip"+(name==="normal"?2:i)],1);
    assert.equal(w.blinkL+w.blinkR,0);
    assert.equal(w.browMotion,0);
  }
  p.setPortrait("smile",12000);
  const current=run(p,12000,12100).weights;
  assert.ok(current.eye1>current.lip1 && current.lip1>0);
  p.setPortrait("shock",12100);
  assert.deepEqual(p.frame(12100).weights,current);
  const mid=p.frame(12200).weights;
  for (const channel of ["eye","lip"]) {
    const sum=portraitKeys.reduce((n,_,i)=>n+(mid[channel+i]||0),0);
    assert.ok(Math.abs(1-sum)<1e-6);
  }
  p.begin("R",0,0,12500);
  const pressed=run(p,12500,12620).weights;
  assert.ok(pressed.blinkR>.95 && pressed.blinkL<.1 && pressed.eye9===1);
});

test("a wink borrows the smile material on one side and survives speech and an idle blink",()=>{
  const smile=fresh();
  smile.setPortrait("smile",0,true);
  const reference=smile.frame(0).weights;
  for (const [expression,closed,open] of [["winkLeft","R","L"],["winkRight","L","R"]]) {
    const p=fresh();
    // The automatic blink would normally begin at 3470 ms.
    run(p,0,3200);
    assert.ok(p.perform({expression,pose:"upright"},3200));
    const w=run(p,3200,3480).weights;
    assert.equal(w["shut"+closed],1);
    assert.equal(w["blink"+open],0);
    assert.equal(w.eye0,1);
    for (const k of ["lip1","width","height","lift","blush","eyeSmile"])
      assert.equal(w[k],reference[k],k);
    assert.equal(run(p,3480,3790).weights["shut"+closed],0);
    p.setPortrait("smile",5300,true);
    p.say("A",550,5300);
    const spoken=run(p,5300,5520).weights;
    assert.ok(spoken.A>.95 && spoken.smile<.05);
    assert.equal(spoken.eyeSmile,1);
    assert.equal(spoken.shutL+spoken.shutR,2);
  }
});

test("another rough stroke or approach continues the current expression",()=>{
  const p=fresh();
  p.begin("hair",745,180,2000);
  p.move(835,180,2040); p.move(745,180,2080);
  run(p,2080,2230);
  const old=p.protest(2230);
  p.move(825,180,2230);
  assert.equal(p.protest(2230),old);
  p.end();
  p.aim(0,0,2490,"hair");
  p.aim(0,0,2580,"L");
  const guard=p.guard(2610);
  p.aim(0,0,2610,"hair");
  assert.equal(p.guard(2610),guard);
  assert.ok(guard>.9);
});

test("both loose tips follow head motion with different lag and settle",()=>{
  const p=new Temper(0,{gaze:true,idle:false});
  let peak=0, difference=0, last=0;
  // The gaze starts returning after 2950 ms of stillness. Check both
  // rests, on either side of the second movement.
  for(let i=0;i<=468;i++){
    const t=i*1000/60;
    if (i===112) p.aim(-1,0,t);
    const {curlLeft:l,curlRight:r}=p.frame(t);
    peak=Math.max(peak,Math.abs(l));
    difference=Math.max(difference,Math.abs(l-r));
    assert.ok(Math.abs(l-last)<.15);
    if(i===252 || i===468) assert.ok(Math.max(Math.abs(l),Math.abs(r))<.001);
    last=l;
  }
  assert.ok(peak>.25 && difference>.025);
  assert.ok(Math.abs(last)<.001);
});

test("shoulder release trails the head and settles after a repeated tilt",()=>{
  for(const hz of [30,60,144]) {
    const p=new Temper(0,{idle:false,gaze:false});
    let previous=0;
    for(let i=0;i<=hz*6;i++) {
      const now=i*1000/hz;
      if (i===2*hz || i===3*hz) p.tilt(now);
      const {roll,drapeRoll}=p.frame(now);
      if (!i) assert.equal(drapeRoll,roll);
      assert.ok(Math.abs(drapeRoll-previous)*hz<.9,"no pop during release or reversal");
      if (i===hz) assert.equal(drapeRoll,0);
      if (i===4.25*hz) assert.ok(drapeRoll<roll-.05,"tips still moving off the shoulder");
      if (i===2.5*hz) assert.ok(drapeRoll>roll+.05,"tips follow back onto the shoulder");
      if (i===2*hz || i===6*hz) assert.ok(Math.abs(drapeRoll)<.001);
      previous=drapeRoll;
    }
  }
});

test("agent cues are bounded, interruptible and independent of the mouse and visemes",()=>{
  assert.equal(actingCue({}),null);
  for(const args of [{pose:"__proto__"},{expression:"unknown"},{pose:"tilt",durationMs:599},
    {pose:"nod",durationMs:5001},{expression:"smile",durationMs:NaN},{expression:"smile",durationMs:900.5}]) {
    assert.equal(actingCue(args),null);
  }
  const p=new Temper(0,{idle:false,gaze:false});
  run(p,0,2200);
  assert.ok(p.perform({expression:"smile",pose:"tilt"},2200));
  const smile=run(p,2200,3000);
  assert.ok(smile.roll<-.25 && smile.weights.smile>.8);
  p.say("U",470,3000);
  const talking=run(p,3000,3200);
  assert.ok(talking.weights.U>.9);
  p.perform({pose:"lookRight",expression:"pout"},3200);
  assert.equal(p.frame(3200).roll,talking.roll);
  const look=run(p,3200,3950);
  assert.ok(look.yaw>.5 && look.puff>.9 && look.weights.frown>.9);
  p.perform({expression:"winkLeft"},3950);
  const wink=run(p,3950,4230);
  assert.ok(wink.weights.shutR>.85 && wink.weights.shutL===0);
  assert.equal(p.irritation,0);
  assert.equal(p.ignoreUntil,-Infinity);
  const rest=run(p,4230,7200);
  assert.ok(!p.action && Math.abs(rest.roll)+Math.abs(rest.yaw)<.001);
});

test("a complete gesture gets one screen-relative label, cancellation gets none",()=>{
  assert.equal(touchAction({zone:"hair",path:0}),"head");
  assert.equal(touchAction({zone:"hair",path:2,start:10},720),"hold");
  assert.equal(touchAction({zone:"hair",path:2,start:10},580),"head");
  assert.equal(touchAction({zone:"hair",path:36,stroke:true}),"stroke");
  assert.equal(touchAction({zone:"hair",path:58,stroke:true,rub:true}),"rub");
  assert.equal(touchAction({zone:"hair",path:500,cancelled:true}),undefined);
  assert.equal(touchAction({zone:"L",path:2}),"cheekRight");
  assert.equal(touchAction({zone:"R",path:2}),"cheekLeft");
  assert.equal(touchAction({zone:"fin",path:29,x:1160,lastX:1189}),"finRight");
  assert.equal(touchAction({zone:"tuft",path:48,x:703,lastX:660}),"tuftLeft");
});


test("a peek leads with the eyes, notices an approaching pointer and remembers a second catch",()=>{
  const p=fresh();
  for (const start of [0,8000,43000]) {
    p.aim(-1,.3,start);
    const early=run(p,start,start+5220);
    assert.ok(early.weights["lookX-1"]>.85 && Math.abs(early.yaw)<.025);
    assert.ok(run(p,start+5220,start+5830).yaw<-.25);
    p.aim(-.45,.1,start+5840);
    run(p,start+5840,start+5990);
    p.aim(0,0,start+6000,null,true);
    const caught=run(p,start+6000,start+6450);
    assert.ok(caught.weights.lookX1>.85);
    assert.equal(p.catches,start===8000?2:1);
    if(start===8000) assert.ok(caught.weights.blinkL>.98 && caught.weights.blush>1.6);
    else assert.ok(caught.weights.blush<1);
    assert.ok(run(p,start+6450,start+7990).weights.blush<.01);
  }
  for (const opts of [{idle:false,gaze:true},{idle:true,gaze:false}]){
    const still=new Temper(0,opts);
    still.aim(-1,0,0);
    run(still,0,5700);
    still.aim(0,0,5800,null,true);
    assert.equal(still.catches,0);
  }
});

test("performance cues yield to a sustained gesture without cancelling or extending them",()=>{
  for(const key of ["think","read","answer","correct","praise"]){
    const p=new Temper(0,{idle:false,gaze:true});
    assert.ok(p.perform({pose:key,durationMs:2800},0));
    const a=run(p,0,500),b=run(p,500,850);
    if(key==="think") assert.ok(a.pitch>.2 && a.weights.lookY1>.3);
    if(key==="read") assert.ok(a.weights["lookX-1"]>.3 && b.weights.lookX1>.25);
    if(key==="answer") assert.ok(a.weights.lip0>.95 && a.pitch<-.2);
    if(key==="correct") assert.ok(a.weights.eye8>.95 && b.pitch<0);
    if(key==="praise") assert.ok(a.weights.blush>1.5 && a.weights.earLift>.7 && a.bend>20);
    p.begin("tuft",500,50,850);
    const held=run(p,850,1660);
    assert.ok(held.weights.eye0>.99 && held.weights.earLift<.01);
    p.end();
    const resumed=run(p,1660,2160);
    assert.equal(p.action.pose,key);
    if(key==="praise") assert.ok(resumed.weights.blush>1.5);
    const end=run(p,2160,3050);
    assert.equal(p.action,null);
    assert.equal(mouthShape(end.weights).height,0);
  }
});

function gesture(p,zone,t,steps=[],hold=70){
  assert.ok(p.begin(zone,zone==="L"?1000:800,220,t));
  const contact=p.drag || {zone,path:0,start:t};
  let at=t;
  for(const [x,y,ms] of steps){
    run(p,at,at+ms);
    at+=ms;
    p.move(x,y,at);
  }
  run(p,at,at+hold);
  // As in live.js, the final press can end the drag on pointerdown.
  const d=p.end() || contact;
  return p.respond(touchAction(d,at+hold),d,at+hold);
}
const smoothStroke=[[805,254,120],[810,308,142],[815,350,96]];
const ruffle=[[950,224,47],[788,224,48]];

test("the same cheek distinguishes surprise, play, irritation, attention and affection",()=>{
  const p=fresh();
  assert.equal(gesture(p,"R",0),"startled");
  assert.equal(gesture(p,"L",780),"teasing");
  const wink=run(p,850,1150);
  assert.ok(wink.weights.shutL>.9 && wink.weights.shutR<.1);
  assert.ok(wink.weights.eye0>.99 && wink.weights.lip1>.99);
  assert.equal(gesture(p,"L",1450),"pout");
  assert.ok(run(p,1520,1840).puff>.9);
  p.resetInteraction(2100);
  p.perform({pose:"read",durationMs:3300},2200);
  assert.equal(gesture(p,"R",2550),"distracted");
  p.resetInteraction(2800);
  assert.equal(gesture(p,"hair",3100,smoothStroke),"nestle");
  assert.equal(gesture(p,"R",4600),"bashful");
  assert.ok(run(p,4670,5130).weights.blush>1.4);
  assert.equal(gesture(p,"R",21000),"startled");
});

test("ruffling, reconciling, repeated kindness and a sustained hold leave different memories",()=>{
  const p=fresh();
  assert.equal(gesture(p,"hair",0,ruffle),"wary");
  assert.ok(p.memoryUntil>7000);
  assert.equal(gesture(p,"hair",1700,smoothStroke),"relieved");
  assert.ok(p.memoryUntil<2100 && p.irritation===0);
  assert.ok(run(p,2128,2440).weights.eye8>.9);
  assert.ok(run(p,2440,3500).weights.eye1>.9);
  assert.equal(gesture(p,"hair",4000,smoothStroke),"delighted");
  assert.ok(run(p,4428,5000).weights.star>.95);
  assert.equal(gesture(p,"hair",6900,smoothStroke),"sleepy");
  assert.ok(run(p,7328,7740).weights.eye11>.95);
  assert.equal(gesture(p,"hair",29000,[],1050),"nestle");
  assert.equal(gesture(p,"hair",46000),"curious");
  p.resetInteraction(46900);
  assert.equal(p.reply,null);
  assert.equal(p.warmthAt(47000),0);
  assert.equal(p.ignoreUntil,-Infinity);
  assert.equal(gesture(p,"R",47100),"startled");
});

test("an apology stroke does not smile before wariness resolves, and automatic nods follow the context",()=>{
  const p=new Temper(0,{idle:false,gaze:true});
  const answer=t=>{p.perform({pose:"answer",durationMs:1500},t,true);return run(p,t,t+480).weights;};
  assert.equal(answer(0).lip0,1);
  assert.equal(answer(2100).lip2,1);
  assert.equal(gesture(p,"hair",4300,ruffle),"wary");
  assert.equal(answer(6200).eye0,1);
  assert.ok(p.begin("hair",790,204,8000));
  for(let i=1;i<=15;i++){
    p.move(790,204+i*8,8000+i*47);
    const {weights}=p.frame(8000+i*47);
    assert.ok(weights.smile<=.2 && weights.shutL<.1);
  }
  const d=p.end();
  assert.equal(p.respond(touchAction(d),d,8750),"relieved");
  run(p,8750,11100);
  assert.ok(answer(11100).eye1>.999);
  p.perform({pose:"answer",expression:"surprised"},13500);
  assert.ok(run(p,13500,14000).weights.eye13>.999);
});

test("drag speed, direction, cooling down and explicit cues preserve gesture boundaries",()=>{
  for (const zone of ["tuft","fin"]) {
    const p=fresh();
    assert.equal(gesture(p,zone,0,[[890,212,45]]),"tug");
    p.resetInteraction(800);
    assert.equal(gesture(p,zone,900,[[890,212,450]]),zone);
    const a=run(p,1420,1830);
    assert.ok(zone==="fin"?a.pitch<-.2:a.pitch>.25);
    p.perform({expression:"pouting",durationMs:1600},1830);
    const b=run(p,1830,2240);
    assert.ok(!p.reply && b.puff>.95);
    assert.equal(mouthShape(run(p,2240,4300).weights).height,0);
  }
  const p=fresh();
  for(let n=0;n<3;n++) gesture(p,"L",n*160);
  assert.equal(gesture(p,"L",480),"sulking");
  assert.ok(!p.begin("L",920,300,1200));
  assert.equal(gesture(p,"hair",5000,smoothStroke),"relieved");
  assert.equal(p.irritation,0);
});

test("reaction channels blend across interrupted expressions and release fully at different frame rates",()=>{
  for(const hz of [30,60,144]){
    const p=new Temper(0,{idle:false,gaze:true});
    p.setPortrait("normal",0,true);
    p.perform({pose:"praise",durationMs:1800},0);
    p.perform({pose:"praise",durationMs:1800},1900);
    assert.ok(run(p,1900,2190).weights.star>.96);
    let maxStep=0,prev;
    for(let i=0;i<=hz*5;i++){
      const t=4000+i*1000/hz;
      if(i===0) gesture(p,"R",t,[],0);
      if(i===hz) gesture(p,"L",t,[],0);
      if(i===2*hz) p.say("O",340,t);
      const s=p.frame(t);
      const {weights:w}=s;
      for(const prefix of ["eye","lip"]){
        const sum=portraitKeys.reduce((sum,_,j)=>sum+(w[prefix+j]||0),0);
        assert.ok(Math.abs(sum-1)<1e-6);
      }
      if(prev) maxStep=Math.max(maxStep,Math.abs(s.roll-prev.roll));
      assert.ok(Object.values(w).every(Number.isFinite));
      prev=s;
    }
    assert.ok(maxStep<.04);
    assert.equal(p.reply,null);
    assert.equal(mouthShape(prev.weights).height,0);
  }
});

test("task expressions follow batch failures, recovery and turn boundaries",()=>{
  let failures=0;
  for(const [event,face,streak] of [
    ["start","confident",0],["think","puzzled",0],["focus","buffering",0],
    ["failed","surprised",1],["read","normal",1],["failed","pouting",2],
    ["failed","intense_disgust",3],["failed","intense_disgust",3],
    ["ok","greedy",0],["ok","confident",0],["rest","sleepy",0],
    ["failed","surprised",1],["answer","normal",0],["ok","confident",0],
    ["failed","surprised",1],["start","confident",0],
  ]) {
    const step=taskStep(event,failures);
    assert.equal(step.face,face);
    assert.equal(step.failures,streak);
    failures=step.failures;
  }
});

test("task changes let a gesture finish while a manual choice takes over",()=>{
  const p=fresh();
  assert.equal(gesture(p,"R",0),"startled");
  assert.ok(p.setPortrait("confident",110,false,"system"));
  run(p,110,350);
  assert.equal(p.reply.key,"startled");
  assert.ok(p.setPortrait("puzzled",350));
  run(p,350,550);
  assert.equal(p.reply,null);
});

test("the offline viewer is separate from the declarative model data",()=>{
  const {html,model}=buildExample();
  const files=unzip(model);
  assert.deepEqual([...files.keys()].sort(),[
    "CREDITS.md","atlas.webp","expressions.json","lips.webp","poses.gz","rig.json","shoulders.webp"
  ]);
  const rig=JSON.parse(files.get("rig.json"));
  assert.deepEqual(Object.keys(rig).sort(),["appendage","canvas","opening","version"]);
  assert.deepEqual(Object.keys(rig.opening.faces),portraitKeys.map(k=>"cha_"+k+".png"));
  const controls=JSON.parse(files.get("expressions.json"));
  assert.deepEqual(controls.portraitKeys,portraitKeys);
  assert.ok(Object.values(controls.taskFaces).every(key=>portraitKeys.includes(key)));
  for(const field of ["socketHeight","browPairs","lidCurves","irisKeys","lipCenters"])
    assert.equal(controls[field].length,portraitKeys.length);
  for(const [field,size] of [["lidCurves",6],["irisKeys",3],["lipCenters",2]]) {
    for(const row of controls[field]) {
      assert.equal(row.length,size,field);
      assert.ok(row.every(Number.isFinite),field);
    }
  }
  assert.ok(!html.includes("@SCRIPT@") && !html.includes("import.meta.url"));
  assert.match(html,/data:application\/gzip;base64,/);
  assert.match(html,/class="buttons"/);
});
