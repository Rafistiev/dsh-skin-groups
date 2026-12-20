// Development tool. Reuse Chrome and playwright-core from the browser smoke tests.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { readSkinPackage } from "../lib/store.js";
import { entranceLines } from "../lib/entrance.cjs";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const [output, expression = "cha_normal.png"] = process.argv.slice(2);
if (!output?.endsWith(".svg")) throw Error("Usage: node scripts/export-portrait.mjs output.svg [cha_normal.png]");
const { manifest, files } = readSkinPackage(readFileSync(new URL("../skin/whale-maid-ready-for-duty-current.zip", import.meta.url)));
assert.ok(manifest.characters.includes(expression));
const uri = name => "data:image/png;base64," + files.get(name).toString("base64");
const code = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");
const part = name => code.split("// <portrait-" + name + ">")[1].split("// </portrait-" + name + ">")[0];
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: part("life") });
  const { text, count, delta, first } = await page.evaluate(async ([base, face, entranceLines]) => {
    const { svg } = portraitRig(base, face, "mingyue-");
    svgNode(svg, "title").textContent = "汐 · 鲸鱼女仆";
    svgNode(svg, "desc").textContent = "汐立绘包 Rafistev https://www.xiaoheihe.cn/app/bbs/link/195389905 · 角色原型「溟月」上善无形 https://space.bilibili.com/4456176 · 二创 ZipZipPipe https://space.bilibili.com/4168597 · 原图分层、路径描线及尾鳍位移图 · CC BY-NC-SA 4.0 https://creativecommons.org/licenses/by-nc-sa/4.0/";
    const lines = svgNode(svg, "g", { id: "line-art", display: "none", fill: "none", stroke: "#b4ddff" });
    for (const [, , width, paths] of entranceLines) {
      for (const d of paths) svgNode(lines, "path", { d, "stroke-width": width });
    }
    const text = new XMLSerializer().serializeToString(svg);
    const blob = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    const canvas = document.createElement("canvas");
    canvas.width = 1724; canvas.height = 3105;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    async function draw(src) {
      const image = new Image();
      image.src = src;
      await image.decode();
      ctx.drawImage(image, 0, 0);
    }
    await draw(base);
    await draw(face);
    const pixels = () => ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const original = pixels();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    await draw(blob);
    URL.revokeObjectURL(blob);
    const copy = pixels();
    let count = 0, delta = 0, first;
    for (let i = 0; i < original.length; i += 4) {
      let diff = 0;
      for (let k = i; k < i + 4; k++) diff = Math.max(diff, Math.abs(original[k] - copy[k]));
      if (!diff) continue;
      count++;
      first ??= [i / 4 % canvas.width, Math.floor(i / 4 / canvas.width)];
      delta = Math.max(delta, diff);
    }
    return { text, count, delta, first };
  }, [uri(manifest.characterBase), uri(expression), entranceLines]);
  console.log(expression, { count, delta, first });
  assert.equal(count, 0, "Layered SVG differs from the source composite");
  writeFileSync(output, text);
} finally { await browser.close(); }
