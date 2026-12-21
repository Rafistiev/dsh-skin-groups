// Offline differential against pinned original author artwork and renderer.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { readSkinPackage } from "../lib/store.js";
const ref=process.argv[2];
assert.ok(ref,"Usage: node scripts/compare-portrait-renderer.mjs <original checkout>");
const sha="da4a930ca6154d483dc56878de608d303d678b02";
const previous=execFileSync("git",["-C",ref,"show",sha+":lib/client.js"],{encoding:"utf8"});
const changed=readFileSync(new URL("../lib/client.js",import.meta.url),"utf8");
function code(text){
  const a=text.indexOf("    // <portrait-life>"), b=text.indexOf("    // </portrait-life>",a);
  assert.ok(a>=0&&b>a);
  return text.slice(a,b);
}
const collect=(source,what)=>"(()=>{"+code(source)+";return "+what+";})()";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright-core");
const pack=readSkinPackage(readFileSync(new URL("../skin/whale-maid-ready-for-duty-portrait-rig-v1.zip",import.meta.url)));
const rig=pack.manifest.portraitRig;
const url=file=>"data:image/png;base64,"+pack.files.get(file).toString("base64");
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage();
  await page.addScriptTag({content:"window.oldPainting="+collect(previous,"{eyePainter,eyePixels,EYE_ART,portraitRig}")+";window.newPainting="+collect(changed,"{eyePainter,eyePixels,portraitRig}")});
  const summary=await page.evaluate(async({rig,textures,closed,base})=>{
    const old=window.oldPainting,next=window.newPainting;
    async function decode(src){const image=new Image(); image.src=src; await image.decode();return image;}
    function canvas(){return document.createElement("canvas");}
    const closedImage=await decode(closed), a=old.eyePixels(closedImage).data,b=next.eyePixels(closedImage,rig.eyes).data;
    let mismatches=0,frames=0;
    const position=[[0,0,0],[6,0,0],[-6,2,0],[2,-3,.45],[0,0,.8],[0,0,1]];
    for(const [file,source] of Object.entries(textures)){
      const image=await decode(source), oldOutput=canvas(), newOutput=canvas();
      const oldPaint=old.eyePainter(oldOutput,image,old.EYE_ART[file.slice(4,-4)]);
      const newPaint=next.eyePainter(newOutput,image,rig.eyes,rig.eyes.frames[file]);
      for(const [x,y,blink] of position){
        oldPaint(x,y,blink,a); newPaint(x,y,blink,b);
        const read=c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data;
        const av=read(oldOutput),bv=read(newOutput);
        if(av.length!==bv.length||av.some((v,i)=>v!==bv[i]))mismatches++;
        frames++;
      }
    }
    const oldTail=old.portraitRig(base,null,"test-");
    const newTail=next.portraitRig(base,null,"test-",rig);
    const serializer=new XMLSerializer();
    const warpMarkup = [-15,0,60,140].every(amount=>{
      for(const t of [oldTail,newTail])t.bend.setAttribute("scale",amount);
      return serializer.serializeToString(oldTail.svg)===serializer.serializeToString(newTail.svg);
    });
    return {frames,mismatches,warpMarkup};
  },{rig, textures:Object.fromEntries(Object.keys(rig.eyes.frames).map(name=>[name,url(name)])),closed:url(rig.eyes.closedFile),base:url(pack.manifest.characterBase)});
  assert.deepEqual(summary,{frames:78,mismatches:0,warpMarkup:true});
  console.log("Pinned author per-frame eye pixels and displacement/clip SVG are identical:",summary);
}finally{await browser.close()}
