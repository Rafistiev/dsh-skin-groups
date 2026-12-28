/** 独立 Host、真实 Chromium、全新临时 DSH_HOME；不修改 Desktop 或用户会话。 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { apply } from "../lib/index.js";
import { zip } from "../lib/zip.js";
const { chromium } = await import(pathToFileURL(join(resolve(process.argv[2]), "index.mjs")).href);
const previous = process.env.DSH_HOME;
const home = process.env.DSH_HOME = mkdtempSync(join(tmpdir(), "skin-blank-"));
const cleanups = [], errors = [];
let route, browser;
async function mount() {
  await apply({
    get: name => name === "webServer" ? { register: r => { route = r; return () => { route = null; }; } }
      : name === "agentPresets" ? { presetForSession: () => null }
      : name === "tools" ? { register: () => () => {} } : undefined,
    systemPrompt: { section: () => () => {} },
    effect(fn) { const dispose = fn(); if (typeof dispose === "function") cleanups.push(dispose); },
  });
}
const unmount = () => { for (const off of cleanups.splice(0).reverse()) off(); assert.equal(route, null); };
const server = createServer((req, res) => {
  if (req.url.startsWith("/dsh-skin-groups/") && route) return void route.handler(req, res);
  res.writeHead(200, { "Content-Type": "text/html" }); res.end("<!doctype html><body>");
});
const snapshot = () => {
  const dir = join(home, "skin-groups", "smoke");
  return [readFileSync(join(home, "skin-groups.json")), ...readdirSync(dir).sort().map(f => [f,readFileSync(join(dir, f))])];
};
try {
  await mount();
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  browser = await chromium.launch({ executablePath: process.argv[3] ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  const page = await browser.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.evaluate(() => { window.__ModuleLoader__ = { load(m) { window.skinModule = m; } }; });
  await page.addScriptTag({ content: readFileSync(new URL("../lib/client.js", import.meta.url), "utf8") });
  await page.evaluate(async () => {
    window.cleanup = [];
    window.skinModule.factory(() => ({ createElement() {}, useState() {}, useSyncExternalStore() {} })).apply({
      get() {}, on() { return () => {}; },
      effect(fn) { const off=fn(); if(typeof off === "function") window.cleanup.push(off); },
      slots: { inject(_, fn) {return fn();}, register(meta) {window.c = meta.inject().controller; return () => {}; } },
    });
    await c.load(); c.stopSceneWatch();
  });
  const [png, wide] = (await page.evaluate(() => [1, 2].map(w => {
    const c = document.createElement("canvas"); c.width = w; c.height = 1;
    c.getContext("2d").fillRect(0,0,w,1); return c.toDataURL().split(",")[1];
  }))).map(b => Buffer.from(b,"base64"));
  function skin(version, face = png) {
    const m = { id:"smoke", name:"测试", version, characterBase:"base.png", characters:["face.png"] };
    return zip(new Map([["manifest.json",Buffer.from(JSON.stringify(m))],["base.png",png],["face.png",face]]));
  }
  const released = [];
  page.on("response", res => {
    if (res.request().method() === "DELETE" && res.url().includes("/preview?")) released.push(res.status());
  });
  const install = (data, confirm = true, rejectDecode = false) => page.evaluate(async ({ data, confirm, rejectDecode }) => {
    const real = window.createImageBitmap, stats = { prompt: 0, decoded: 0 };
    window.confirm = () => { stats.prompt++; return confirm; };
    window.createImageBitmap = async blob => {
      if (rejectDecode && stats.decoded === 1) throw new Error("simulated decoder failure");
      const img = await real.call(window,blob); stats.decoded++; return img;
    };
    try {
      window.progress = [];
      const group = await c.importPackage(new File([Uint8Array.from(atob(data), b => b.charCodeAt(0))], "test.zip"), text => window.progress.push(text));
      return { ...stats, version: group?.version ?? null };
    } catch (e) { return { ...stats, error:e.message }; }
    finally { window.createImageBitmap = real; }
  }, {data:data.toString("base64"), confirm, rejectDecode});
  const api = async (path, body) => page.evaluate(async ({path, body}) => {
    const res = await fetch("/dsh-skin-groups/" + path, body ? {method:"POST",body:JSON.stringify(body)} : {});
    return res.json();
  }, {path,body});
  assert.deepEqual((await api("state")).groups, []);
  assert.deepEqual(await install(skin("1")), {prompt:0, decoded:2, version:"1"});
  assert.deepEqual(await page.evaluate(() => window.progress), ["正在校验皮肤包…", "正在检查图片 1/2", "正在检查图片 2/2", "正在保存皮肤组…"]);
  assert.ok((await api("state",{defaultGroup:"smoke",presets:{bound:"smoke",off:"__disabled__"}})).ok);
  assert.ok((await api("settings",{id:"smoke",patch:{portrait:{offsetX:42}}})).ok);
  const old = snapshot();
  assert.deepEqual(await install(skin("2"),false),{prompt:1,decoded:0,version:null});
  assert.deepEqual(snapshot(),old);
  assert.match((await install(skin("2",wide))).error, /画布/);
  assert.deepEqual(snapshot(),old);
  assert.match((await install(skin("2",png.subarray(0,24)))).error,/损坏/);
  assert.deepEqual(snapshot(),old);
  assert.match((await install(skin("2"),true,true)).error,/解码/);
  assert.deepEqual(snapshot(),old);
  assert.deepEqual(released, [200, 200], "取消和解码失败只释放当次令牌");
  assert.deepEqual(await install(skin("2")), {prompt:1,decoded:2,version:"2"});
  // RC.1 的全局面板在切换时复用主槽位。用临时皮肤验证进出、吸顶标题和第三方内容。
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(async () => {
    await window.c.load();
    const root = document.createElement("div");
    root.id = "root";
    root.innerHTML = `
      <main data-global-panel><div data-slot="main" data-plugin="@deepseek-ai/dsh-client-ui-plugin-manager"></div></main>
      <section data-conversation-variant="main">
        <div data-plugin="@deepseek-ai/dsh-client-ui-chat">
          <div data-variant="think" data-expanded><div data-open><div data-disclosure-header>思考</div></div></div>
          <div data-variant="think"><div><div data-disclosure-header>收起</div></div></div>
          <div data-variant="tool" data-expanded><div data-open><div data-disclosure-header>工具</div></div></div>
        </div>
        <div data-plugin="external">
          <div data-variant="think" data-expanded><div data-open><div data-disclosure-header>外部</div></div></div>
        </div>
      </section>`;
    document.body.append(root);
  });
  await page.addStyleTag({content: "[data-disclosure-header]{background:rgb(40,50,60)} [data-expanded] [data-disclosure-header]{position:sticky;top:0}"});
  const opacity = () => page.evaluate(() => getComputedStyle(window.c.backdrop).opacity);
  assert.equal(await opacity(), "0", "进入插件管理时隐藏皮肤");
  await page.locator("#root [data-slot=main]").evaluate(el => { el.dataset.plugin = "@deepseek-ai/dsh-client-ui-schedule"; });
  assert.equal(await opacity(), "1", "离开插件管理时恢复皮肤");
  const headers = await page.locator("#root [data-disclosure-header]").evaluateAll(nodes =>
    nodes.map(node => [getComputedStyle(node).backgroundColor, getComputedStyle(node).position]));
  const fill = "rgb(40, 50, 60)";
  assert.deepEqual(headers, [["rgba(0, 0, 0, 0)", "sticky"], [fill, "static"], [fill, "sticky"], [fill, "sticky"]]);
  await page.evaluate(() => window.cleanup.reverse().forEach(off=>off()));
  unmount(); await mount();
  const after = await api("state");
  assert.deepEqual(after.state.presets, {bound:"smoke",off:"__disabled__"});
  assert.equal(after.groups[0].version,"2"); assert.equal(after.state.defaultGroup,"smoke");
  assert.equal((await api("settings?id=smoke")).settings.overrides.portrait.offsetX,42);
  assert.equal((await api("state",{enabled:false})).state.enabled,false);
  assert.deepEqual(errors,[]);
  console.log("隔离浏览器与插件 Host 通过：空白、新建、同 ID 取消、尺寸不符、损坏图、模拟解码失败、确认替换、插件重载、个人设置保留、插件页退场与恢复、思考标题范围、禁用。");
} finally {
  await browser?.close(); server.closeAllConnections(); server.close(); if(route) unmount();
  if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous;
  rmSync(home,{recursive:true,force:true});
}
