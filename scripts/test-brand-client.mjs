import assert from "node:assert/strict";
import { brandGreetingPicker, formatBrandGreeting } from "../lib/brand-client.js";

const next = brandGreetingPicker(() => 0);
assert.deepEqual(Array.from({ length: 4 }, () => next("a", ["你好", "你好", "再见"])), ["你好", "再见", "你好", "再见"]);
assert.equal(next("b", ["你好", "再见"]), "你好");
assert.equal(next("a", ["  ", ""]), "");
assert.equal(next("a", ["单句"]), "单句");
assert.equal(next("a", ["单句"]), "单句");

const providers = new Map([["内容", () => "<b>literal</b>"], ["exception", () => { throw new Error("provider error"); }]]);
assert.equal(formatBrandGreeting("{内容} {constructor} {exception}", providers), "<b>literal</b> {constructor} {exception}");
assert.equal(formatBrandGreeting("{内容}"), "{内容}");
console.log("Brand greeting unit checks passed.");
