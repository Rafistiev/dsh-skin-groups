/**
 * 皮肤组存储。
 *
 * 目录布局（$DSH_HOME/skin-groups/）：
 *   <id>/
 *     manifest.json      皮肤组清单
 *     backgrounds/*.png  背景图（可选）
 *     characters/*.png   人物立绘
 *
 * preset ↔ 皮肤组 的绑定、默认组、总开关另存在 state.json，
 * 这样皮肤组本身是可移植的纯资产包（导出 = 打包该目录）。
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { inspectAssets, verifyCanvases } from "./image-preflight.js";
import { unzip, zip, ZipError } from "./zip.js";
import { SkinError, GROUP_RULES, GROUP_KEYS, CAPABILITIES, groupSettings, motions, effects, mergeSettings, object } from "./package-config.js";
export { SkinError } from "./package-config.js";
import { isKnownToken, parseHex, toHex, TEXT_COLOR_FIELDS, PALETTE_SCOPES } from "./tokens.js";
import { normalizeRoles } from "./scene.js";
import { brandFiles, hasBrand, isStaticSvg, MAX_BRAND_BYTES, normalizeBrand, staticSvgSize } from "./brand-config.js";

/** 单个资产体积上限：背景 16 MB、立绘 8 MB */
export const MAX_BACKGROUND_BYTES = 16 * 1024 * 1024;
export const MAX_CHARACTER_BYTES = 8 * 1024 * 1024;
/** 一个皮肤组最多多少张图 */
export const MAX_FRAMES = 64;

/** 模糊滑条的上限（px）。实测 24px 之后肉眼几乎无差别，见 docs 的扫描数据。 */
export const MAX_BLUR_PX = 24;

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"]);
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;


/** 皮肤组 id 只允许小写字母数字与连字符 */
export function slugify(raw) {
  return String(raw ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// 读取和更新共用字段规则，避免范围、舍入与非法值处理分叉。
const VEIL_FIELDS = GROUP_RULES.veil;
const OVERRIDE_FIELDS = GROUP_RULES;
const GLOBAL_FIELDS = {
  veilStrength: VEIL_FIELDS.strength,
  veilShift: VEIL_FIELDS.shift,
  veilFeather: VEIL_FIELDS.feather,
};

function normalizedFields(raw, fields) {
  const out = {};
  for (const [key, rule] of Object.entries(fields)) {
    const value = raw[key];
    if (rule === "boolean") {
      if (typeof value === "boolean") out[key] = value;
      continue;
    }
    if (rule === "hex-color") {
      if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) out[key] = value.toLowerCase();
      continue;
    }
    const [min, max, round] = rule;
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    out[key] = Math.max(min, Math.min(max, round ? Math.round(value) : value));
  }
  return out;
}

function mergeState(current, partial) {
  const next = { ...current, ...normalizedFields(partial, GLOBAL_FIELDS) };
  if (isPlainObject(partial.presets)) {
    next.presets = Object.fromEntries(Object.entries(partial.presets)
      .filter(([, value]) => typeof value === "string" && value !== ""));
  }
  if (typeof partial.defaultGroup === "string") next.defaultGroup = partial.defaultGroup;
  for (const key of ["enabled", "allowAgentSwitch", "autoSwitch", "locked"]) {
    if (typeof partial[key] === "boolean") next[key] = partial[key];
  }
  for (const [kind, fields] of Object.entries(OVERRIDE_FIELDS)) {
    if (!isPlainObject(partial[kind])) continue;
    // Map 保持特殊键的数据语义；null 删除，对象逐字段合并，规则数组整体替换。
    const entries = new Map(Object.entries(current[kind]));
    for (const [groupId, value] of Object.entries(partial[kind])) {
      if (groupId === "") continue;
      if (value === null) {
        entries.delete(groupId);
      } else if (typeof fields === "function" && Array.isArray(value)) {
        const rules = fields(value);
        if (rules.length > 0) entries.set(groupId, rules);
        else entries.delete(groupId);
      } else if (typeof fields !== "function" && isPlainObject(value)) {
        const entry = { ...entries.get(groupId), ...normalizedFields(value, fields) };
        if (Object.keys(entry).length > 0) entries.set(groupId, entry);
      }
    }
    next[kind] = Object.fromEntries(entries);
  }
  return next;
}

/** 从一个 manifest 里读出 light/dark 两套种子色 */
function readSeeds(manifest) {
  const theme = isPlainObject(manifest.theme) ? manifest.theme : {};
  return Object.fromEntries(["light", "dark"].map((mode) => {
    const seed = isPlainObject(theme[mode]) ? theme[mode] : {};
    return [mode, {
      ...Object.fromEntries(TEXT_COLOR_FIELDS.filter((key) => parseHex(seed[key]) !== null).map((key) => [key, seed[key]])),
      background: seed.background ?? seed.bg,
      surface: seed.surface,
      foreground: seed.foreground ?? seed.text,
      accent: seed.accent,
      sidebar: seed.sidebar,
      code: seed.code,
      ...(typeof seed.contrast === "number" && Number.isFinite(seed.contrast)
        ? { contrast: Math.max(0, Math.min(100, Math.round(seed.contrast))) } : {}),
    }];
  }));
}

/** 配色写入与预览共用严格校验，不接收 CSS、透明度或未知字段。 */
export function validatePalette(raw, { sparse = false } = {}) {
  if (!isPlainObject(raw)) throw new SkinError("invalid-palette", "配色不是有效对象");
  const theme = {};
  for (const mode of ["light", "dark"]) {
    const source = raw[mode];
    if (!isPlainObject(source)) throw new SkinError("invalid-palette", "缺少浅色或深色配色");
    const profile = {};
    for (const key of ["background", "surface", "foreground", "accent", "sidebar", "code"]) {
      if (sparse && source[key] === undefined) continue;
      const value = source[key];
      const rgb = typeof value === "string" ? parseHex(value) : null;
      if (rgb === null) throw new SkinError("invalid-palette", "颜色格式无效：" + key);
      profile[key] = toHex(rgb);
    }
    if ((!sparse || source.contrast !== undefined) && (typeof source.contrast !== "number" || !Number.isFinite(source.contrast)
      || source.contrast < 0 || source.contrast > 100)) {
      throw new SkinError("invalid-palette", "对比度必须为 0–100");
    }
    if (source.contrast !== undefined) profile.contrast = Math.round(source.contrast);
    for (const key of TEXT_COLOR_FIELDS) {
      if (!Object.hasOwn(source, key)) continue;
      const rgb = parseHex(source[key]);
      if (rgb === null) throw new SkinError("invalid-palette", "颜色格式无效：" + key);
      profile[key] = toHex(rgb);
    }
    theme[mode] = profile;
  }
  return theme;
}

/** 校验皮肤自带的点击互动；不允许任意脚本或 CSS 注入。 */
export function normalizePortraitInteractions(raw, characters, customMotions = {}) {
  if (!isPlainObject(raw) || !isPlainObject(raw.click)) throw new SkinError("invalid-interactions", "点击互动配置必须为对象");
  const { fadeMs, holdMs, tiers } = raw.click;
  if (!Number.isInteger(fadeMs) || fadeMs < 0 || fadeMs > 1000
    || !Number.isInteger(holdMs) || holdMs < 1 || holdMs > 60000
    || !Array.isArray(tiers) || tiers.length < 1 || tiers.length > 8) {
    throw new SkinError("invalid-interactions", "点击互动的淡化时间、保持时间或分段数量无效");
  }
  let previous = 0;
  const normalized = tiers.map((tier, index) => {
    const hasPool = isPlainObject(tier) && Object.hasOwn(tier, "files");
    const files = hasPool ? tier.files : [tier?.file];
    if (!isPlainObject(tier)
      || !Array.isArray(files) || files.length < 1 || files.length > MAX_FRAMES
      || files.some(file => typeof file !== "string" || !characters.includes(file))
      || new Set(files).size !== files.length
      || (hasPool && Object.hasOwn(tier, "file") && !files.includes(tier.file))
      || !["hop-small", "hop", "shake", "shake-strong"].includes(tier.motion) && !Object.hasOwn(customMotions, tier.motion)
      || (tier.reportText !== undefined && (typeof tier.reportText !== "string" || !tier.reportText.trim() || tier.reportText.length > 300))
      || (tier.maxClicks === null ? index !== tiers.length - 1
        : !Number.isSafeInteger(tier.maxClicks) || tier.maxClicks <= previous)) {
      throw new SkinError("invalid-interactions", "点击互动的分段必须递增，且引用有效立绘和动效");
    }
    previous = tier.maxClicks;
    return { maxClicks: tier.maxClicks,
      ...(hasPool ? { files: [...files] } : {}),
      ...(Object.hasOwn(tier, "file") ? { file: tier.file } : {}), motion: tier.motion,
      ...(tier.reportText === undefined ? {} : { reportText: tier.reportText.trim() }) };
  });
  if (normalized.at(-1).maxClicks !== null) throw new SkinError("invalid-interactions", "点击互动最后一段必须覆盖其余点击次数");
  return { click: { fadeMs, holdMs, tiers: normalized } };
}

/** 校验并规范化一份 manifest.json。 */
export function normalizeManifest(raw, entries) {
  if (!isPlainObject(raw)) throw new SkinError("invalid-manifest", "manifest.json 不是对象");

  const id = slugify(raw.id ?? raw.name);
  if (id === "") throw new SkinError("invalid-manifest", "manifest.json 缺少有效的 id 或 name");

  const name = typeof raw.name === "string" && raw.name.trim() !== "" ? raw.name.trim().slice(0, 80) : id;
  const description = typeof raw.description === "string" ? raw.description.trim().slice(0, 500) : "";
  const version = typeof raw.version === "string" ? raw.version.slice(0, 32) : "1.0.0";

  const schemaVersion = raw.schemaVersion ?? 1;
  if (![1, 2].includes(schemaVersion)) throw new SkinError("unsupported-schema", "不支持的皮肤包格式版本：" + schemaVersion);
  if (schemaVersion === 2) {
    const keys = ["schemaVersion", "id", "name", "description", "version", "characters", "backgrounds", "roles", "characterBase", "portraitMode", "requires", "defaults", "motions", "effects", "extensions", "theme", "themeDefaults", "tokens", "presentation", "interactions", "brand"];
    if (Object.keys(raw).some(key => !keys.includes(key))) throw new SkinError("invalid-manifest", "新版包包含未知顶层字段；自定义信息请放入 extensions");
  }
  if (raw.requires !== undefined && (!Array.isArray(raw.requires) || raw.requires.some(value => !CAPABILITIES.includes(value)))) throw new SkinError("unsupported-capability", "皮肤包要求插件不支持的能力");
  let characters = Array.isArray(raw.characters) ? raw.characters.filter((v) => typeof v === "string" && v !== "") : [];
  const originalCharacters = [...characters];
  const brand = raw.brand === undefined ? undefined : normalizeBrand(raw.brand);
  if (brand && schemaVersion !== 2) throw new SkinError("unsupported-schema", "品牌模块需要 schemaVersion: 2");
  const hasBackground = Array.isArray(raw.backgrounds) && raw.backgrounds.some(v => typeof v === "string" && v !== "");
  if (!characters.length && (schemaVersion === 1 || (!hasBackground && !hasBrand(brand)))) {
    throw new SkinError("invalid-manifest", "皮肤包必须包含立绘、背景或品牌内容；旧版包仍需至少一张立绘");
  }
  if (characters.length > MAX_FRAMES + (schemaVersion === 2 || raw.portraitMode === "auto" ? 1 : 0)) {
    throw new SkinError("invalid-manifest", `characters 数量 ${characters.length} 超过上限 ${MAX_FRAMES}`);
  }
  // 固定底图独立于表情目录；所有档位、互动和 Agent 选择仍只使用 characters。
  let characterBase;
  const portraitMode = raw.portraitMode ?? (raw.characterBase ? "layered" : schemaVersion === 2 ? "auto" : "full");
  if (!["auto", "full", "layered"].includes(portraitMode)) throw new SkinError("invalid-manifest", "无效的 portraitMode");
  if (raw.characterBase !== undefined && portraitMode === "full") throw new SkinError("invalid-manifest", "full 模式不能声明底图");
  if (raw.characterBase !== undefined) {
    if (typeof raw.characterBase !== "string" || !raw.characterBase
      || schemaVersion === 1 && characters.includes(raw.characterBase)) {
      throw new SkinError("invalid-manifest", "characterBase 必须为独立于 characters 的底图路径");
    }
    characterBase = raw.characterBase;
  }
  if (!characterBase && portraitMode !== "full") {
    const folders = new Set(characters.map(file => file.slice(0, file.lastIndexOf("/") + 1)));
    const candidates = [...new Set([...characters, ...(entries ? entries.keys() : [])])]
      .filter(file => /(?:^|\/)cha_base\.png$/i.test(file) && folders.has(file.slice(0, file.lastIndexOf("/") + 1)));
    if (candidates.length > 1) throw new SkinError("ambiguous-base", "存在多个底图候选，请显式指定 characterBase");
    characterBase = candidates[0];
  }
  if (portraitMode === "layered" && !characterBase) throw new SkinError("missing-base", "layered 模式缺少底图");
  if (characterBase) {
    characters = characters.filter(file => file !== characterBase);
    if (!characters.length) throw new SkinError("invalid-manifest", "排除底图后至少需要一张表情");
    if (entries) {
      const pngSize = file => {
        const bytes = entries.get(file);
        return bytes?.length >= 26 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
          ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[25]] : null;
      };
      const baseSize = pngSize(characterBase);
      if (baseSize) for (const file of characters) {
        const size = pngSize(file);
        if (size && (size[0] !== baseSize[0] || size[1] !== baseSize[1])) throw new SkinError("image-size-mismatch", "表情与底图画布尺寸不同：" + file);
      }
      if (!raw.characterBase && (!baseSize || characters.some(file => { const size = pngSize(file); return !size || ![4,6].includes(size[2]); }))) throw new SkinError("ambiguous-base", "自动识别需要同画布透明 PNG 表情，请明确声明底图或 full 模式");
    }
  }
  if (characters.length > MAX_FRAMES) throw new SkinError("invalid-manifest", "表情数量超过64张");
  const customMotions = raw.motions === undefined ? undefined : motions(raw.motions);
  const defaults = raw.defaults === undefined ? undefined : groupSettings(raw.defaults, characters);
  const effectConfig = raw.effects === undefined ? undefined : effects(raw.effects);
  if (raw.extensions !== undefined && (!object(raw.extensions) || Object.keys(raw.extensions).some(key => !/^[a-z][a-z0-9.-]+:[a-z0-9.-]+$/.test(key)) || JSON.stringify(raw.extensions).length > 65536)) throw new SkinError("invalid-package-config", "extensions 需要命名空间键，且不能超过64KB");

  // 背景与立绘**解耦**（2026-10-21）：数量不必相等，
  // 由「白天/黑夜各绑哪张」在设置里选；没有背景也允许（只用立绘）。
  const backgrounds = Array.isArray(raw.backgrounds) ? raw.backgrounds.filter((v) => typeof v === "string" && v !== "") : [];
  if (schemaVersion === 2) {
    if (new Set(characters).size !== characters.length || new Set(backgrounds).size !== backgrounds.length) throw new SkinError("invalid-manifest", "资源路径重复");
    if (backgrounds.length > MAX_FRAMES) throw new SkinError("invalid-manifest", "背景数量超过64张");
    const paths = new Map();
    const artwork = [...characters, ...backgrounds, ...(characterBase ? [characterBase] : [])];
    if (brandFiles(brand).some(file => artwork.some(path => path.toLowerCase() === file.toLowerCase()))) throw new SkinError("invalid-manifest", "品牌图片不能与立绘或背景共用路径");
    for (const file of [...artwork, ...brandFiles(brand)]) {
      if (/[:\\\x00-\x1f]/.test(file) || file.split("/").some(part => !part || part === "." || part === "..")) throw new SkinError("unsafe-path", "新版包资源需使用规范相对路径：" + file);
      const folded = file.toLowerCase();
      if (paths.has(folded) && paths.get(folded) !== file) throw new SkinError("invalid-manifest", "资源路径大小写冲突：" + file);
      paths.set(folded, file);
    }
    for (const index of [defaults?.background?.light, defaults?.background?.dark]) if (index !== undefined && index >= backgrounds.length) throw new SkinError("invalid-package-config", "默认背景索引越界");
  }

  // 可选的 token 覆盖（高级用法：用户直接指定某个 token 的亮/暗值）
  const tokenOverrides = {};
  if (isPlainObject(raw.tokens)) {
    for (const [token, pair] of Object.entries(raw.tokens)) {
      if (!isKnownToken(token)) continue;
      if (!isPlainObject(pair)) continue;
      const { light, dark } = pair;
      if (typeof light !== "string" || typeof dark !== "string") continue;
      if (!HEX_COLOR.test(light) || !HEX_COLOR.test(dark)) continue;
      tokenOverrides[token] = { light: light.toLowerCase(), dark: dark.toLowerCase() };
    }
  }

  const seeds = readSeeds(raw);

  // 角色 → 档位。作者不写就留空，前端按固定规则回退（见 lib/scene.js）。
  let roleInput = raw.roles;
  if (schemaVersion === 2 && object(raw.roles)) roleInput = Object.fromEntries(Object.entries(raw.roles).map(([role, value]) => {
    if (typeof value !== "string") return [role, value];
    const index = originalCharacters.indexOf(value);
    if (index < 0 || value === characterBase) throw new SkinError("invalid-manifest", "角色引用的表情无效：" + role);
    return [role, index];
  }));
  if (characterBase && originalCharacters.includes(characterBase)) {
    roleInput = Object.fromEntries(Object.entries(roleInput ?? {}).map(([role, index]) => {
      if (originalCharacters[index] === characterBase) throw new SkinError("invalid-manifest", "角色不能指向底图：" + role);
      return [role, characters.indexOf(originalCharacters[index])];
    }));
  }
  const roles = normalizeRoles(roleInput, characters.length);

  return {
    id,
    name,
    description,
    version,
    ...(raw.schemaVersion !== undefined ? { schemaVersion } : {}),
    ...(schemaVersion === 2 || raw.portraitMode !== undefined ? { portraitMode: characterBase ? "layered" : "full" } : {}),
    ...(raw.requires === undefined ? {} : { requires: [...raw.requires] }),
    ...(defaults ? { defaults } : {}), ...(customMotions ? { motions: customMotions } : {}),
    ...(effectConfig ? { effects: effectConfig } : {}),
    ...(raw.extensions === undefined ? {} : { extensions: structuredClone(raw.extensions) }),
    characters,
    ...(characterBase ? { characterBase } : {}),
    backgrounds,
    ...(hasBrand(brand) ? { brand } : {}),
    theme: seeds,
    ...(isPlainObject(raw.themeDefaults) ? { themeDefaults: readSeeds({ theme: raw.themeDefaults }) } : {}),
    tokens: tokenOverrides,
    roles,
    ...(raw.interactions === undefined ? {} : { interactions: normalizePortraitInteractions(raw.interactions, characters, customMotions) }),
    // 人物立绘的可调参数（不同立绘构图的默认值不同）。
    // 范围必须与设置页滑条、StateStore 保持一致（都是 ±400），
    // 否则作者在 manifest 里写 300 会被悄悄压成 100。
    presentation: {
      scale: clampNumber(raw.presentation?.scale, 0.2, 2, 1),
      offsetY: clampNumber(raw.presentation?.offsetY, -400, 400, 0),
      offsetX: clampNumber(raw.presentation?.offsetX, -400, 400, 0),
    },
  };
}

function clampNumber(value, min, max, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function extOf(path) {
  const match = /\.[a-z0-9]+$/i.exec(path);
  return match === null ? "" : match[0].toLowerCase();
}

function mimeOf(path) {
  switch (extOf(path)) {
    case ".svg": return "image/svg+xml";
    case ".png": return "image/png";
    case ".jpg":
    case ".jpeg": return "image/jpeg";
    case ".webp": return "image/webp";
    case ".gif": return "image/gif";
    case ".avif": return "image/avif";
    default: return "application/octet-stream";
  }
}

/**
 * 解包一个 ZIP 皮肤包。
 * @param {Buffer} buffer
 * @returns {{ manifest: object, files: Map<string, Buffer> }}
 */
export function readSkinPackage(buffer) {
  let entries;
  try {
    entries = unzip(buffer);
  } catch (error) {
    if (error instanceof ZipError) throw new SkinError(error.code, error.message);
    throw error;
  }

  const manifestBytes = entries.get("manifest.json");
  if (manifestBytes === undefined) {
    throw new SkinError("invalid-manifest", "ZIP 根目录缺少 manifest.json");
  }

  let raw;
  try {
    raw = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    throw new SkinError("invalid-manifest", "manifest.json 不是合法 JSON");
  }

  const manifest = normalizeManifest(raw, entries);

  // 收集图片：只保留 manifest 声明过的路径，其余忽略（宽松但安全）
  const files = new Map();
  // 按用途分别验证；同一路径兼作背景与立绘时，仍须满足较小的立绘上限。
  for (const [paths, limit, what] of [
    [[...manifest.characters, ...(manifest.characterBase ? [manifest.characterBase] : [])], MAX_CHARACTER_BYTES, "人物立绘"],
    [manifest.backgrounds, MAX_BACKGROUND_BYTES, "背景图"],
  ]) {
    for (const rel of paths) {
      const normalized = String(rel).replace(/\\/g, "/").replace(/^\.\//, "");
      const bytes = entries.get(normalized);
      if (bytes === undefined) {
        throw new SkinError("missing-asset", `manifest.json 引用的文件不存在: ${normalized}`);
      }
      if (!IMAGE_EXT.has(extOf(normalized))) {
        throw new SkinError("invalid-asset", `不是支持的图片格式: ${normalized}`);
      }
      if (bytes.length > limit) {
        throw new SkinError(
          "too-large",
          `${what}「${normalized}」${(bytes.length / 1024 / 1024).toFixed(1)} MB，超过上限 ${Math.round(limit / 1024 / 1024)} MB`,
        );
      }
      files.set(normalized, bytes);
    }
  }

  for (const rel of brandFiles(manifest.brand)) {
    const bytes = entries.get(rel);
    if (!bytes) throw new SkinError("missing-asset", "缺少品牌图片：" + rel);
    if (bytes.length > MAX_BRAND_BYTES) throw new SkinError("too-large", "品牌图片须小于 2 MiB：" + rel);
    if (isStaticSvg(rel)) staticSvgSize(bytes, rel);
    files.set(rel, bytes);
  }
  let settings;
  if (entries.has("settings.json")) {
    try { settings = JSON.parse(entries.get("settings.json").toString("utf8")); }
    catch { throw new SkinError("invalid-package-config", "settings.json 不是合法JSON"); }
    settings = normalizeSettings(settings, manifest);
  }
  return { manifest, files, ...(settings ? { settings } : {}) };
}

export function normalizeSettings(raw, manifest) {
  if (!object(raw) || raw.schemaVersion !== 1 || !object(raw.overrides) || Object.keys(raw).some(key => !["schemaVersion", "overrides"].includes(key))) throw new SkinError("invalid-package-config", "settings.json 需要 schemaVersion:1 与 overrides 对象");
  const { theme, effects: effectRaw, motions: motionRaw, interactions, brand, ...groups } = raw.overrides;
  const overrides = groupSettings(groups, manifest.characters);
  if (brand !== undefined) {
    if (!manifest.brand) throw new SkinError("invalid-package-config", "此皮肤包无品牌模块");
    overrides.brand = normalizeBrand(brand, true);
  }
  if (theme !== undefined) overrides.theme = validatePalette(theme, { sparse: true });
  if (effectRaw !== undefined) overrides.effects = effects(effectRaw);
  if (motionRaw !== undefined) overrides.motions = motions(motionRaw);
  if (interactions !== undefined) overrides.interactions = normalizePortraitInteractions(interactions, manifest.characters, { ...manifest.motions, ...overrides.motions });
  return { schemaVersion: 1, overrides };
}

// ---------------------------------------------------------------- 落盘

function ensureDir(path) {
  mkdirSync(path, { recursive: true });
}

function writeJsonAtomically(file, value, temp) {
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2), "utf8");
    renameSync(temp, file);
  } catch (error) {
    try { rmSync(temp, { force: true }); } catch { /* 清理失败不能掩盖写盘错误。 */ }
    throw error;
  }
}

/**
 * 皮肤组仓库。
 */
export class SkinStore {
  /** @param {string} root 皮肤组根目录 */
  constructor(root) {
    this.root = root;
    this.metadataVersion = 0;
    ensureDir(root);
  }

  /** 所有已安装皮肤组的 id */
  listIds() {
    try {
      return readdirSync(this.root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  }

  dirOf(id) {
    return join(this.root, id);
  }

  /** 读一个皮肤组的 manifest，不存在返回 null */
  read(id) {
    const safe = slugify(id);
    if (safe === "" || safe !== id) return null;
    const file = join(this.dirOf(safe), "manifest.json");
    if (!existsSync(file)) return null;
    try {
      const raw = JSON.parse(readFileSync(file, "utf8"));
      const manifest = normalizeManifest(raw);
      // 落盘时可能被外部删了图，这里不抛错，交给调用方按缺失处理
      const settings = this.readSettings(id, manifest).overrides;
      return { ...manifest,
        ...(settings.brand ? { brand: { ...manifest.brand, ...settings.brand } } : {}),
        ...(settings.theme ? { theme: settings.theme, themeDefaults: manifest.themeDefaults ?? manifest.theme } : {}),
        ...(settings.effects ? { effects: { ...manifest.effects, ...settings.effects,
          ...(manifest.effects?.retreat || settings.effects.retreat ? { retreat: { ...manifest.effects?.retreat, ...settings.effects.retreat } } : {}) } } : {}),
        ...(settings.motions ? { motions: { ...manifest.motions, ...settings.motions } } : {}),
        ...(settings.interactions ? { interactions: settings.interactions } : {}),
      };
    } catch {
      return null;
    }
  }

  author(id) {
    if (slugify(id) !== id || !id) throw new SkinError("invalid-id", "皮肤组ID无效");
    const file = join(this.dirOf(id), "manifest.json");
    if (!existsSync(file)) throw new SkinError("not-found", "皮肤组不存在");
    return normalizeManifest(JSON.parse(readFileSync(file, "utf8")));
  }

  readSettings(id, manifest = this.author(id)) {
    const file = join(this.dirOf(id), "settings.json");
    if (!existsSync(file)) return { schemaVersion: 1, overrides: {} };
    try { return normalizeSettings(JSON.parse(readFileSync(file, "utf8")), manifest); }
    catch (error) { throw new SkinError("invalid-package-config", `皮肤「${id}」的 settings.json 无效：${error.message}`); }
  }

  settingsOf(id) {
    const manifest = this.author(id);
    const { overrides } = this.readSettings(id, manifest);
    const defaults = { ...manifest.defaults };
    const layerTransition = overrides.effects?.layerTransition ?? manifest.effects?.layerTransition ?? "swap";
    if (manifest.characterBase && layerTransition === "swap") defaults.portraitTiming = { fadeMs: 0 };
    return mergeSettings(defaults, Object.fromEntries(Object.entries(overrides).filter(([key]) => GROUP_KEYS.includes(key))));
  }

  patchSettings(id, patch, { legacy = false } = {}) {
    const manifest = this.author(id), current = this.readSettings(id, manifest).overrides;
    const cleaned = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) cleaned[key] = null;
      else if (GROUP_KEYS.includes(key)) cleaned[key] = key === "sceneRules"
        ? groupSettings({ [key]: value }, manifest.characters)[key]
        : groupSettings({ [key]: value }, manifest.characters, !legacy)[key];
      else cleaned[key] = value;
    }
    const merged = mergeSettings(current, cleaned);
    // savePalette supplies a complete two-mode snapshot, including deliberate removals.
    if (Object.hasOwn(cleaned, "theme") && cleaned.theme !== null) merged.theme = cleaned.theme;
    const settings = normalizeSettings({ schemaVersion: 1, overrides: merged }, manifest);
    const file = join(this.dirOf(id), "settings.json");
    writeJsonAtomically(file, settings, file + ".tmp-" + process.pid);
    this.metadataVersion++;
    return settings;
  }

  exportPackage(id, mode = "current") {
    if (!["current", "author"].includes(mode)) throw new SkinError("invalid-export", "导出模式必须为 current 或 author");
    const manifest = this.author(id), author = { ...manifest, theme: manifest.themeDefaults ?? manifest.theme };
    const entries = new Map([["manifest.json", Buffer.from(JSON.stringify(author, null, 2))]]);
    for (const file of [...manifest.characters, ...manifest.backgrounds, ...(manifest.characterBase ? [manifest.characterBase] : []), ...brandFiles(manifest.brand)]) {
      const asset = resolve(this.dirOf(id), file), base = resolve(this.dirOf(id));
      if (!asset.startsWith(base + sep)) throw new SkinError("unsafe-path", "导出资产路径越界");
      entries.set(file, readFileSync(asset));
    }
    if (mode === "current") {
      const settings = this.readSettings(id, manifest);
      if (manifest.themeDefaults && !settings.overrides.theme) settings.overrides.theme = validatePalette(manifest.theme, { sparse: !manifest.characters.length && !manifest.backgrounds.length });
      entries.set("settings.json", Buffer.from(JSON.stringify(settings, null, 2)));
    }
    const data = zip(entries); readSkinPackage(data); return data;
  }

  /** 只原子更新配色，保留资产、规则、作者字段；首次修改时记录皮肤原配色。 */
  savePalette(id, rawTheme, scope) {
    if (slugify(id) !== id || id === "") throw new SkinError("invalid-id", "皮肤组 id 无效");
    const manifest = this.read(id);
    let theme = validatePalette(rawTheme, { sparse: !!manifest && !manifest.characters.length && !manifest.backgrounds.length });
    if (scope !== undefined && (typeof scope !== "string" || !Object.hasOwn(PALETTE_SCOPES, scope))) {
      throw new SkinError("invalid-palette", "配色区域无效");
    }
    if (this.read(id) === null) throw new SkinError("not-found", "皮肤组不存在");
    if (this.author(id).schemaVersion === 2 || Object.hasOwn(this.readSettings(id).overrides, "theme")) {
      const current = this.read(id).theme;
      if (scope !== undefined) for (const mode of ["light", "dark"]) {
        const next = { ...current[mode] };
        for (const key of PALETTE_SCOPES[scope]) { delete next[key]; if (Object.hasOwn(theme[mode], key)) next[key] = theme[mode][key]; }
        theme[mode] = next;
      }
      this.patchSettings(id, { theme }); return this.read(id);
    }
    const file = join(this.dirOf(id), "manifest.json");
    const raw = JSON.parse(readFileSync(file, "utf8"));
    if (scope !== undefined) {
      for (const mode of ["light", "dark"]) {
        const next = isPlainObject(raw.theme?.[mode]) ? { ...raw.theme[mode] } : {};
        for (const key of PALETTE_SCOPES[scope]) {
          delete next[key];
          if (Object.hasOwn(theme[mode], key)) next[key] = theme[mode][key];
        }
        theme[mode] = next;
      }
    }
    const next = { ...raw, themeDefaults: raw.themeDefaults ?? raw.theme ?? {}, theme };
    const temp = file + ".tmp-" + Math.random().toString(16).slice(2);
    writeJsonAtomically(file, next, temp);
    this.metadataVersion++;
    return normalizeManifest(next);
  }

  /** 列出全部皮肤组（读不出 manifest 的跳过） */
  list() {
    const out = [];
    for (const id of this.listIds()) {
      const manifest = this.read(id);
      if (manifest !== null) out.push(manifest);
    }
    out.sort((a, b) => a.name.localeCompare(b.name, "zh"));
    return out;
  }

  // 只持有一个短期预检；新预检会使旧窗口的令牌失效。提交不再接收 ZIP，
  // 避免验证和安装使用不同的字节。失败、超时或 Host 卸载都不会改动旧目录。
  #pending;

  clearPreview() {
    if (this.#pending) clearTimeout(this.#pending.timer);
    this.#pending = undefined;
  }

  preview(buffer) {
    const pkg = readSkinPackage(buffer);
    const { manifest, files, settings } = pkg;
    const assets = inspectAssets(pkg, mimeOf);
    const id = randomUUID(), expires = 5 * 60_000;
    const replaces = existsSync(this.dirOf(manifest.id));
    const revision = replaces ? this.revision(manifest.id) : "";
    if (replaces && !revision) throw new SkinError("invalid-target", "现有皮肤组无法读取，已停止覆盖，请先检查旧目录");
    this.clearPreview();
    const timer = setTimeout(() => this.clearPreview(), expires);
    timer.unref();
    this.#pending = { id, pkg, assets, replaces, revision, timer, expiresAt: Date.now() + expires, fetched: new Set() };
    return { manifest: structuredClone(manifest), assetCount: files.size, settings: structuredClone(settings ?? null),
      preview: { id, replaces, files: assets.map(({ path, mime }) => ({ path, mime })) } };
  }

  #requirePreview(id) {
    const pending = this.#pending;
    if (!pending || id !== pending.id || Date.now() >= pending.expiresAt) {
      throw new SkinError("preview-expired", "图片预检已过期或被新预检替代，请重新导入");
    }
    return pending;
  }

  previewFile(id, index) {
    const pending = this.#requirePreview(id);
    if (!Number.isSafeInteger(index) || index < 0 || index >= pending.assets.length) {
      throw new SkinError("invalid-asset", "图片预检索引无效");
    }
    const { path, mime } = pending.assets[index];
    pending.fetched.add(index);
    return { bytes: Buffer.from(pending.pkg.files.get(path)), mime };
  }

  commitPreview(id, result) {
    const { pkg, assets, fetched, replaces, revision } = this.#requirePreview(id);
    this.clearPreview();
    if (fetched.size !== assets.length) throw new SkinError("invalid-asset", "尚未检查全部图片，请重新导入");
    verifyCanvases(pkg.manifest, assets, result?.sizes);
    if (replaces && result?.replace !== true) throw new SkinError("replacement-required", "请先确认覆盖同 ID 皮肤组");
    return this.#install(pkg, replaces, revision);
  }

  /** 兼容旧 ZIP 接口的新建操作；覆盖必须走预检和显式确认。 */
  install(buffer) {
    const pkg = readSkinPackage(buffer);
    if (existsSync(this.dirOf(pkg.manifest.id))) throw new SkinError("replacement-required", "同 ID 皮肤组已存在，请在设置页预检并确认覆盖");
    inspectAssets(pkg, mimeOf);
    return this.#install(pkg, false, "");
  }

  #install({ manifest, files, settings }, replaces, revision) {
    const target = this.dirOf(manifest.id);
    const checkTarget = () => {
      if (existsSync(target) !== replaces || (replaces && this.revision(manifest.id) !== revision)) {
        throw new SkinError("stale-target", "预检后原皮肤组已变化，请重新导入");
      }
    };
    checkTarget();
    // Updating an existing group preserves local overrides. Explicit author-only reset is a separate operation.
    let nextSettings = settings;
    this.lastImportWarnings = [];
    if (existsSync(join(target, "manifest.json"))) {
      const previous = this.author(manifest.id);
      const current = this.readSettings(manifest.id).overrides;
      const compatible = structuredClone(current);
      if (previous.themeDefaults && !compatible.theme) compatible.theme = validatePalette(previous.theme, { sparse: !previous.characters.length && !previous.backgrounds.length });
      for (const mode of ["light", "dark"]) if (compatible.background?.[mode] !== undefined) {
        const file = previous.backgrounds[compatible.background[mode]], index = manifest.backgrounds.indexOf(file);
        if (index >= 0) compatible.background[mode] = index;
        else { delete compatible.background[mode]; this.lastImportWarnings.push("更新后恢复缺失背景的默认绑定：" + mode); }
      }
      if (compatible.sceneRules) compatible.sceneRules = compatible.sceneRules.filter(rule => {
        if (manifest.characters.includes(rule.file)) return true;
        this.lastImportWarnings.push("更新后移除了失效的用户自动规则：" + rule.file); return false;
      });
      if (compatible.brand && !manifest.brand) {
        delete compatible.brand;
        this.lastImportWarnings.push("新包无品牌模块，已移除上一版的品牌设置。");
      }
      // No silent loss of custom interactions on asset removal: require an explicit compatible update.
      nextSettings = normalizeSettings({ schemaVersion: 1, overrides: mergeSettings(settings?.overrides ?? {}, compatible) }, manifest);
    }
    const nonce = Math.random().toString(16).slice(2, 10);
    const staging = resolve(this.root, `${manifest.id}.tmp-${nonce}`);
    const backup = resolve(this.root, `${manifest.id}.bak-${nonce}`);

    // 越界双保险
    const rootResolved = resolve(this.root);
    for (const candidate of [staging, backup, target]) {
      if (candidate !== rootResolved && !candidate.startsWith(rootResolved + sep)) {
        throw new SkinError("unsafe-path", "皮肤组目录越界");
      }
    }

    rmSync(staging, { recursive: true, force: true });
    try {
      ensureDir(staging);
      writeFileSync(join(staging, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
      if (nextSettings) writeFileSync(join(staging, "settings.json"), JSON.stringify(nextSettings, null, 2), "utf8");
      for (const [rel, bytes] of files) {
        const dest = resolve(staging, rel);
        if (!dest.startsWith(staging + sep)) {
          throw new SkinError("unsafe-path", `资产路径越界: ${rel}`);
        }
        ensureDir(dirname(dest));
        writeFileSync(dest, bytes);
      }

      checkTarget();
      let installed;
      if (replaces) {
        rmSync(backup, { recursive: true, force: true });
        renameSync(target, backup);
      }
      try {
        renameSync(staging, target);
        installed = this.read(manifest.id);
        if (!installed) {
          renameSync(target, staging);
          throw new SkinError("invalid-manifest", "安装后的皮肤组无法读取，已撤销导入");
        }
      } catch (error) {
        if (replaces && !existsSync(target)) renameSync(backup, target);
        throw error;
      }
      if (replaces) {
        try { rmSync(backup, { recursive: true, force: true }); }
        catch { this.lastImportWarnings.push("已完成替换，但未清理旧目录：" + backup); }
      }
      this.metadataVersion++;
      return installed;
    } catch (error) {
      rmSync(staging, { recursive: true, force: true });
      throw error;
    }
  }

  /** 删除一个皮肤组 */
  remove(id) {
    const safe = slugify(id);
    if (safe === "" || safe !== id) throw new SkinError("invalid-id", "皮肤组 id 非法");
    const target = this.dirOf(safe);
    rmSync(target, { recursive: true, force: true });
    this.metadataVersion++;
  }

  /**
   * 解析一个资产文件的绝对路径与 MIME。
   * 只允许访问 manifest 声明过的文件。
   */
  resolveAsset(id, kind, index) {
    const manifest = this.read(id);
    if (manifest === null) return null;
    const list = kind === "background" ? manifest.backgrounds
      : kind === "base" ? (manifest.characterBase ? [manifest.characterBase] : [])
      : kind === "character" ? manifest.characters
      : kind === "brand-mark" && manifest.brand?.mark ? [manifest.brand.mark]
      : kind === "brand-wordmark" && manifest.brand?.wordmark ? [manifest.brand.wordmark] : [];
    const rel = list[index];
    if (rel === undefined) return null;
    const normalized = String(rel).replace(/\\/g, "/").replace(/^\.\//, "");
    const full = resolve(this.dirOf(id), normalized);
    const base = resolve(this.dirOf(id));
    if (!full.startsWith(base + sep)) return null;
    try {
      const stat = statSync(full), mime = mimeOf(full);
      if (!stat.isFile()) return null;
      if (kind === "brand-mark" || kind === "brand-wordmark") {
        if (stat.size > MAX_BRAND_BYTES || !realpathSync(full).startsWith(realpathSync(base) + sep)) return null;
        if (mime === "image/svg+xml") {
          // Validate the same bytes we send; manually replaced local assets
          // remain subject to the same SVG subset as imported content.
          const bytes = readFileSync(full);
          staticSvgSize(bytes, rel);
          return { path: full, mime, size: bytes.length, bytes };
        }
      }
      return { path: full, mime, size: stat.size };
    } catch {
      return null;
    }
  }

  /**
   * 皮肤组资产的版本键（2026-10-21）。
   *
   * 用途：前端把它拼进 `/asset?v=<revision>`，服务端就能给长缓存 + immutable。
   * 键必须满足「**内容变 → 键必变**」，所以用 `路径 + 字节数 + mtimeMs` 三件套：
   * 只用 mtime 时，zip 解压可能保留包内旧时间戳（覆盖安装同内容的包会命中旧缓存）；
   * 带上 size 后，「同大小 + 同 mtime 但内容不同」才会漏判，实际导入路径不会出现。
   *
   * @param {string} id 皮肤组 id
   * @returns 版本键（空串表示组不存在）
   */
  revision(id) {
    const safe = slugify(id);
    if (safe === "" || safe !== id) return "";
    const manifest = this.read(id);
    if (manifest === null) return "";
    const files = [join(this.dirOf(safe), "manifest.json"), join(this.dirOf(safe), "settings.json")];
    for (const rel of [...manifest.characters, ...manifest.backgrounds, ...(manifest.characterBase ? [manifest.characterBase] : []), ...brandFiles(manifest.brand)]) {
      const normalized = String(rel).replace(/\\/g, "/").replace(/^\.\//, "");
      files.push(join(this.dirOf(safe), normalized));
    }
    // FNV-1a 32 位：够短够快，本地几组图片的碰撞概率可以忽略
    let hash = 0x811c9dc5;
    for (const file of files) {
      let size = 0;
      let mtime = 0;
      try {
        const stat = statSync(file);
        size = stat.size;
        mtime = Math.round(stat.mtimeMs);
      } catch {
        continue; // 缺失的文件不参与哈希；取图时自然会 404
      }
      const token = `${file}|${size}|${mtime}`;
      for (let index = 0; index < token.length; index += 1) {
        hash ^= token.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
    }
    return hash.toString(36);
  }
}

// ---------------------------------------------------------------- 状态文件

/**
 * 全局状态：preset ↔ 皮肤组绑定、默认组、总开关。
 * 与皮肤组资产分开存，便于整体备份/重置。
 */
export class StateStore {
  /** @param {string} file state.json 的绝对路径 */
  constructor(file) {
    this.file = file;
    this.state = this.#load();
    this.skins = null;
  }

  #defaults() {
    return {
      /** presetId → 皮肤组 id */
      presets: {},
      /** 未绑定 preset 时使用的皮肤组 id；空串表示不启用 */
      defaultGroup: "",
      /** 总开关：关掉后完全走 DSH 原生 UI */
      enabled: true,
      /** 是否允许 agent 主动切换（switch_scene 工具） */
      allowAgentSwitch: true,
      /** 是否允许系统按会话运行状态自动切档（agent/status 驱动） */
      autoSwitch: true,
      /** 是否锁定（用户手动锁住，忽略一切自动切换） */
      locked: false,
      /**
       * 旧版遮罩默认值，仅供迁移。Host 启动时复制到已有皮肤组并还原旧字段默认值，
       * Client 只读取按组配置；之后新增皮肤组使用产品默认值。
       */
      /** 遮罩浓度：1 = 最浓（左半完全盖住），0 = 遮罩全透（背景全露）。默认 1 */
      veilStrength: 1,
      /**
       * 遮罩水平位移（px）。0 = 原点（未位移的原始效果），正值把渐变整体右移，
       * 使"完全透明区"移出可视范围；负值左移。区间 [-2048, 2048]。
       * 产品默认值为 0（保持中性）；用户在设置里自行调整。
       */
      veilShift: 0,
      /**
       * 羽化宽度（%）：遮罩从「完全盖住」过渡到「完全透明」跨越的百分比宽度。
       * 相对遮罩自身宽度，因此任何窗口尺寸下过渡都按比例铺满，不会被半途截断。
       * 越小 = 过渡越陡（接近硬边）；越大 = 过渡越柔（雾感越重）。
       * 区间 [10, 100]，默认 80（配合纯色区 20%，正好铺满 100%）。
       */
      veilFeather: 80,
      /**
       * 遮罩设置（按皮肤组）：groupId → { strength, shift, feather, enabled }
       * 未配置字段使用产品默认值；enabled 默认 true，正常／反转模式分别保存。
       */
      veil: {},
      /**
       * 背景模糊覆盖（按皮肤组）：groupId → { amount }
       *   amount: 0–100 的百分比，前端线性映射到 0–24px 的模糊半径（毛玻璃）
       * 未出现的组表示"不模糊"（amount 缺省 0）。
       */
      blur: {},
      /**
       * 正常模式立绘位置覆盖（按皮肤组）：groupId → { scale, offsetY, offsetX }
       * 用户可在设置里逐个皮肤组微调，覆盖 manifest.json 里声明的默认值。
       * 不同立绘构图差异很大（有的脚底贴边、有的居中），所以必须逐组独立。
       */
      portrait: {},
      /** 对话内立绘切换动画（按组，正常／反转共用）；fadeMs 缺省沿用 50ms。 */
      chatPortraitMask: {},
      chatTextPlate: {},
      portraitTiming: {},
      /** 反转模式独立保存屏幕坐标；首次反转从当前值对称并将立绘向右偏移 200px。 */
      portraitFlipped: {},
      veilFlipped: {},
      blurFlipped: {},
      /** 左右布局按组保存；只镜像位置与遮罩，不镜像立绘图片。 */
      layout: {},
      /**
       * 背景设置（按皮肤组）：groupId → { light: 索引, dark: 索引, alpha, enabled }
       * alpha: 0–100，默认 100；enabled: 默认 true。开关与 Alpha 在左右布局间共用。
       * 2026-10-21 起背景与档位**解耦**：滑条只换立绘，背景由「白天/黑夜各自绑哪张」决定。
       * 索引指向 manifest.backgrounds；越界时前端回退到 0（白天）/最后一档（黑夜）。
       */
      background: {},
      /** 按皮肤组保存用户规则：[{ trigger, file }]；未配置的触发沿用皮肤包默认值。 */
      sceneRules: {},
    };
  }

  #load() {
    const base = this.#defaults();
    if (!existsSync(this.file)) return base;
    try {
      const raw = JSON.parse(readFileSync(this.file, "utf8"));
      return isPlainObject(raw) ? mergeState(base, raw) : base;
    } catch (error) {
      console.warn("[dsh-skin-groups] 状态文件读取失败，使用默认值:", this.file, error.message);
      return base;
    }
  }

  get() {
    if (!this.skins) return this.state;
    if (this.projection?.version === this.skins.metadataVersion && this.projection.source === this.state) return this.projection.value;
    const projected = { ...this.state, ...Object.fromEntries(GROUP_KEYS.map(key => [key, { ...this.state[key] }])) };
    for (const manifest of this.skins.list()) for (const [key, value] of Object.entries(this.skins.settingsOf(manifest.id))) projected[key][manifest.id] = value;
    this.projection = { version: this.skins.metadataVersion, source: this.state, value: projected };
    return projected;
  }

  /** Explicit refresh sees external metadata edits without disk work on every stream event. */
  refresh() { this.projection = null; return this.get(); }

  /** Copy first, verify durable sidecars, then remove old map entries. Repeated startup is safe. */
  attachSkins(skins) {
    const next = structuredClone(this.state); let changed = false;
    for (const manifest of skins.list()) {
      const patch = {};
      const saved = skins.readSettings(manifest.id).overrides;
      for (const key of GROUP_KEYS) if (Object.hasOwn(next[key], manifest.id)) {
        const old = next[key][manifest.id];
        patch[key] = Array.isArray(old) ? saved[key] ?? old : { ...old, ...saved[key] };
      }
      if (!Object.keys(patch).length) continue;
      skins.patchSettings(manifest.id, patch, { legacy: true });
      const verified = skins.readSettings(manifest.id).overrides;
      for (const key of Object.keys(patch)) {
        if (!Object.hasOwn(verified, key)) throw new SkinError("migration-failed", "皮肤设置迁移未确认，保留全局原记录");
        delete next[key][manifest.id]; changed = true;
      }
    }
    if (changed) { this.#save(next); this.state = next; }
    this.skins = skins;
    return this.get();
  }

  /** 仅迁移当前已安装组，保留组内覆盖；原子提交后新组不再继承旧全局值。 */
  migrateLegacyVeil(groupIds) {
    const current = this.state;
    if (current.veilStrength === 1 && current.veilShift === 0 && current.veilFeather === 80) return current;
    const defaults = { strength: current.veilStrength, shift: current.veilShift, feather: current.veilFeather };
    return this.patch({
      veil: Object.fromEntries(groupIds.map((id) => [id, { ...defaults, ...current.veil[id] }])),
      veilStrength: 1, veilShift: 0, veilFeather: 80,
    });
  }

  /** 合并写入并落盘 */
  patch(partial) {
    if (!isPlainObject(partial)) return this.state;
    let globals = partial;
    if (this.skins) {
      globals = { ...partial };
      const byGroup = new Map();
      for (const key of GROUP_KEYS) if (object(partial[key])) {
        globals[key] = { ...partial[key] };
        for (const [id, value] of Object.entries(partial[key])) if (this.skins.read(id)) {
          const patch = byGroup.get(id) ?? {}; patch[key] = value; byGroup.set(id, patch); delete globals[key][id];
        }
      }
      // Validate every target before the first write.
      for (const [id, patch] of byGroup) {
        const manifest = this.skins.author(id), cleaned = {};
        for (const [key, value] of Object.entries(patch)) cleaned[key] = value === null ? null : groupSettings({ [key]: value }, manifest.characters, false)[key];
        normalizeSettings({ schemaVersion: 1, overrides: mergeSettings(this.skins.readSettings(id).overrides, cleaned) }, manifest);
      }
      for (const [id, patch] of byGroup) this.skins.patchSettings(id, patch, { legacy: true });
    }
    const next = mergeState(this.state, globals);
    this.#save(next);
    this.state = next;
    return this.get();
  }

  /**
   * 原子写入：先写同目录临时文件，再 rename 覆盖。
   *
   * 为什么不能直接 writeFileSync 覆盖：
   *   写到一半进程被杀/断电，会留下截断的 JSON，导致读取时只能回退默认值。
   *   同目录内的 rename 在 NTFS/ext4 上都是原子操作，要么旧文件、要么新文件。
   */
  #save(next) {
    ensureDir(dirname(this.file));
    writeJsonAtomically(this.file, next, `${this.file}.tmp-${process.pid}`);
  }
}
