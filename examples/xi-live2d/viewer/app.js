const $=s=>document.getElementById(s), pair=$("pair"), base=$("base"), image=$("expression"), status=$("status");
let timer,counts={},recent=[];
const controller={layoutImage(){},canTouchPortrait:e=>!!e.target.closest("main"),recordTouch(kind,_session,reaction){
 counts[kind]=(counts[kind]||0)+1;
 if(reaction && recent.at(-1)!==reaction) recent=[...recent.slice(-2),reaction];
 const gestures=Object.entries(counts).map(([k,n])=>names[k]+"×"+n).join("、");
 $("feedback").textContent="本轮 · "+gestures+(recent.length?"　汐："+recent.map(k=>reactionLabels[k]).join(" → "):"");
 clearTimeout(timer);
 timer=setTimeout(()=>{counts={};recent=[];$("feedback").textContent=$("feedback").textContent.replace("本轮","上一轮");},3000);
}};
const life={pair,image,idle:true,gaze:true};pair.portraitBase=base;
if(location.hash==="#boot") openScene();
await Promise.all([base.decode(),image.decode()]);
async function start(){
 const session=new AbortController();
 controller.tail=makeFin(base,rig);
 const fail=error=>{session.abort();status.textContent="已恢复原画 · "+error.message;console.error(error)};
 try{await mount(controller,life,session.signal,fail);status.textContent="本地互动已就绪"}catch(error){if(error.name!=="AbortError")fail(error)}
 finally{pair.style.visibility="";if(!life.tilt)window.__dshsgEntrance?.stop();}
}
$("boot").onclick=()=>{location.hash="boot";location.reload()};
$("again").onclick=()=>life.tilt?.();
let failures=0;
$("scene").onchange=e=>{
 failures=0;
 life.activity?.("","demo");
 life.change?.(image,e.target.value);
 $("taskState").textContent="已手动选档，模拟任务已重置。";
};
$("task").onclick=e=>{
 const event=e.target.dataset.task;
 if(!event) return;
 const step=taskStep(event,failures);
 if(!life.change?.(image,step.face,"system")) return;
 failures=step.failures;
 life.activity(step.pose,"demo");
 const scene=$("scene");
 scene.value=step.face;
 $("taskState").textContent=e.target.textContent+(event==="failed"?" ×"+failures+(failures===3?"+":""):"")+
   " · 第 "+(scene.selectedIndex+1)+" 档 · "+scene.selectedOptions[0].textContent;
};
$("acting").onclick=e=>{
 if(!e.target.dataset.cue) return;
 const [first,second]=e.target.dataset.cue.split(" ");
 const pose=second||first;
 life.perform?.({expression:second?first:undefined,pose,durationMs:pose==="read"?2800:1800});
};
for(const mode of ["zoom","full"])$(mode).onclick=()=>{pair.parentElement.classList.toggle("full",mode==="full");for(const key of ["zoom","full"])$(key).setAttribute("aria-pressed",key===mode)};
$("vowels").onclick=e=>{if(e.target.matches("button"))life.say?.(e.target.textContent,820)};
start();
