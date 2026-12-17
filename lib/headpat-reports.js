/** 摸头回报：定向收件箱注入，不创建、恢复或唤醒 Agent。 */
import { randomUUID } from "node:crypto";

const MAX_SEEN = 512;
const SEEN_MS = 10 * 60 * 1000;
const HEADPAT_IDLE_MS = 3000;
const DEFAULT_TEXT = "这是一轮刚结束的摸头互动。";
const ABNORMAL_REPORT_TIERS = [
  { maxClicks: 10, text: "脑袋刚回过神，有点迷糊" },
  { maxClicks: 20, text: "虽然刚重新说上话，但感觉头顶热热的，有点不好意思" },
  { maxClicks: Infinity, text: "看来用户真的很想你" },
];
const COUNTING_EXPLANATION = "本轮从 0 开始，用户每次有效点击立绘，计数加 1；最后一次点击后 3 秒没有新点击，本轮结束。回报中的数字由这些点击逐一累加，不是用户在聊天中输入或口述的数字。";
const INTERACTION_MEANING = "每个计数都来自用户的真实点击，一定程度上代表了用户的态度。请结合当前对话理解这份互动信号，具体情绪不由次数单独确定。";
export const ABNORMAL_HEADPAT_GROUP = "whale-maid-ready-for-duty";
export const HEADPAT_REPORT_SOURCE = "headpat-report";
export const LEGACY_HEADPAT_REPORT_SOURCE = "dsh-skin-groups:headpat-report";
export const HEADPAT_TOOL_DESCRIPTION = "摸头计数回报是 DSH 宿主根据用户点击立绘自动生成的互动广播。" + COUNTING_EXPLANATION + INTERACTION_MEANING;
const failure = (code, message, retryable = false) => ({ ok: false, delivered: false, code, message, retryable });

function abnormalReaction(count) {
  const tier = ABNORMAL_REPORT_TIERS.find(item => count <= item.maxClicks);
  return tier.text + "。";
}

function escapeXmlText(text) {
  return text
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "\uFFFD")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function validHeadpatReport(raw) {
  const string = (key, max) => typeof raw?.[key] === "string" && raw[key].length > 0 && raw[key].length <= max;
  return string("clientId", 128) && string("roundId", 192) && string("sessionId", 256)
    && string("group", 64) && /^[a-z0-9-]+$/.test(raw.group)
    && (raw.abnormalHeadpat === undefined || (raw.abnormalHeadpat === true && raw.group === ABNORMAL_HEADPAT_GROUP))
    && Number.isSafeInteger(raw.count) && raw.count >= 1 && raw.count <= 1000000
    && [raw.startedAt, raw.lastAt, raw.endedAt].every(n => Number.isSafeInteger(n) && n >= 0)
    && raw.lastAt >= raw.startedAt && raw.endedAt - raw.lastAt >= HEADPAT_IDLE_MS;
}

export class HeadpatReports {
  constructor(ctx, activeSkinForAgent, now = Date.now) {
    this.activeSkinForAgent = activeSkinForAgent;
    this.now = now;
    this.seen = new Map();
    this.disposed = false;
    this.scope = typeof ctx.inject === "function" ? null : ctx;
    if (typeof ctx.inject === "function") ctx.inject(["agents"], (scope) => {
      if (this.disposed) return;
      this.scope = scope;
      scope.effect(() => () => { if (this.scope === scope) this.scope = null; });
    });
  }

  deliver(raw) {
    if (this.disposed) return failure("disposed", "摸头回报服务已停止");
    if (!validHeadpatReport(raw)) return failure("invalid_report", "摸头回报的计数、轮次或会话信息无效");
    if (raw.count <= 5) return { ok: true, delivered: false, code: "below_threshold" };
    const key = JSON.stringify([raw.sessionId, raw.clientId, raw.roundId]);
    const fingerprint = JSON.stringify([raw.group, raw.count, raw.startedAt, raw.lastAt, raw.endedAt, raw.abnormalHeadpat === true]);
    const now = this.now();
    for (const [id, entry] of this.seen) if (now - entry.at > SEEN_MS) this.seen.delete(id);
    const prior = this.seen.get(key);
    if (prior) return prior.fingerprint === fingerprint
      ? { ...prior.result, duplicate: true } : failure("round_conflict", "同一摸头轮次收到不一致的计数");
    if (this.seen.size >= MAX_SEEN) return failure("report_limit", "摸头回报过于密集，本轮已停止投递");
    const agents = this.scope?.get?.("agents");
    if (!agents) return failure("service_unavailable", "Agent 服务尚未就绪", true);
    const agent = agents.get(raw.sessionId);
    if (!agent || agent.session?.id !== raw.sessionId || typeof agent.inject !== "function") {
      return failure("agent_unavailable", "该会话没有可投递的 Agent；未创建或唤醒会话");
    }
    const skin = this.activeSkinForAgent(agent);
    if (!skin || skin.id !== raw.group) return { ok: true, delivered: false, code: "inactive_skin_group" };
    const tier = skin.interactions?.click?.tiers.find(item => item.maxClicks === null || raw.count <= item.maxClicks);
    const reaction = raw.abnormalHeadpat === true
      ? abnormalReaction(raw.count)
      : tier?.reportText ?? DEFAULT_TEXT;
    const text = [
      `<${HEADPAT_REPORT_SOURCE} count="${raw.count}" scope="click-round" idle-reset-ms="${HEADPAT_IDLE_MS}" source="portrait-clicks">`,
      "  <hint>计数来自本轮有效立绘点击，由插件自动汇报。</hint>",
      `  <reaction>${escapeXmlText(reaction)}</reaction>`,
      `</${HEADPAT_REPORT_SOURCE}>`,
    ].join("\n");
    // 先占据轮次。inject 是同步提交；抛错后的结果视为未知，不能盲目再次注入。
    const entry = { at: now, fingerprint, result: failure("delivery_unknown", "摸头回报投递结果未确认，本轮不会自动重复注入") };
    this.seen.set(key, entry);
    try {
      // Agent.inject 接受完整 UserMessage，不会替调用方补 role 或稳定身份。
      agent.inject(Object.freeze({ id: randomUUID(), role: "user",
        content: Object.freeze([Object.freeze({ type: "text", text })]),
        source: Object.freeze({
          kind: HEADPAT_REPORT_SOURCE,
          form: "notice",
          summary: `摸头 ${raw.count} 次`,
          group: skin.id,
        }) }));
      entry.result = { ok: true, delivered: true, code: "enqueued" };
    } catch (error) {
      console.warn("[dsh-skin-groups] 摸头回报投递结果未确认，保留去重记录:", error);
    }
    return entry.result;
  }

  dispose() { this.disposed = true; this.scope = null; this.seen.clear(); }
}
