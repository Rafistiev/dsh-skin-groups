import { SkinError, object } from "./package-config.js";

export const PORTRAIT_RIG_V1 = "portrait.rig.v1";
const bad = (field) => { throw new SkinError("invalid-portrait-rig", "Invalid portraitRig: " + field); };
function keys(v, allowed, where) {
  if (!object(v) || Object.keys(v).some(k => !allowed.includes(k))) bad(where);
}
function nums(v, n, where, min = -2048, max = 4096) {
  if (!Array.isArray(v) || v.length !== n || v.some(x => !Number.isFinite(x) || x < min || x > max)) bad(where);
}
function color(v) { if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) bad("color"); }
function list(v,min,max,where) {
  if (!Array.isArray(v) || v.length < min || v.length > max) bad(where);
}
function path(v) {
  if (typeof v !== "string" || v.length < 4 || v.length > 2400 || !/^[mM][mMzZlLhHvVcCsSqQtTaA0-9+eE.,\s-]+$/.test(v)) bad("vector path");
  const n = v.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g) ?? [];
  if (n.length > 256 || n.some(x => !Number.isFinite(+x) || Math.abs(+x) > 8192)) bad("vector coordinates");
}
function face(v) {
  list(v, 0, 64, "face strokes");
  for (const s of v) { list(s,2,2,"face stroke");path(s[0]);nums(s.slice(1),1,"stroke width",.1,30); }
}
export function normalizePortraitRig(raw, schema, base, frames, requires) {
  const required = requires?.includes(PORTRAIT_RIG_V1);
  if (raw === undefined && !required) return;
  if (raw === undefined || !required || schema !== 2 || !base) bad("v1 requires schemaVersion:2, portrait.rig.v1, and a layered portrait");
  if (Buffer.byteLength(JSON.stringify(raw)) > 96 * 1024) bad("configuration exceeds 96 KiB");
  keys(raw, ["version","canvas","eyes","appendage","opening"], "root");
  if (raw.version !== 1 || raw.canvas?.[0] !== 1724 || raw.canvas?.[1] !== 3105 || raw.canvas?.length !== 2 || !Array.isArray(raw.canvas)) bad("v1 canvas is [1724,3105]");
  if (!raw.eyes && !raw.appendage && !raw.opening) bad("declare at least one effect");
  if (raw.eyes !== undefined) {
    const e = raw.eyes;
    keys(e, ["region","closedFile","openingClosedOn","centers","angle","corner","frames"], "eyes");
    const r = e.region;
    keys(r,["x","y","w","h"],"eye patch");
    if ([r.x,r.y,r.w,r.h].some(v => !Number.isInteger(v)) || r.x<0 || r.y<0 || r.w<1 || r.h<1 || r.w*r.h>262144 || r.x+r.w>1724 || r.y+r.h>3105) bad("eye patch bounds");
    if (e.closedFile !== undefined && !frames.includes(e.closedFile)) bad("eyes.closedFile");
    if (e.openingClosedOn !== undefined && (!frames.includes(e.openingClosedOn) || !e.closedFile)) bad("eyes.openingClosedOn");
    nums([e.angle],1,"eye angle",-1.5,1.5);
    list(e.centers,2,2,"eye centers");
    e.centers.forEach(c => {
      nums(c,6,"eye center");const [x,y,side,outer,inner]=c;
      // Original art can crop a few off-aperture search pixels at the patch perimeter.
      if (!Number.isInteger(x)||!Number.isInteger(y)||x<r.x+40||x>=r.x+r.w-40||y<r.y+32||y>=r.y+r.h-32||![1,-1].includes(side)||outer<5||inner<5||outer>58||inner>58) bad("eye center bounds");
    });
    if (e.corner !== undefined) {
      keys(e.corner,["at","shift","clamp","threshold"],"eye corner");
      nums(e.corner.at,2,"corner sample",0,1024);nums(e.corner.clamp,2,"corner clamp",-20,20);
      if(e.corner.at[0]>=r.w||e.corner.at[1]>=r.h||e.corner.clamp[0]>e.corner.clamp[1])bad("corner bounds");
      nums([e.corner.shift,e.corner.threshold],2,"corner shift",-70,20);
    }
    if (!object(e.frames) || !Object.keys(e.frames).length) bad("eyes.frames");
    for (const [name,f] of Object.entries(e.frames)) {
      if (!frames.includes(name)) bad("eyes.frames reference");
      keys(f, ["values","blink","gain"], "eye frame");
      nums(f.values,4,"eye values",-60,60);
      if (f.values[3]<.2||f.values[3]>1.4 || typeof f.blink!=="boolean" || (f.blink&&!e.closedFile)) bad("blink/opening");
      nums([f.gain],1,"gaze gain",0,1);
    }
  }
  if (raw.appendage !== undefined) {
    const a=raw.appendage;
    keys(a,["body","layer","outline","cap","field","hit","exportRegions"],"appendage");
    [a.body,a.layer,a.outline].forEach(path);
    if(a.exportRegions!==undefined){list(a.exportRegions,4,4,"exportRegions");a.exportRegions.forEach(path);}
    nums(a.hit,4,"hit bounds",0,3500);
    if(a.hit[0]>=a.hit[2]||a.hit[1]>=a.hit[3])bad("hit rectangle");
    keys(a.field,["rect","size","curve"],"displacement field");
    nums(a.field.rect,4,"field rect",0,4096);
    nums(a.field.size,2,"map size",1,512);
    if(!a.field.size.every(Number.isInteger)||a.field.rect[2]<1||a.field.rect[3]<1)bad("field dimensions");
    nums(a.field.curve,7,"field curve");
    const [, range, xbend,, factor, lo, hi]=a.field.curve;
    if(range<1||factor<1||Math.abs(xbend)>.5||lo<-.5||hi>.5||lo>hi)bad("field curve bounds");
    if(a.cap!==undefined){
      keys(a.cap,["fill","stroke","strokeColor","gradient","colors"],"cap");
      path(a.cap.fill);path(a.cap.stroke);color(a.cap.strokeColor);
      nums(a.cap.gradient,4,"gradient",0,4096);list(a.cap.colors,3,3,"gradient colors");a.cap.colors.forEach(color);
    }
  }
  if (raw.opening !== undefined) {
    const o=raw.opening;
    keys(o,["lines","faces","fallbackFace","rest","faceInk"],"opening");
    list(o.lines,1,192,"opening line groups");
    let count=0;
    const beams=new Set();
    for (const row of o.lines) {
      list(row,4,5,"opening line group");
      nums(row.slice(0,3),3,"opening timings",0,30);
      if(row[0]>5 || row[1]<.03 || row[1]>5 || row[2]<.1)bad("opening duration or width");
      list(row[3],1,24,"opening paths");row[3].forEach(path);
      count+=row[3].length;
      if(row.length===5){
        if(!Number.isInteger(row[4])||row[4]<0||row[4]>3||beams.has(row[4]))bad("beam index");
        beams.add(row[4]);
      }
    }
    if(count>320)bad("total opening paths");
    color(o.faceInk);face(o.rest);face(o.fallbackFace);
    if(!object(o.faces))bad("opening.faces");
    for(const [name,f] of Object.entries(o.faces)){
      if(!frames.includes(name))bad("opening.faces reference");
      keys(f,["open","closed"],"opening face");face(f.open);face(f.closed);
    }
  }
  return structuredClone(raw);
}
