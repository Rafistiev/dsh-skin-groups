/** 会话布局联动回归；使用控制器测量输入，不将桩环境当成视觉验收。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClientHarness } from "./helpers/client.mjs";

const source = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");
const group = { id: "a", name: "a", frameCount: 1, characters: ["a.png"], backgrounds: [], tokens: {}, presentation: {} };
let pass = 0, fail = 0;
async function test(name, run) {
  try { await run(); pass++; console.log("  ok   " + name); }
  catch (error) { fail++; console.error("  FAIL " + name + " — " + error.stack); }
}
function content(left = 280, right = 1100, options = {}) {
  return {
    left, right, hidden: false, session: "", ...options,
    matches: (selector) => selector === "[data-conversation-content]",
    closest() { return this.hidden || this.embedded ? {} : null; },
    getBoundingClientRect() { return { left: this.left, right: this.right, width: this.right - this.left, height: 800 }; },
    getAttribute() { return this.session; },
    querySelector() { return this.columns?.[0] ?? null; },
    querySelectorAll() { return this.columns ?? []; },
  };
}
async function fixture({ open = false } = {}) {
  const mutations = [], resizes = [], listeners = new Set(), resizeListeners = new Set();
  const rightbar = { isExpanded: () => open, mounted: { subscribe(fn) { rightbar.changed = fn; return () => {}; } } };
  class MutationObserver {
    constructor(fn) { this.notify = fn; mutations.push(this); }
    observe() {} disconnect() { this.disconnected = true; }
  }
  class ResizeObserver {
    constructor(fn) { this.notify = fn; resizes.push(this); }
    observe(node) { this.target = node; this.disconnected = false; }
    disconnect() { this.target = null; this.disconnected = true; }
  }
  const h = await createClientHarness({ source, animationFrames: true,
    payload: { state: { defaultGroup: "a" }, groups: [group] }, services: { sidebarRight: rightbar },
    windowOverrides: { MutationObserver, ResizeObserver,
      addEventListener: (name, fn) => { listeners.add(fn); if (name === "resize") resizeListeners.add(fn); },
      removeEventListener: (name, fn) => { listeners.delete(fn); if (name === "resize") resizeListeners.delete(fn); } } });
  let nodes = [];
  h.documentStub.querySelectorAll = (selector) => selector === "[data-conversation-content]" ? nodes : [];
  const flush = () => { const frames = [...h.frames.values()]; h.frames.clear(); frames.forEach((fn) => fn(0)); };
  const c = h.controller;
  return { ...h, c, mutations, resizes, listeners, flush,
    show(...next) { nodes = next; c.syncConversationAnchor(); flush(); },
    move(node, left, right = 1100) { node.left = left; node.right = right; resizes[0].notify(); flush(); },
    resize(width, height = 800) {
      h.windowStub.innerWidth = width; h.windowStub.innerHeight = height;
      resizeListeners.forEach((fn) => fn());
    },
    shift: () => Number.parseFloat(c.backdrop.style.props["--dshsg-conversation-shift-x"]),
    setOpen(value) { open = value; rightbar.changed(); flush(); } };
}

await test("左栏收起、展开及连续拖宽，两种方向都跟随会话中心且不累计漂移", async () => {
  const h = await fixture();
  try {
    const node = content(); h.show(node); assert.equal(h.shift(), 0);
    for (const direction of [false, true]) {
      h.c.state.layout = { a: { flipped: direction } }; h.c.applyPresentation({});
      const state = JSON.stringify(h.c.state), image = h.c.layers.character.children[0];
      const layout = JSON.stringify(image.style.props);
      for (const left of [0, 56, 264, 300, 340, 420, 280, 0, 280]) {
        h.move(node, left);
        assert.equal(h.shift(), (left - 280) / 2);
        assert.equal(JSON.stringify(image.style.props), layout);
        assert.equal(JSON.stringify(h.c.state), state);
      }
      assert.equal(h.c.layers.character.style.transform, "translate3d(0px,0px,0)");
      assert.equal(h.c.layers.background.style.transform, undefined);
      assert.equal(h.c.veil.style.transform, undefined);
    }
  } finally { h.dispose(); }
});

await test("窗口加宽时扣除视口中心变化，保留现有 vw 布局而不重复补偿", async () => {
  const h = await fixture();
  try {
    const node = content(); h.show(node);
    h.windowStub.innerWidth = 2560;
    h.move(node, 280, 2560); assert.equal(h.shift(), 0);
    h.move(node, 420, 2560); assert.equal(h.shift(), 70);
    h.windowStub.innerWidth = 900;
    h.move(node, 0, 900); assert.equal(h.shift(), -140);
  } finally { h.dispose(); }
});

await test("切会话、切组和重新启用保留零点，新根承接当前位移，旧根冻结", async () => {
  const h = await fixture();
  try {
    h.show(content()); const old = h.c.backdrop;
    h.show(content(420)); assert.equal(h.shift(), 70);
    h.c.applyGroup({ ...group, id: "b" }); h.flush(); assert.equal(h.shift(), 70);
    h.c.teardown(); h.c.applyGroup(group); h.flush(); assert.equal(h.shift(), 70);
    h.show(content(0)); assert.equal(h.shift(), -140);
    assert.equal(old.style.props["--dshsg-conversation-shift-x"], "70px");
  } finally { h.dispose(); }
});

await test("过滤后台、右栏、嵌入及其他会话，不用隐藏或零宽区域建立基准", async () => {
  const h = await fixture();
  try {
    h.c.sessionId = () => "main";
    const main = content(280, 1100, { session: "main" });
    h.show(content(0, 0), content(0, 1100, { hidden: true }), content(700, 1100, { embedded: true }),
      content(420, 1100, { session: "other" }), main);
    assert.equal(h.resizes[0].target, main); assert.equal(h.shift(), 0);
    const next = content(0, 1100, { session: "main" }); h.show(next);
    assert.equal(h.resizes[0].target, next); assert.equal(h.shift(), -140);
  } finally { h.dispose(); }
});

await test("初始右栏展开时暂缓基准；隐藏期间拖动后，归位使用最新会话中心", async () => {
  const h = await fixture({ open: true });
  try {
    const node = content(0, 650); h.show(node);
    assert.equal(h.c.conversationAnchorInset, undefined);
    node.left = 280; node.right = 1100; h.setOpen(false); assert.equal(h.shift(), 0);
    h.setOpen(true); h.move(node, 0, 650); assert.equal(h.shift(), 0);
    node.right = 1100; h.setOpen(false); assert.equal(h.shift(), -140);
    assert.equal(h.c.layers.character.style.transform, "translate3d(0px,0px,0)");
    assert.equal(h.c.layers.character.style.props["--dshsg-motion-duration"], "600ms");
  } finally { h.dispose(); }
});

await test("同帧拖动合并采样，正文变更不重新扫描，卸载取消观察与待执行帧", async () => {
  const h = await fixture();
  const node = content(); h.show(node);
  for (let i = 0; i < 20; i++) { node.left = 300 + i; h.resizes[0].notify(); }
  assert.equal(h.frames.size, 1); h.flush(); assert.equal(h.shift(), 19.5);
  h.mutations[0].notify([{ type: "childList", addedNodes: [{ matches: () => false }], removedNodes: [] }]);
  assert.equal(h.frames.size, 0);
  node.left = 420; h.resizes[0].notify(); assert.equal(h.frames.size, 1);
  const root = h.c.backdrop, saved = root.style.props["--dshsg-conversation-shift-x"];
  h.dispose(); assert.equal(h.frames.size, 0);
  assert.ok(h.resizes[0].disconnected && h.mutations.every((item) => item.disconnected));
  assert.equal(h.listeners.size, 0); assert.equal(h.c.syncConversationAnchor, null);
  h.resizes[0].notify(); h.flush(); assert.equal(root.style.props["--dshsg-conversation-shift-x"], saved);
});

function stageContent(left = 0, right = 1000, leftGap = 200, rightGap = leftGap) {
  const node = content(left, right);
  node.gaps = { left: leftGap, right: rightGap };
  node.reads = 0;
  node.columns = [{
    closest: (selector) => selector === "[data-conversation-content]" ? node : null,
    getBoundingClientRect() {
      node.reads++;
      const left = node.left + node.gaps.left, right = node.right - node.gaps.right;
      return { left, right, width: right - left, height: 800 };
    },
  }];
  return node;
}

await test("同一宽度下侧栏平移也会临时缩放和限位，恢复后不改写两侧构图", async () => {
  const h = await fixture();
  try {
    const node = content(0, 1100);
    const image = h.c.layers.character.children[0];
    image.offsetWidth = 400; image.onload();
    h.show(node);
    for (const flipped of [false, true]) {
      h.c.state.layout = { a: { flipped } };
      h.c.applyPresentation({});
      const saved = JSON.stringify(h.c.state);
      h.move(node, 0, 1100);
      const initial = h.shift();
      h.move(node, 740, 1100);
      assert.equal(Number(h.c.backdrop.style.props["--dshsg-conversation-fit"]), 360 * .82 / 400);
      const center = (flipped ? 222 : 878) + h.c.currentPortraitLayout.offsetX + h.shift();
      assert.ok(center >= 740 && center <= 1100);
      h.move(node, 0, 360);
      const translated = (flipped ? 222 : 878) + h.c.currentPortraitLayout.offsetX + h.shift();
      assert.ok(translated >= 0 && translated <= 360);
      assert.equal(Number(h.c.backdrop.style.props["--dshsg-conversation-fit"]), 360 * .82 / 400);
      h.move(node, 0, 1100);
      assert.equal(h.c.backdrop.style.props["--dshsg-conversation-fit"], "1");
      assert.equal(h.shift(), initial);
      assert.equal(JSON.stringify(h.c.state), saved);
    }
  } finally { h.dispose(); }
});

await test("舞台只由真实窗口尺寸变化触发，正文／侧栏布局及相同尺寸通知不启动检测", async () => {
  const h = await fixture();
  try {
    const node = stageContent(0, 1000, 60); h.show(node);
    assert.equal(node.reads, 0); assert.equal(h.c.portraitMotion.hidden, false);
    h.move(node, 100, 1000); h.setOpen(true); h.setOpen(false);
    h.resize(1100); h.flush();
    assert.equal(node.reads, 0); assert.equal(h.c.viewportStage, undefined);
    h.resize(1000); h.flush(); assert.equal(node.reads, 0);
    h.flush(); assert.equal(node.reads, 1); assert.equal(h.c.portraitMotion.hidden, true);
    assert.equal(h.frames.size, 0);
  } finally { h.dispose(); }
});

await test("120／180 双阈值与边界，隐藏后放大窗口仍能测量并平滑归位", async () => {
  const h = await fixture();
  try {
    const node = stageContent(); h.show(node);
    const state = JSON.stringify(h.c.state);
    let width = 1000;
    for (const [gap, hidden] of [[120, false], [119, true], [120, true], [179, true], [180, false], [150, false]]) {
      node.gaps.right = gap; h.resize(width++); h.flush(); h.flush();
      assert.equal(h.c.portraitMotion.hiddenBy.has("viewport-stage"), hidden, `gap=${gap}`);
      assert.equal(h.c.viewportStage.width, gap);
      assert.equal(h.c.layers.character.style.props["--dshsg-motion-duration"], hidden ? "1000ms" : "600ms");
      assert.equal(h.frames.size, 0);
    }
    assert.equal(JSON.stringify(h.c.state), state);
    assert.equal(h.c.layers.background.style.transform, undefined);
    assert.equal(h.c.veil.style.transform, undefined);
  } finally { h.dispose(); }
});

await test("舞台按人物所在侧测量，扣除侧栏且裁到视口，不读取人物退场坐标", async () => {
  const h = await fixture();
  try {
    const node = stageContent(280, 1000, 80, 200); h.show(node);
    h.resize(1000); h.flush(); h.flush();
    assert.equal(h.c.viewportStage.left, 80); assert.equal(h.c.viewportStage.right, 200);
    assert.equal(h.c.portraitMotion.hidden, false);
    h.c.state.layout = { a: { flipped: true } }; h.c.applyPresentation({});
    h.resize(1000, 700); h.flush(); h.flush();
    assert.equal(h.c.viewportStage.width, 80); assert.equal(h.c.portraitMotion.hidden, true);
    node.left = -30; node.gaps.left = 200;
    h.resize(1000, 701); h.flush(); h.flush();
    assert.equal(h.c.viewportStage.width, 170); assert.equal(h.c.portraitMotion.hidden, true);
    node.gaps.left = 220;
    h.resize(1000, 702); h.flush(); h.flush(); assert.equal(h.c.portraitMotion.hidden, false);
  } finally { h.dispose(); }
});

await test("右栏展开时缩放暂缓判断，关闭后补测最新舞台，隐藏原因互不覆盖", async () => {
  const h = await fixture({ open: true });
  try {
    const node = stageContent(0, 700, 40); h.show(node);
    h.resize(1000); h.flush(); h.flush();
    assert.equal(node.reads, 0); assert.equal(h.frames.size, 0);
    node.right = 1000; node.gaps.right = 200;
    h.setOpen(false); assert.equal(node.reads, 1); assert.equal(h.c.portraitMotion.hidden, false);
    node.gaps.right = 60; h.resize(1001); h.flush(); h.flush();
    assert.equal(h.c.portraitMotion.hidden, true);
    h.setOpen(true); node.gaps.right = 200;
    h.resize(1002); h.flush(); h.flush();
    assert.equal(h.c.portraitMotion.hiddenBy.has("viewport-stage"), true);
    h.setOpen(false); assert.equal(h.c.portraitMotion.hidden, false);
    h.c.portraitMotion.setHidden("other", true);
    node.gaps.right = 60; h.resize(1003); h.flush(); h.flush();
    node.gaps.right = 200; h.resize(1004); h.flush(); h.flush();
    assert.equal(h.c.portraitMotion.hiddenBy.has("viewport-stage"), false);
    assert.equal(h.c.portraitMotion.hiddenBy.has("other"), true);
  } finally { h.dispose(); }
});

await test("无正文或正文隐藏时保留待测、不轮询，正文挂载后补测且过滤嵌入／后台列", async () => {
  const h = await fixture();
  try {
    h.resize(1000); h.flush(); h.flush(); assert.equal(h.frames.size, 0);
    const node = stageContent(0, 1000, 60);
    const real = node.columns[0];
    node.columns = [
      { closest: (selector) => selector === "[data-conversation-content]" ? {} : null },
      { closest: (selector) => selector === "[data-conversation-content]" ? node : {} },
    ];
    h.show(node); assert.equal(node.reads, 0); assert.equal(h.frames.size, 0);
    node.columns.push(real); h.show(node);
    assert.equal(h.c.portraitMotion.hidden, true);
  } finally { h.dispose(); }
});

await test("连续缩放同帧合并，保留 CSS 过渡，卸载取消补测并释放本模块隐藏原因", async () => {
  const h = await fixture();
  const node = stageContent(0, 1000, 60); h.show(node);
  for (let width = 1000; width < 1020; width++) h.resize(width);
  assert.equal(h.frames.size, 1); h.flush(); assert.equal(h.frames.size, 1);
  h.flush(); assert.equal(node.reads, 1); assert.equal(h.frames.size, 0);
  const layer = h.c.layers.character;
  // 图片边界变化导致画外终点变化时，窗口回调也不临时禁用 CSS transition。
  layer.children[0].getBoundingClientRect = () => ({ left: 500, right: 800, width: 300, height: 600 });
  let snaps = 0;
  Object.defineProperty(layer.style, "transition", { configurable: true, set(value) { if (value === "none") snaps++; } });
  h.resize(1020); assert.equal(snaps, 0); h.flush();
  assert.equal(h.frames.size, 1);
  h.c.portraitMotion.setHidden("other", true);
  h.dispose(); assert.equal(h.frames.size, 0); assert.equal(h.listeners.size, 0);
  assert.equal(h.c.portraitMotion.hiddenBy.has("viewport-stage"), false);
  assert.equal(h.c.portraitMotion.hiddenBy.has("other"), true);
  assert.equal(h.c.viewportStage, null);
  assert.equal(node.reads, 1);
});

console.log(`\n===== 通过 ${pass} / 失败 ${fail} =====`);
process.exitCode = fail ? 1 : 0;
