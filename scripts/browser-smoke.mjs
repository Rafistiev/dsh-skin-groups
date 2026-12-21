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
const sample = resolve("skin/whale-maid-ready-for-duty-current.zip");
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
  await enabled.click();
  await canvas.waitFor();
  assert.equal(await enabled.isChecked(), true);
  await page.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden" });
  console.log("Import, cancel, export, bind, disable and re-enable passed");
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
      if (!frame || !image) return false;
      const rect = main.getBoundingClientRect(), box = image.getBoundingClientRect();
      const center = (box.left + box.right) / 2;
      const right = parseFloat(getComputedStyle(image).getPropertyValue("--dshsg-panel-width"));
      return (leftOpen ? rect.left > 260 : rect.left < 70)
        && (rightOpen ? rect.right < innerWidth - 250 : rect.right >= innerWidth - 1)
        && Math.abs(rect.right + right - innerWidth) < 1
        && getComputedStyle(frame).backgroundColor === "rgba(0, 0, 0, 0)"
        && center > rect.left + 24 && center < rect.right - 24;
    }, [leftOpen, rightOpen], { timeout: 6000 });
    assert.equal(await page.locator(".dshsg-entrance,.dshsg-tail-anchor,.dshsg-eye-anchor").count(),0);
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
  assert.deepEqual(errors, []);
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
