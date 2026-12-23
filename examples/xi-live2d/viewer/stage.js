// In this offline viewer, the core supplies the SVG, foreground occlusion
// and displacement field. The motion controller supplies the drag spring.
function makeFin(base,rig) {
  const {svg,base:texture,bend,cap}=portraitRig(base.currentSrc || base.src,null,"demo-",rig);
  const anchor=document.createElement("div");
  anchor.className="dshsg-tail-anchor";
  anchor.style.visibility="hidden";
  svg.style.cssText="position:absolute;inset:0;width:100%;height:100%;overflow:visible";
  anchor.append(svg);
  const a=rig.appendage;
  const body=new Path2D(a.body),fin=new Path2D(a.outline);
  const ctx=document.createElement("canvas").getContext("2d");
  let ready=false, amount=0;
  texture.addEventListener("load",()=>{ready=true;},{once:true});
  base.after(anchor);
  return {
    anchor,
    hit(x,y) {
      const matrix=svg.getScreenCTM();
      if(!ready || !matrix?.a || !matrix.d) return false;
      const point=new DOMPoint(x,y).matrixTransform(matrix.inverse());
      const [l,t,r,b]=a.hit;
      const u=point.x,v=point.y;
      if(u<l || v<t || u>r || v>b || ctx.isPointInPath(body,u,v,"evenodd")) return false;
      const [dx,dy]=finBend(u,v,a.field.curve);
      return ctx.isPointInPath(fin,u+amount*dx,v+amount*dy);
    },
    hold:()=>amount,
    bend(value) {
      amount=value;
      bend.setAttribute("scale",value);
      cap?.setAttribute("opacity",smooth(value/9));
      anchor.style.visibility="visible";
      base.style.clipPath="inset(100%)";
    },
    release() {
      amount=0;
      base.style.clipPath="";
      anchor.style.visibility="hidden";
    },
  };
}

function openScene() {
  const {opening}=rig;
  installEntrance({id:"xi",revision:1,opening});
  const start=window.__dshsgEntrance;
  if(!start) return;
  // The upright forelock extends above y=0. The opening strokes have
  // 40 px of headroom in v1's fixed viewport. Offset the landing box
  // inversely so the same canvas can move to the unpadded page.
  const inset=40;
  const color=start.attach(base,image,()=>{
    image.style.translate="";
    controller.entrance?.release?.();
    controller.entrance=null;
  },null,"cha_normal.png",opening,"xi",1);
  if(!color) return;
  controller.entrance={color};
  color.style.translate="0 "+inset+"px";
  image.style.translate="0 "+(-inset*100/rig.canvas[1])+"%";
  // v1 fades the entire stage onto a second PNG. The mesh is a single
  // canvas moved from the stage to the page, so fade just the backdrop.
  const stage=color.closest(".dshsg-entrance");
  const backdrop=document.createElement("span");
  backdrop.style.cssText="position:absolute;inset:0;pointer-events:none";
  backdrop.style.background=stage.style.background;
  stage.style.background="none";
  stage.classList.add("mesh-stage");
  stage.prepend(backdrop);
  const fade=new MutationObserver(()=>{backdrop.style.opacity=stage.style.opacity;});
  fade.observe(stage,{attributes:true,attributeFilter:["style"]});
  start.signal.addEventListener("abort",()=>fade.disconnect(),{once:true});
}
