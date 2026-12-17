/** Local civil-clock welcome policy. This module never reads session or account data. */
import { SkinError } from "./package-config.js";

const PERIODS = [
  [0, "lateNight", "凌晨"], [6, "earlyMorning", "早上"], [8, "morning", "上午"],
  [11, "noon", "中午"], [13, "afternoon", "下午"], [17, "dusk", "傍晚"], [19, "evening", "晚上"],
];
const periodKeys = new Set(PERIODS.map(([, key]) => key));
const own = (value, key) => Object.hasOwn(value, key);
const object = value => value && typeof value === "object" && !Array.isArray(value);
const fail = message => { throw new SkinError("invalid-package-config", message); };

function validLocalDate(value) {
  const m = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [year, month, day] = m.slice(1).map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}
const mins = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function normalizeGreetingSchedule(raw, normalizeLines) {
  if (!object(raw) || Object.keys(raw).some(key => key !== "periods" && key !== "holidays")) {
    fail("greetingSchedule 只接受 periods 和 holidays");
  }
  const out = {};
  if (own(raw, "periods")) {
    if (!object(raw.periods)) fail("periods 必须是时段到文案数组的对象");
    const periods = {};
    for (const [key, value] of Object.entries(raw.periods)) {
      if (!periodKeys.has(key)) fail("未知欢迎语时段：" + key);
      const list = normalizeLines(value);
      if (!list.length) fail("时段文案不能为空：" + key);
      periods[key] = list;
    }
    if (Object.keys(periods).length) out.periods = periods;
  }
  if (own(raw, "holidays")) {
    if (!Array.isArray(raw.holidays) || raw.holidays.length > 100) fail("holidays 最多 100 条");
    const seen = new Set(), holidays = [];
    for (const item of raw.holidays) {
      if (!object(item) || Object.keys(item).some(key => !["date", "start", "greetings"].includes(key))) {
        fail("节日规则只接受 date、可选 start 和 greetings");
      }
      if (!validLocalDate(item.date)) fail("节日日期需要有效的本地公历 YYYY-MM-DD");
      const start = item.start === undefined ? "04:00" : item.start;
      if (typeof start !== "string" || !/^(?:0[4-9]|1\d|2[0-3]):[0-5]\d$/.test(start)) {
        fail("节日起始时间须为本地 04:00–23:59（HH:mm）");
      }
      const list = normalizeLines(item.greetings);
      if (!list.length) fail("节日文案不能为空");
      const key = item.date + " " + start;
      if (seen.has(key)) fail("同一日期与起始时间不能重复：" + key);
      seen.add(key);
      holidays.push({ date: item.date, start, greetings: list });
    }
    if (holidays.length) out.holidays = holidays;
  }
  if (!Object.keys(out).length) fail("greetingSchedule 至少需要一个时段或节日");
  return out;
}

export function localGreetingClock(now) {
  const hh = now.getHours(), minute = hh * 60 + now.getMinutes();
  const date = [String(now.getFullYear()).padStart(4, "0"),
    String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  const [, key, label] = PERIODS.findLast(([start]) => hh >= start);
  return { date, minute, key, label };
}

/** Instantiated only once by the Host module; no client alone can reset quotas.
 * One bitset per civil date covers both calendar types for every skin/window. */
export function createGreetingArbiter({ now = () => new Date(), random = Math.random } = {}) {
  const used = new Map(), tickets = new Map(), previous = new Map();
  function choose(groupId, choices) {
    const pool = (choices ?? []).filter(Boolean);
    if (!pool.length) return "";
    const nonrepeat = pool.filter(line => line !== previous.get(groupId));
    const eligible = nonrepeat.length ? nonrepeat : pool;
    const chosen = eligible[Math.max(0, Math.min(eligible.length - 1, Math.floor(random() * eligible.length)))];
    previous.set(groupId, chosen);
    return chosen;
  }
  return (groupId, brand, entryToken) => {
    const entry = groupId + ":" + entryToken;
    if (tickets.has(entry)) return tickets.get(entry);
    const { date, minute, key, label } = localGreetingClock(now());
    let mask = used.get(date) ?? 0;
    const holidayBit = 1, periodBit = 1 << (PERIODS.findIndex(([, period]) => period === key) + 1);
    const schedule = brand?.greetingSchedule;
    let line = "", source = "native";
    if (!(mask & holidayBit)) {
      // First eligible rule in manifest order wins. Only a chosen line uses quota.
      const holiday = schedule?.holidays?.find(item => item.date === date && minute >= mins(item.start));
      line = choose(groupId, holiday?.greetings);
      if (line) { mask |= holidayBit; source = "holiday"; }
    }
    if (!line && !(mask & periodBit)) {
      line = choose(groupId, schedule?.periods?.[key]);
      if (line) { mask |= periodBit; source = "period"; }
    }
    if (!line) {
      line = choose(groupId, brand?.greetings);
      if (line) source = "ordinary";
    }
    if (mask) used.set(date, mask);
    const result = { line, period: label, source };
    tickets.set(entry, result);
    // Tickets only de-duplicate consecutive requests; quota never relies on them.
    if (tickets.size > 4096) tickets.delete(tickets.keys().next().value);
    return result;
  };
}
