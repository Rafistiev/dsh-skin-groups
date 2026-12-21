const $=s=>document.getElementById(s), pair=$("pair"), base=$("base"), image=$("expression"), status=$("status");
let timer,counts={};
const controller={layoutImage(){},canTouchPortrait:e=>!!e.target.closest("main"),recordTouch(kind){
 counts[kind]=(counts[kind]||0)+1;
 $("feedback").textContent="本轮 · "+Object.entries(counts).map(([k,n])=>names[k]+"×"+n).join("、");
 clearTimeout(timer);
 timer=setTimeout(()=>{counts={};$("feedback").textContent=$("feedback").textContent.replace("本轮","上一轮");},3000);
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
$("scene").onchange=e=>life.change?.(image,e.target.value);
$("acting").onclick=e=>{
 if(!e.target.dataset.cue) return;
 const [first,second]=e.target.dataset.cue.split(" ");
 const pose=second||first;
 life.perform?.({expression:second?first:undefined,pose,durationMs:pose==="read"?2800:1800});
};
for(const mode of ["zoom","full"])$(mode).onclick=()=>{pair.parentElement.classList.toggle("full",mode==="full");for(const key of ["zoom","full"])$(key).setAttribute("aria-pressed",key===mode)};
$("vowels").onclick=e=>{if(e.target.matches("button"))life.say?.(e.target.textContent,820)};
start();
