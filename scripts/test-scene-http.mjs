/**
 * 端到端：起一个只跑 dsh-skin-groups Host 半边的假 webServer，走真实 HTTP，
 * 验证 /scene 的 GET（长轮询）与 POST（切档），以及 switch_scene 工具。
 *
 * 这么做而不是直接打 DSH 的 61140：
 *   - 不污染用户正在用的状态文件（用临时的 DSH_HOME）；
 *   - 不需要重启 DSH 就能验证 Host 逻辑；
 *   - 真的走 HTTP，不是 mock 函数调用。
 *
 * 跑法：node scripts/test-scene-http.mjs
 */
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const home = mkdtempSync(join(tmpdir(), "dshsg-http-"));
const groupDir = join(home, "skin-groups", "e2e");
mkdirSync(groupDir, { recursive: true });
writeFileSync(
  join(groupDir, "manifest.json"),
  JSON.stringify({
    id: "e2e",
    name: "端到端",
    version: "1.0.0",
    characters: ["characters/a.png", "characters/b.png", "characters/c.png"],
    backgrounds: [],
    roles: { idle: 0, working: 1, error: 2 },
    theme: { light: {}, dark: {} },
  }),
  "utf8",
);
writeFileSync(join(home, "skin-groups.json"), JSON.stringify({ defaultGroup: "e2e" }), "utf8");

// 放一张真的 1x1 PNG：/asset 走流式读取，需要一个真实文件
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
mkdirSync(join(groupDir, "characters"), { recursive: true });
writeFileSync(join(groupDir, "characters", "a.png"), TINY_PNG);

// DSH_HOME 必须在 import 插件之前设好：lib/index.js 在 apply() 里读它。
process.env.DSH_HOME = home;

let pass = 0;
let fail = 0;
const check = (label, ok, detail) => {
  if (ok) { pass += 1; console.log(`  ok   ${label}`); }
  else { fail += 1; console.log(`  FAIL ${label}${detail === undefined ? "" : " — " + detail}`); }
};

const plugin = await import("../lib/index.js");
check("声明官方提示词服务依赖（真实 Cordis 禁止未注入访问）", plugin.inject.includes("systemPrompt"));

// ---- 假 webServer：把插件注册的 handler 挂到真 Node http server 上
let registered = null;
const webServer = {
  register(route) {
    registered = route;
    return () => { registered = null; };
  },
};

const effects = [];
const events = [];
const tools = new Map();
const primary = { session: { id: "probe", preset: "inherits" } };
const disabled = { session: { id: "disabled", preset: "disabled" } };
let activation;
const promptSections = [];
const promptContexts = [];
const ctx = {
  systemPrompt: {
    section: (section) => { promptSections.push(section); return () => {}; },
    context: (context) => { promptContexts.push(context); return () => {}; },
  },
  get(name) {
    if (name === "webServer") return webServer;
    if (name === "tools") {
      return { getRegistration: name => tools.get(name), register: (def, options) => { tools.set(def.name, def); activation = options.when; return () => tools.delete(def.name); } };
    }
    if (name === "agentPresets") return { presetForSession: (session) => session.preset ?? null };
    return undefined;
  },
  effect(fn) { const d = fn(); if (typeof d === "function") effects.push(d); },
  on(event, listener) { events.push({ event, listener }); return () => {}; },
};

plugin.apply(ctx);
check("注册了 HTTP 路由", registered !== null && registered.path === "/dsh-skin-groups");
check("注册了 switch_scene 工具", tools.has("switch_scene"));
check("旧场景段不再提供正文", promptSections.every(s => s.text === ""));
const policy = (agent = primary) => promptContexts.find((s) => s.name === "dsh-skin-groups:scene-policy")?.text({ agent }) ?? "";
check("通过官方 context 接口注册必需权限快照", promptContexts.some((s) => s.name === "dsh-skin-groups:scene-policy" && s.required === true));

const server = createServer((req, res) => {
  if (registered === null) { res.writeHead(500); res.end("no route"); return; }
  registered.handler(req, res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/dsh-skin-groups`;

try {
  console.log("\n[1] GET /state 带出 roles");
  let res = await fetch(`${base}/state`);
  let json = await res.json();
  check("state 200", res.status === 200, String(res.status));
  const group = (json.groups ?? []).find((g) => g.id === "e2e");
  check("皮肤组可见", group !== undefined);
  check("roles 出现在 group 视图里", JSON.stringify(group?.roles) === JSON.stringify({ idle: 0, working: 1, error: 2 }), JSON.stringify(group?.roles));
  check("state 里 autoSwitch 默认 true", json.state?.autoSwitch === true);
  check("group 视图带资产版本键", typeof group?.revision === "string" && group.revision.length > 0, group?.revision);

  const compact = (await (await fetch(base + "/state?compact=1")).json()).groups.find(g => g.id === group.id);
  check("完整视图保留预览色，紧凑视图复用相同 token", !!group.previewTokens && !compact.previewTokens
    && JSON.stringify(compact.tokens) === JSON.stringify(group.previewTokens));
  check("素材版本与组版本分别提供", !!compact.assetRevision && compact.assetRevision === group.assetRevision
    && compact.revision === group.revision);
  const unversioned = await fetch(base + "/asset?group=e2e&kind=character&index=0", { method: "HEAD" });
  check("未带版本的资源不可永久缓存", unversioned.headers.get("cache-control") === "no-cache");
  const invalidRemove = await fetch(base + "/remove", { method: "POST", body: JSON.stringify({ id: "../e2e" }) });
  check("删除拒绝非精确 ID，原组仍可读取", invalidRemove.status === 400 && (await invalidRemove.json()).code === "invalid-id");

  console.log("\n[1b] GET /asset：流式返回 + 长缓存头");
  res = await fetch(`${base}/asset?group=e2e&kind=character&index=0&v=${group.revision}`);
  const assetBytes = Buffer.from(await res.arrayBuffer());
  check("资源 200", res.status === 200, String(res.status));
  check("Content-Type 是 image/png", String(res.headers.get("content-type")).startsWith("image/png"), res.headers.get("content-type"));
  check("Content-Length 与实际字节一致", Number(res.headers.get("content-length")) === assetBytes.length, `${res.headers.get("content-length")} vs ${assetBytes.length}`);
  check("字节与原文件一致", assetBytes.equals(TINY_PNG));
  const cacheControl = String(res.headers.get("cache-control"));
  check("长缓存 + immutable", cacheControl.includes("immutable") && cacheControl.includes("max-age=31536000"), cacheControl);

  console.log("\n[2] POST /scene 按 role 切档");
  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "working", reason: "开始干活" }),
  });
  json = await res.json();
  check("切档 200", res.status === 200, String(res.status));
  check("ok=true", json.ok === true);
  // 契约（2026-10-20 21:46 定）：没点名皮肤组时 Host 不知道浏览器在用哪个组，
  // 不能拿 defaultGroup 的 roles 解析档位，只把 role 原样推给前端。
  check("没点名组时不解析档位（frame=null）", json.frame === null, String(json.frame));
  check("回报 group 为空（交给前端）", json.group === "", json.group);
  check("回报 role", json.role === "working", json.role);
  check("标记为 deferred", json.deferred === true, String(json.deferred));
  const revAfterPost = json.rev;

  console.log("\n[3] GET /scene?since=旧rev 立即拿到刚推的场景");
  res = await fetch(`${base}/scene?since=0`);
  json = await res.json();
  check("立即返回（waited=false）", json.waited === false, String(json.waited));
  check("scene 就是刚才那一次", json.scene?.frame === null && json.scene?.role === "working" && json.scene?.source === "agent");
  check("reason 透传", json.scene?.reason === "开始干活", json.scene?.reason);
  check("rev 与 POST 一致", json.rev === revAfterPost);

  console.log("\n[4] GET /scene?since=当前rev 挂起，被下一次切档唤醒");
  const t0 = Date.now();
  const pending = fetch(`${base}/scene?since=${revAfterPost}`).then((r) => r.json());
  await new Promise((r) => setTimeout(r, 120));
  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frame: 2, reason: "出错" }),
  });
  const posted = await res.json();
  const woken = await pending;
  const elapsed = Date.now() - t0;
  check("挂起被唤醒（waited=true）", woken.waited === true);
  check("唤醒后拿到新档位", woken.scene?.frame === 2, String(woken.scene?.frame));
  check("没有一直挂到超时", elapsed < 3000, `${elapsed}ms`);
  check("POST 的结果一致", posted.frame === 2);

  console.log("\n[5] 长轮询超时后返回空 scene");
  const t1 = Date.now();
  const snapshot = await (await fetch(`${base}/scene?since=0`)).json();
  const latestRev = snapshot.rev;
  // SCENE_WAIT_MS 是 20s，这里只验证「不会立刻返回」这一半，时间太长不跑满
  const sleeping = fetch(`${base}/scene?since=${latestRev}`);
  await new Promise((r) => setTimeout(r, 600));
  pendingRace: {
    const raced = await Promise.race([
      sleeping.then(() => "resolved"),
      new Promise((r) => setTimeout(() => r("still-waiting"), 50)),
    ]);
    check("rev 相同时确实挂起（没有立刻返回）", raced === "still-waiting", raced);
  }
  // 收尾：切一次档把它唤醒，别留下悬挂的 fetch
  await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "idle" }),
  });
  await sleeping;
  check("挂起被我方切档释放", Date.now() - t1 >= 600);

  console.log("\n[6] 参数校验");
  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frame: 99 }),
  });
  json = await res.json();
  // Host 手里只有「当前会话的组绑定」，拿不到浏览器实际那组的档数，
  // 所以越界不在这里拦：原样推送，前端 clamp 到最后一档（用户 2026-10-21 定）。
  check("越界 frame 原样推送（交前端钳制）", res.status === 200 && json.ok === true && json.frame === 99, `${res.status} ${json.frame}`);
  check("越界也标 deferred", json.deferred === true, String(json.deferred));

  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frame: -1 }),
  });
  json = await res.json();
  check("负数 frame → 400", res.status === 400, String(res.status));
  check("错误信息说明原因", typeof json.error === "string" && json.error.includes("负数"), json.error);

  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "not json",
  });
  check("非法 JSON → 400", res.status === 400, String(res.status));

  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  check("frame/role 都不给 → 400", res.status === 400, String(res.status));

  console.log("\n[7] switch_scene 工具");
  // 原观测契约作为显式 debug 路径保留；日常精简另做完整控制器测试。
  const registeredTool = tools.get("switch_scene");
  const tool = { ...registeredTool, execute: (args, exec = { agent: primary }) => registeredTool.execute({ debug: true, ...args }, exec) };
  check("工具参数是对象 schema", tool.parameters.type === "object");
  check("role 有 enum", JSON.stringify(tool.parameters.properties.role.enum) === JSON.stringify(["idle", "working", "error"]));

  // 回归守卫（2026-10-21 事故）：tools.register() 第一步会 assertSupportedJsonSchema(),
  // 非法 type（例如曾经写过的 { type: "json" }）会抛 JsonSchemaError，
  // 让整条插件 fiber 变 failed —— 路由 404、工具不出现，看起来像「插件被卸载」。
  const JSON_TYPES = new Set(["object", "array", "string", "number", "integer", "boolean", "null"]);
  const badNodes = [];
  const walkSchema = (node, path) => {
    if (node === null || typeof node !== "object") return;
    if (node.type !== undefined && !JSON_TYPES.has(node.type)) badNodes.push(`${path}.type=${JSON.stringify(node.type)}`);
    for (const [key, child] of Object.entries(node.properties ?? {})) walkSchema(child, `${path}.properties.${key}`);
    (node.oneOf ?? []).forEach((child, index) => walkSchema(child, `${path}.oneOf[${index}]`));
    if (node.items) walkSchema(node.items, `${path}.items`);
  };
  walkSchema(tool.parameters, "parameters");
  walkSchema(tool.output?.schema, "output.schema");
  check("parameters / output.schema 只含合法 JSON Schema 类型", badNodes.length === 0, badNodes.join(", "));
  check("output.schema 是对象根（不是伪类型 json）", tool.output?.schema?.type === "object");

  let value = await tool.execute({ role: "error", reason: "演示" });
  check("工具保留 role 请求并等待显示确认", value.ok === true && value.requested.role === "error" && value.deferred === true, JSON.stringify(value));
  check("工具不承诺具体档位（交前端解析）", value.frame === null && value.group === "" && value.message.includes("前端"), value.message);

  value = await tool.execute({ frame: 0 });
  check("工具保留 frame 请求，未观测时不伪造当前档位", value.ok === true && value.requested.frame === 0 && value.frame === null);
  check("给了 frame 就不再回报 role", value.role === "", value.role);

  value = await tool.execute({ frame: 42 });
  check("越界 frame 不报错（交前端钳制）", value.ok === true && value.requested.frame === 42 && value.deferred, JSON.stringify(value));

  const rendered = tool.output.render({}, value);
  check("output.render 产出 text 块", Array.isArray(rendered) && rendered[0]?.type === "text");

  console.log("\n[7b] 用户自动触发规则");
  res = await fetch(`${base}/state`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sceneRules: { e2e: [{ trigger: "working", file: "characters/c.png" }] } }),
  });
  json = await res.json();
  check("规则按文件名保存", json.state.sceneRules.e2e[0].file === "characters/c.png");
  value = await tool.execute({ group: "e2e", role: "working" });
  const ruleCommand = await (await fetch(`${base}/scene?since=0`)).json();
  check("显式点名组的工具指令采用用户规则，但未确认显示", value.ok === true && value.deferred && ruleCommand.scene.frame === 2, JSON.stringify(value));
  res = await fetch(`${base}/scene`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ group: "e2e", role: "working" }),
  });
  json = await res.json();
  check("显式点名组的 HTTP 切档同样采用规则", json.frame === 2);
  value = await tool.execute({ role: "working" });
  check("未点名组仍交前端按当前组解析", value.ok === true && value.frame === null);
  await fetch(`${base}/state`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sceneRules: { e2e: [] } }),
  });
  value = await tool.execute({ group: "e2e", role: "working" });
  const defaultCommand = await (await fetch(`${base}/scene?since=0`)).json();
  check("删除规则后恢复皮肤包默认", value.ok === true && defaultCommand.scene.frame === 1 && !value.applied);

  console.log("\n[8] 锁定 / 开关通过 HTTP 生效");
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locked: true }),
  });
  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "working" }),
  });
  json = await res.json();
  check("锁定时切档被拒（400）", res.status === 400, String(res.status));
  check("拒绝原因提到锁定", typeof json.error === "string" && json.error.includes("锁定"), json.error);

  value = await tool.execute({ role: "working" });
  check("锁定时工具也拒绝", value.ok === false && value.message.includes("锁定"), value.message);

  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locked: false, allowAgentSwitch: false }),
  });
  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "working" }),
  });
  check("禁止 agent 切换时被拒", res.status === 400, String(res.status));

  console.log("\n[9] 提示词注入");
  // 第 8 节做过开关操作，先复位到「允许」再测
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ allowAgentSwitch: true, locked: false }),
  });
  const text = registeredTool.description;
  check("闲聊随语境，执行任务与汇报进度时不主动切换", /闲聊.*随语境.*执行任务和汇报进度时不主动切换/.test(text), text);
  check("等业务工具结束，最终汇报前按需切换，整轮最多一次", /本轮业务工具全部结束后.*最终汇报前按需切换，整轮最多一次/.test(text), text);
  check("用户明确要求仍受权限约束，正文无需解释", /用户明确要求.*权限.*正文无需解释换图/.test(text), text);
  check("区分显示、待确认及本会话同组上次主动选择", /applied=true 已显示.*deferred=true 待确认.*previous.*本会话同组上次成功的 Agent 主动选择.*null.*不代表当前画面/.test(text), text);
  check("文件名以本会话最新目录为准", registeredTool.parameters.properties.file.description.includes("本会话最新立绘目录"));
  const guidance = agent => activation({ agent }) ? tools.get("switch_scene").description : "";

  // 动态权限只进入 context，不再改写使用说明。
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ allowAgentSwitch: false }),
  });
  check("禁止时仍保留使用说明", guidance(primary) === text);
  check("禁用快照写明原因及不能推断互动态度", policy().includes("「允许 Agent 切换」已关闭") && policy().includes("此限制不代表用户拒绝交流或互动"), policy());
  check("禁用权限快照明确禁止的工具", policy().includes("禁止调用 switch_scene"));

  // 锁定同样算禁止
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ allowAgentSwitch: true, locked: true }),
  });
  check("锁定进入快照，使用说明内容保持稳定", policy().includes("全局锁定已开启") && guidance(primary) === text);
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locked: false }),
  });

  console.log("\n[10] 预设与总开关控制注入");
  const absent = { session: { id: "absent", preset: "absent" } };
  await fetch(`${base}/state`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ presets: { disabled: "__disabled__", absent: "missing" } }),
  });
  check("未绑定预设继承默认组，启用工具说明和权限快照", guidance(primary) === text && !!policy(primary));
  for (const agent of [disabled, absent]) {
    check(`${agent.session.preset} 不准入工具、无行为提示、无权限快照且拒绝在途调用`,
      guidance(agent) === "" && policy(agent) === ""
      && (await tool.execute({ role: "idle" }, { agent })).code === "no_active_skin_group");
  }
  await fetch(`${base}/state`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ defaultGroup: "", presets: { disabled: "e2e" } }),
  });
  check("默认组为空时仅显式有效绑定能注入", !activation({ agent: primary }) && policy(primary) === ""
    && activation({ agent: disabled }) && !!policy(disabled));
  await fetch(`${base}/state`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ defaultGroup: "e2e", presets: {} }),
  });
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ allowAgentSwitch: true, enabled: false }),
  });
  check("enabled=false 时不提供工具说明", guidance(primary) === "");
  check("enabled=false 时隐藏工具并清空权限快照", !activation({ agent: primary }) && policy() === "");
  res = await fetch(`${base}/scene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "idle" }),
  });
  check("总开关关闭时切档被拒", res.status === 400, String(res.status));

  console.log("\n[11] 遮罩 / 模糊按皮肤组经 HTTP 保存");
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: true }),
  });
  // 遮罩：两组各存一份，互不影响
  for (const [groupId, strength] of [["e2e", 0.35], ["other", 0.8]]) {
    res = await fetch(`${base}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ veil: { [groupId]: { strength, shift: 64, feather: 40 } } }),
    });
    json = await res.json();
    check(`遮罩保存成功（${groupId}）`, res.status === 200 && json.ok === true, String(res.status));
  }
  res = await fetch(`${base}/state`);
  json = await res.json();
  check("/state 回读到 e2e 组遮罩", json.state?.veil?.e2e?.strength === 0.35, JSON.stringify(json.state?.veil));
  // 模糊上限由 Host 下发，Client 不再内联一份（避免两处维护）
  check("/state 下发 maxBlurPx", json.maxBlurPx === 24, String(json.maxBlurPx));
  check("/state 回读到 other 组遮罩", json.state?.veil?.other?.strength === 0.8);
  check("两组遮罩互相独立", json.state?.veil?.e2e?.strength !== json.state?.veil?.other?.strength);

  // 模糊：只有一个 amount（效果固定毛玻璃）
  res = await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blur: { e2e: { amount: 45 } } }),
  });
  check("模糊保存成功", res.status === 200, String(res.status));
  res = await fetch(`${base}/state`);
  json = await res.json();
  check("模糊 amount 回读", json.state?.blur?.e2e?.amount === 45, JSON.stringify(json.state?.blur));

  // 只改 amount 仍然生效
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blur: { e2e: { amount: 78 } } }),
  });
  res = await fetch(`${base}/state`);
  json = await res.json();
  check("amount 可单独更新", json.state?.blur?.e2e?.amount === 78, JSON.stringify(json.state?.blur?.e2e));

  // 删除某组覆盖
  await fetch(`${base}/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blur: { e2e: null }, veil: { other: null } }),
  });
  res = await fetch(`${base}/state`);
  json = await res.json();
  check("null 可删除该组模糊", json.state?.blur?.e2e === undefined);
  check("null 可删除该组遮罩", json.state?.veil?.other === undefined);
  check("未删除的组保留", json.state?.veil?.e2e?.strength === 0.35, JSON.stringify(json.state?.veil));
} finally {
  server.close();
  for (const dispose of effects) {
    try { dispose(); } catch { /* ignore */ }
  }
  rmSync(home, { recursive: true, force: true });
}

console.log(`\n===== 通过 ${pass} / 失败 ${fail} =====`);
process.exit(fail === 0 ? 0 : 1);
