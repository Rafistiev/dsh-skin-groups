// Offline developer preview. There is no runtime importer for the mesh data in v1.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readSkinPackage } from "../../lib/store.js";
import { zip } from "../../lib/zip.js";
import { normalizePortraitRig } from "../../lib/portrait-rig.js";
import entrance from "../../lib/entrance.cjs";

const read = file => readFileSync(new URL(file,import.meta.url));
const source = file => read(file).toString("utf8").replaceAll("\r","");
const inline = value => JSON.stringify(value).replaceAll("<","\\u003c");
const names = ["常态","闭眼笑","自信","坏笑","星星眼","害羞","慌张","嘟嘴","困惑","震惊","发呆","困倦","嫌弃","惊讶","调侃"];
const assets = ["atlas.webp","shoulders.webp","lips.webp","poses.gz"];

export function buildExample() {
  // Pin the layered artwork the mesh and its shoulder mask were fitted to.
  const skin = read("../../skin/whale-maid-ready-for-duty-portrait-rig-v1.zip");
  const digest = createHash("sha256").update(skin).digest("hex");
  if (digest !== "af6d71afd0d6bc3f1a49c627795b6c1cf03872d2f4dcb61ab4e6e41cd7349edc")
    throw Error("Source skin changed. Check the layer registration before building.");
  const {files,manifest:m} = readSkinPackage(skin);
  const controls = JSON.parse(source("model/expressions.json"));
  const opening = JSON.parse(source("model/opening.json"));
  const keys = controls.portraitKeys;
  if (keys.length!==names.length || keys.some((k,i)=>!/^[a-zA-Z_]+$/.test(k)
      || m.characters[i]!=="cha_"+k+".png" || !Object.hasOwn(controls.faces,k)))
    throw Error("The expression keys must match the source PNGs in order");
  if (Object.values(controls.taskFaces).some(name=>!keys.includes(name)))
    throw Error("Task expressions must refer to the skin's portrait keys");

  // Only the opening and appendage are consumed from the v1 renderer here.
  // Tilted eye coordinates must never be applied to the upright head.
  const {version,canvas,appendage}=m.portraitRig;
  const rig=normalizePortraitRig({version,canvas,appendage,opening},m.schemaVersion,
    m.characterBase,m.characters,m.requires);
  const data = new Map(assets.map(name=>[name,read("model/"+name)]));
  const uri = (type,buf) => "data:"+type+";base64,"+buf.toString("base64");
  const resources = Object.fromEntries([...data].map(([name,bytes])=>
    [name,uri(name.endsWith(".gz")?"application/gzip":"image/webp",bytes)]));
  data.set("expressions.json",read("model/expressions.json"));
  data.set("rig.json",Buffer.from(JSON.stringify(rig)));
  data.set("CREDITS.md",read("CREDITS.md"));

  // Only repository sources are executable. Reuse the SVG helpers from
  // the existing export boundary, without embedding the plugin or DSH.
  const client=source("../../lib/client.js");
  const from=client.indexOf("// <portrait-rig>"), to=client.indexOf("// </portrait-rig>");
  if(from<0 || to<=from) throw Error("Missing SVG rig helpers");
  const modules=["motion","render","live","stage","app"].map(name=>
    source("viewer/"+name+".js").replace(/^import .*$/gm,"").replace(/^export /gm,"")
      .replace('new URL("../model/"+file,import.meta.url)',"resources[file]"));
  const script=[
    "const resources="+inline(resources)+",controls="+inline(controls)+",rig="+inline(rig)+";",
    "const names="+inline(JSON.parse(source("viewer/labels.json")))+";",
    entrance.installEntrance.toString(),client.slice(from,to),...modules,
  ].join("\n");
  const parts={
    BASE:uri("image/png",files.get(m.characterBase)),FACE:uri("image/png",files.get("cha_normal.png")),
    SCENES:keys.map((k,i)=>'<option value="'+k+'">'+names[i]+'</option>').join(""),
    VOWELS:[..."AIUEO"].map(v=>"<button>"+v+"</button>").join(""),
    SCRIPT:script,
  };
  const html=source("viewer/index.html").replace(/@([A-Z]+)@/g,(_,key)=>parts[key]);
  return {html,model:zip(data)};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const out=process.argv[2];
  if (!out) throw Error("Provide an output directory outside the source tree");
  const {html,model}=buildExample();
  mkdirSync(out,{recursive:true});
  writeFileSync(join(out,"index.html"),html);
  writeFileSync(join(out,"xi-model-data.zip"),model);
  console.log("Offline viewer and mesh data written to",resolve(out));
}
