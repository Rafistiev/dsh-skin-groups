// Pass an npm pack tarball. Uses a temporary DSH profile and a loopback Messages fixture.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, cpSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const cli = process.env.DSH_BIN ?? join(dirname(process.execPath), "node_modules/@deepseek-ai/dsh/lib/bin.js");
const pkg = JSON.parse(readFileSync("package.json"));
const version = JSON.parse(readFileSync(join(dirname(cli), "../package.json"))).version;
assert.equal(version, pkg.engines.dsh);
const archive = resolve(process.argv[2]);
const sample = resolve("skin/whale-maid-ready-for-duty-portrait-rig-v1.zip");
const campus = process.env.DSH_CAMPUS_DIR;
const work = resolve("node_modules/.skin-test");
mkdirSync(work, { recursive: true });
const home = mkdtempSync(join(work, "web-"));
const profile = join(home, "profiles/web"), modules = join(profile, "node_modules");
const bundle = join(modules, pkg.name);
const screenshot = async (name, target) => {
  if (process.env.SCREENSHOTS) await target.screenshot({ path: join(process.env.SCREENSHOTS, name + ".png") });
};
const reply = "这是本地回归测试的会话回复。";
const model = createServer(async (req, res) => {
  if (!req.url.endsWith("/messages")) { res.writeHead(404).end(); return; }
  let body = "";
  for await (const chunk of req) body += chunk;
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const send = (type, data) => res.write("event: " + type + "\ndata: " + JSON.stringify({ type, ...data }) + "\n\n");
  send("message_start", { message: { id: "msg_fixture", role: "assistant", type: "message",
    content: [], model: JSON.parse(body).model, usage: { input_tokens: 0, output_tokens: 0 } } });
  send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
  send("content_block_delta", { index: 0, delta: { type: "text_delta", text: reply } });
  send("content_block_stop", { index: 0 });
  send("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 0 } });
  send("message_stop");
  res.end();
});
let host, browser, page, timer;
try {
  model.listen(0, "127.0.0.1");
  await once(model, "listening");
  const base = "http://127.0.0.1:" + model.address().port;
  mkdirSync(bundle, { recursive: true });
  execFileSync("tar", ["-xzf", archive, "--strip-components=1", "-C", bundle]);
  const { readSkinPackage } = await import(pathToFileURL(join(bundle, "lib/store.js")));
  const dependencies = { [pkg.name]: pkg.version };
  if (campus) {
    const other = JSON.parse(readFileSync(join(campus, "package.json")));
    assert.equal(other.name, "dsh-one-thu");
    dependencies[other.name] = other.version;
    cpSync(campus, join(modules, other.name), { recursive: true });
  }
  writeFileSync(join(profile, "package.json"), JSON.stringify({
    name: "dsh-profile-web", private: true, dependencies,
    dsh: { profile: { bundles: ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", ...Object.keys(dependencies)] } },
  }));
  writeFileSync(join(profile, "cordis.patch.yml"), [
    "- id: llm-deepseek", "  config: { baseURL: " + JSON.stringify(base) + " }",
    "- id: ui-settings-models", "  config: { credentialOnboarding: false }",
    "- id: ui-settings-general", "  config: { welcomeNoticeVersion: '2026-09-28.1' }",
    "- id: workspace-controller", "  config: { documentsDirectory: " + JSON.stringify(join(home, "documents")) + " }",
    "- insert:", "    - id: skin-test", "      name: ./workspace.mjs",
  ].join("\n"));
  writeFileSync(join(profile, "workspace.mjs"), `
    export const inject = ["workspaceController", "appReady"];
    export function apply(ctx) {
      ctx.effect(() => ctx.appReady.onReady(async () => {
        await ctx.workspaceController.initializeDefault(AbortSignal.timeout(30000));
        console.log("SKIN_WORKSPACE_READY");
      }));
    }`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN|SECRET|PASSWORD|KEY|PROXY|^DSH_|^NODE_/i.test(k)));
  host = spawn(process.execPath, [cli, "web", "--host", "127.0.0.1", "--port", "0", "--no-open"], {
    windowsHide: true, cwd: home, env: { ...env, HOME: home, USERPROFILE: home, DSH_HOME: home,
      DSH_TELEMETRY_DISABLED: "1", DEEPSEEK_BASE_URL: base, DEEPSEEK_API_KEY: "offline-fixture" },
  });
  host.stderr.on("data", data => process.stderr.write(String(data).replace(/https?:\/\/\S+/g, "[URL]")));
  const url = await new Promise((ok, fail) => {
    timer = setTimeout(() => fail(Error("DSH startup timed out")), 90000);
    let output = "";
    const onOutput = data => {
      output += String(data);
      const url = output.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\S*)/)?.[1];
      if (url && output.includes("SKIN_WORKSPACE_READY")) {
        clearTimeout(timer);
        host.stdout.off("data", onOutput);
        host.stdout.resume();
        ok(url);
      }
    };
    host.stdout.on("data", onOutput);
    host.once("exit", code => fail(Error("DSH exited " + code)));
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  console.log("DSH", version, "Chrome", browser.version());
  page = await browser.newPage({ locale: "zh-CN", colorScheme: "dark", viewport: { width: 1800, height: 960 } });
  const errors = [], previews = [];
  page.setDefaultTimeout(30000);
  page.on("pageerror", error => { console.error(error.message); errors.push(error.message); });
  page.on("console", msg => {
    if (msg.type() === "warning" && msg.text().includes("光效线程")) console.warn(msg.text());
  });
  page.on("response", res => {
    if (res.url().includes("/dsh-skin-groups/preview?") && res.request().method() === "GET") previews.push(res.status());
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    // Only the login state is synthetic. No calls to the campus service.
    if (url.pathname === "/api/plugins/one-thu/request") return route.fulfill({
      json: { remembered: true, opened: false, autoLogin: true, loginPaused: true },
    });
    return route.continue();
  });
  const btn = name => page.getByRole("button", { name, exact: true }).first();
  await page.addLocatorHandler(page.getByText("预览版说明", { exact: true }), () => btn("继续").click());
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const editor = page.locator('[contenteditable="true"]:visible,textarea:visible').first();
  await page.getByText("默认工作区", { exact: true }).first().waitFor();
  if (!await editor.isVisible()) {
    await page.getByText("选择工作区", { exact: true }).first().click();
    await page.getByText("默认工作区", { exact: true }).last().click();
  }
  await editor.waitFor();
  await btn("账号菜单").click();
  await page.getByRole("menuitem", { name: "设置" }).click();
  await page.getByText("皮肤组", { exact: true }).first().click();
  const settings = page.locator(".dshsg-page"), upload = settings.locator("input[type=file]");
  const boot = settings.getByRole("switch", { name: "开机动画" });
  assert.equal(await boot.count(), 0);
  await upload.setInputFiles({ name: "empty.zip", mimeType: "application/zip", buffer: Buffer.alloc(0) });
  await settings.getByText(/ZIP 文件为空/).waitFor();
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelector(".dshsg-page")?.textContent.includes("正在检查图片")) {
        window.sawProgress = true;
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  await upload.setInputFiles(sample);
  await btn("导出当前").waitFor();
  assert.equal(await page.evaluate(() => window.sawProgress), true);
  assert.deepEqual(previews, Array(18).fill(200));
  page.once("dialog", dialog => dialog.dismiss());
  const canceled = page.waitForResponse(res => res.request().method() === "DELETE" && res.url().includes("/preview?"));
  await upload.setInputFiles(sample);
  assert.equal((await canceled).status(), 200);
  const download = page.waitForEvent("download");
  await btn("导出当前").click();
  const data = readSkinPackage(readFileSync(await (await download).path()));
  assert.deepEqual(data.files, readSkinPackage(readFileSync(sample)).files);
  const removeStatus = await page.evaluate(async id => {
    const result = await fetch("/dsh-skin-groups/remove", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "../" + id }),
    });
    return [result.status, (await result.json()).code];
  }, data.manifest.id);
  assert.deepEqual(removeStatus, [400, "invalid-id"]);
  await settings.getByRole("combobox", { name: "默认皮肤组" }).selectOption(data.manifest.id);
  const canvas = page.locator("body.dshsg-canvas:not(.dshsg-rgb)");
  await canvas.waitFor();
  const enabled = settings.getByRole("checkbox", { name: "启用皮肤组" });
  await enabled.click();
  await page.locator("body:not(.dshsg-canvas)").waitFor();
  assert.equal(await enabled.isChecked(), false);
  await boot.waitFor();
  await enabled.click();
  await canvas.waitFor();
  assert.equal(await enabled.isChecked(), true);
  const gaze = settings.getByRole("checkbox", { name: "目光跟随" });
  const idle = settings.getByRole("checkbox", { name: "待机动画" });
  const fin = settings.getByRole("checkbox", { name: "局部摆动" });
  const rig = page.locator(".dshsg-backdrop__portrait-pair.is-front .dshsg-tail-anchor");
  const entrance = page.locator(".dshsg-entrance");
  const eyes = page.locator(".dshsg-eye-anchor canvas");
  const breathing = page.locator(".dshsg-breath.is-front");
  const toggle = async (input, checked) => {
    await input.click();
    await page.waitForFunction(([el, value]) => !el.disabled && el.checked === value, [await input.elementHandle(), checked]);
    assert.equal(await input.isChecked(), checked);
  };
  const screenshotSwitch = async name => {
    await boot.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
    await screenshot(name, page);
  };
  await toggle(boot, false);
  await settings.getByText(/下次打开网页时不加载开机动画/).waitFor();
  await screenshotSwitch("entrance-off");
  await toggle(boot, true);
  await screenshotSwitch("entrance-on");
  await toggle(fin, false);
  await rig.waitFor({state:"detached"});
  await toggle(fin, true);
  await rig.waitFor({state:"attached"});
  await toggle(gaze, false);
  await toggle(idle, false);
  await breathing.waitFor({state:"detached"});
  assert.equal(await eyes.count(), 0);
  await toggle(gaze, true);
  await eyes.waitFor({state:"attached"});
  assert.equal(await breathing.count(), 0);
  await toggle(idle, true);
  await breathing.waitFor();
  await screenshot("portrait-settings", page);
  await page.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden" });
  console.log("Import, cancel, export, bind, disable and re-enable passed");
  if (process.env.RIG_ONLY === "1") await exerciseRigIsolation();
  else {
  assert.equal(await entrance.count(), 0);
  // The first frame must be independent of the client's state request. Never let a
  // successful fast response disguise a flash of the host's loading screen.
  let releaseState;
  const paused = new Promise(resolve => { releaseState = resolve; });
  const stateRequest = page.waitForRequest("**/dsh-skin-groups/state?compact=1");
  await page.route("**/dsh-skin-groups/state?compact=1", async route => {
    await paused;
    await route.fallback();
  }, { times: 1 });
  let opening;
  try {
    const response = await page.reload({ waitUntil: "commit" });
    assert.match(await response.text(), /drawEntranceLight/);
    await entrance.locator("canvas[data-paper]").waitFor({ timeout: 5000 });
    await entrance.locator("svg").waitFor({ state: "attached", timeout: 5000 });
    opening = await entrance.elementHandle();
    assert.equal(await opening.getAttribute("data-renderer"), "svg-5");
    // While the state request is paused, sample actual strokes from the worker canvas.
    await page.waitForFunction(stage => {
      const paper = stage.querySelector("canvas[data-paper]");
      if (!paper) return false;
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      ctx.drawImage(paper, 0, 0, 300, 150);
      const pixels = ctx.getImageData(0, 0, 300, 150).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 30) count++;
      return count > 2800;
    }, opening, { timeout: 5000 });
    await stateRequest;
    // A delayed session must still get the two resting eyelids, drawn off-thread.
    await page.waitForFunction(stage => {
      const light = stage.querySelector("canvas:not([data-paper])");
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const k = light.width / parseFloat(light.style.width);
      const x0 = parseFloat(light.style.left), y0 = parseFloat(light.style.top);
      return [[767, 427], [930, 380]].every(([x, y]) => {
        ctx.clearRect(0, 0, 36, 24);
        ctx.drawImage(light, (x - x0 - 18) * k, (y - y0 - 12) * k, 36 * k, 24 * k, 0, 0, 36, 24);
        const data = ctx.getImageData(0, 0, 36, 24).data;
        let bright = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] > 180 && data[i + 3] > 140) bright++;
        return bright > 45;
      });
    }, opening, { timeout: 4000 });
    // Capture the held line art before resuming. PNG encoding can outlast the colour transition.
    await screenshot("boot-lines", page);
    assert.equal(await entrance.getAttribute("data-phase"), "drawing");
    assert.ok(await entrance.evaluate(stage => stage.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2))));
  } finally {
    releaseState();
  }
  const effects = await entrance.evaluate(stage => ({
    elements: stage.querySelectorAll("*").length,
    particles: stage.querySelectorAll("svg circle").length,
    surface: [...stage.querySelectorAll("canvas")].map(c => c.width * c.height).sort((a,b) => b - a)[0],
  }));
  assert.equal(effects.particles, 0, "Particles should share a canvas");
  assert.ok(effects.elements < 200 && effects.surface > 300000 && effects.surface <= 1440 * 900,
    "Unexpected entrance cost " + JSON.stringify(effects));
  const beams = await entrance.locator("svg path[data-beam]").evaluateAll(paths => paths.map(path => {
    const from = path.getPointAtLength(0);
    const length = path.getTotalLength();
    const to = path.getPointAtLength(length);
    const step = path.getPointAtLength(10);
    const matrix = path.getScreenCTM();
    const point = from.matrixTransform(matrix);
    const low = Math.max(...Array.from({length: 101}, (_, i) =>
      path.getPointAtLength(length * i / 100).matrixTransform(matrix).y / innerHeight));
    return { x: point.x * 960 / innerWidth, y: point.y * 540 / innerHeight,
      dx: Math.sign(step.x - from.x), dy: Math.sign(step.y - from.y), end: [to.x, to.y], low };
  }));
  assert.deepEqual(beams.map(b => [Math.round(b.x), Math.round(b.y), b.dx, b.dy]),
    [[0, 382, 1, -1], [960, 185, -1, 1], [0, 33, 1, 1], [960, 266, -1, 1]]);
  assert.ok(beams.every(b => b.low < .86), "A light trail fell below the hair");
  const seams = await entrance.locator("svg path[data-seam]").evaluateAll(paths => paths.map(path => {
    const from = path.getPointAtLength(0), to = path.getPointAtLength(path.getTotalLength());
    const beam = document.querySelector(`.dshsg-entrance [data-beam="${path.dataset.seam}"]`);
    const a = beam.getPointAtLength(beam.getTotalLength() - 1), b = path.getPointAtLength(1);
    const incoming = Math.atan2(from.y - a.y, from.x - a.x);
    const outgoing = Math.atan2(b.y - from.y, b.x - from.x);
    return { start: [from.x, from.y], end: [to.x, to.y], tangent: Math.cos(incoming - outgoing) };
  }));
  assert.deepEqual(seams.map(s => s.start), [[512, 750], [1318, 742], [503, 569], [1293, 430]]);
  assert.ok(seams.every(s => s.tangent > .998), "Light must enter along the tangent of its first stroke");
  assert.deepEqual(beams.map(b => b.end), seams.map(s => s.start));
  assert.ok(seams.every(({ end: [x, y] }) => (x < 650 || x > 1050) && y < 610));
  assert.equal(await breathing.count(), 0);
  await entrance.locator("img").first().waitFor({ state: "attached" });
  assert.ok(await opening.evaluate(el => el.isConnected && el.dataset.phase === "bound"), "Opening must not restart");
  // Sample all four beams and their satellite strands against the actual PNG.
  // Only the last four source pixels may touch the anti-aliased outer contour.
  const crossings = await opening.evaluate(async el => {
    const base = el.querySelector("img");
    await base.decode();
    const canvas = document.createElement("canvas");
    canvas.width = base.naturalWidth;
    canvas.height = base.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(base, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const hits = [];
    for (const beam of el.querySelectorAll("path[data-beam]")) {
      for (const path of [...beam.parentNode.children].slice(0, 3)) {
        const length = path.getTotalLength();
        for (let i = 0; i < length - 4; i += 2) {
          const { x, y } = path.getPointAtLength(i);
          if (x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) continue;
          if (data[(Math.floor(y) * canvas.width + Math.floor(x)) * 4 + 3] > 60) {
            hits.push([beam.dataset.beam, x, y]);
            break;
          }
        }
      }
    }
    return hits;
  });
  assert.deepEqual(crossings, []);
  await entrance.locator("g[data-face]").waitFor({ state: "attached" });
  // Inspect the scheduled strokes without delaying colour reveal or depending on screenshot timing.
  const drawing = await opening.evaluate(stage => {
    const strokes = [...stage.querySelectorAll("[data-face] path")];
    const colour = stage.querySelector("img").parentElement.getAnimations()[0];
    const animations = strokes.map(path => path.getAnimations()[0]);
    const start = Math.min(...animations.map(a => a.startTime));
    return { strokes: strokes.length, colourDelay: colour.startTime - start,
      drawn: animations.filter(a => {
        const frames = a.effect.getKeyframes();
        return parseFloat(frames[0].strokeDashoffset) === 1 && parseFloat(frames.at(-1).strokeDashoffset) === 0
          && a.effect.getTiming().duration >= 200;
      }).length,
      stagger: Math.max(...animations.map(a => a.startTime)) - start,
      back: [...stage.querySelectorAll("[data-ink] path")].filter(path => {
        const bounds = path.getBBox();
        return bounds.y > 450 && (bounds.x + bounds.width < 700 || bounds.x > 1080);
      }).length };
  });
  assert.ok(drawing.strokes > 8 && drawing.strokes === drawing.drawn && drawing.stagger > 80, JSON.stringify(drawing));
  assert.ok(drawing.colourDelay >= 39 && drawing.colourDelay <= 261 && drawing.back >= 22, JSON.stringify(drawing));
  console.log("Progressive SVG", drawing);
  await page.waitForFunction(stage => {
    const color = stage.querySelector("img")?.parentElement;
    const opacity = color && +getComputedStyle(color).opacity;
    return opacity > .15 && opacity < .8;
  }, opening, { timeout: 5500 });
  // Compare the actual worker strokes to a raster of the live vector paths.
  // The reference composite is read only in this test, never by the entrance renderer.
  const traceCheck = await opening.evaluate(async stage => {
    const native = stage.querySelector("svg"), ink = native.querySelector("[data-ink]");
    const base = stage.querySelector("img"), sketch = stage.querySelector("[data-sketch]");
    const w = 1280, h = 1200;
    const vector = native.cloneNode(false);
    vector.setAttribute("viewBox", "222 0 1280 1200");
    vector.setAttribute("width", w);
    vector.setAttribute("height", h);
    vector.append(...["defs", "[data-ink]", "[data-face]"].map(sel => native.querySelector(sel).cloneNode(true)));
    vector.querySelector("[data-ink]").style.removeProperty("opacity");
    const trace = new Image();
    trace.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(vector));
    await trace.decode();
    const copy = document.createElement("canvas");
    copy.width = w; copy.height = h;
    const ctx = copy.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(trace, 0, 0);
    const edges = ctx.getImageData(0, 0, w, h).data;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(sketch, 0, 0, w, h);
    const early = ctx.getImageData(0, 0, w, h).data;
    let common = 0, stable = 0;
    // The face can change with the session. Hair, clothing and ornaments must not shift.
    for (let p = 0; p < w * h; p++) {
      if (early[4 * p + 3] < 145) continue;
      if (p % w > 414 && p % w < 866 && p / w > 240 && p / w < 625) continue;
      common++;
      if (edges[4 * p + 3] > 50) stable++;
    }
    ctx.clearRect(0, 0, w, h);
    const a = base.getBoundingClientRect(), b = sketch.getBoundingClientRect();
    ctx.setTransform(w / b.width, 0, 0, h / b.height, -b.left * w / b.width, -b.top * h / b.height);
    for (const surface of base.parentElement.children) {
      const r = surface.getBoundingClientRect();
      ctx.drawImage(surface, r.left, r.top, r.width, r.height);
    }
    const pixels = ctx.getImageData(0, 0, w, h).data;
    let lines = 0, aligned = 0, exact = 0, warm = 0, cool = 0;
    const reference = new Uint8Array(w * h);
    for (let i = w * 4; i < pixels.length - w * 4; i += 4) {
      for (let k = i; k < i + 4; k++) {
        const delta = Math.abs(pixels[k + 4] - pixels[k - 4]) + Math.abs(pixels[k + w * 4] - pixels[k - w * 4]);
        if (delta > 12) { reference[i / 4] = 1; break; }
      }
    }
    for (let i = w * 4; i < edges.length - w * 4; i += 4) {
      if (edges[i + 3] < 170) continue;
      lines++;
      if (edges[i] - edges[i + 2] > 25) warm++;
      if (edges[i + 2] - edges[i] > 25) cool++;
      if (reference[i / 4]) exact++;
      // Allow four source pixels for the simplification of hair and folds.
      nearby: for (let y = -4; y <= 4; y++) {
        for (let x = -4; x <= 4; x++) {
          if (reference[i / 4 + y * w + x]) { aligned++; break nearby; }
        }
      }
    }
    const ready = +getComputedStyle(ink).opacity === 1 && +getComputedStyle(native).opacity > 0;
    return { ready, drawings: [...vector.querySelectorAll("path")].map(el => el.getAttribute("d")), exact: exact / lines,
      forbidden: stage.querySelectorAll("svg image, svg filter, svg mask, canvas[data-trace]").length,
      sketch: +getComputedStyle(sketch).opacity, common, stable: stable / common,
      w, h, lines, warm, cool, aligned: aligned / lines,
      offset: Math.abs(a.top - b.top) + Math.abs(a.left + a.width / 2 - b.left - b.width / 2) };
  });
  const { drawings } = traceCheck;
  delete traceCheck.drawings;
  assert.equal(traceCheck.ready, true);
  assert.equal(traceCheck.forbidden, 0);
  assert.ok(drawings.length > 60 && traceCheck.exact > .65, JSON.stringify(traceCheck));
  assert.equal(traceCheck.sketch, 0);
  assert.ok(traceCheck.common > 5000 && traceCheck.stable > .95, JSON.stringify(traceCheck));
  assert.deepEqual([traceCheck.w, traceCheck.h], [1280, 1200]);
  assert.ok(traceCheck.warm > 500 && traceCheck.cool > 500, "Lost the colour gradient on the portrait");
  assert.ok(traceCheck.lines > 5000 && traceCheck.aligned > .95 && traceCheck.offset < 1, JSON.stringify(traceCheck));
  console.log("Live portrait trace", traceCheck);
  await screenshot("boot-color", page);
  const registration = await page.waitForFunction(() => {
    const stage = document.querySelector(".dshsg-entrance");
    if (!stage) return { error: "No handoff frame" };
    if (Number(stage.style.opacity) >= .99) return;
    const live = document.querySelector(".dshsg-backdrop__portrait-pair.is-front").portraitBase;
    const a = live.getBoundingClientRect(), b = stage.querySelector("img").getBoundingClientRect();
    const scale = Math.min(a.width / live.naturalWidth, a.height / live.naturalHeight);
    const left = live.dataset.flipped === "true" ? a.left : a.right - scale * live.naturalWidth;
    return { delta: Math.max(Math.abs(left - b.left), Math.abs(a.bottom - b.bottom),
      Math.abs(scale * live.naturalWidth - b.width)) };
  }, undefined, { polling: "raf", timeout: 7000 });
  const handoff = await registration.jsonValue();
  assert.ok(handoff.delta < 1, "Boot alignment: " + JSON.stringify(handoff));
  await entrance.waitFor({ state: "detached", timeout: 7500 });
  await breathing.waitFor();
  await screenshot("boot-end", page);
  // Check the captured SVG after playback so geometry inspection cannot stall the animation.
  assert.equal(new Set(drawings).size, drawings.length, "Repeated SVG path");
  const intersections = await page.evaluate(drawings => {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const cells = new Map(), hits = [], close = new Map();
    // Flatten each subpath separately. A moveto never draws a connecting line.
    for (const [id, d] of drawings.flatMap(d => d.split(/(?=M)/)).entries()) {
      path.setAttribute("d", d);
      const length = path.getTotalLength(), n = Math.ceil(length / 1.5);
      let from = path.getPointAtLength(0);
      for (let i = 0; i < n; i++) {
        const to = path.getPointAtLength((i + 1) * length / n);
        const { x, y } = from, dx = to.x - x, dy = to.y - y;
        from = to;
        const cell = Math.floor(y / 8) * 1000 + Math.floor(x / 8);
        for (let row = -1; row <= 1; row++) for (let col = -1; col <= 1; col++) {
          for (const b of cells.get(cell + row * 1000 + col) ?? []) {
            if (b.id === id && Math.abs(b.i - i) < 2) continue;
            const det = dx * b.dy - dy * b.dx;
            // A near-parallel retrace can look like a thick double stroke without ever crossing.
            if (Math.abs(det) < .3 && Math.min(i, n - i - 1, b.i, b.n - b.i - 1) >= 4 &&
                Math.hypot(b.x - x, b.y - y) < 1.6) {
              const pair = id + "/" + b.id;
              if (!close.has(pair)) close.set(pair, new Set());
              close.get(pair).add(i);
            }
            if (!det) continue;
            const t = ((b.x - x) * b.dy - (b.y - y) * b.dx) / det;
            const u = ((b.x - x) * dy - (b.y - y) * dx) / det;
            if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
            // Two source units allow the round ends of intentional joins to meet.
            if (Math.min(i + t, n - i - t) * length / n <= 2 ||
                Math.min(b.i + u, b.n - b.i - u) * b.step <= 2) continue;
            hits.push({ x, y, id, other: b.id });
          }
        }
        if (!cells.has(cell)) cells.set(cell, []);
        cells.get(cell).push({ id, i, n, step: length / n, x, y, dx, dy });
      }
    }
    for (const [pair, samples] of close) if (samples.size >= 7) hits.push({ pair, count: samples.size });
    return hits;
  }, drawings);
  assert.deepEqual(intersections, [], "Unexpected crossing in the portrait SVG");
  const setEntrance = async checked => {
    // The portrait mounts before DSH has restored the active workspace and its dialogs.
    await editor.waitFor();
    await btn("账号菜单").click();
    await page.getByRole("menuitem", { name: "设置" }).click();
    await page.getByText("皮肤组", { exact: true }).first().click();
    await boot.waitFor();
    assert.equal(await boot.isChecked(), !checked);
    await toggle(boot, checked);
    await page.keyboard.press("Escape");
    await settings.waitFor({ state: "hidden" });
  };
  await setEntrance(false);
  const disabledPage = await page.reload({ waitUntil: "domcontentloaded" });
  assert.doesNotMatch(await disabledPage.text(), /drawEntranceLight|__dshsgEntrance|dshsg-dusk/);
  assert.equal(await page.evaluate(() => "__dshsgEntrance" in window), false);
  await page.locator(".dshsg-backdrop__portrait-pair.is-front").waitFor();
  assert.equal(await entrance.count(), 0);
  await breathing.waitFor();
  await setEntrance(true);
  // Exercise the original SVG path when offscreen transfer isn't available.
  await page.evaluate(() => sessionStorage.setItem("smoke-svg", "1"));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("smoke-svg")) return;
    sessionStorage.removeItem("smoke-svg");
    HTMLCanvasElement.prototype.transferControlToOffscreen = undefined;
  });
  await page.reload({ waitUntil: "commit" });
  await entrance.locator("svg").waitFor({ timeout: 5000 });
  const fallback = await entrance.elementHandle();
  await page.waitForFunction(stage => [...stage.querySelectorAll("[data-beam]")].some(path => {
    const { strokeDashoffset, opacity } = path.parentNode.style;
    return parseFloat(strokeDashoffset) < -.08 && parseFloat(strokeDashoffset) > -.95 && +opacity > .2;
  }), fallback, { timeout: 3500 });
  assert.equal(await entrance.locator("canvas[data-paper]").count(), 0);
  await page.keyboard.press("Enter");
  await entrance.waitFor({ state: "detached", timeout: 1500 });
  await breathing.waitFor();
  // A failed base image must release the screen immediately, before the safety timer.
  const baseURL = url => url.pathname === "/dsh-skin-groups/asset" && url.searchParams.get("kind") === "base";
  await page.route(baseURL, route => route.abort("failed"));
  const broken = page.waitForEvent("requestfailed", request => baseURL(new URL(request.url())));
  await page.reload({ waitUntil: "commit" });
  await entrance.waitFor();
  await broken;
  await entrance.waitFor({ state: "detached", timeout: 3000 });
  await page.unroute(baseURL);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".dshsg-backdrop__portrait-pair.is-front").waitFor();
  assert.equal(await entrance.count(), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await breathing.waitFor();
  assert.equal(await entrance.count(), 0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await entrance.waitFor();
  await page.keyboard.press("Enter");
  await entrance.waitFor({ state: "detached", timeout: 1500 });
  await breathing.waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await entrance.waitFor();
  await page.mouse.click(900, 480);
  await entrance.waitFor({ state: "detached", timeout: 1500 });
  await editor.waitFor();
  await breathing.waitFor();
  console.log("Portrait entrance, reduced motion, handoff, key and click to skip passed", handoff);
  await page.mouse.move(1790, 465);
  await eyes.waitFor();
  await page.waitForTimeout(450);
  const alignment = async () => {
    const error = await eyes.evaluate(el => {
      const box = el.getBoundingClientRect();
      const pair = el.closest(".dshsg-backdrop__portrait-pair");
      const image = pair.portraitBase.portraitExpression;
      const r = image.getBoundingClientRect();
      // Object-fit is resolved before the parent breathes. Measure both axes independently.
      const stretch = pair.getBoundingClientRect().height / pair.offsetHeight;
      const scale = Math.min(r.width / image.naturalWidth, r.height / stretch / image.naturalHeight);
      const left = image.dataset.flipped === "true" ? r.left : r.right - scale * image.naturalWidth;
      return [box.left - left - scale * 704, box.bottom - r.bottom + scale * stretch * (3105 - 496),
        box.width - scale * 302, box.height - scale * stretch * 190];
    });
    assert.ok(error.every(e => Math.abs(e) < 1), "Eye registration error: " + error);
  };
  await alignment();
  // Measure the dark pupils in the actual canvas, independently of the gaze model.
  const pupils = () => eyes.evaluate(el => [[82, 127], [226, 84]].map(([x, y]) => {
    const row = el.getContext("2d").getImageData(x - 16, y - 4, 33, 9).data;
    let total = 0, count = 0;
    for (let p = 0; p < row.length; p += 4) {
      if (row[p + 3] > 170 && row[p] < 44 && row[p + 2] < 100) {
        total += p / 4 % 33;
        count++;
      }
    }
    return total / count;
  }));
  const right = await pupils();
  await screenshot("look-right", page);
  await page.mouse.move(10, 410);
  await page.waitForTimeout(450);
  const left = await pupils();
  assert.ok(right.every((x, i) => x - left[i] > 8), "Pupil positions: " + JSON.stringify({left, right}));
  await screenshot("look-left", page);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await eyes.waitFor({state:"hidden"});
  // A blink is shorter than Playwright's default locator polling interval.
  await page.waitForFunction(() => document.querySelector(".dshsg-eye-anchor canvas")?.style.visibility === "visible",
    undefined, { polling: "raf", timeout: 9000 });
  await eyes.waitFor({state:"hidden",timeout:1500});
  console.log("Eye alignment, gaze, recentering and spontaneous blink passed");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await eyes.waitFor({state:"detached"});
  assert.equal(await rig.count(), 0);
  assert.equal(await breathing.count(), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await breathing.waitFor();
  await eyes.waitFor({ state: "attached" });
  await breathing.evaluate(el => {
    const anim = el.getAnimations().find(item => item.animationName === "dshsg-breathe");
    anim.pause();
  });
  const heights = [];
  for (const offset of [0, .2, .4, .7, .94, 1]) {
    await breathing.evaluate((el, t) => {
      const anim = el.getAnimations().find(item => item.animationName === "dshsg-breathe");
      anim.currentTime = anim.effect.getTiming().duration * t;
    }, offset);
    await screenshot("breath-" + Math.round(offset * 100), page);
    heights.push((await breathing.boundingBox()).height);
    await alignment();
  }
  assert.ok(heights[2] > heights[1] && heights[1] > heights[0] && heights[2] > heights[3] && heights[3] > heights[4]);
  assert.equal(heights.at(-1), heights[0]);
  await breathing.evaluate(el => el.getAnimations().find(item => item.animationName === "dshsg-breathe").play());
  await page.setViewportSize({ width: 1120, height: 1170 });
  await alignment();
  await page.setViewportSize({ width: 1800, height: 960 });
  const range = page.getByRole("slider", { name: "立绘档位" }).first();
  // Sample both lobes, their junction, the short moving section below, and the fixed edges.
  const vectors = await rig.locator("filter").evaluate(async filter => {
    const image = new Image();
    image.src = filter.querySelector("feImage").href.baseVal;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const sample = (x, y) => [...ctx.getImageData(
      (x - filter.x.baseVal.value) * image.width / filter.width.baseVal.value,
      (y - filter.y.baseVal.value) * image.height / filter.height.baseVal.value, 1, 1).data].slice(0, 2);
    return [sample(1614, 1406), sample(1640, 1560), sample(1400, 1640), sample(1490, 1730),
      sample(1580, 1800), sample(1600, 1890), sample(1320, 1640), sample(1590, 2060)];
  });
  assert.ok(vectors.slice(0, 6).every(([dx, dy]) => Math.abs(dx - 128) > Math.abs(dy - 128)),
    "The whole fluke should sway predominantly sideways");
  assert.ok(vectors[0][0] < vectors[1][0] && vectors[1][0] < 128);
  assert.ok(vectors[3][0] < vectors[4][0] && vectors[4][0] < vectors[5][0]);
  assert.ok(vectors[6][0] < 60, "The lobe behind the apron must move freely");
  assert.deepEqual(vectors[7], [128, 128], "The lower tail must stay still");
  assert.equal(await rig.locator('g[id$="-body"]').getAttribute("filter"), null, "Keep the skirt outside the bend filter");
  const tip = await rig.locator("svg").evaluate(el => {
    const p = new DOMPoint(1647, 1560).matrixTransform(el.getScreenCTM());
    return [p.x, p.y];
  });
  await page.mouse.move(...tip);
  const bend = rig.locator("feDisplacementMap");
  const swing = async threshold => page.waitForFunction(([node, n]) =>
    Number(node.getAttribute("scale")) > n, [await bend.elementHandle(), threshold], { timeout: 1800 });
  await swing(40);
  await page.mouse.click(...tip);
  await swing(145);
  await screenshot("tail-flick", page);
  await page.waitForFunction(node => Number(node.getAttribute("scale")) < -88,
    await bend.elementHandle(), { timeout: 1800 });
  await screenshot("tail-return", page);
  assert.equal(await range.inputValue(), "0", "Tail taps must not switch expressions");
  await rig.waitFor({ state: "hidden", timeout: 3800 });
  assert.equal(await rig.evaluate(el => el.parentNode.portraitBase.style.clipPath), "");
  console.log("Tail hover, tap, return and motion preference passed");
  await range.press("ArrowRight");
  await eyes.waitFor({state:"detached"});
  assert.equal(await range.inputValue(), "1");
  await range.press("ArrowLeft");
  await eyes.waitFor({state:"attached"});
  assert.equal(await eyes.count(), 1);
  console.log("Motion preference, idle keyframes and expression changes passed");
  await editor.fill("检查输入区域");
  await editor.press("Enter");
  await page.getByText(reply).first().waitFor({ timeout: 35000 });
  const seat = page.locator("[data-conversation-variant=main] [data-composer-seat]").first();
  const waitForArtwork = async scheme => {
    await page.waitForFunction(index => {
      const bg = document.querySelector(".dshsg-backdrop__background.is-front");
      const portrait = document.querySelector(".dshsg-backdrop__character.is-front");
      return portrait?.naturalWidth && bg?.naturalWidth && new URL(bg.src).searchParams.get("index") === index
        && getComputedStyle(bg).opacity === "1";
    }, scheme === "dark" ? "1" : "0");
  };
  await waitForArtwork("dark");
  for (const width of [1120, 1800]) {
    await page.setViewportSize({ width, height: 960 });
    await screenshot(width === 1800 ? "conversation" : "conversation-narrow", page);
    assert.deepEqual(await seat.evaluate(el => [getComputedStyle(el).backgroundImage, getComputedStyle(el).backgroundColor]),
      ["none", "rgba(0, 0, 0, 0)"]);
  }
  console.log("Offline turn and transparent composer passed");
  const checkSidebar = async (name, leftOpen, rightOpen) => {
    // Width alone doesn't detect a translated column after both sidebars hit their limits.
    await page.waitForFunction(([leftOpen, rightOpen]) => {
      const main = document.querySelector('[data-conversation-content][data-conversation-variant="main"]');
      const frame = main?.closest('[class*="_frame"]');
      const image = document.querySelector(".dshsg-backdrop__portrait-pair.is-front")?.portraitBase;
      if (!frame || !image || !document.querySelector(".dshsg-tail-anchor")) return false;
      const rect = main.getBoundingClientRect(), box = image.getBoundingClientRect();
      const center = (box.left + box.right) / 2;
      const right = parseFloat(getComputedStyle(image).getPropertyValue("--dshsg-panel-width"));
      return (leftOpen ? rect.left > 260 : rect.left < 70)
        && (rightOpen ? rect.right < innerWidth - 250 : rect.right >= innerWidth - 1)
        && Math.abs(rect.right + right - innerWidth) < 1
        && getComputedStyle(frame).backgroundColor === "rgba(0, 0, 0, 0)"
        && center > rect.left + 24 && center < rect.right - 24;
    }, [leftOpen, rightOpen], { timeout: 6000 });
    await alignment();
    await screenshot(name, page);
  };
  await btn("打开右侧边栏").click();
  await checkSidebar("sidebar-both", true, true);
  await btn("收起侧边栏").click();
  await checkSidebar("sidebar-right", false, true);
  await btn("打开侧边栏").click();
  await page.setViewportSize({ width: 1250, height: 960 });
  await checkSidebar("sidebar-narrow", true, true);
  await btn("收起右侧边栏").click();
  await checkSidebar("sidebar-restored", true, false);
  await page.setViewportSize({ width: 1800, height: 960 });
  await checkSidebar("sidebar-wide", true, false);
  console.log("Left and right sidebar toggles, narrow window and portrait restoration passed");
  for (const [name, key] of [["插件", "plugins"], ["自动化任务", "schedule"], ...(campus ? [["清华校园", "campus"]] : [])]) {
    await btn(name).click();
    const panel = page.locator("[data-global-panel]");
    const primary = panel.locator(key === "campus" ? ".ot-account .ot-primary" : "button[class*='_primary']").first();
    await primary.waitFor();
    const track = panel.locator("button[role=switch][aria-checked=true]").first();
    if (key === "plugins") await track.waitFor();
    if (key === "schedule") await panel.getByText("没有已开启的自动化任务").waitFor();
    if (key === "campus") await btn("恢复登录").waitFor();
    const root = panel.locator(":scope > [data-slot=main] > :is(section,main,div)").first();
    assert.equal(await root.evaluate(el => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
    for (const colorScheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme });
      await page.waitForFunction(dark => document.body.hasAttribute("data-ds-dark-theme") === dark, colorScheme === "dark");
      await canvas.waitFor();
      await waitForArtwork(colorScheme);
      await screenshot(key + "-" + colorScheme, page);
      const colors = await primary.evaluate(el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
      assert.deepEqual(colors, key === "campus"
        ? colorScheme === "dark" ? ["rgb(17, 26, 44)", "rgb(232, 240, 255)"] : ["rgb(238, 245, 252)", "rgb(36, 52, 79)"]
        : colorScheme === "dark" ? ["rgb(23, 24, 26)", "rgb(130, 171, 255)"] : ["rgb(255, 255, 255)", "rgb(74, 109, 199)"]);
      if (key === "plugins") {
        const switchColors = await track.evaluate(el => [getComputedStyle(el.firstElementChild).backgroundColor, getComputedStyle(el).backgroundColor]);
        assert.deepEqual(switchColors, colors);
        const offTrack = panel.locator("button[role=switch][aria-checked=false]").first();
        assert.notEqual(await offTrack.evaluate(el => getComputedStyle(el).backgroundColor), colors[1]);
        const custom = await panel.evaluate(el => {
          const button = document.createElement("button");
          button.className = "external_switch";
          button.setAttribute("role", "switch");
          button.setAttribute("aria-checked", "true");
          el.append(button);
          const fill = getComputedStyle(button).backgroundColor;
          button.remove();
          return fill;
        });
        assert.notEqual(custom, colors[1]);
      }
      await page.setViewportSize({ width: 1120, height: 880 });
      await primary.waitFor();
      await screenshot(key + "-" + colorScheme + "-narrow", page);
      assert.deepEqual(await primary.evaluate(el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]), colors);
      await page.setViewportSize({ width: 1800, height: 960 });
      console.log(key, colorScheme, colors);
    }
  }

  if (process.env.RIG_ISOLATION !== "0") await exerciseRigIsolation();
  }
  assert.deepEqual(errors, []);
  async function exerciseRigIsolation() {
    const { zip } = await import("../lib/zip.js");
    const [baseArt,faceArt] = (await page.evaluate(()=>{
      const c=document.createElement("canvas");c.width=1724;c.height=3105;
      const x=c.getContext("2d");
      x.fillStyle="#226687";x.fillRect(655,300,430,600);
      const base=c.toDataURL().split(",")[1];
      x.clearRect(0,0,1724,3105);
      x.fillStyle="#eac068";x.fillRect(750,350,75,60);
      return [base,c.toDataURL().split(",")[1]];
    })).map(data=>Buffer.from(data,"base64"));
    const manifest={
      schemaVersion:2, id:"test-satellite", name:"Synthetic satellite", portraitMode:"layered",
      characterBase:"hull.png", characters:["sensors.png"], requires:["portrait.rig.v1"],
      portraitRig:{version:1,canvas:[1724,3105],opening:{
        lines:[[.1,.65,3,["M655 300H1085V900H655Z"]]],rest:[],faces:{},fallbackFace:[],faceInk:"#aabbcc",
      }},
    };
    const sampleFor = doc => zip(new Map([
      ["manifest.json",Buffer.from(JSON.stringify(doc))],["hull.png",baseArt],["sensors.png",faceArt],
    ]));
    const openSettings = async () => {
      await btn("账号菜单").click();
      await page.getByRole("menuitem",{name:"设置"}).click();
      await page.getByText("皮肤组",{exact:true}).first().click();
      await settings.waitFor();
    };
    const byDefault=settings.getByRole("combobox",{name:"默认皮肤组"});
    await openSettings();
    await byDefault.selectOption("");
    await page.locator("body:not(.dshsg-canvas)").waitFor();
    const addPackage = async doc => {
      const waitFor = endpoint => page.waitForResponse(res=>res.request().method()==="POST"&&res.url().includes(endpoint),{timeout:15000});
      const validation = waitFor("/validate?preview=1");
      await upload.setInputFiles({name:doc.id+".zip",mimeType:"application/zip",buffer:sampleFor(doc)});
      const result=await validation;
      assert.equal(result.status(),200,await result.text());
      await byDefault.locator("option[value="+doc.id+"]").waitFor({state:"attached"});
    };
    await addPackage(manifest);
    const staticDoc={...manifest,id:"test-static-satellite",name:"Static satellite"};
    delete staticDoc.portraitRig;delete staticDoc.requires;
    await addPackage(staticDoc);
    // An installed rig (including the original) cannot start without a binding.
    const response = await page.request.get(url);
    assert.equal((await response.text()).includes("function installEntrance(early)"),false);
    await byDefault.selectOption(staticDoc.id);
    await canvas.waitFor();
    await page.keyboard.press("Escape");
    await page.reload();
    await page.locator('.dshsg-backdrop__character[data-group="test-static-satellite"].is-front').first().waitFor();
    assert.equal(await entrance.count(),0);
    assert.equal(await eyes.count(),0);
    assert.equal(await rig.count(),0);
    await openSettings();
    await byDefault.selectOption(manifest.id);
    await page.locator('img[data-group="test-satellite"].is-front').first().waitFor({state:"attached"});
    await page.keyboard.press("Escape");
    const launchDoc = await page.reload({waitUntil:"commit"});
    assert.match(await launchDoc.text(),/function installEntrance\(early\)/);
    await entrance.waitFor();
    await page.waitForFunction(()=>document.querySelector(".dshsg-entrance")?.dataset.phase==="bound");
    await page.locator('img[data-group="test-satellite"].is-front').first().waitFor({state:"attached"});
    await entrance.click({position:{x:12,y:12}});
    await entrance.waitFor({state:"detached"});
    assert.equal(await eyes.count(),0);
    assert.equal(await rig.count(),0);
    assert.equal(await breathing.count(),0);
    console.log("Unrelated artwork and filenames: opt-in opening; no-binding and static fallback passed");
  }

} catch (error) {
  if (page) await screenshot("failure", page);
  throw error;
} finally {
  clearTimeout(timer);
  await browser?.close();
  if (host && host.exitCode === null && !host.killed) { const exit = once(host, "exit"); host.kill(); await exit; }
  model.closeAllConnections();
  model.close();
  if (dirname(home) === work) rmSync(home, { recursive: true, force: true, maxRetries: 3 });
}
