/** 前端观测只驻留内存；命令 rev 与用户/系统变化的 stateRev 分开。 */
export const OBSERVATION_TTL_MS = 60000;
const str = (value, limit = 512) => typeof value === "string" ? value.slice(0, limit) : "";
const picture = (raw) => raw && typeof raw === "object" && Number.isInteger(raw.frame) && raw.frame >= 0
  && str(raw.group) && str(raw.file) ? {
    group: str(raw.group), groupName: str(raw.groupName), frame: raw.frame, file: str(raw.file),
    role: str(raw.role, 32), source: str(raw.source, 32), reason: str(raw.reason, 200),
  } : null;

export class SceneObserver {
  constructor(now = Date.now, epoch = "", matches = () => true) {
    this.matches = matches;
    this.now = now;
    this.epoch = epoch;
    this.clients = new Map();
    this.results = new Map();
    this.waiters = new Set();
    this.commands = new Map();
    this.selections = new Map();
    this.rev = 0;
  }

  /** 只认本 Host 实际发布的 agent 命令；不从画面 source 猜主动历史。 */
  track(scene, session) {
    if (scene?.source !== "agent" || scene.epoch !== this.epoch) return;
    this.commands.set(scene.rev, { sessionRef: session ? new WeakRef(session) : null, sessionId: scene.sessionId, clientId: scene.clientId, group: scene.group, at: scene.at,
      catalogGroup: scene.catalogGroup, catalogRevision: scene.catalogRevision });
    while (this.commands.size > 256) this.commands.delete(this.commands.keys().next().value);
  }

  remember(result) {
    result.previous = null;
    const command = this.commands.get(result.ack.rev);
    if (!command || (command.clientId && command.clientId !== result.clientId)
      || (command.sessionId && command.sessionId !== result.sessionId)) return;
    const group = result.ack.status === "applied" ? result.rendered?.group : result.activeGroup;
    if (!result.sessionId || !group || (command.group && command.group !== group)) return;
    const key = JSON.stringify([result.sessionId, group]);
    const last = this.selections.get(key);
    // 更晚成功命令已确认时，迟到的旧确认不改记录，也不冒充它的前一次历史。
    if (last && last.rev >= result.ack.rev) return;
    result.previous = last?.file ?? null;
    if (result.ack.status !== "applied" || !result.rendered?.file) return;
    this.selections.delete(key);
    this.selections.set(key, { file: result.rendered.file, rev: result.ack.rev });
    while (this.selections.size > 256) this.selections.delete(this.selections.keys().next().value);
  }

  report(raw) {
    if (!raw || typeof raw !== "object" || !str(raw.clientId, 128) || !Number.isSafeInteger(raw.seq) || raw.seq < 1) return false;
    const clientId = str(raw.clientId, 128), previous = this.clients.get(clientId);
    if (previous && previous.seq >= raw.seq) return false;
    const at = this.now();
    const row = {
      clientId, sessionId: str(raw.sessionId, 128), seq: raw.seq, stateRev: ++this.rev,
      observedAt: at, lastSeenAt: at, activeGroup: str(raw.activeGroup),
      catalogReady: raw.catalogReady === true,
      catalogRevision: str(raw.catalogRevision, 64),
      rendered: picture(raw.rendered), target: picture(raw.target),
      phase: ["ready", "loading", "transitioning", "error", "inactive"].includes(raw.phase) ? raw.phase : "inactive",
      error: str(raw.error, 200), agentHold: raw.agentHold === true,
      requestRev: Number.isSafeInteger(raw.requestRev) ? raw.requestRev : null,
    };
    this.clients.set(clientId, row);
    // 有界缓存：关闭的窗口最终丢弃；请求结果只用于短等待，不写用户配置。
    for (const [id, item] of this.clients) if (at - item.lastSeenAt > 300000) this.clients.delete(id);
    while (this.clients.size > 64) this.clients.delete(this.clients.keys().next().value);
    const results = Array.isArray(raw.results) ? raw.results.slice(-8) : [];
    for (const item of [...results, { ack: raw.ack }]) {
      const ack = item?.ack;
      if (!ack || !Number.isSafeInteger(ack.rev) || ack.rev < 1 || !["applied", "rejected", "superseded"].includes(ack.status)) continue;
      // Host 热重载会从 rev=0 重新计数；旧前端的历史确认不得确认新命令。
      if (this.epoch && ack.epoch !== this.epoch) continue;
      const key = `${clientId}:${ack.rev}`;
      if (!this.results.has(key)) {
        const result = { ...row, ...(item.rendered !== undefined ? {
          rendered: picture(item.rendered), target: picture(item.target), phase: str(item.phase, 32), error: str(item.error, 200),
          activeGroup: str(item.catalogGroup || item.target?.group || item.rendered?.group || row.activeGroup),
          requestRev: ack.rev, sessionId: str(item.sessionId, 128), agentHold: item.agentHold === true,
        } : {}), ack: { rev: ack.rev, status: ack.status, code: str(ack.code, 64), error: str(ack.error, 200) } };
        const command = this.commands.get(ack.rev);
        if (command?.catalogRevision && ack.status === "applied" && (
          (command.clientId && command.clientId !== clientId)
          || row.activeGroup !== command.catalogGroup || row.catalogRevision !== command.catalogRevision
          || (command.sessionId && row.sessionId !== command.sessionId)
          || (item.catalogRevision && item.catalogRevision !== command.catalogRevision)
          || !this.matches(command, result))) {
          result.ack = { rev: ack.rev, status: "rejected", code: "catalog_changed", error: "立绘目录已变化，未采纳旧窗口的确认。" };
        } else this.remember(result);
        this.results.set(key, result);
        while (this.results.size > 128) this.results.delete(this.results.keys().next().value);
        for (const wake of [...this.waiters]) wake(key, result);
      }
    }
    return true;
  }

  touch(clientId, sessionId) {
    const row = this.clients.get(clientId);
    // 心跳仅续已知会话的活跃度，不替代新会话的实际回报。
    if (row && row.sessionId === sessionId) row.lastSeenAt = this.now();
  }

  select(sessionId = "") {
    const all = [...this.clients.values()].filter((row) => !sessionId || row.sessionId === sessionId);
    const fresh = all.filter((row) => this.now() - row.lastSeenAt <= OBSERVATION_TTL_MS);
    if (fresh.length > 1) return { reason: "ambiguous_clients", row: null };
    if (fresh.length === 1) return { row: fresh[0], reason: "" };
    return { row: null, reason: all.length ? "stale_report" : "no_frontend_report" };
  }

  snapshot(sessionId = "", row = this.select(sessionId).row) {
    if (!row) return { resolved: false, reason: this.select(sessionId).reason };
    const fresh = this.now() - row.lastSeenAt <= OBSERVATION_TTL_MS;
    const resolved = fresh && row.phase !== "inactive" && row.rendered !== null;
    return { resolved, reason: !fresh ? "stale_report" : resolved ? "" : row.phase === "inactive" ? "no_active_portrait" : "image_not_displayed",
      ...row.rendered, clientId: row.clientId, sessionId: row.sessionId,
      stateRev: row.stateRev, observedAt: row.observedAt, lastSeenAt: row.lastSeenAt,
      phase: row.phase, target: row.target, error: row.error, agentHold: row.agentHold, requestRev: row.requestRev };
  }

  wait(clientId, rev, signal, timeoutMs = 1200) {
    const key = `${clientId}:${rev}`;
    if (this.results.has(key)) return Promise.resolve(this.results.get(key));
    if (signal?.aborted) return Promise.resolve(null);
    return new Promise((resolve) => {
      const finish = (value) => { clearTimeout(timer); this.waiters.delete(wake); signal?.removeEventListener("abort", abort); resolve(value); };
      const wake = (found, value) => { if (found === key || found === null) finish(value); };
      const abort = () => finish(null);
      const timer = setTimeout(() => finish(null), timeoutMs);
      this.waiters.add(wake);
      signal?.addEventListener("abort", abort, { once: true });
    });
  }

  dispose() {
    for (const wake of [...this.waiters]) wake(null, null);
    this.clients.clear(); this.results.clear(); this.commands.clear(); this.selections.clear();
  }
}
