import { isAbnormalTurnEnd, isSceneTool, TOOL_HOLD_MS } from "./scene.js";

/** 当前轮的短生命周期状态，不存思考正文、不回扫日志、不追加会话记录。 */
export class AutoSceneActivity {
  constructor(changed, now = Date.now) {
    this.changed = changed;
    this.now = now;
    this.sessions = new Map();
    this.order = 0;
  }
  get(id) { return this.sessions.get(id) ?? null; }
  event(id, event) {
    if (!id || !event?.data) return;
    const data = event.data;
    if (event.type === "turn/start") {
      this.sessions.delete(id);
      this.sessions.set(id, { turn: data.turn, step: null, running: true, startedAt: event.time ?? this.now(),
        abnormal: false, thinking: false, attempt: null, reasoningIndex: null, tools: [] });
      while (this.sessions.size > 128) this.sessions.delete(this.sessions.keys().next().value);
      this.changed(); return;
    }
    const row = this.get(id);
    // 历史会话的回合可能开始于本次插件加载之前，投影仍能收到其结束事件。
    if (!row && event.type === "turn/end") this.changed();
    if (!row || row.turn !== data.turn) return;
    if (event.type === "step/start") { row.step = data.step; row.stepOpen = true; return; }
    if (event.type === "step/end") {
      if (row.step !== data.step) return;
      for (const tool of row.tools) if (tool.step === data.step) tool.done = true;
      row.stepOpen = false; row.thinking = false; this.changed();
    }
    if (event.type === "turn/end") {
      row.running = false; row.thinking = false; row.attempt = null;
      row.abnormal = isAbnormalTurnEnd(data.reason);
      for (const tool of row.tools) tool.done = true;
      if (row.abnormal) row.tools = [];
      this.changed();
    }
  }
  tool(id, name) {
    const row = this.get(id);
    if (!row?.running || !row.stepOpen || typeof name !== "string" || isSceneTool(name)) return;
    row.tools = row.tools.filter((tool) => tool.name !== name && (!tool.done || tool.until > this.now()));
    row.tools.push({ name, step: row.step, until: this.now() + TOOL_HOLD_MS, done: false, order: ++this.order });
    if (row.tools.length > 128) row.tools.shift();
    this.changed();
  }
  stream(id, frame) {
    const row = this.get(id);
    if (!row?.running || !frame) return;
    const previous = row.thinking;
    if (frame.type === "start") {
      if (frame.turn !== row.turn || frame.step !== row.step) return;
      row.attempt = frame.attemptId; row.thinking = false; row.reasoningIndex = null;
    } else if (frame.attemptId === row.attempt) {
      const chunk = frame.type === "chunk" ? frame.chunk : null;
      if (!chunk || chunk.type === "finish") { row.thinking = false; row.attempt = null; }
      else if (chunk.type === "block-start") {
        row.reasoningIndex = chunk.blockType === "reasoning" ? chunk.index : null;
        row.thinking = false;
      } else if (chunk.type === "reasoning-delta" && typeof chunk.text === "string" && chunk.text.length > 0) {
        row.reasoningIndex = chunk.index; row.thinking = true;
      } else if (["text-delta", "tool-call-delta"].includes(chunk.type)
        || (chunk.type === "block-end" && chunk.index === row.reasoningIndex)) row.thinking = false;
    }
    if (previous !== row.thinking) this.changed();
  }
  snapshot(id) {
    const row = this.get(id);
    if (!row) return null;
    return { turn: row.turn, running: row.running, startedAt: row.startedAt, abnormal: row.abnormal,
      thinking: row.thinking, tools: row.tools.map(({ name, until, done, order }) => ({ name, until, done, order })) };
  }
  dispose() { this.sessions.clear(); }
}

/** 动态状态来自官方事件；工具监听始终透传 next，不改执行结果。 */
export function attachAutoScene(ctx, activity) {
  const agents = typeof ctx.get === "function" ? ctx.get("agents") : undefined;
  const streams = new Map();
  const attach = (agent) => {
    if (!agent?.ctx || streams.has(agent)) return;
    streams.set(agent, agent.ctx.effect(() => agent.ctx.on("agent/assistant-stream", ({ frame }) => {
      activity.stream(agent.session.id, frame);
    }), "dsh-skin-groups: thinking"));
  };
  const disposers = [
    ctx.on("session/event", (session, event) => activity.event(session.id, event), { global: true }),
    ctx.on("agent/created", ({ agent }) => attach(agent), { global: true }),
    ctx.on("agent/disposed", ({ agent }) => { streams.get(agent)?.(); streams.delete(agent); }, { global: true }),
    ctx.on("tools/execute", (exec, next) => {
      activity.tool(exec.agent?.session?.id, exec.name);
      return next();
    }, { global: true }),
  ];
  for (const agent of agents?.list?.() ?? []) attach(agent);
  return () => { for (const off of disposers) off?.(); for (const off of streams.values()) off?.(); streams.clear(); activity.dispose(); };
}
