/** Brand assets and portable controls. No SVG is ever mounted as SVG/HTML DOM. */
import { SkinError } from "./package-config.js";
import { normalizeGreetingSchedule } from "./brand-calendar.js";

export const MAX_BRAND_BYTES = 2 * 1024 * 1024;
const fields = new Set(["mark","wordmark","wordmarkText","greetings","greetingSchedule","markColor","markDarkColor","wordmarkColor","wordmarkDarkColor","showHarness","showPreview"]);
const bad = (message, code = "invalid-package-config") => { throw new SkinError(code, message); };
const imagePath = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\.(?:png|svg)$/i;
const text = (value, limit) => typeof value === "string" && value.trim().length <= limit && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value);

function normalizeLines(value) {
  if (!Array.isArray(value) || value.length > 32 || value.some(item => !text(item, 100) || !item.trim())) {
    bad("欢迎语最多 32 条，每条 1–100 字、单行纯文本");
  }
  return Array.from(new Set(value.map(item => item.trim())));
}

export function normalizeBrand(raw, settings = false) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) bad("brand 必须为对象");
  const result = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!fields.has(key)) bad("未知的品牌字段：" + key);
    if (key === "mark" || key === "wordmark") {
      if (settings || typeof value !== "string" || value.length > 200 || !imagePath.test(value)) {
        bad("品牌图片仅支持包内相对路径的 PNG 或静态 SVG");
      }
      result[key] = value;
    } else if (key === "greetings") {
      // Read historical local overrides for ordinary greetings. New scheduling is author-only.
      result.greetings = normalizeLines(value);
    } else if (key === "greetingSchedule") {
      if (settings) bad("时间欢迎语规则只在皮肤包 manifest.json 中配置");
      result.greetingSchedule = normalizeGreetingSchedule(value, normalizeLines);
    } else if (key === "wordmarkText") {
      if (!text(value, 36)) bad("文字品牌名须为最多 36 字的单行纯文本");
      result[key] = value.trim();
    } else if (key.endsWith("Color")) {
      if (typeof value !== "string" || !/^#[\da-f]{6}$/i.test(value)) bad(key + " 须为 #RRGGBB");
      result[key] = value.toLowerCase();
    } else {
      if (typeof value !== "boolean") bad(key + " 须为布尔值");
      result[key] = value;
    }
  }
  return result;
}

export const hasBrand = raw => !!(raw?.mark || raw?.wordmark || raw?.wordmarkText || raw?.greetings?.length || raw?.greetingSchedule);
export const brandFiles = raw => Array.from(new Set([raw?.mark, raw?.wordmark].filter(Boolean)));
export const isStaticSvg = path => /\.svg$/i.test(path);

/** A closed subset: explicit numeric viewport, static filled paths only. No
 * arbitrary XML parser, entities, namespaces (except the root SVG namespace),
 * CSS, resources, comments, descriptions, events, animation, or script. */
export function staticSvgSize(bytes, label) {
  const fail = () => bad("不支持或损坏的静态 SVG：" + label, "invalid-asset");
  if (!bytes || bytes.length > 128 * 1024) return fail();
  let svg;
  try { svg = new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim(); }
  catch { return fail(); }
  const root = /^<svg((?:\s+[A-Za-z][A-Za-z-]*\s*=\s*(?:"[^"<>&]*"|'[^'<>&]*'))+)\s*>([\s\S]*)<\/svg>$/.exec(svg);
  if (!root) return fail();
  const attributes = (source, keys) => {
    const output = Object.create(null);
    for (const attr of source.matchAll(/\s+([A-Za-z][A-Za-z-]*)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/g)) {
      const key = attr[1];
      if (!keys.has(key) || Object.hasOwn(output,key)) return fail();
      output[key] = attr[2] ?? attr[3];
    }
    if (output.fill && !/^(#[\da-f]{3}|#[\da-f]{6}|currentColor|none)$/i.test(output.fill)) return fail();
    if (output["fill-rule"] && !/^(evenodd|nonzero)$/.test(output["fill-rule"])) return fail();
    return output;
  };
  const at = attributes(root[1], new Set(["xmlns","width","height","viewBox","fill","fill-rule"]));
  const size = [at.width,at.height].map(value => /^\d{1,4}$/.test(value ?? "") ? Number(value) : 0);
  const view = (at.viewBox ?? "").trim().split(/[\s,]+/);
  if (at.xmlns !== "http://www.w3.org/2000/svg" || size.some(n => n < 1 || n > 2048)
    || view.length !== 4 || view.some(v => !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v) || Math.abs(Number(v)) > 65536)
    || Number(view[2]) <= 0 || Number(view[3]) <= 0) return fail();
  const body = root[2].trim();
  const path = /\s*<path((?:\s+[A-Za-z][A-Za-z-]*\s*=\s*(?:"[^"<>&]*"|'[^'<>&]*'))+)\s*(?:\/>|>\s*<\/path>)/gy;
  for (let offset = 0, count = 0; ; ) {
    if (offset === body.length) { if (!count) return fail(); break; }
    path.lastIndex = offset;
    const tag = path.exec(body);
    if (!tag || ++count > 128) return fail();
    const data = attributes(tag[1], new Set(["d","fill","fill-rule"])).d?.trim();
    if (!data || !/^[Mm][MmLlHhVvCcSsQqTtAaZzEe\d\s.+,-]+$/.test(data)) return fail();
    offset = path.lastIndex;
  }
  return size;
}
