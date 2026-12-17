import assert from "node:assert/strict";
import { localGreetingClock, createGreetingArbiter } from "../lib/brand-calendar.js";
import { normalizeBrand, hasBrand } from "../lib/brand-config.js";

const day = (y, m, d, hour, minute = 0) => new Date(y, m - 1, d, hour, minute);
for (const [hour, minute, key, label] of [
  [0,0,"lateNight","凌晨"], [4,0,"lateNight","凌晨"], [5,59,"lateNight","凌晨"],
  [6,0,"earlyMorning","早上"], [7,59,"earlyMorning","早上"], [8,0,"morning","上午"],
  [10,59,"morning","上午"], [11,0,"noon","中午"], [12,59,"noon","中午"],
  [13,0,"afternoon","下午"], [16,59,"afternoon","下午"], [17,0,"dusk","傍晚"],
  [18,59,"dusk","傍晚"], [19,0,"evening","晚上"], [23,59,"evening","晚上"],
  [24,0,"lateNight","凌晨"],
]) {
  assert.deepEqual(localGreetingClock(day(2026,12,17,hour,minute)),
    {date:hour===24?"2026-12-18":"2026-12-17",minute:hour===24?0:hour*60+minute,key,label});
}
const rules = normalizeBrand({greetings:["普通一","普通二"],markColor:"#082DFF",markDarkColor:"#ECF1FF",
  greetingSchedule:{periods:{lateNight:["时段1"], earlyMorning:["时段2"]},holidays:[
    {date:"2026-12-17",start:"09:00",greetings:["较晚"]},
    {date:"2026-12-17",greetings:["节日1","节日2"]},
  ]}});
assert.equal(rules.markDarkColor, "#ecf1ff");
assert.equal(rules.greetingSchedule.holidays[1].start,"04:00");
assert.equal(hasBrand(normalizeBrand({greetingSchedule:{periods:{noon:["午安"]}}})),true);
assert.deepEqual(normalizeBrand({greetings:["保留"],markColor:"#000000"},true),{greetings:["保留"],markColor:"#000000"});
for (const raw of [
  { periods: { sunrise: ["不支持"] } }, { periods: { lateNight: [] } }, {},
  { holidays: [{date:"2025-02-29",greetings:["错误"]}] },
  { holidays: [{date:"2026-12-17",start:"03:59",greetings:["太早"]}] },
  { holidays: [{date:"2026-12-17",start:"4:00",greetings:["需补0"]}] },
  { holidays: [{date:"2026-12-17T04:00:00Z",greetings:["不是公历日"]}] },
  { holidays: [{date:"2026-00-17",greetings:["月份非法"]}] },
  { holidays: [{date:"2026-12-17",greetings:[],malicious:"ignored"}] },
  { holidays: [{date:"2026-12-17",greetings:["一"]},{date:"2026-12-17",start:"04:00",greetings:["二"]}] },
]) assert.throws(()=>normalizeBrand({greetingSchedule:raw}), /时段|文案|greetingSchedule|日期|节日|重复/);
assert.throws(()=>normalizeBrand({greetingSchedule:{periods:{noon:["午安"]}}},true),/manifest/);
assert.throws(()=>normalizeBrand({markDarkColor:"rgb(1,2,3)"}),/#RRGGBB/);
let current = day(2026,12,17,3,59);
const opts = { now: () => current, random: () => 0 };
const select = createGreetingArbiter(opts), set = (h,m=0,d=17) => {current=day(2026,12,d,h,m)};
let entry = 0;
const next = (brand=rules,id="a") => select(id,brand,"entry"+(++entry));
assert.equal(next({}, "other").source,"native"); // No matches never spend anyone's quota.
assert.equal(next().line,"时段1");
set(4,0); const festival=next();assert.equal(festival.line,"节日1");assert.equal(festival.source,"holiday");
assert.deepEqual(select("a", rules, "entry"+entry),festival); // Request retry is idempotent.
assert.equal(next(rules,"another-skin").source,"ordinary"); // Shared quotas across instances of UI/skins.
set(6,0);assert.equal(next().line,"时段2");
assert.notEqual(next().line,next().line); // Ordinary alternatives avoid adjacent repeats.
set(9,0);assert.equal(next().source,"ordinary"); // Later holiday doesn't rotate that day.
set(0,0,18);assert.equal(next().line,"时段1"); // New civil date resets applicable quota.
set(4,0,17);
const standalone = createGreetingArbiter(opts);
assert.equal(standalone("b",rules,"new-instance").source,"holiday"); // Host process restart starts fresh.
assert.equal(standalone("a",rules,"next-visit").source,"period"); // Holiday did not consume the period.
assert.equal(standalone("b",rules,"after-both").source,"ordinary");
set(9);
assert.equal(createGreetingArbiter(opts)("b",rules,"first-later").line,"较晚"); // First eligible declaration.
console.log("welcome rules: civil clock 16 boundaries, dates, holidays, shared quotas, retries, fallbacks, and validation passed");
