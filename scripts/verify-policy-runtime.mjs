/** 用安装版 Electron 的 Node 模式读取 asar，验证真实提示词服务及快照投影；不启动 DSH。 */
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { runtimeContextProjection } from "./helpers/runtime-inbox.mjs";
import { spawnSync } from "node:child_process";
import { automaticRule } from "../lib/scene.js";
import { catalogRevision, CATALOG_SOURCE } from "../lib/scene-catalog.js";

const archive = process.argv[2];
if (!archive) throw new Error("需要安装版 app.asar 路径，可额外指定 Electron 可执行文件。");
if (!process.versions.electron) {
  const executable = process.argv[3] ?? join(dirname(archive), "..", "DeepSeek Harness.exe");
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
  delete env.NODE_OPTIONS;
  const result = spawnSync(executable, ["--expose-internals", fileURLToPath(import.meta.url), archive], {
    env, windowsHide: true, stdio: "inherit",
  });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
const base = archive + "/dsh/node_modules/@deepseek-ai/";
const load = (name) => import(pathToFileURL(base + name + "/lib/index.js").href);
const { Context } = await load("cordis");
const { SystemPrompt, renderContextSections, joinContextSections } = await load("dsh-system-prompt");
const { ToolsService } = await load("dsh-tools");
const nativeRegistry = await load("dsh-tool-registry-native");
const { ToolStep } = await import(pathToFileURL(base + "dsh-tools/lib/pipeline.js").href);
const { createScope } = await load("dsh-scope");
const { AgentPresetRegistry } = await load("dsh-agent-preset-registry");
const { default: SessionProjection } = await load("dsh-session-projection");
const { Loader } = await load("cordis-plugin-loader");
const RuntimeContextProjection = await runtimeContextProjection(base, load);
const { PersistedSessionDataService } = await load("dsh-session-data-persisted");
const { SessionStore } = await load("dsh-session-store");
const home = mkdtempSync(join(tmpdir(), "dshsg-policy-")), previous = process.env.DSH_HOME;
process.env.DSH_HOME = home;
const root = new Context();
let route, prompt, agent, sessions, injects = 0, wakes = 0;
const events = [], session = { id: "policy-probe", surface: { nodes: [] }, snapshotEvents: () => events };
const active = [];
const providers = root.plugin({ name: "policy-test-services", apply(ctx) {
  new PersistedSessionDataService(ctx);
  sessions = new SessionStore(ctx);
  new SessionProjection(ctx);
  new Loader(ctx, { baseUrl: pathToFileURL(archive + "/dsh/index.js").href });
  ctx.provide("workingDirectory", { ensure: async () => home });
  ctx.provide("webServer", { register: (value) => { route = value; return () => { route = null; }; } });
  ctx.provide("agents", { list: () => active, get: id => active.find(a => a.session.id === id) });
} });
await providers.await();
await root.plugin(SystemPrompt, { includeHarnessIdentity: false }).await();
prompt = root.get("systemPrompt");
await root.plugin(ToolsService).await();
const nativeFiber = root.plugin(nativeRegistry); await nativeFiber.await();
await root.plugin(AgentPresetRegistry, { default: "inherits" }).await();
const makeSession = async (id, agentPreset) => sessions.prepare(await root.get("sessionData").create(id, { cwd: home, agentPreset }), { mode: "create" });
const agentFiber = root.plugin({ name: "policy-test-agent", async apply(ctx) {
  agent = { ctx, session: await makeSession(session.id, "inherits"), inject: () => { injects++; }, followup: () => { wakes++; } };
} });
await agentFiber.await();
active.push(agent);
const leave = sessions.enter(agent.session); sessions.announce(agent.session);
let onProjectionEvent;
const projection = new RuntimeContextProjection({ on: (_name, handler) => { onProjectionEvent = handler; } }, session);
const assembled = async (target = agent) => {
  const context = { agent: target, scope: target, signal: new AbortController().signal };
  const tools = root.get("tools");
  const toolStep = ToolStep.capture(tools, target);
  const assembly = await prompt.assemble({ ...context, toolStep, modelSelection: { provider: "test", model: "test" } });
  assert.equal(assembly.tools.some(tool => tool.name === "switch_scene"), !!tools.get("switch_scene", target));
  return assembly;
};
let commits = 0;
const step = (assembly) => {
  const sections = renderContextSections(prompt.refreshContext(assembly, { agent }));
  const candidate = projection.project(sections);
  if (candidate) {
    const event = { type: "user/message", seq: events.length, time: Date.now(), data: candidate };
    events.push(event); session.surface.nodes.push(event.seq); onProjectionEvent(session, event); commits++;
  }
  return candidate;
};
const text = (message) => message?.content[0]?.text ?? "";
const update = async (state) => {
  const req = Readable.from([Buffer.from(JSON.stringify(state))]);
  Object.assign(req, { method: "POST", url: "/dsh-skin-groups/state", headers: { host: "localhost:1234" } });
  let status;
  await route.handler(req, { writeHead(code) { status = code; }, end() {} });
  assert.equal(status, 200);
};
try {
  mkdirSync(join(home, "skin-groups", "probe"), { recursive: true });
  writeFileSync(join(home, "skin-groups", "probe", "manifest.json"), JSON.stringify({ id: "probe", name: "Probe", characters: ["normal.png"] }));
  writeFileSync(join(home, "skin-groups.json"), JSON.stringify({ defaultGroup: "probe", presets: { muted: "__disabled__" } }));
  mkdirSync(join(home, "skin-groups", "other"));
  writeFileSync(join(home, "skin-groups", "other", "manifest.json"), JSON.stringify({ id: "other", name: "Other", characters: ["two.png"] }));
  const skin = await import("../lib/index.js");
  const fiber = root.plugin(skin); await fiber.await(); assert.equal(fiber.state, 2);
  const assembly = await assembled();
  assert.ok(assembly.contexts.some((entry) => entry.name === "dsh-skin-groups:scene-policy"));
  assert.ok(assembly.tools.some(tool => tool.name === "switch_scene"));
  assert.match(assembly.tools.find(t => t.name === "switch_scene").description, /最终汇报前.*整轮最多一次/);
  assert.ok(!assembly.sections.some(s => s.name === "dsh-skin-groups:scene" && s.text));
  // 冷启动恢复时，新宿主没有旧注册的 disposer，只有日志里的 system/message。
  const legacyName = "dsh-skin-groups:scene";
  const updates = async () => (await prompt.assemble({ agent, scope: agent, session: agent.session })).systemUpdates(false);
  const append = ({ message, intent }) => agent.session.append("system/message", { turn: 1, step: 1, message }, intent);
  assert.ok((await updates()).every(({ message }) => !message.source.sections.some(s => s.name === legacyName)));
  append({ message: { role: "system", content: [{ type: "text", text: "旧规则：不要频繁切换。" }],
    source: { kind: "system-prompt", sections: [{ name: legacyName, order: 2950, state: "active", contentIndex: 0 }] } },
    intent: { surfaceOp: "append" } });
  const changes = await updates();
  const notice = changes.find(({ message }) => message.source.sections.some(s => s.name === legacyName));
  assert.ok(notice, "恢复旧会话时须撤回已提交的旧说明");
  assert.match(notice.message.content[0].text, /no longer apply/);
  changes.forEach(append);
  assert.equal((await updates()).length, 0, "撤回旧说明只发生一次");
  console.log("真实 systemUpdates：新会话无独立立绘说明，冷启动旧会话只撤回一次。");
  const muted = { session: await makeSession("muted-probe", "muted") };
  active.push(muted); await root.serial("agent/created", { agent: muted, source: "create" });
  assert.equal(root.get("agentPresets").presetForSession(muted.session), "muted");
  let mutedAssembly = await assembled(muted);
  assert.equal(mutedAssembly.tools.length, 0);
  assert.ok(mutedAssembly.sections.every(entry => entry.name !== "dsh-skin-groups:scene" || !entry.text));
  assert.equal(renderContextSections(mutedAssembly).length, 0);
  const tools = root.get("tools");
  const definition = tools.getRegistration("switch_scene", agent);
  assert.ok(definition);
  assert.equal(definition, tools.get("switch_scene", agent));
  agent.session.append("agent-preset/selected", { agentPreset: "muted" });
  assert.equal((await assembled()).tools.length, 0, "当前会话切到禁用预设");
  agent.session.append("agent-preset/selected", { agentPreset: "inherits" });
  assert.ok((await assembled()).tools.some(tool => tool.name === "switch_scene"), "当前会话切回继承默认组");
  for (const [id, fields] of [["brand", { brand: { wordmarkText: "Test" } }], ["background", { backgrounds: ["bg.png"] }]]) {
    mkdirSync(join(home, "skin-groups", id));
    writeFileSync(join(home, "skin-groups", id, "manifest.json"), JSON.stringify({ id, name: id, schemaVersion: 2, ...fields }));
  }
  for (const defaultGroup of ["", "missing-group", "brand", "background"]) {
    await update({ defaultGroup });
    assert.equal((await assembled()).tools.length, 0, "缺少可用立绘 " + defaultGroup);
    assert.equal(renderContextSections(await assembled()).length, 0);
  }
  await update({ defaultGroup: "probe" });
  // 不启动下一步，马上关掉再打开，也不应让排队的旧消息重新变成有效。
  const queued = [{ id: "keep", source: { kind: "user" } }];
  agent.inbox = { nextStep: queued, remove(id) { queued.splice(queued.findIndex(item => item.id === id), 1); } };
  const enqueue = () => {
    for (const kind of ["headpat-report", "dsh-skin-groups:headpat-report", "dsh-skin-groups:scene-catalog"])
      queued.push({ id: kind, source: { kind, group: "probe" } });
  };
  enqueue();
  await update({ defaultGroup: "other" });
  await update({ defaultGroup: "probe" });
  assert.deepEqual(queued.map(item => item.id), ["keep"]);
  enqueue();
  await update({ presets: { inherits: "__disabled__", muted: "probe" } });
  assert.deepEqual(queued.map(item => item.id), ["keep"]);
  assert.ok((await assembled(muted)).tools.some(tool => tool.name === "switch_scene"));
  mutedAssembly = await assembled();
  assert.equal(mutedAssembly.tools.length, 0);
  assert.equal(renderContextSections(mutedAssembly).length, 0);
  await update({ presets: { muted: "__disabled__" } });
  console.log("真实工具与预设投影：两会话隔离，继承与显式禁用正确，热更新在下一步移除或恢复工具及提示。");
  assert.match(text(step(assembly)), /允许调用 switch_scene/);
  assert.equal(step(assembly), undefined); assert.equal(commits, 1);

  await update({ allowAgentSwitch: false });
  assert.equal(commits, 1, "设置保存不直接追加会话消息");
  const denied = text(step(assembly));
  assert.match(denied, /「允许 Agent 切换」已关闭/); assert.match(denied, /此限制不代表用户拒绝交流或互动/);
  assert.equal(step(assembly), undefined);
  await update({ locked: true });
  const both = text(step(assembly)); assert.match(both, /全局锁定已开启/); assert.match(both, /「允许 Agent 切换」已关闭/);
  await update({ enabled: false }); assert.doesNotMatch(text(step(assembly)), /立绘权限|switch_scene/);
  assert.equal((await assembled()).tools.length, 0);
  await update({ enabled: true, locked: false, allowAgentSwitch: true });
  assert.match(text(step(assembly)), /立绘权限：允许调用 switch_scene。/);

  for (let flags = 0; flags < 8; flags++) {
    await update({ enabled: !(flags & 1), locked: !!(flags & 2), allowAgentSwitch: !(flags & 4) });
    const policy = joinContextSections(renderContextSections(prompt.refreshContext(assembly, { agent })));
    assert.equal(policy.includes("立绘权限"), !(flags & 1));
    assert.equal(policy.includes("全局锁定已开启"), (flags & 3) === 2);
    assert.equal(policy.includes("「允许 Agent 切换」已关闭"), (flags & 5) === 4);
    assert.equal(policy.includes("此限制不代表用户拒绝交流或互动"), flags !== 0 && !(flags & 1));
  }
  await update({ enabled: true, locked: false, allowAgentSwitch: true });

  const before = commits;
  await update({ allowAgentSwitch: false }); await update({ allowAgentSwitch: true });
  assert.equal(step(assembly), undefined, "两步之间切回原状态，不制造操作历史");
  await update({ autoSwitch: false }); assert.equal(step(assembly), undefined, "系统自动切换不属于 Agent 权限快照");
  assert.equal(commits, before); assert.equal(injects, 0); assert.equal(wakes, 0);
  console.log("真实快照验证：八种权限组合原因正确；状态变化后下一步骤刷新，相同状态不追加；不 inject、不唤醒，恢复权限有明确文案。");

  const mountPersona = () => root.plugin({ name: "policy-test-complete-persona", inject: ["systemPrompt"], apply(ctx) {
    ctx.effect(() => ctx.systemPrompt.section({ name: "test:complete", order: 1, complete: true, text: "TEST PERSONA" }));
    ctx.effect(() => ctx.systemPrompt.context({ name: "test:optional", order: 100, text: "OPTIONAL" }));
    ctx.effect(() => ctx.systemPrompt.suppressRuntimeContext());
  } });
  const persona = mountPersona(); await persona.await();
  const complete = await assembled();
  assert.equal(complete.tools.find(t => t.name === definition.name).description, definition.description);
  assert.deepEqual(complete.sections.map((section) => section.name), ["test:complete"]);
  assert.deepEqual(complete.contexts.map((context) => context.name), ["dsh-skin-groups:scene-policy"]);
  await update({ locked: true }); assert.match(text(step(complete)), /全局锁定已开启/);
  console.log("真实 persona 验证：complete=true 且 suppressRuntimeContext 时，只有必需立绘权限快照保留，可选上下文仍被屏蔽。");

  const restriction = root.plugin({ name: "policy-test-restriction", inject: ["tools"], apply(ctx) {
    const scope = createScope(ctx, agent);
    scope.ctx.tools.restrict({ deny: ["switch_scene"] });
    ctx.effect(() => () => scope.dispose());
  } });
  await restriction.await();
  assert.equal((await assembled()).tools.length, 0);
  assert.equal(renderContextSections(prompt.refreshContext(complete, { agent })).length, 0, "预设隐藏立绘工具后不再收到权限行");
  await restriction.dispose();

  await persona.dispose();
  await update({ locked: false });
  const get = async path => {
    let body;
    const req = Object.assign(Readable.from([]), { method: "GET", headers: { host: "localhost:1234" },
      url: "/dsh-skin-groups" + path });
    await route.handler(req, { on() {}, writeHead(status) { assert.equal(status, 200); }, end(text) { body = JSON.parse(text); } });
    return body;
  };
  const toolsFor = async (id = agent.session.id) => (await get("/tools?sessionId=" + id)).tools;
  const revision = catalogRevision({ id: "probe", name: "Probe", characters: ["normal.png"] });
  let seq = 0;
  const delivered = [];
  agent.inject = message => delivered.push(message);
  const report = async () => {
    const body = { clientId: "policy", sessionId: agent.session.id, seq: ++seq, activeGroup: "probe",
      catalogRevision: revision, catalogReady: true, phase: "ready" };
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method: "POST",
      headers: { host: "localhost:1234" }, url: "/dsh-skin-groups/scene/report" });
    await route.handler(req, { writeHead(status) { assert.equal(status, 200); }, end(text) {
      const result = JSON.parse(text); assert.equal(result.accepted, true); assert.equal(result.catalogError, "");
    } });
  };
  const scoped = async (name, apply) => {
    const layer = root.plugin({ name, inject: ["tools"], apply(ctx) {
      const scope = createScope(ctx, agent);
      apply(scope.ctx.tools);
      ctx.effect(() => () => scope.dispose());
    } });
    await layer.await();
    return layer;
  };
  const probeTool = name => ({ name, description: "Probe " + name, parameters: { type: "object", properties: {} },
    output: { schema: { type: "boolean" }, render: () => [{ type: "text", text: "ok" }] }, execute: async () => true });
  const probe = probeTool("read_probe");
  const sibling = root.plugin({ name: "probe-tool", inject: ["tools"], apply(ctx) { ctx.tools.register(probe); } });
  await sibling.await();
  const matrix = async ptc => {
    const mode = ptc ? "PTC" : "native";
    const check = async (expected, label) => {
      const current = await assembled();
      const entries = ptc ? ptc.bindings(agent) : tools.getAll(agent);
      assert.equal(entries.find(t => t.name === definition.name), expected, label);
      assert.equal(tools.getRegistration(definition.name, agent), expected, label);
      const show = expected === definition;
      assert.ok(!current.sections.some(s => s.name === "dsh-skin-groups:scene" && s.text), label);
      const guidance = ptc ? current.sections.find(s => s.name === "tools:sdk")?.text
        : current.tools.find(t => t.name === definition.name)?.description;
      assert.equal((guidance ?? "").split("整轮最多一次").length - 1, Number(show), label + " · 调用时机");
      assert.doesNotMatch(guidance ?? "", /摸头|点击立绘|headpat-report/, label);
      assert.equal(renderContextSections(current).some(s => s.name === "dsh-skin-groups:scene-policy"), show, label);
      const previous = delivered.length;
      await report();
      assert.equal(delivered.length - previous, Number(show), label + " · 目录投递");
      if (show) assert.equal(delivered.at(-1).source.kind, CATALOG_SOURCE);
      else {
        const stale = delivered[0]; assert.ok(stale);
        queued.push(stale);
        const decision = await agent.ctx.waterfall("agent/pre-step", { agent, signal: new AbortController().signal },
          async () => ({ kind: "enter", messages: [stale, queued[0]] }));
        assert.deepEqual(decision.messages, [queued[0]], label + " · 已领取目录");
        assert.deepEqual(queued.map(m => m.id), ["keep"], label + " · 待领取目录");
      }
      assert.ok(!(await toolsFor()).includes("switch_scene"));
    };
    for (const deny of [false, true]) {
      const mask = deny && await scoped("deny-scene", service => service.restrict({ deny: ["switch_scene"] }));
      await check(deny ? undefined : definition, mode + " 绑定 / deny=" + deny);
      agent.session.append("agent-preset/selected", { agentPreset: "muted" });
      await check(undefined, mode + " 禁用绑定 / deny=" + deny);
      agent.session.append("agent-preset/selected", { agentPreset: "inherits" });
      if (mask) await mask.dispose();
    }
    const replacement = probeTool("switch_scene");
    const shadow = await scoped("shadow-scene", service => service.register(replacement));
    await check(replacement, mode + " 同名遮蔽");
    await shadow.dispose();
    await check(definition, mode + " 解除遮蔽");
    assert.deepEqual(await toolsFor("missing"), []);
    assert.deepEqual(await toolsFor(), [ptc ? "run_code" : "read_probe"]);
    const input = ptc ? { name: "run_code", arguments: JSON.stringify({ description: "Read probe", code: "await tools.read_probe({})" }) }
      : { name: "read_probe", arguments: "{}" };
    const turn = ptc ? 2 : 1;
    agent.session.append("turn/start", { turn });
    agent.session.append("step/start", { turn, step: 1 });
    const batch = await tools.execute({ calls: [{ type: "tool-call", id: "call-" + mode, ...input }],
      agent, signal: new AbortController().signal, toolStep: ToolStep.capture(tools, agent) });
    assert.equal(batch.results[0].result.isError, false, JSON.stringify(batch.results[0].result));
    const { activity } = await get("/scene?since=-1&activitySince=-1&sessionId=" + agent.session.id);
    const rule = { trigger: "tool", tool: "read_probe", file: "normal.png" };
    assert.equal(automaticRule([rule], activity, Date.now()), rule);
    agent.session.append("step/end", { turn, step: 1 });
    agent.session.append("turn/end", { turn, reason: { kind: "completed" } });
    assert.deepEqual(await toolsFor(), ptc ? ["read_probe", "run_code"] : ["read_probe"]);
    if (ptc) assert.deepEqual(await toolsFor(muted.session.id), ["run_code"]);
    const denyProbe = await scoped("deny-read", service => service.restrict({ deny: ["read_probe"] }));
    assert.deepEqual(await toolsFor(), ptc ? ["run_code"] : []);
    if (ptc) assert.doesNotMatch(ptc.renderSdk(ToolStep.capture(tools, agent)), /read_probe/);
    await denyProbe.dispose();
    console.log(mode + " 绑定 × deny、同名遮蔽与恢复、策略和目录、执行管线及触发菜单通过。");
  };
  await matrix();
  await nativeFiber.dispose();
  const { PtcToolRegistry } = await load("dsh-tool-registry-ptc");
  let ptc;
  const ptcFiber = root.plugin({ name: "policy-ptc", inject: ["tools", "systemPrompt"], apply(ctx) {
    ptc = new PtcToolRegistry(ctx, { name: "run_code", runtime: {
      language: "typescript", programFormat: "function-body",
      // 不启动外部解释器，调用 PTC 根实际提供给程序的函数，经原生工具管线执行。
      resolve: request => ({ ...request, timeoutMs: null }),
      async run(spec) {
        assert.equal(await spec.bindings[0].functions.read_probe({}), true);
        return { output: [] };
      },
    } });
    ptc.mountRoot();
  } });
  await ptcFiber.await();
  const sdk = target => ptc.renderSdk(ToolStep.capture(root.get("tools"), target));
  assert.match(sdk(agent), /switch_scene/);
  assert.doesNotMatch(sdk(muted), /switch_scene/);
  await update({ enabled: false }); assert.doesNotMatch(sdk(agent), /switch_scene/);
  await update({ enabled: true }); assert.match(sdk(agent), /switch_scene/);
  await matrix(ptc);
  const ptcPersona = mountPersona(); await ptcPersona.await();
  const ptcComplete = await assembled();
  assert.deepEqual(ptcComplete.tools.map(t => t.name), ["run_code"]);
  assert.deepEqual(ptcComplete.sections.map(s => s.name), ["test:complete"]);
  assert.deepEqual(renderContextSections(ptcComplete).map(s => s.name), ["dsh-skin-groups:scene-policy"]);
  await ptcPersona.dispose();
  console.log("完整 persona 下 native 保留工具说明，PTC 只保留 run_code 入口，SDK 被宿主替换。两者均保留必需权限快照。");
  await sibling.dispose();
  await ptcFiber.dispose();
  await root.plugin(nativeRegistry).await();
  console.log("PTC 程序绑定按会话隔离，关闭或切换皮肤组后不会重放排队的旧摸头回报。");
  await fiber.dispose();
  assert.equal(route, null);
  assert.equal(tools.getRegistration("switch_scene", agent), undefined);
  assert.equal((await assembled()).sections.some(s => s.name === "dsh-skin-groups:scene"), false);
  const count = delivered.length;
  await root.serial("agent/created", { agent, source: "resume" });
  assert.equal(delivered.length, count);
  assert.equal((await assembled()).contexts.some((context) => context.name === "dsh-skin-groups:scene-policy"), false);
  console.log("真实卸载验证：权限 provider 随插件释放，未修改工具签名或持久会话。");
} finally {
  leave();
  await root.fiber.dispose();
  if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous;
  rmSync(home, { recursive: true, force: true });
}
