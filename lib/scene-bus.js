/**
 * 场景切换广播：Host 侧「谁想换档」的唯一出口。
 *
 * 为什么要有它：
 *   switch_scene 工具跑在 Host，立绘渲染在浏览器。两者之间不能共享内存，
 *   只能走 HTTP。这里用**长轮询**而不是 WebSocket/SSE：
 *     - 不新增进程、不新增端口（复用 webServer 的既有路由）；
 *     - 客户端同一时刻只有一条挂起的请求，比 SSE 少了事件源重连的一堆状态；
 *     - 断开就断开，下一条请求立刻补上，没有「连接泄漏」这种失败模式。
 *
 * 语义：
 *   - rev 单调递增；客户端带上次的 rev 来问，只有 rev 变了才立刻返回，
 *     否则挂起到超时（返回同一 rev、scene 为 null）。
 *   - scene 只保留最后一次，不做队列：切档是「状态」不是「事件流」，
 *     连切三次只应该看到最后那一档。
 */

/** 长轮询最长挂起时间（毫秒）。比常见的 30s 网关超时短一截，留余量。 */
import { randomUUID } from "node:crypto";

export const SCENE_WAIT_MS = 20000;

export class SceneBus {
  constructor() {
    this.epoch = randomUUID();
    this.rev = 0;
    this.activityRev = 0;
    this.scene = null;
    /** @type {Set<(scene: object) => void>} */
    this.waiters = new Set();
  }

  /** 当前快照（不发等待） */
  current() {
    return { rev: this.rev, scene: this.scene };
  }
  notifyActivity() {
    this.activityRev += 1;
    for (const wake of [...this.waiters]) wake(null);
  }

  /**
   * 发布一次切换。rev 自增并唤醒全部等待者。
   *
   * `frame` 允许为 **null**：Host 在「调用方没点名皮肤组」时不知道浏览器在用哪个组，
   * 故意只给 role，由前端用自己那个组的 roles 解析档位（见 lib/index.js 的 switchScene）。
   * 早期版本这里把 null 归零，等于把 role 的语义悄悄变成「第 0 档」，已修。
   * @param {{ group: string, frame?: number | null, role?: string, source: string, reason?: string }} intent
   */
  publish(intent) {
    this.rev += 1;
    const hasFrame = typeof intent.frame === "number" && Number.isFinite(intent.frame);
    this.scene = {
      group: String(intent.group ?? ""),
      ...(intent.catalogRevision ? { catalogGroup: intent.catalogGroup, catalogRevision: intent.catalogRevision } : {}),
      epoch: this.epoch,
      file: typeof intent.file === "string" ? intent.file : "",
      clientId: typeof intent.clientId === "string" ? intent.clientId : "",
      sessionId: typeof intent.sessionId === "string" ? intent.sessionId : "",
      frame: hasFrame ? Math.max(0, Math.round(intent.frame)) : null,
      role: typeof intent.role === "string" ? intent.role : "",
      source: typeof intent.source === "string" ? intent.source : "agent",
      reason: typeof intent.reason === "string" ? intent.reason.slice(0, 200) : "",
      rev: this.rev,
      at: Date.now(),
    };
    for (const wake of [...this.waiters]) wake(this.scene);
    this.waiters.clear();
    return this.scene;
  }

  /**
   * 等到 rev 变化或超时。
   * @param {number} sinceRev 客户端已知的 rev
   * @param {number} timeoutMs
   * @param {AbortSignal} [signal] 客户端断开时中止（避免挂着的定时器泄漏）
   * @returns {Promise<{ rev: number, scene: object | null, waited: boolean }>}
   */
  wait(sinceRev, timeoutMs = SCENE_WAIT_MS, signal, activitySince) {
    const since = Number.isFinite(sinceRev) ? sinceRev : 0;
    if (this.rev !== since) {
      return Promise.resolve({ rev: this.rev, scene: this.scene, activityRev: this.activityRev, waited: false });
    }
    if (Number.isFinite(activitySince) && activitySince !== this.activityRev) {
      return Promise.resolve({ rev: this.rev, scene: null, activityRev: this.activityRev, waited: false });
    }
    if (signal?.aborted === true) {
      return Promise.resolve({ rev: this.rev, scene: null, waited: false });
    }

    return new Promise((resolveWait) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.waiters.delete(wake);
        signal?.removeEventListener?.("abort", onAbort);
        resolveWait(value);
      };
      const wake = (scene) => finish({ rev: this.rev, scene, activityRev: this.activityRev, waited: true });
      const onAbort = () => finish({ rev: this.rev, scene: null, waited: false });
      const timer = setTimeout(() => {
        finish({ rev: this.rev, scene: null, activityRev: this.activityRev, waited: true });
      }, Math.max(1000, Math.min(60000, Number(timeoutMs) || SCENE_WAIT_MS)));

      this.waiters.add(wake);
      signal?.addEventListener?.("abort", onAbort, { once: true });
    });
  }

  /** 插件卸载时唤醒所有等待者，别让挂起的 HTTP 请求拖住进程退出 */
  dispose() {
    for (const wake of [...this.waiters]) wake(null);
    this.waiters.clear();
  }
}
