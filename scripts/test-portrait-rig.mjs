
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { normalizeManifest, readSkinPackage, SkinStore } from "../lib/store.js";
import { zip, unzip } from "../lib/zip.js";

const skin = name => readFileSync(new URL("../skin/" + name, import.meta.url));
const original = skin("whale-maid-ready-for-duty-current.zip");
const upgraded = skin("whale-maid-ready-for-duty-portrait-rig-v1.zip");

test("the old pack stays static; the rig pack preserves every original image", () => {
  const before = readSkinPackage(original), after = readSkinPackage(upgraded);
  assert.equal(before.manifest.portraitRig, undefined);
  assert.equal(after.manifest.portraitRig.version, 1);
  assert.equal(Object.keys(after.manifest.portraitRig.eyes.frames).length, 13);
  assert.deepEqual(after.files, before.files);
});
test("v1 rigs are validated, preserved by export/reimport, and do not change image version on palette edit", t => {
  const dir = mkdtempSync(join(tmpdir(),"portrait-rig-"));
  t.after(() => rmSync(dir,{recursive:true, force:true}));
  const store = new SkinStore(dir);
  const after = readSkinPackage(upgraded);
  const id = store.install(upgraded).id;
  const before = store.revisions(store.read(id));
  store.patchSettings(id,{portraitTiming:{entrance:false}});
  const updated = store.revisions(store.read(id));
  assert.notEqual(updated.revision,before.revision);
  assert.equal(updated.assetRevision,before.assetRevision);
  const output = store.exportPackage(id);
  assert.deepEqual(readSkinPackage(output).manifest.portraitRig, after.manifest.portraitRig);
  assert.deepEqual(readSkinPackage(output).files,after.files);
  assert.deepEqual(readSkinPackage(output).manifest.extensions, after.manifest.extensions);
  assert.equal(readSkinPackage(output).settings.overrides.portraitTiming.entrance,false);
});
test("capability, versions, frame references, canvas, markup and region bounds fail clearly", () => {
  const originalRig = readSkinPackage(upgraded).manifest;
  for (const mutate of [
    p => { delete p.requires; }, p => { p.portraitRig.version = 2; },
    p => { p.portraitRig.opening.lines[0][3][0] = "<path>"; },
    p => { p.portraitRig.eyes.closedFile = "nothere.png"; },
    p => { p.portraitRig.eyes.region.w = 3000; },
    p => { p.portraitRig.canvas = [20,40]; },
  ]) {
    const p = structuredClone(originalRig);
    mutate(p);
    assert.throws(() => normalizeManifest(p), { code:"invalid-portrait-rig" });
  }
  assert.throws(() => normalizeManifest({...originalRig,requires:["portrait.rig.v900"]}),{ code:"unsupported-capability" });
});
test("a single unreadable installed skin does not erase healthy skin records", () => {
  const store = Object.create(SkinStore.prototype), cached=console.warn;
  try {
    store.listIds = () => ["one","two"];
    store.author = id => { if(id === "one") throw Object.assign(Error("fixture"),{code:"EACCES"}); return {id,name:id}; };
    store.readSettings = () => ({ overrides:{} });
    const events=[]; console.warn = text=>events.push(text);
    assert.deepEqual(store.records().map(r=>r.group.id),["two"]);
    assert.match(events[0],/one.*EACCES/);
  } finally { console.warn = cached; }
});
test("failed closed-eye decode can be retried under the original asset URL", async () => {
  const src = readFileSync(new URL("../lib/client.js",import.meta.url),"utf8");
  const start = src.indexOf("    function closedEyePixels(");
  const end = src.indexOf("    function followEyes(",start);
  let attempts=0;
  class Image {
    naturalWidth=1724; naturalHeight=3105;
    decode() { return ++attempts===1 ? Promise.reject(Error("temporary")) : Promise.resolve(); }
  }
  const decode=vm.runInNewContext("("+src.slice(start,end).trim()+")",{
    Image, console:{warn(){}}, assetUrl:()=>"/same", imageMatchesRig:()=>true, eyePixels:()=>({data:"blinking"}),
  });
  const controller={currentGroup:{id:"plain",characters:["closed.png"],portraitRig:{eyes:{closedFile:"closed.png"}}}};
  assert.equal(await decode(controller),undefined);
  assert.equal(await decode(controller),"blinking");
  assert.equal(attempts,2);
  assert.equal(await decode(controller),"blinking");
  assert.equal(attempts,2);
});
