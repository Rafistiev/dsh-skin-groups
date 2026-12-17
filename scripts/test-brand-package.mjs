import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSkinPackage, SkinStore } from "../lib/store.js";
import { zip, unzip } from "../lib/zip.js";
import { staticSvgSize } from "../lib/brand-config.js";
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M0 0 L24 24 Z" fill="#082dff"/></svg>';
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/mX8AAAAASUVORK5CYII=", "base64");
const skin = {schemaVersion:2,id:"brand-fixture",name:"Brand",brand:{mark:"brand/a.svg",greetings:["甲","乙"]}};
const pack = (manifest, assets) => zip(new Map([["manifest.json",Buffer.from(JSON.stringify(manifest))], ...assets]));
const good = pack(skin,[["brand/a.svg",Buffer.from(svg)]]);
assert.deepEqual(staticSvgSize(Buffer.from(svg),"brand/a.svg"),[24,24]);
for (const bad of [
  svg.replace("<path", "<script>alert(1)</script><path"),
  svg.replace("<path", "<path onload='bad()'"),
  svg.replace("<path", "<path style='fill:url(https://example.invalid/test)'"),
  svg.replace("#082dff", "url(#known)"),
  svg.replace("<path", "<image href='https://example.invalid/test'/><path"),
  svg.replace("<path", "<foreignObject/><path"),
  svg.replace("M0", "M&#48;"),
  '<?xml version="1.0"?>'+svg,
  '<!DOCTYPE svg []>'+svg,
]) assert.throws(() => readSkinPackage(pack(skin,[["brand/a.svg",Buffer.from(bad)]])), /静态 SVG/);
for (const mark of ["https://example.invalid/a.svg","../a.svg","C:/a.svg","brand/ambiguous.webm"]) {
  assert.throws(() => readSkinPackage(pack({...skin,brand:{mark}},[])), /PNG 或静态 SVG/);
}
assert.deepEqual(readSkinPackage(good).manifest.characters,[]);
assert.equal(readSkinPackage(pack({schemaVersion:2,id:"background-only",name:"Background",backgrounds:["a.png"]},[["a.png",png]])).manifest.backgrounds.length,1);
assert.throws(()=>readSkinPackage(pack({schemaVersion:2,id:"empty",name:"Empty"},[])), /必须包含/);
assert.throws(()=>readSkinPackage(pack({...skin,settings:1},[["brand/a.svg",Buffer.from(svg)]])),/未知顶层字段/);
const temporary = mkdtempSync(join(tmpdir(),"dshsg-brand-"));
try {
  const store = new SkinStore(temporary);
  const candidate = store.preview(good);
  assert.equal(candidate.preview.files[0].mime,"image/svg+xml");
  assert.equal(store.previewFile(candidate.preview.id,0).bytes.toString(),svg);
  assert.equal(store.commitPreview(candidate.preview.id,{sizes:[[24,24]]}).id,skin.id);
  assert.equal(store.resolveAsset(skin.id,"character",0),null);
  assert.equal(store.resolveAsset(skin.id,"brand-mark",0).bytes.toString(),svg);
  assert.equal(store.resolveAsset(skin.id,"brand-mark",1),null);
  store.patchSettings(skin.id,{brand:{showPreview:true,greetings:["保留这句"]}});
  assert.deepEqual(store.read(skin.id).brand.greetings,["保留这句"]);
  assert.throws(()=>store.patchSettings(skin.id,{brand:{mark:"brand/priv.svg"}}),/PNG 或静态 SVG/);
  const current=readSkinPackage(store.exportPackage(skin.id,"current"));
  assert.equal(current.settings.overrides.brand.showPreview,true);
  assert.deepEqual(current.settings.overrides.brand.greetings,["保留这句"]);
  const author=readSkinPackage(store.exportPackage(skin.id,"author"));
  assert.deepEqual(author.manifest.brand.greetings,["甲","乙"]);
  assert.equal(author.settings,undefined);
  writeFileSync(join(temporary,skin.id,"brand","a.svg"),svg.replace("<path","<script/><path"));
  assert.equal(store.resolveAsset(skin.id,"brand-mark",0),null);
} finally { rmSync(temporary,{recursive:true,force:true}); }
console.log("品牌包校验、危险 SVG 阻断、无立绘、预检、按组保存、资产路由和回导通过");
