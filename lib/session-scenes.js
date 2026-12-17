/** 会话内的画面记忆。只写 ignorable 插件记录，不投影为模型消息。 */
import { acquireProjection, sessionPackages } from "./runtime.js";
import { isAbnormalTurnEnd } from "./scene.js";

export const SCENE_RECORD = "plugin:dsh-skin-groups/portrait";
export const SCENE_PROJECTION = "dsh-skin-groups:portrait-memory";

export function foldSceneMemory(state, event) {
  if (event.type === "turn/start") return { ...state, turnSeq: event.seq, turnAt: event.time, turn: event.data?.turn ?? -1, abnormal: false };
  if (event.type === "turn/end" && event.data && event.data.turn === state.turn) {
    return { ...state, abnormal: isAbnormalTurnEnd(event.data.reason) };
  }
  const data = event.data;
  if (event.type !== SCENE_RECORD || event.ignorable !== true || data?.v !== 1
    || typeof data.group !== "string" || !data.group || data.group.length > 128
    || !Number.isFinite(data.at)) return state;
  const selection = data.selection;
  if (selection !== null && (!selection || !["agent", "manual"].includes(selection.source)
    || typeof selection.file !== "string" || !selection.file || selection.file.length > 512
    || !Number.isSafeInteger(selection.turnSeq))) return state;
  const prior = state.groups[data.group];
  if (prior && data.at < prior.at) return state;
  const agent = data.agent ?? prior?.agent ?? null;
  if (data.agent && (!Number.isSafeInteger(data.agent.rev) || data.agent.rev < 1 || typeof data.agent.epoch !== "string")) return state;
  if (data.agent && prior?.agent?.epoch === data.agent.epoch && prior.agent.rev >= data.agent.rev) return state;
  return { ...state, groups: { ...state.groups, [data.group]: {
    selection, at: data.at, agent,
  } } };
}

const initial = () => ({ turnSeq: -1, turnAt: 0, turn: -1, abnormal: false, groups: {} });

export class SessionScenes {
  constructor(ctx, changed = () => {}) {
    this.ctx = ctx;
    this.changed = changed;
    this.disposed = false;
    this.ready = null;
    this.projection = null;
    this.flights = new Map();
    this.error = "";
    this.scopedCtx = typeof ctx.inject === "function" ? null : ctx;
    if (typeof ctx.inject === "function") this.scopeFiber = ctx.inject(["loader", "sessions", "sessionProjections"], (scope) => {
      if (this.disposed) return;
      this.scopedCtx = scope;
      scope.effect(() => () => {
        if (this.scopedCtx !== scope) return;
        this.projection?.dispose(); this.projection = null; this.scopedCtx = null; this.ready = null;
      });
    });
  }
  initialize() {
    if (this.disposed) return Promise.resolve(false);
    if (this.ready) return this.ready;
    const pending = Promise.resolve().then(async () => {
      try {
        if (!this.scopedCtx && this.scopeFiber) {
          if (!this.ctx.get?.("loader") || !this.ctx.get?.("sessions") || !this.ctx.get?.("sessionProjections")) return false;
          await this.scopeFiber.await();
        }
        if (this.disposed) return false;
        const scope = this.scopedCtx ?? this.ctx;
        const loader = scope.get?.("loader"), projections = scope.get?.("sessionProjections");
        if (!loader?.import || !projections?.register) return false;
        // 由正式 Loader 使用当前组合的 resolver 导入，避免硬编码安装路径或新装依赖。
        const { name, tree } = sessionPackages(scope);
        const [session, schema] = await Promise.all([
          tree.import(name), tree.import("@deepseek-ai/schemastery"),
        ]);
        if (this.disposed || scope !== (this.scopedCtx ?? this.ctx)) return false;
        if (typeof session.appendPluginRecord !== "function") throw new Error("当前内核缺少插件记录接口");
        const z = schema.default;
        const stateSchema = z.object({ turnSeq: z.number(), turnAt: z.number(), turn: z.number(), abnormal: z.boolean(), groups: z.dict(z.object({
          selection: z.union([z.const(null), z.object({ file: z.string(), source: z.union([z.const("agent"), z.const("manual")]), turnSeq: z.number() })]),
          at: z.number(), agent: z.union([z.const(null), z.object({ epoch: z.string(), rev: z.number() })]),
        }), z.string()) });
        const handle = await acquireProjection(projections, { key: SCENE_PROJECTION, stateVersion: 4, stateSchema,
          init: initial, apply: foldSceneMemory });
        if (this.disposed || scope !== (this.scopedCtx ?? this.ctx) || this.ready !== pending) { await handle.dispose(); return false; }
        this.projection = handle;
        this.append = session.appendPluginRecord;
        this.error = "";
        return true;
      } catch (error) {
        if (this.disposed || this.ready !== pending) return false;
        this.error = "会话立绘记忆不可用：" + (error instanceof Error ? error.message : String(error));
        console.warn("[dsh-skin-groups] " + this.error);
        return false;
      }
    }).then((ready) => {
      // 失败不缓存为永久结果；旧作用域的完成回调不能清除新初始化。
      if (!ready && this.ready === pending) this.ready = null;
      return ready;
    });
    this.ready = pending;
    return pending;
  }
  session(id) {
    const scope = this.scopedCtx ?? this.ctx;
    return scope.get?.("sessions")?.get?.(id);
  }
  async read(id, group) {
    if (!id || !group) return { supported: false };
    const ready = this.initialize();
    if (!(await ready) || this.disposed || this.ready !== ready) return { supported: false, error: this.error || "当前运行环境未提供会话记录服务" };
    const session = this.session(id);
    if (!session) return { supported: true, pending: true };
    const state = this.projection.stateOf(session) ?? initial();
    const entry = state.groups[group];
    return { supported: true, abnormal: state.abnormal, selection: entry?.selection ? {
      ...entry.selection, at: entry.at, hold: entry.selection.turnSeq === state.turnSeq,
    } : null };
  }
  async save(id, group, choice) {
    const previous = this.flights.get(id) ?? Promise.resolve();
    const task = previous.catch(() => {}).then(async () => {
      const ready = this.initialize();
      if (!(await ready) || this.disposed || this.ready !== ready) return { saved: false, error: this.error || "当前运行环境未提供会话记录服务" };
      const session = this.session(id);
      if (!session) return { saved: false, pending: true, error: "会话尚未装载，请稍后重试保存" };
      const state = this.projection.stateOf(session) ?? initial();
      const prior = state.groups[group];
      const finish = async (result) => {
        const sessions = this.scopedCtx?.get?.("sessions");
        if (sessions?.flush) await sessions.flush(session);
        else await this.scopedCtx?.parallel?.("session/flush", session);
        return result;
      };
      const at = choice.at;
      if (!Number.isFinite(at) || (prior && at < prior.at)) return { saved: false, stale: true };
      if (choice.agent && prior?.agent?.epoch === choice.agent.epoch && prior.agent.rev >= choice.agent.rev) return finish({ saved: true, unchanged: true });
      if (choice.source === "system" && !prior?.selection) return finish({ saved: true, unchanged: true });
      const selection = choice.source === "system" ? null : {
        file: choice.file, source: choice.source, turnSeq: at >= state.turnAt ? state.turnSeq : -2,
      };
      if (selection && !["agent", "manual"].includes(selection.source)) return { saved: false, error: "立绘记录来源无效" };
      if (!choice.agent && prior?.at === at && prior.selection?.file === selection?.file
        && prior.selection?.source === selection?.source && prior.selection?.turnSeq === selection?.turnSeq) return finish({ saved: true, unchanged: true });
      if (choice.stillCurrent && !choice.stillCurrent()) return { saved: false, stale: true };
      this.append(session, SCENE_RECORD, { v: 1, group, selection, at,
        ...(choice.agent ? { agent: choice.agent } : {}) });
      this.changed();
      return finish({ saved: true });
    });
    this.flights.set(id, task);
    try { return await task; }
    finally { if (this.flights.get(id) === task) this.flights.delete(id); }
  }
  dispose() { this.disposed = true; this.projection?.dispose(); this.projection = null; this.flights.clear(); }
}
