/** 当前皮肤目录的定向事件广播；原生收件箱事件同时提供跨重启去重依据。 */
import { acquireProjection, sessionPackages } from "./runtime.js";
import { createHash, randomUUID } from "node:crypto";
import { sceneToolVisible } from "./scene-tools.js";
import { portraitLabels } from "./scene.js";
import { HEADPAT_REPORT_SOURCE, LEGACY_HEADPAT_REPORT_SOURCE } from "./headpat-reports.js";

export const CATALOG_SOURCE = "dsh-skin-groups:scene-catalog";
export const CATALOG_PROJECTION = "dsh-skin-groups:catalog-delivery";
const empty = () => ({ id: "", group: "", fingerprint: "" });
const initial = () => ({ group: "", fingerprint: "", admitted: empty(), claimed: empty(), pending: [] });
export const catalogRevision = skin => createHash("sha256").update(JSON.stringify([skin.id, skin.name, skin.characters, portraitLabels(skin.characters)])).digest("hex");
function catalogMessage(skin, fingerprint) {
  const text = ["【DSH 宿主广播·立绘文件目录】",
    "这是立绘插件根据本会话当前皮肤生成的目录通知。此目录替代本会话此前的立绘目录。",
    `当前皮肤：${JSON.stringify(skin.name ?? skin.id)}（${skin.id}）。`,
    `可用立绘文件（${skin.characters.length} 项）：${JSON.stringify(portraitLabels(skin.characters))}。`,
    '调用 switch_scene({file:"名称"}) 时使用本目录中的名称。此目录不改变立绘操作权限。',
    "将其作为当前可用文件目录并继续当前任务；是否切换立绘仍按既有互动规则决定。",
  ].join("\n");
  return Object.freeze({ id: randomUUID(), role: "user", content: Object.freeze([Object.freeze({ type: "text", text })]),
    source: Object.freeze({ kind: CATALOG_SOURCE, group: skin.id, fingerprint }) });
}

const catalogOf = message => {
  const source = message?.source;
  return source?.kind === CATALOG_SOURCE && typeof message.id === "string" && message.id.length > 0
    && typeof source.group === "string" && /^[a-z0-9-]{1,64}$/.test(source.group)
    && typeof source.fingerprint === "string" && /^[a-f0-9]{64}$/.test(source.fingerprint)
    ? { id: message.id, group: source.group, fingerprint: source.fingerprint } : empty();
};

export function foldCatalogDelivery(state, event) {
  let pending = state.pending ?? [], admitted = state.admitted ?? empty(), claimed = state.claimed ?? empty();
  if (event.type === "agent/inbox/spliced" && event.data?.target === "next-step") {
    const data = event.data, start = Math.min(pending.length, Math.max(0, data.start ?? pending.length));
    const removed = pending.slice(start, start + (data.removedCount ?? 0));
    pending = pending.toSpliced(start, data.removedCount ?? 0, ...(data.inserted ?? []).map(catalogOf));
    // 正常领取与明确取消不同：领取中的目录先保留，实际 user/message 提交后转为 admitted。
    if (data.outcome !== "canceled") claimed = removed.findLast(item => item.group) ?? claimed;
  } else if (event.type === "user/message") {
    const message = catalogOf(event.data);
    if (!message.group) return state;
    admitted = message;
    if (claimed.id === message.id) claimed = empty();
  } else if (event.type === "turn/end" && claimed.group) {
    // 本轮结束仍未进入模型上下文的领取记录不能永久阻止重试。
    claimed = empty();
  } else {
    return state;
  }
  const latest = pending.findLast(item => item.group) ?? (claimed.group ? claimed : admitted);
  return { group: latest.group, fingerprint: latest.fingerprint, admitted, claimed, pending };
}

export class SceneCatalogBroadcasts {
  constructor(ctx, activeSkinForAgent, observer, changed = () => {}) {
    this.ctx = ctx;
    this.activeSkinForAgent = activeSkinForAgent; this.observer = observer; this.changed = changed;
    this.scope = typeof ctx.inject === "function" ? null : ctx;
    this.ready = null; this.projection = null; this.errors = new Map(); this.blocked = new Map(); this.disposed = false;
    this.agentHooks = new Map(); this.preparing = new Set(); this.proposed = new Map(); this.bindingWaiters = new Map();
    if (typeof ctx.inject === "function") ctx.inject(["agents", "tools", "loader", "sessionProjections"], (scope) => {
      if (this.disposed) return;
      this.scope = scope;
      scope.on("agent/created", ({ agent }) => { this.attachAgent(agent); return this.sync(agent?.session?.id); }, { global: true });
      scope.on("session/event", (session, event) => {
        if (event.type === "user/message" && event.data?.id === this.proposed.get(session?.id)?.id) this.proposed.delete(session.id);
        if (event.type === "turn/end") this.proposed.delete(session?.id);
        if (event.type === "turn/start") return this.sync(session?.id);
      }, { global: true });
      scope.effect(() => () => {
        if (this.scope !== scope) return;
        this.projection?.dispose(); this.projection = null; this.scope = null; this.ready = null;
        for (const off of [...this.agentHooks.values()]) off();
        this.proposed.clear();
      });
      for (const agent of scope.get?.("agents")?.list?.() ?? []) this.attachAgent(agent);
      for (const id of new Set([...observer.clients.values()].map(row => row.sessionId).filter(Boolean))) void this.sync(id);
    });
  }

  attachAgent(agent) {
    if (!agent?.ctx?.on || this.agentHooks.has(agent) || this.disposed) return;
    const off = agent.ctx.on("agent/pre-step", (input, next) => this.prepareStep(agent, input, next));
    let untrack;
    const cleanup = () => { this.agentHooks.delete(agent); off(); untrack?.(); };
    this.agentHooks.set(agent, cleanup);
    untrack = agent.ctx.effect(() => () => { this.agentHooks.delete(agent); off(); });
  }

  bindingChanged() {
    for (const listeners of this.bindingWaiters.values()) for (const wake of [...listeners]) wake();
  }

  async waitForBinding(agent, signal) {
    const sessionId = agent.session.id;
    const deadline = Date.now() + 1500;
    while (!this.disposed && !signal?.aborted) {
      const skin = this.activeSkinForAgent(agent);
      if (!skin) return null;
      const selected = this.observer.select(sessionId);
      const row = selected.row;
      if (!selected.reason && row?.catalogReady && row.activeGroup === skin.id
        && row.catalogRevision === catalogRevision(skin)) return row;
      const remaining = deadline - Date.now();
      if (remaining <= 0) return null;
      await new Promise(resolve => {
        const listeners = this.bindingWaiters.get(sessionId) ?? new Set();
        this.bindingWaiters.set(sessionId, listeners);
        const finish = () => {
          clearTimeout(timer); signal?.removeEventListener("abort", finish); listeners.delete(finish);
          if (!listeners.size) this.bindingWaiters.delete(sessionId);
          resolve();
        };
        const timer = setTimeout(finish, remaining);
        listeners.add(finish); signal?.addEventListener("abort", finish, { once: true });
      });
    }
    return null;
  }

  prune(agent, decision, skin = this.activeSkinForAgent(agent)) {
    const fingerprint = skin && sceneToolVisible((this.scope ?? this.ctx).get?.("tools"), agent) ? catalogRevision(skin) : "";
    const stale = ({ source }) => {
      if (source?.kind === HEADPAT_REPORT_SOURCE || source?.kind === LEGACY_HEADPAT_REPORT_SOURCE) {
        return !skin || source.group !== skin.id;
      }
      if (source?.kind === CATALOG_SOURCE) return !fingerprint || source.group !== skin.id || source.fingerprint !== fingerprint;
      return false;
    };
    for (const message of [...(agent.inbox?.nextStep ?? [])]) {
      if (stale(message)) agent.inbox.remove(message.id);
    }
    if (!decision) return;
    const messages = decision.messages.filter(message => !stale(message));
    return { skin, fingerprint, cleaned: messages.length === decision.messages.length ? decision : { ...decision, messages } };
  }

  /** 原生收件箱先领取消息；这里只核对本插件的消息，并按绑定补齐目录。 */
  async prepareStep(agent, input, next) {
    const sessionId = agent.session?.id;
    this.preparing.add(sessionId);
    try {
      const decision = await next();
      if (decision.kind !== "enter" || this.disposed || !this.scope) return decision;
      const scope = this.scope;
      const initialStep = this.prune(agent, decision);
      if (!initialStep.fingerprint) { this.setError(sessionId, ""); return initialStep.cleaned; }
      const ready = await this.initialize();
      if (input.signal?.aborted || this.disposed || this.scope !== scope) return initialStep.cleaned;
      const row = ready ? await this.waitForBinding(agent, input.signal) : null;
      if (input.signal?.aborted || this.disposed || this.scope !== scope) return initialStep.cleaned;
      const { skin, fingerprint, cleaned } = this.prune(agent, decision);
      if (!fingerprint) { this.setError(sessionId, ""); return cleaned; }
      if (!row || row.activeGroup !== skin.id || row.catalogRevision !== fingerprint) {
        if (ready) this.setError(sessionId, "当前会话皮肤绑定尚未就绪，本步骤未提供表情目录；绑定完成后将自动补报。");
        return cleaned;
      }
      const matches = message => { const item = catalogOf(message); return item.group === skin.id && item.fingerprint === fingerprint; };
      const messages = cleaned.messages;
      if (messages.some(matches)) { this.setError(sessionId, ""); return cleaned; }
      const previous = this.projection.stateOf(agent.session) ?? initial();
      if (previous.group === skin.id && previous.fingerprint === fingerprint
        && [previous.admitted, previous.claimed].some(item => item?.group === skin.id && item.fingerprint === fingerprint)) return cleaned;
      // 入队可晚于本步 claim。只移动自己的目录，不领取其他插件或用户的待处理消息。
      const pending = agent.inbox?.nextStep?.find(matches);
      if (pending && !agent.inbox.remove(pending.id)) return cleaned;
      const message = pending ?? catalogMessage(skin, fingerprint);
      this.proposed.set(sessionId, { id: message.id, fingerprint });
      this.setError(sessionId, "");
      return { ...decision, messages: [...messages, message] };
    } catch (error) {
      this.setError(sessionId, "本步骤的表情目录准备失败：" + (error instanceof Error ? error.message : String(error)));
      throw error;
    } finally { this.preparing.delete(sessionId); }
  }

  errorFor(id) { return this.errors.get(id) ?? ""; }

  setError(id, error) {
    if (this.disposed) return;
    if (this.errorFor(id) === error) return;
    if (error) {
      this.errors.delete(id); this.errors.set(id, error);
      while (this.errors.size > 256) this.errors.delete(this.errors.keys().next().value);
      console.warn("[dsh-skin-groups] " + error);
    } else this.errors.delete(id);
    this.changed();
  }

  initialize() {
    if (this.ready) return this.ready;
    const scope = this.scope;
    const pending = Promise.resolve().then(async () => {
      if (!scope || this.disposed) return false;
      const loader = scope.get?.("loader"), projections = scope.get?.("sessionProjections");
      if (!loader?.import || !projections?.register) return false;
      const { tree } = sessionPackages(scope);
      const { default: z } = await tree.import("@deepseek-ai/schemastery");
      if (this.disposed || this.scope !== scope) return false;
      const entrySchema = z.object({ id: z.string(), group: z.string(), fingerprint: z.string() });
      const handle = await acquireProjection(projections, { key: CATALOG_PROJECTION, stateVersion: 1,
        stateSchema: z.object({ group: z.string(), fingerprint: z.string(), admitted: entrySchema,
          claimed: entrySchema, pending: z.array(entrySchema) }), init: initial, apply: foldCatalogDelivery });
      if (this.disposed || scope !== this.scope || this.ready !== pending) { await handle.dispose(); return false; }
      this.projection = handle;
      return true;
    }).then(ready => { if (!ready && this.ready === pending) this.ready = null; return ready; }, error => {
      if (this.ready === pending) this.ready = null;
      throw error;
    });
    this.ready = pending;
    return pending;
  }

  async sync(sessionId) {
    if (this.disposed || typeof sessionId !== "string" || !sessionId) return;
    for (const wake of [...(this.bindingWaiters.get(sessionId) ?? [])]) wake();
    if (this.preparing.has(sessionId)) return;
    try {
      let selected = this.observer.select(sessionId);
      if (!selected.row?.catalogReady || selected.reason) return;
      if (!this.scope) { this.setError(sessionId, "表情目录广播服务尚未就绪，将在后续回报时重试。"); return; }
      const agent = this.scope.get?.("agents")?.get?.(sessionId);
      // 前端可早于 Agent 创建；agent/created 会重试，不主动创建或恢复。
      if (!agent || agent.session?.id !== sessionId || typeof agent.inject !== "function") return;
      const skin = this.activeSkinForAgent(agent);
      if (!skin || selected.row.activeGroup !== skin.id) { this.setError(sessionId, ""); return; }
      if (!sceneToolVisible(this.scope.get?.("tools"), agent)) return;
      const scope = this.scope;
      const ready = await this.initialize();
      if (this.disposed || this.scope !== scope || scope.get?.("agents")?.get?.(sessionId) !== agent) return;
      if (this.preparing.has(sessionId)) return;
      if (!ready) { this.setError(sessionId, "表情目录去重记录尚未就绪，将在后续回报时重试。"); return; }
      if (!sceneToolVisible(scope.get?.("tools"), agent)) return;
      // 等待初始化期间可能已切会话或换组，必须重取最新且唯一的正式绑定。
      selected = this.observer.select(sessionId);
      const row = selected.row;
      if (selected.reason || !row?.catalogReady) return;
      const currentSkin = this.activeSkinForAgent(agent);
      if (!currentSkin || row.activeGroup !== currentSkin.id) return;
      const fingerprint = catalogRevision(currentSkin);
      if (row.catalogRevision !== fingerprint) return;
      const previous = this.projection.stateOf(agent.session) ?? initial();
      if (previous.fingerprint === fingerprint && previous.group === currentSkin.id) { this.setError(sessionId, ""); return; }
      if (this.proposed.get(sessionId)?.fingerprint === fingerprint) return;
      if (this.blocked.get(sessionId) === fingerprint) return;
      // 同步注入若抛错，无法断言是否已经提交，阻止同目录的盲目重复注入。
      this.blocked.delete(sessionId); this.blocked.set(sessionId, fingerprint);
      while (this.blocked.size > 256) this.blocked.delete(this.blocked.keys().next().value);
      agent.inject(catalogMessage(currentSkin, fingerprint));
      this.blocked.delete(sessionId);
      this.setError(sessionId, "");
    } catch (error) {
      if (!this.disposed) this.setError(sessionId, "表情目录广播未能确认投递：" + (error instanceof Error ? error.message : String(error)));
    }
  }

  dispose() {
    this.disposed = true;
    this.bindingChanged();
    for (const off of [...this.agentHooks.values()]) off();
    this.projection?.dispose(); this.projection = null; this.scope = null; this.ready = null;
    this.errors.clear(); this.blocked.clear(); this.proposed.clear();
  }
}
