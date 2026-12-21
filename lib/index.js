/**
 * dsh-skin-groups — Host 半边。
 *
 * 职责：
 *  1. 皮肤组存储（$DSH_HOME/skin-groups/<id>/）
 *  2. ZIP 导入（node:zlib deflate，支持 Windows 右键压缩的包）
 *  3. preset ↔ 皮肤组 绑定、默认组、总开关（state.json）
 *  4. HTTP 路由：列表 / 导入 / 删除 / 读图 / 读写状态 / preset 名单
 *
 * 前端通过 fetch('/dsh-skin-groups/...') 访问，与 dsh-chat-avatar 同一模式。
 */

import { createReadStream, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { homedir } from "node:os";
import { SkinStore, StateStore, SkinError, slugify, MAX_BLUR_PX, validatePalette, readSkinPackage } from "./store.js";
import { CAPABILITIES } from "./package-config.js";
import { buildTokenOverrides, isKnownToken, resolvePalette, seedOnHostMode } from "./tokens.js";
import { loadSceneScript } from "./scene-script.js";
import { installSceneTool, sceneToolVisible } from "./scene-tools.js";
import { SceneBus, SCENE_WAIT_MS } from "./scene-bus.js";
import { boundGroupId, parseSceneTarget, resolveIntent, resolveFile, portraitLabels, canSwitch, scenePermissions, scenePolicyText, SCENE_PERMISSION_SCOPE, ROLES, rolesWithRules, frameForRole, validTimeoutSeconds, isSceneTool } from "./scene.js";
import { SceneObserver } from "./scene-observer.js";
import { AutoSceneActivity, attachAutoScene } from "./auto-scene.js";
import { SessionScenes } from "./session-scenes.js";
import { ABNORMAL_HEADPAT_GROUP, HeadpatReports, HEADPAT_TOOL_DESCRIPTION } from "./headpat-reports.js";
import { SceneCatalogBroadcasts, catalogRevision } from "./scene-catalog.js";

import { createGreetingArbiter } from "./brand-calendar.js";

const require = createRequire(import.meta.url);
const ROUTE = "/dsh-skin-groups";
// Shared between renderers and rebindings for this Host process, not saved to disk.
const claimBrandGreeting = createGreetingArbiter();
const MAX_UPLOAD_BYTES = 128 * 1024 * 1024;

export const name = "dsh-skin-groups";
export const inject = ["webServer", "systemPrompt"];

/** 日常只回报 agent 主动操作；原始观测只经显式 debug 出口返回。 */
function compactSceneResult(value) {
  const result = {
    ok: value.ok, applied: value.applied, previous: value.previous ?? null,
    file: value.applied ? value.result?.file ?? null : null,
    permissions: { allowAgentSwitch: value.permissions.allowAgentSwitch, locked: value.permissions.locked },
  };
  if (value.deferred) result.deferred = true;
  if (!value.applied) {
    result.code = value.code;
    result.message = value.deferred ? "已发送，等待显示确认。" : value.message;
    if (["file_not_found", "ambiguous_file", "catalog_changed"].includes(value.code)) result.availableFiles = value.availableFiles ?? [];
  }
  return result;
}

/** DSH_HOME 优先，回落到 ~/.dsh */
function resolveHome() {
  const fromEnv = process.env.DSH_HOME;
  if (typeof fromEnv === "string" && fromEnv.trim() !== "") return fromEnv.trim();
  return join(homedir(), ".dsh");
}

/** 只接受本机回环来源（防止 DNS rebinding 借用户浏览器改皮肤） */
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

function hostIsLoopback(req) {
  const raw = String(req?.headers?.host ?? "");
  if (raw === "") return true;
  const hostname = raw.startsWith("[") ? raw.slice(0, raw.indexOf("]") + 1) : raw.split(":")[0];
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

// Host 防 DNS rebinding，Origin 防外部网页向本机端口发送可改状态的简单请求。
// 非浏览器调用通常没有 Origin，继续允许；浏览器必须来自当前 HTTP 服务。
function originMatchesHost(req) {
  if (req.headers?.origin === undefined) return true;
  try {
    const origin = new URL(String(req.headers.origin));
    const target = new URL(`http://${req.headers.host}`);
    return (origin.protocol === "http:" || origin.protocol === "https:") && origin.host === target.host;
  } catch {
    return false;
  }
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": String(Buffer.byteLength(body)),
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolveBody, rejectBody) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limit) {
        rejectBody(new SkinError("too-large", `上传体积超过上限 ${Math.round(limit / 1024 / 1024)} MB`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks)));
    req.on("error", rejectBody);
  });
}

// 普通函数会被 Cordis 按构造器调用，必须使用非构造函数才能等工具注册完成。
export const apply = (ctx) => {
  const home = resolveHome();
  const root = join(home, "skin-groups");
  const stateFile = join(home, "skin-groups.json");

  const skins = new SkinStore(root);
  const state = new StateStore(stateFile);
  state.migrateLegacyVeil(skins.list().map((skin) => skin.id));
  state.attachSkins(skins);
  const activeSkinForAgent = (agent) => {
    const current = state.get();
    if (!agent?.session?.id || current.enabled === false) return null;
    const presets = ctx.get?.("agentPresets");
    if (typeof presets?.presetForSession !== "function") return null;
    const presetId = presets.presetForSession(agent.session);
    if (presetId !== null && typeof presetId !== "string") return null;
    const group = boundGroupId(current, presetId);
    const skin = group ? skins.read(group) : null;
    return skin?.characters?.length ? skin : null;
  };
  const bus = new SceneBus();
  const observer = new SceneObserver(Date.now, bus.epoch, commandCatalogMatches);
  const activity = new AutoSceneActivity(() => bus.notifyActivity());
  const memories = new SessionScenes(ctx, () => bus.notifyActivity());
  const catalogs = new SceneCatalogBroadcasts(ctx, activeSkinForAgent, observer, () => bus.notifyActivity());
  ctx.effect(() => () => catalogs.dispose(), "dsh-skin-groups: catalog broadcasts");
  const bindingsChanged = () => {
    sceneTools.refresh();
    catalogs.bindingChanged();
  };
  const headpats = new HeadpatReports(ctx, activeSkinForAgent);
  ctx.effect(() => () => headpats.dispose(), "dsh-skin-groups: headpat reports");
  const readSceneMemory = async (sessionId, group) => {
    const { abnormal, ...memory } = await memories.read(sessionId, group);
    if (group !== ABNORMAL_HEADPAT_GROUP) return memory;
    return { ...memory, abnormal: abnormal ?? activity.get(sessionId)?.abnormal ?? false };
  };

  // 校验首次报告及迟到/排队回执。会话引用只留在 Host，不写入总线或持久化记录。
  function commandCatalogMatches(command, result) {
    if (!command) return false;
    if (!command.catalogRevision) return true;
    const session = command.sessionRef?.deref();
    if (command.sessionRef && (!session || session.id !== command.sessionId || !scenePermissions(state.get()).canAgentSwitch)) return false;
    const skin = session
      ? activeSkinForAgent({ session })
      : skins.read(command.catalogGroup);
    if (skin?.id !== command.catalogGroup || catalogRevision(skin) !== command.catalogRevision) return false;
    if (!result || result.ack.status !== "applied") return true;
    const rendered = result.rendered;
    return result.activeGroup === skin.id && result.catalogRevision === command.catalogRevision
      && rendered?.group === skin.id && skin.characters[rendered.frame] === rendered.file
      && (!session || (result.catalogReady && result.sessionId === command.sessionId));
  }
  const persistConfirmed = async (result) => {
    if (result?.ack?.status !== "applied" || !result.rendered) return;
    const command = observer.commands.get(result.ack.rev);
    if (!command?.catalogRevision || !commandCatalogMatches(command, result) || (command.clientId && command.clientId !== result.clientId)
      || (command.sessionId && command.sessionId !== result.sessionId)
      || (command.group && command.group !== result.rendered.group)) return;
    try {
      return await memories.save(result.sessionId, result.rendered.group, {
        source: "agent", file: result.rendered.file, at: command.at ?? Date.now(),
        agent: { epoch: bus.epoch, rev: result.ack.rev },
        stillCurrent: () => commandCatalogMatches(command, result),
      });
    } catch (error) {
      console.warn("[dsh-skin-groups] 立绘已显示，会话记录冲刷失败:", error instanceof Error ? error.message : String(error));
      return { saved: false, error: "立绘已显示，但会话记忆写盘失败，请检查存储后重试。" };
    }
  };
  const publishScene = ({ session, ...intent }) => {
    const scene = bus.publish(intent);
    observer.track(scene, session);
    return scene;
  };

  const catalog = (groupId) => {
    const manifest = groupId ? skins.read(groupId) : null;
    if (!manifest) return { availableFiles: [], effectiveRoles: {} };
    const roles = rolesWithRules(manifest, state.get().sceneRules?.[manifest.id]);
    return { availableFiles: manifest.characters, effectiveRoles: Object.fromEntries(ROLES.map((role) => {
      const frame = frameForRole(roles, role, manifest.characters.length);
      return [role, { frame, file: manifest.characters[frame] ?? "" }];
    })) };
  };
  const observed = (sessionId, row) => {
    const snapshot = observer.snapshot(sessionId, row);
    const { availableFiles, effectiveRoles } = catalog(row?.activeGroup ?? observer.select(sessionId).row?.activeGroup);
    const labels = portraitLabels(availableFiles);
    return { ...snapshot, availableFiles: labels, effectiveRoles: Object.fromEntries(
      Object.entries(effectiveRoles).map(([role, choice]) => [role, { ...choice, file: labels[choice.frame] ?? "" }])) };
  };

  const webServer = ctx.webServer ?? (typeof ctx.get === "function" ? ctx.get("webServer") : undefined);
  if (webServer === undefined || webServer === null) {
    console.warn("[dsh-skin-groups] webServer 不可用，皮肤组功能未挂载");
    return;
  }

  // DSH 在 <body> 开始处执行这一行，早于加载页和首个会话。独立启动屏的 head 行优先。
  ctx.on?.("webserver/index-inject", table => {
    try {
      const settings = state.get();
      if (!settings.enabled) return;
      const targets = [settings.defaultGroup, ...Object.values(settings.presets ?? {})];
      const ids = [...new Set(targets.filter(Boolean))];
      const available = ids.map(id => [id, skins.read(id)]).filter(([id, m]) =>
        m?.portraitRig?.opening && settings.portraitTiming?.[id]?.entrance !== false);
      if (!available.length) return;
      const [id, m] = available[0];
      const early = targets.every(target => target === id)
        ? { id, revision: skins.revisions(m).revision, opening: m.portraitRig.opening } : null;
      const data = JSON.stringify(early).replaceAll("<", "\\u003c");
      const { installEntrance } = require("./entrance.cjs");
      table.push({ kind: "script", placement: "body", text: "(" + installEntrance + ")(" + data + ")" });
    } catch (error) {
      console.warn("[dsh-skin-groups] 无法加载开机动画，继续打开网页", error);
    }
  });

  /** 皮肤组的完整视图（含派生出的 token 覆盖，前端直接用） */
  const viewOf = (manifest, compact = false) => {
    const light = manifest.theme.light;
    const dark = manifest.theme.dark;
    // 面板保持不透明；背景的可读性由遮罩层负责（见 client.js 的 .dshsg-backdrop__veil）。
    const brandOnly = !manifest.characters.length && !manifest.backgrounds.length;
    const defaults = manifest.themeDefaults ?? manifest.theme;
    const seedFor = (seed, mode) => brandOnly ? seedOnHostMode(seed, mode) : seed;
    const previewTokens = buildTokenOverrides(seedFor(light, "light"), seedFor(dark, "dark"));
    // Explicit per-package tokens also win in the self-contained preview.
    for (const [token, pair] of Object.entries(manifest.tokens ?? {})) {
      if (isKnownToken(token)) previewTokens[token] = pair;
    }
    // A nonvisual group uses the native theme for every untouched token.
    // Keep preview-only baselines out of both the overrides and the export.
    const nativePreview = brandOnly
      ? buildTokenOverrides(seedOnHostMode(null, "light"), seedOnHostMode(null, "dark")) : null;
    const derived = nativePreview
      ? Object.fromEntries(Object.entries(previewTokens).flatMap(([token, pair]) => {
        if (Object.hasOwn(manifest.tokens ?? {}, token)) return [[token, pair]];
        const changed = Object.fromEntries(Object.entries(pair)
          .filter(([mode, value]) => value !== nativePreview[token]?.[mode]));
        return Object.keys(changed).length ? [[token, changed]] : [];
      }))
      : previewTokens;
    return {
      id: manifest.id,
      name: manifest.name,
      description: manifest.description,
      version: manifest.version,
      ...skins.revisions(manifest),
      frameCount: manifest.characters.length,
      backgrounds: manifest.backgrounds,
      characters: manifest.characters,
      characterLabels: portraitLabels(manifest.characters),
      sceneScript: manifest.characters.length ? loadSceneScript(home, manifest) : null,
      catalogRevision: manifest.characters.length ? catalogRevision(manifest) : "",
      ...(manifest.brand ? { brand: manifest.brand } : {}),
      ...(manifest.characterBase ? { characterBase: manifest.characterBase } : {}),
      ...(manifest.portraitRig ? { portraitRig: manifest.portraitRig } : {}),
      presentation: manifest.presentation,
      // 角色 → 档位。作者没写就是空对象，前端按固定规则回退（见 lib/scene.js）。
      roles: manifest.roles ?? {},
      ...(manifest.interactions ? { interactions: manifest.interactions } : {}),
      ...(manifest.effects ? { effects: manifest.effects } : {}),
      ...(manifest.motions ? { motions: manifest.motions } : {}),
      defaults: manifest.defaults ?? {},
      schemaVersion: manifest.schemaVersion ?? 1,
      tokens: derived,
      ...(compact && derived === previewTokens ? {} : { previewTokens }),
      palette: { light: resolvePalette(seedFor(light, "light")), dark: resolvePalette(seedFor(dark, "dark")) },
      paletteDefaults: {
        light: resolvePalette(seedFor(defaults.light, "light")),
        dark: resolvePalette(seedFor(defaults.dark, "dark")),
      },
    };
  };

  /**
   * Agent 工具和 HTTP 主动请求在这里发布。系统自动切档在客户端按本地时钟执行。
   *
   * @param {{ frame?: unknown, role?: unknown, reason?: unknown, group?: unknown }} intent
   * @param {'agent' | 'system'} source
   * @returns {{ ok: true, frame: number, role: string, group: string, rev: number }
   *         | { ok: false, error: string }}
   */
  const switchScene = (intent, source, target = {}) => {
    const gate = canSwitch(state.get(), source);
    if (gate.ok !== true) return gate;

    const askedGroup = typeof intent?.group === "string" && intent.group.trim() !== ""
      ? slugify(intent.group)
      : "";

    // 情况 A：调用方**明确点名**了皮肤组 → Host 用那个组的 roles 把意图解析成具体档位。
    //   此时档位是有意义的绝对坐标，前端换到这个组再切。
    if (askedGroup !== "") {
      const manifest = skins.read(askedGroup);
      if (manifest === null) return { ok: false, code: "group_not_found", error: `皮肤组不存在: ${askedGroup}` };
      const resolved = resolveIntent(intent, {
        roles: rolesWithRules(manifest, state.get().sceneRules?.[manifest.id]),
        frameCount: manifest.characters.length,
        characters: manifest.characters,
      });
      if (resolved.ok !== true) return resolved;
      const scene = publishScene({
        group: manifest.id,
        file: resolved.file ?? "",
        ...target,
        catalogGroup: manifest.id, catalogRevision: catalogRevision(manifest),
        frame: resolved.frame,
        role: resolved.role,
        source,
        reason: typeof intent?.reason === "string" ? intent.reason : "",
      });
      return { ok: true, frame: scene.frame, role: scene.role, file: resolved.file ?? manifest.characters[scene.frame], group: scene.group, rev: scene.rev };
    }

    // 没点名组时转发原始意图，由前端按已加载的组和角色映射解析。
    const parsed = parseSceneTarget(intent);
    if (!parsed.ok) return parsed;
    const { file, role, frame } = parsed;
    const scene = publishScene({
      group: "",
      file,
      ...target,
      frame,
      role,
      source,
      reason: typeof intent?.reason === "string" ? intent.reason : "",
    });
    return { ok: true, frame: scene.frame, role: scene.role, file: scene.file, group: "", rev: scene.rev, deferred: true };
  };

  /** 一次调用完成权限、切换前观测、发布与短暂等待显示确认；不增加查询工具。 */
  const executeSceneDetails = async (args, exec) => {
    const sessionId = typeof exec?.agent?.session?.id === "string" ? exec.agent.session.id : "";
    const selection = observer.select(sessionId);
    const observe = args?.debug === true ? observed : observer.snapshot.bind(observer);
    const before = observe(sessionId, selection.row);
    const permissions = scenePermissions(state.get());
    const requested = { file: args?.file ?? null, frame: args?.frame ?? null, role: args?.role ?? null };
    const base = { before, requested, permissions, previous: null, applied: false, deferred: false };
    const refused = (code, message) => ({ ...base, ok: false, code, message, current: before,
      group: before.group ?? "", groupName: before.groupName ?? "", frame: before.frame ?? null, file: before.file ?? "" });
    if (!permissions.canAgentSwitch) return refused(permissions.reasons[0].code, permissions.reasons.map((item) => item.message).join("；"));
    const activeSkin = activeSkinForAgent(exec?.agent);
    if (!activeSkin) return refused("no_active_skin_group", "当前会话未启用皮肤组");
    if (selection.reason === "ambiguous_clients") return refused("ambiguous_clients", "当前会话有多个前端窗口，无法唯一确定切换目标");
    if (exec?.signal?.aborted) return refused("cancelled", "调用已取消，未发送切换请求");
    const row = selection.row;
    const revision = catalogRevision(activeSkin);
    if ((args?.group && slugify(args.group) !== activeSkin.id)
      || (row && (!row.catalogReady || row.activeGroup !== activeSkin.id || row.catalogRevision !== revision))) {
      return { ...refused("catalog_changed", "立绘目录已更新，等待当前窗口同步后重试。"),
        availableFiles: activeSkin.characters };
    }
    // 即使还没有窗口，延期命令也必须只对发布时的会话、皮肤和目录生效。
    const target = { sessionId, session: exec.agent.session, clientId: row?.clientId ?? "",
      catalogGroup: activeSkin.id, catalogRevision: revision };
    const outcome = switchScene(args ?? {}, "agent", target);
    if (!outcome.ok) return { ...refused(outcome.code ?? "invalid_target", outcome.error), availableFiles: outcome.availableFiles ?? before.availableFiles ?? [] };
    const report = selection.row ? await observer.wait(selection.row.clientId, outcome.rev, exec?.signal) : null;
    if (report?.ack.status === "applied") await persistConfirmed(report);
    const result = report ? observe(sessionId, report) : null;
    // 确认发生后用户仍可能拖动滑条：本次结果和最新画面分别返回。
    const current = observe(sessionId);
    const applied = report?.ack.status === "applied";
    const rejected = report && !applied;
    const command = observer.commands.get(outcome.rev);
    if (report && !commandCatalogMatches(command, report)) {
      return { ...refused("catalog_changed", "立绘目录在切换期间更新，请使用新目录中的名称重试。"),
        current, availableFiles: activeSkinForAgent(exec.agent)?.characters ?? [] };
    }
    const choices = report && ["file_not_found", "ambiguous_file", "catalog_changed"].includes(report.ack.code)
      ? (() => {
          const files = catalog(report.activeGroup).availableFiles;
          return report.ack.code === "ambiguous_file" ? resolveFile(args?.file, files).availableFiles ?? files : files;
        })() : undefined;
    return { ...base, permissions: scenePermissions(state.get()), previous: report?.previous ?? null,
      ...(choices ? { availableFiles: choices } : {}), ok: !rejected, applied, deferred: !report,
      rev: outcome.rev, result, current, group: current.group ?? "", groupName: current.groupName ?? "",
      frame: current.frame ?? null, file: current.file ?? "", role: current.role ?? "",
      code: rejected ? report.ack.code : report ? "applied" : "pending_confirmation",
      message: rejected ? report.ack.error : applied ? ""
        : "切换请求已发送，尚未收到对应前端的显示确认；current 为最近观测，不代表本次请求已生效。" };
  };
  const executeScene = async (args, exec) => {
    const value = await executeSceneDetails(args, exec);
    // 仅在工具出口转换呈递名，持久化、HTTP 与客户端确认继续使用原路径。
    const byGroup = new Map();
    const label = (id, file) => {
      if (!file || !id) return file;
      if (!byGroup.has(id)) {
        const files = skins.read(id)?.characters ?? [];
        const names = portraitLabels(files);
        byGroup.set(id, new Map(files.map((name, frame) => [name, names[frame]])));
      }
      return byGroup.get(id).get(file) ?? file;
    };
    const present = (snapshot, group = snapshot?.group ?? "") => {
      if (!snapshot) return snapshot;
      const withFile = Object.hasOwn(snapshot, "file") ? { ...snapshot, file: label(group, snapshot.file) } : { ...snapshot };
      if (snapshot.target) withFile.target = present(snapshot.target, snapshot.target.group);
      return withFile;
    };
    const sessionId = exec?.agent?.session?.id ?? "";
    const activeGroup = observer.select(sessionId).row?.activeGroup;
    const candidateGroup = args?.group ? slugify(args.group)
      : value.result?.target?.group || (value.code === "catalog_changed" ? activeSkinForAgent(exec?.agent)?.id : activeGroup);
    if (value.availableFiles) value.availableFiles = value.availableFiles.map(file => label(candidateGroup, file));
    value.previous = label(value.result?.group ?? candidateGroup, value.previous);
    value.file = label(value.group, value.file);
    if (value.result) value.result = present(value.result);
    if (value.applied) {
      const result = value.result;
      value.message = `本次已确认显示「${result.groupName || result.group}」${result.file}（frame=${result.frame}，0-based${result.phase === "transitioning" ? "，旧图淡出中" : ""}）；最新画面见 current。`;
    }
    if (!value.ok && ["disabled", "locked", "agent_switch_disabled"].includes(value.code)) {
      value.message += "。" + SCENE_PERMISSION_SCOPE;
    }
    if (args?.debug !== true) return compactSceneResult(value);
    value.before = present(value.before, value.before?.group || activeGroup);
    value.current = present(value.current, value.current?.group || activeGroup);
    return value;
  };

  const handler = async (req, res) => {
    const method = String(req.method ?? "GET").toUpperCase();

    const url = new URL(String(req.url ?? "/"), "http://dsh.local");
    const pathname = url.pathname;

    // 回环检查必须在**所有**分支之前。
    // 曾经把资产分支放在这之前，导致 /asset 永远走不到校验：
    // DNS rebinding 下任意网页都能读走用户导入的全部立绘与背景图。
    if (!hostIsLoopback(req) || !originMatchesHost(req)) {
      sendJson(res, 403, { ok: false, error: "只接受本机请求" });
      return;
    }

    // ---- 资产：/dsh-skin-groups/asset?group=<id>&kind=character&index=0
    if (pathname === `${ROUTE}/asset` && (method === "GET" || method === "HEAD")) {
      const id = url.searchParams.get("group") ?? "";
      const requestedKind = url.searchParams.get("kind");
      const kind = ["base", "background", "character", "brand-mark", "brand-wordmark"].includes(requestedKind) ? requestedKind : "character";
      const index = Number(url.searchParams.get("index") ?? "0");
      if (!Number.isInteger(index) || index < 0) {
        sendJson(res, 400, { ok: false, error: "index 非法" });
        return;
      }
      const expectedCatalog = url.searchParams.get("catalog");
      if (expectedCatalog) {
        const manifest = skins.read(slugify(id));
        if (!manifest || catalogRevision(manifest) !== expectedCatalog) {
          sendJson(res, 409, { ok: false, code: "catalog_changed", error: "立绘目录已更新" });
          return;
        }
      }
      const asset = skins.resolveAsset(slugify(id), kind, index);
      if (asset === null) {
        sendJson(res, 404, { ok: false, error: "图片不存在" });
        return;
      }
      res.writeHead(200, {
        "Content-Type": asset.mime,
        ...(asset.mime === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; sandbox" } : {}),
        // 长缓存的前提是「内容变 → URL 必变」：前端把 revision（size+mtime 哈希）
        // 拼进 ?v=，所以这里可以对同一 URL 放心 immutable。
        "Cache-Control": url.searchParams.get("v") ? "private, max-age=31536000, immutable" : "no-cache",
        "Content-Length": String(asset.size),
        "X-Content-Type-Options": "nosniff",
      });
      if (method === "HEAD") {
        res.end();
        return;
      }
      // 流式发送：一张立绘 1–9MB，整读会把 Host 事件循环卡住几十毫秒，
      // 连带拖慢同时挂着的 /scene 长轮询响应。
      if (asset.bytes) { res.end(asset.bytes); return; }
      const stream = createReadStream(asset.path);
      stream.on("error", () => {
        try {
          res.destroy();
        } catch {
          /* 已经断开 */
        }
      });
      stream.pipe(res);
      return;
    }

    try {
      // ---- 列表 + 状态
      if (pathname === `${ROUTE}/state` && method === "GET") {
        const records = skins.records();
        sendJson(res, 200, {
          ok: true,
          state: state.refresh(records),
          groups: records.map(({ group }) => viewOf(group, url.searchParams.get("compact") === "1")),
          // 由 Host 下发模糊上限，Client 不再自己内联一份常量（避免两处维护）
          maxBlurPx: MAX_BLUR_PX,
          metadataVersion: skins.metadataVersion,
        });
        return;
      }

      if (pathname === ROUTE + "/brand/greeting" && method === "POST") {
        let reqBody;
        try { reqBody = JSON.parse((await readBody(req, 4096)).toString("utf8")); }
        catch (error) { if (error instanceof SkinError) throw error; throw new SkinError("invalid-request", "欢迎语请求不是合法 JSON"); }
        const { id, entry } = reqBody ?? {};
        if (typeof id !== "string" || !id || slugify(id) !== id ||
          typeof entry !== "string" || !/^[A-Za-z0-9-]{8,80}$/.test(entry)) {
          throw new SkinError("invalid-request", "欢迎语需要有效皮肤组 ID 与随机入场标识");
        }
        const brand = state.get().enabled === false ? undefined : skins.read(id)?.brand;
        if (!brand) { sendJson(res, 200, { ok: true, line: "", period: "" }); return; }
        sendJson(res, 200, { ok: true, ...claimBrandGreeting(id, brand, entry) });
        return;
      }

      // ---- 配色预览与保存（写入当前皮肤清单）
      if ((pathname === `${ROUTE}/palette` || pathname === `${ROUTE}/palette/preview`) && method === "POST") {
        const body = await readBody(req, 64 * 1024);
        let parsed;
        try { parsed = JSON.parse(body.toString("utf8")); }
        catch { throw new SkinError("invalid-palette", "请求体不是合法 JSON"); }
        const id = parsed?.id;
        if (typeof id !== "string" || id === "" || slugify(id) !== id) throw new SkinError("invalid-id", "皮肤组 id 无效");
        const theme = validatePalette(parsed.theme);
        const manifest = skins.read(id);
        if (manifest === null) throw new SkinError("not-found", "皮肤组不存在");
        const baselineTheme = manifest.themeDefaults ?? manifest.theme;
        const proposal = manifest.characters.length || manifest.backgrounds.length ? theme
          : Object.fromEntries(["light", "dark"].map(mode => {
            const authored = manifest.theme[mode];
            const current = resolvePalette(seedOnHostMode(authored, mode));
            const baseline = resolvePalette(seedOnHostMode(baselineTheme[mode], mode));
            return [mode, Object.fromEntries(Object.entries(theme[mode]).filter(([key, value]) =>
              value !== current[key] ? value !== baseline[key] || baselineTheme[mode]?.[key] !== undefined : authored?.[key] !== undefined))];
          }));
        const group = pathname.endsWith("/preview")
          ? viewOf({ ...manifest, theme: proposal, themeDefaults: baselineTheme })
          : viewOf(skins.savePalette(id, proposal, parsed.scope));
        sendJson(res, 200, { ok: true, group });
        return;
      }

      // ---- 保存状态
      if (pathname === `${ROUTE}/state` && method === "POST") {
        const body = await readBody(req, 1024 * 1024);
        let parsed;
        try {
          parsed = JSON.parse(body.toString("utf8"));
        } catch {
          sendJson(res, 400, { ok: false, error: "请求体不是合法 JSON" });
          return;
        }
        for (const rules of Object.values(parsed?.sceneRules ?? {})) {
          if (!Array.isArray(rules)) continue;
          if (rules.some((rule) => rule?.trigger === "timeout" && !validTimeoutSeconds(rule.seconds))) {
            throw new SkinError("invalid-timeout", "超时秒数必须为至少 1 秒的整数");
          }
          const seconds = rules.filter((rule) => rule?.trigger === "timeout").map((rule) => rule.seconds);
          if (new Set(seconds).size !== seconds.length) throw new SkinError("duplicate-timeout", "同一皮肤组不能重复配置相同的超时秒数");
        }
        const next = state.patch(parsed);
        if (["enabled", "presets", "defaultGroup"].some(key => Object.hasOwn(parsed ?? {}, key))) bindingsChanged();
        sendJson(res, 200, { ok: true, state: next });
        return;
      }

      // ---- 导入
      if (pathname === `${ROUTE}/capabilities` && method === "GET") {
        sendJson(res, 200, { ok: true, schemaVersions: [1, 2], capabilities: CAPABILITIES, settingsVersion: 1, guide: `${ROUTE}/guide` }); return;
      }
      if (pathname === `${ROUTE}/guide` && method === "GET") {
        const guide = readFileSync(new URL("../docs/外部Agent皮肤包编写指南.md", import.meta.url));
        res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", "Content-Length": String(guide.length), "Cache-Control": "no-cache" }); res.end(guide); return;
      }
      if (pathname === ROUTE + "/preview" && method === "DELETE") {
        skins.clearPreview(url.searchParams.get("id"));
        sendJson(res, 200, { ok: true });
        return;
      }
      if (pathname === ROUTE + "/preview" && method === "GET") {
        const index = url.searchParams.get("index");
        if (!/^\d+$/.test(index ?? "")) throw new SkinError("invalid-index", "预览索引无效");
        const { bytes, mime } = skins.previewFile(url.searchParams.get("id"), Number(index));
        res.writeHead(200, { "Content-Type": mime, "Content-Length": String(bytes.length),
          ...(mime === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; sandbox" } : {}),
          "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(bytes); return;
      }
      if (pathname === ROUTE + "/validate" && method === "POST") {
        const body = await readBody(req, MAX_UPLOAD_BYTES);
        if (url.searchParams.get("preview") === "1") {
          sendJson(res, 200, { ok: true, ...skins.preview(body) }); return;
        }
        const { manifest, files, settings } = readSkinPackage(body, { copyStored: false });
        sendJson(res, 200, { ok: true, manifest, assetCount: files.size, settings: settings ?? null }); return;
      }
      if (pathname === `${ROUTE}/settings` && (method === "GET" || method === "POST")) {
        let id = url.searchParams.get("id");
        if (method === "POST") {
          let parsed;
          try { parsed = JSON.parse((await readBody(req, 1024 * 1024)).toString("utf8")); }
          catch (error) { if (error instanceof SkinError) throw error; throw new SkinError("invalid-package-config", "设置不是合法JSON"); }
          id = parsed?.id;
          if (typeof id !== "string" || !parsed?.patch || typeof parsed.patch !== "object" || Array.isArray(parsed.patch)) throw new SkinError("invalid-package-config", "设置需要 id 和 patch 对象");
          skins.patchSettings(id, parsed.patch);
          if (Object.hasOwn(parsed.patch, "brand")) bus.notifyActivity();
        }
        const manifest = skins.author(id);
        sendJson(res, 200, { ok: true, settings: skins.readSettings(id, manifest), group: viewOf(skins.read(id)), state: state.get() }); return;
      }
      if (pathname === `${ROUTE}/export` && method === "GET") {
        const id = url.searchParams.get("id") ?? "", mode = url.searchParams.get("mode") ?? "current";
        const data = skins.exportPackage(id, mode);
        res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": String(data.length),
          "Content-Disposition": `attachment; filename="${slugify(id)}-${mode}.zip"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(data); return;
      }
      if (pathname === `${ROUTE}/import` && method === "POST") {
        const preview = url.searchParams.get("preview");
        const body = await readBody(req, preview ? 256 * 1024 : MAX_UPLOAD_BYTES);
        if (body.length === 0) {
          sendJson(res, 400, { ok: false, error: "没有收到文件内容" });
          return;
        }
        let confirmation;
        if (preview) {
          try { confirmation = JSON.parse(body.toString("utf8")); }
          catch { throw new SkinError("invalid-preview", "导入确认不是合法 JSON"); }
        }
        const manifest = preview ? skins.commitPreview(preview, confirmation) : skins.install(body);
        state.attachSkins(skins);
        bindingsChanged();
        bus.notifyActivity();
        sendJson(res, 200, { ok: true, group: viewOf(manifest), warnings: skins.lastImportWarnings ?? [] });
        return;
      }

      // ---- 删除
      if (pathname === `${ROUTE}/remove` && method === "POST") {
        const body = await readBody(req, 64 * 1024);
        let parsed;
        try {
          parsed = JSON.parse(body.toString("utf8"));
        } catch {
          sendJson(res, 400, { ok: false, error: "请求体不是合法 JSON" });
          return;
        }
        // 删除必须精确匹配。不要把拼错的输入规范化成另一组的有效 ID。
        const id = parsed?.id;
        skins.remove(id);
        // 顺手解绑
        const current = state.get();
        const presets = { ...current.presets };
        for (const [key, value] of Object.entries(presets)) {
          if (value === id) delete presets[key];
        }
        state.patch({
          presets,
          defaultGroup: current.defaultGroup === id ? "" : current.defaultGroup,
        });
        bindingsChanged();
        bus.notifyActivity();
        sendJson(res, 200, { ok: true });
        return;
      }

      // ---- preset 名单
      if (pathname === `${ROUTE}/presets` && method === "GET") {
        /** @type {{ id: string, name?: string, isDefault?: boolean, broken?: string }[]} */
        let rows = [];
        let supported = false;
        try {
          const service = typeof ctx.get === "function" ? ctx.get("agentPresets") : undefined;
          if (service !== undefined && service !== null && typeof service.list === "function") {
            const list = await service.list();
            if (Array.isArray(list)) {
              rows = list
                .filter((item) => item !== null && typeof item === "object" && typeof item.id === "string")
                .map((item) => ({
                  id: item.id,
                  name: typeof item.name === "string" ? item.name : undefined,
                  isDefault: item.isDefault === true,
                  broken: typeof item.broken === "string" ? item.broken : undefined,
                }));
              supported = true;
            }
          }
        } catch (error) {
          console.warn("[dsh-skin-groups] 读取 preset 名单失败:", error instanceof Error ? error.message : String(error));
        }
        sendJson(res, 200, { ok: true, supported, presets: rows });
        return;
      }

      // ---- 场景推送：长轮询。客户端带 ?since=<rev> 来等下一次切换。
      // 只接受本机请求（回环检查已在上面统一做过）。
      if (pathname === `${ROUTE}/scene` && method === "GET") {
        const sessionId = url.searchParams.get("sessionId") ?? "";
        observer.touch(url.searchParams.get("clientId") ?? "", sessionId);
        const since = Number(url.searchParams.get("since") ?? "0");
        const ac = new AbortController();
        res.on("close", () => ac.abort());
        const activitySince = url.searchParams.has("activitySince") ? Number(url.searchParams.get("activitySince")) : undefined;
        const result = await bus.wait(Number.isFinite(since) ? since : 0, SCENE_WAIT_MS, ac.signal, activitySince);
        if (res.writableEnded === true || res.destroyed === true) return;
        const memory = await readSceneMemory(sessionId, url.searchParams.get("group") ?? "");
        sendJson(res, 200, { ok: true, ...result, epoch: bus.epoch, activityRev: bus.activityRev, activity: activity.snapshot(sessionId), memory,
          catalogError: catalogs.errorFor(sessionId), metadataVersion: skins.metadataVersion });
        return;
      }

      if (pathname === `${ROUTE}/scene/memory` && method === "GET") {
        sendJson(res, 200, { ok: true, ...await readSceneMemory(url.searchParams.get("sessionId") ?? "", url.searchParams.get("group") ?? "") });
        return;
      }
      if (pathname === `${ROUTE}/scene/memory` && method === "POST") {
        const body = await readBody(req, 8192);
        let parsed;
        try { parsed = JSON.parse(body.toString("utf8")); }
        catch { throw new SkinError("invalid-memory", "立绘记忆不是合法 JSON"); }
        if (!parsed || typeof parsed.sessionId !== "string" || !parsed.sessionId || parsed.sessionId.length > 128
          || typeof parsed.group !== "string" || slugify(parsed.group) !== parsed.group
          || !["manual", "system"].includes(parsed.source) || !Number.isFinite(parsed.at) || parsed.at < 0 || parsed.at > Date.now() + 60000) {
          throw new SkinError("invalid-memory", "立绘记忆参数无效");
        }
        const group = skins.read(parsed.group);
        if (!group || (parsed.source === "manual" && !group.characters.includes(parsed.file))) throw new SkinError("invalid-memory", "立绘记忆对应的图片不存在");
        sendJson(res, 200, { ok: true, ...await memories.save(parsed.sessionId, parsed.group, {
          source: parsed.source, file: parsed.file, at: parsed.at,
        }) });
        return;
      }

      if (pathname === `${ROUTE}/tools` && method === "GET") {
        const agents = typeof ctx.get === "function" ? ctx.get("agents") : undefined;
        const agent = agents?.get?.(url.searchParams.get("sessionId") ?? "");
        const tools = ctx.get?.("tools");
        // 未绑定会话时不能使用全局注册表代替该会话的可见列表。
        const offered = tools?.getAll
          ? (agent ? tools.getAll(agent).map(tool => tool.name) : [])
          : [...(tools?.view?.(agent)?.visible?.keys?.() ?? [])];
        const names = offered.filter(name => !isSceneTool(name))
          .sort((a, b) => a.localeCompare(b));
        sendJson(res, 200, { ok: true, tools: names });
        return;
      }

      if (pathname === `${ROUTE}/headpat/report` && method === "POST") {
        let body;
        try { body = JSON.parse((await readBody(req, 4096)).toString("utf8")); }
        catch (error) {
          if (error instanceof SkinError) throw error;
          sendJson(res, 400, { ok: false, delivered: false, code: "invalid_report", message: "摸头回报不是合法 JSON", retryable: false });
          return;
        }
        const result = headpats.deliver(body);
        sendJson(res, result.code === "invalid_report" ? 400 : 200, result);
        return;
      }

      if (pathname === `${ROUTE}/scene/report` && method === "POST") {
        const body = await readBody(req, 16 * 1024);
        let report;
        try { report = JSON.parse(body.toString("utf8")); }
        catch { sendJson(res, 400, { ok: false, error: "请求体不是合法 JSON" }); return; }
        const accepted = observer.report(report);
        let memoryError = "";
        if (accepted) {
          await catalogs.sync(report.sessionId);
          for (const item of [...(Array.isArray(report.results) ? report.results : []), { ack: report.ack }]) {
            if (item?.ack?.rev) {
              const result = await persistConfirmed(observer.results.get(`${report.clientId}:${item.ack.rev}`));
              if (result?.error) memoryError = result.error;
            }
          }
        }
        sendJson(res, 200, { ok: true, accepted, ...(memoryError ? { memoryError } : {}), catalogError: catalogs.errorFor(report.sessionId) });
        return;
      }

      // ---- 场景：主动切档（agent 工具与前端共用同一个入口）
      if (pathname === `${ROUTE}/scene` && method === "POST") {
        const body = await readBody(req, 64 * 1024);
        let parsed;
        try {
          parsed = JSON.parse(body.toString("utf8"));
        } catch {
          sendJson(res, 400, { ok: false, error: "请求体不是合法 JSON" });
          return;
        }
        const outcome = switchScene(parsed, "agent");
        if (outcome.ok !== true) {
          sendJson(res, 400, outcome);
          return;
        }
        sendJson(res, 200, outcome);
        return;
      }

      sendJson(res, 404, { ok: false, error: "未知路由" });
    } catch (error) {
      if (error instanceof SkinError) {
        sendJson(res, 400, { ok: false, error: error.message, code: error.code });
        return;
      }
      console.error("[dsh-skin-groups] 请求失败:", error);
      sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  };

  ctx.effect(
    () => webServer.register({ kind: "prefix", path: ROUTE, handler }),
    "dsh-skin-groups: HTTP 路由",
  );

  // ---------------------------------------------------------------- agent 工具
  //
  // 为什么工具注册在 Host 而不是别处：立绘在浏览器里渲染，但「谁该切档」的
  // 决定权在会话里干活的模型。工具跑在 Host，通过 SceneBus 把意图推给前端。
  //
  // 刻意不引入 @deepseek-ai/dsh-tools 的 defineTool：本插件与它没有依赖关系，
  // 手写等价的 definition（schema + output.render + execute）就够，
  // 少一个 peerDependency 就少一次「装不上」。
  const sceneTools = installSceneTool(ctx, {
    name: "switch_scene",
    description:
      "选择当前皮肤组的立绘。applied=true 表示已显示；deferred=true 表示待确认。" +
      "previous 为同会话同组上次成功的 Agent 主动选择，并非当前画面；无可用值时为 null。\n" +
      "当前组文件名由“DSH 宿主广播·立绘文件目录”提供，以本会话最新目录为准。\n" +
      HEADPAT_TOOL_DESCRIPTION,
    parameters: {
      type: "object",
      properties: {
        file: { type: "string", description: "首选。使用当前立绘目录中的名称，例如 cha_shy。兼容完整相对路径；不能与 role、frame 同传。" },
        role: {
          type: "string",
          enum: [...ROLES],
          description: "按意图选立绘：idle=空闲，working=工作，error=出错；与 frame 同传时以 role 为准。",
        },
        frame: {
          type: "number",
          description: "目标档位号，从 0 开始。",
        },
        reason: {
          type: "string",
          description: "简短切换理由，显示给用户。",
        },
        debug: { type: "boolean", description: "仅诊断时设为 true，返回完整观测。" },
      },
      required: [],
      additionalProperties: false,
    },
    output: {
      // 必须是**合法的 JSON Schema 子集**（JsonSchemaNode）。
      // 踩过的坑（2026-10-21）：这里原来写 `{ type: "json" }`，
      // tools.register() 第一步就 assertSupportedJsonSchema(output.schema)
      // （@deepseek-ai/dsh-tools lib/index.js:2978），`"json"` 不是合法 type
      // → 抛 JsonSchemaError → 整条插件 fiber 变 failed：
      // 路由 404、switch_scene 不出现，看起来就像「立绘包被卸载了」。
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean", description: "是否未被拒绝或判失败；显示成功以 applied 为准。" },
          message: { type: "string", description: "给人看的一句话结果" },
          previous: { oneOf: [{ type: "string" }, { type: "null" }], description: "本次操作之前、同会话同皮肤组最近成功的主动选择；无可用值为 null" },
          role: { type: "string", description: "仅 debug：观测角色" },
          group: { type: "string", description: "最近确认显示的皮肤组；尚无观测时为空" },
          frame: {
            oneOf: [{ type: "number" }, { type: "null" }],
            description: "最近确认显示的 0-based 档位；尚无观测时为 null",
          },
          applied: { type: "boolean" },
          deferred: { type: "boolean" },
          file: { oneOf: [{ type: "string" }, { type: "null" }], description: "本次确认的主动选择文件，未成功为 null；debug 下保留原观测字段含义" },
          before: { type: "object", additionalProperties: true },
          result: { oneOf: [{ type: "object", additionalProperties: true }, { type: "null" }], description: "本次请求确认时的画面；尚未确认时为 null" },
          current: { type: "object", additionalProperties: true },
          permissions: { type: "object", additionalProperties: true },
        },
        additionalProperties: true,
      },
      render: (_args, value) => [{ type: "text", text: JSON.stringify(value) }],
    },
    execute: executeScene,
  }, activeSkinForAgent, (agent, skin) => catalogs.prune(agent, undefined, skin));

  // ---------------------------------------------------------------- 提示词
  //
  // section 只保留稳定规则；目录由正式绑定事件定向投递，不依赖 persona 是否保留该段落。
  const systemPrompt = ctx.systemPrompt ?? (typeof ctx.get === "function" ? ctx.get("systemPrompt") : undefined);
  const hasSceneContext = ({ agent, toolSet } = {}) => {
    return !!activeSkinForAgent(agent) && sceneToolVisible(ctx.get?.("tools"), agent, toolSet);
  };
  if (typeof systemPrompt?.context === "function") ctx.effect(() => systemPrompt.context({
    name: "dsh-skin-groups:scene-policy",
    order: 220,
    required: true,
    text: (context) => hasSceneContext(context) ? scenePolicyText(state.get()) : "",
  }), "dsh-skin-groups: 立绘权限快照");
  if (typeof systemPrompt?.section === "function") ctx.effect(() => systemPrompt.section({
    name: "dsh-skin-groups:scene",
    order: 2950,
    text: (context) => hasSceneContext(context)
      ? "气氛合适时可主动换立绘；用户说正事或正在干活时不要主动切换，也不要频繁切换。换档无需在正文解释。"
      : "",
  }), "dsh-skin-groups: 提示词");

  if (typeof ctx.on === "function") {
    ctx.effect(() => attachAutoScene(ctx, activity), "dsh-skin-groups: automatic activity");
    ctx.on("session/created", () => bus.notifyActivity(), { global: true });
  }
  ctx.effect(() => () => { skins.clearPreview(); memories.dispose(); activity.dispose(); bus.dispose(); observer.dispose(); }, "dsh-skin-groups: scene bus");

  console.log(`[dsh-skin-groups] 已挂载，皮肤组目录: ${root}`);
  return sceneTools.ready;
};
