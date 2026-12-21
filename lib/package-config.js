/** Portable skin data only. Host validates it once; Client receives normalized values. */
import { normalizeSceneRules } from "./scene.js";

export class SkinError extends Error {
  constructor(code, message) { super(message); this.name = "SkinError"; this.code = code; }
}
export const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
export const GROUP_RULES = {
  layout: { flipped: "boolean" },
  portrait: { scale: [0.2, 2], offsetY: [-400, 400, true], offsetX: [-400, 400, true] },
  portraitFlipped: { scale: [0.2, 2], offsetY: [-400, 400, true], offsetX: [-400, 400, true] },
  chatPortraitMask: { enabled: "boolean", threshold: [0, 100, true], opacity: [0, 100, true] },
  chatTextPlate: { enabled: "boolean", color: "hex-color", darkColor: "hex-color", opacity: [0, 100, true] },
  portraitTiming: { fadeMs: [0, 60000, true], gaze: "boolean", idle: "boolean", entrance: "boolean", tail: "boolean" },
  background: { light: [0, 63, true], dark: [0, 63, true], alpha: [0, 100, true], enabled: "boolean" },
  veil: { strength: [0, 1], shift: [-2048, 2048, true], feather: [10, 100, true], enabled: "boolean" },
  veilFlipped: { strength: [0, 1], shift: [-2048, 2048, true], feather: [10, 100, true], enabled: "boolean" },
  blur: { amount: [0, 100, true] }, blurFlipped: { amount: [0, 100, true] },
  sceneRules: normalizeSceneRules,
};
export const GROUP_KEYS = Object.keys(GROUP_RULES);
export const CAPABILITIES = ["portrait.layered", "settings.portable", "motions.keyframes", "effects.transitions", "brand.modular", "brand.calendar", "portrait.rig.v1"];
const bad = message => { throw new SkinError("invalid-package-config", message); };
export function fields(raw, rules, strict = true) {
  if (!object(raw)) bad("皮肤设置必须是对象");
  const result = {};
  for (const [key, value] of Object.entries(raw)) {
    const rule = Object.hasOwn(rules, key) ? rules[key] : undefined;
    if (!rule) { if (strict) bad("未知设置字段：" + key); else continue; }
    if (rule === "boolean") {
      if (typeof value === "boolean") result[key] = value; else if (strict) bad(key + " 必须为布尔值");
    } else if (rule === "hex-color") {
      if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) result[key] = value.toLowerCase();
      else if (strict) bad(key + " 必须为 #RRGGBB");
    } else {
      const [min, max, integer] = rule;
      if (typeof value !== "number" || !Number.isFinite(value)) { if (strict) bad(key + " 必须为有限数字"); else continue; }
      if (strict && (value < min || value > max || integer && !Number.isInteger(value))) bad(key + " 超出范围或不是整数");
      result[key] = Math.max(min, Math.min(max, integer ? Math.round(value) : value));
    }
  }
  return result;
}
export function groupSettings(raw, characters, strict = true) {
  if (!object(raw)) bad("defaults/settings 必须是对象");
  const result = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!GROUP_KEYS.includes(key)) bad("未知皮肤设置：" + key);
    if (key === "sceneRules") {
      const rules = normalizeSceneRules(value);
      if (!Array.isArray(value) || rules.length !== value.length || rules.some(rule => !characters.includes(rule.file))) bad("自动规则无效、重复或引用非表情图片");
      result[key] = rules;
    } else result[key] = fields(value, GROUP_RULES[key], strict);
  }
  return result;
}
export function easing(value) {
  if (typeof value !== "string" || !/^(?:linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\(\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*\)|steps\(\s*[1-9]\d?\s*,\s*(?:start|end)\s*\))$/.test(value)) bad("不支持的动画缓动");
  if (value.startsWith("cubic-bezier")) {
    const values = value.match(/-?[\d.]+/g).map(Number);
    if (!values.every(Number.isFinite) || values[0] < 0 || values[0] > 1 || values[2] < 0 || values[2] > 1) bad("无效的 cubic-bezier");
  }
  return value;
}
export function motions(raw) {
  if (!object(raw) || Object.keys(raw).length > 64) bad("motions 必须是最多64项的对象");
  const result = {};
  for (const [name, motion] of Object.entries(raw)) {
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(name) || ["constructor", "prototype"].includes(name) || !object(motion)) bad("无效的动作名称或定义");
    if (Object.keys(motion).some(key => !["duration", "easing", "iterations", "keyframes"].includes(key))) bad("动作包含未知字段");
    const timing = fields(Object.fromEntries(Object.entries(motion).filter(([key]) => ["duration", "iterations"].includes(key))), { duration: [1, 60000, true], iterations: [1, 10, true] });
    if (timing.duration === undefined || !Array.isArray(motion.keyframes) || motion.keyframes.length < 2 || motion.keyframes.length > 64) bad("动作缺少时长或有效关键帧");
    let previous = -1;
    const keyframes = motion.keyframes.map(frame => {
      if (!object(frame) || !Object.keys(frame).length) bad("动画关键帧必须为非空对象");
      const clean = {};
      for (const [key, value] of Object.entries(frame)) {
        if (key === "translate") {
          if (typeof value !== "string" || !/^-?(?:\d+(?:\.\d+)?|\.\d+)px -?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value) || value.split(" ").some(v => Math.abs(parseFloat(v)) > 400)) bad("translate 必须为±400px内的两轴位移");
        } else if (key === "rotate") {
          if (typeof value !== "string" || !/^-?(?:\d+(?:\.\d+)?|\.\d+)deg$/.test(value) || Math.abs(parseFloat(value)) > 360) bad("rotate 必须为±360deg内的角度");
        } else if (["opacity", "offset", "scale"].includes(key)) {
          if (typeof value !== "number" || !Number.isFinite(value) || value < (key === "scale" ? 0.2 : 0) || value > (key === "scale" ? 2 : 1)) bad("无效的动画数值：" + key);
          if (key === "offset") { if (value < previous) bad("offset 必须递增"); previous = value; }
        } else bad("关键帧不支持属性：" + key);
        clean[key] = value;
      }
      return clean;
    });
    result[name] = { ...timing, easing: easing(motion.easing ?? "ease-in-out"), keyframes };
  }
  return result;
}
export function effects(raw) {
  if (!object(raw)) bad("effects 必须是对象");
  const result = fields(Object.fromEntries(Object.entries(raw).filter(([key]) => ["contextMs", "backgroundMs", "colorMs"].includes(key))), { contextMs: [0, 60000, true], backgroundMs: [0, 60000, true], colorMs: [0, 60000, true] });
  for (const [key, value] of Object.entries(raw)) {
    if (["contextMs", "backgroundMs", "colorMs"].includes(key)) continue;
    if (key === "fullTransition" && ["underlay", "crossfade", "swap"].includes(value)) result[key] = value;
    else if (key === "layerTransition" && ["swap", "fade-through"].includes(value)) result[key] = value;
    else if (key === "retreat" && object(value)) {
      result.retreat = fields(Object.fromEntries(Object.entries(value).filter(([k]) => k !== "easing")), { exitMs: [0, 60000, true], enterMs: [0, 60000, true], margin: [0, 1024] });
      if (value.easing !== undefined) result.retreat.easing = easing(value.easing);
    } else bad("不支持的效果参数：" + key);
  }
  return result;
}
export function mergeSettings(base, patch) {
  const result = structuredClone(base);
  for (const [key, value] of Object.entries(patch)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) bad("皮肤设置不允许该键：" + key);
    if (value === null) delete result[key];
    else if (object(value)) result[key] = mergeSettings(object(result[key]) ? result[key] : {}, value);
    else result[key] = value;
  }
  return result;
}
