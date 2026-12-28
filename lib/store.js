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

import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { inspectAssets, verifyCanvases } from "./image-preflight.js";
import { unzip, zip, ZipError, MAX_EXPANDED_BYTES } from "./zip.js";
import { SkinError, GROUP_RULES, GROUP_KEYS, CAPABILITIES, groupSettings, motions, effects, mergeSettings, object, fields as normalizeFields } from "./package-config.js";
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

const GLOBAL_FIELDS = {
  veilStrength: GROUP_RULES.veil.strength,
  veilShift: GROUP_RULES.veil.shift,
  veilFeather: GROUP_RULES.veil.feather,
};

function mergeState(current, partial) {
  const next = { ...current, ...normalizeFields(partial, GLOBAL_FIELDS, false) };
  if (object(partial.presets)) {
    next.presets = Object.fromEntries(Object.entries(partial.presets)
      .filter(([, value]) => typeof value === "string" && value !== ""));
  }
  if (typeof partial.defaultGroup === "string") next.defaultGroup = partial.defaultGroup;
  for (const key of ["enabled", "allowAgentSwitch", "autoSwitch", "locked"]) {
    if (typeof partial[key] === "boolean") next[key] = partial[key];
  }
  for (const [kind, fields] of Object.entries(GROUP_RULES)) {
    if (!object(partial[kind])) continue;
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
      } else if (typeof fields !== "function" && object(value)) {
        const entry = { ...entries.get(groupId), ...normalizeFields(value, fields, false) };
        if (Object.keys(entry).length > 0) entries.set(groupId, entry);
      }
    }
    next[kind] = Object.fromEntries(entries);
  }
  return next;
}

/** 从一个 manifest 里读出 light/dark 两套种子色 */
function readSeeds(manifest) {
  const theme = object(manifest.theme) ? manifest.theme : {};
  return Object.fromEntries(["light", "dark"].map((mode) => {
    const seed = object(theme[mode]) ? theme[mode] : {};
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
  if (!object(raw)) throw new SkinError("invalid-palette", "配色不是有效对象");
  const theme = {};
  for (const mode of ["light", "dark"]) {
    const source = raw[mode];
    if (!object(source)) throw new SkinError("invalid-palette", "缺少浅色或深色配色");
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
  if (!object(raw) || !object(raw.click)) throw new SkinError("invalid-interactions", "点击互动配置必须为对象");
  const { fadeMs, holdMs, tiers } = raw.click;
  if (!Number.isInteger(fadeMs) || fadeMs < 0 || fadeMs > 1000
    || !Number.isInteger(holdMs) || holdMs < 1 || holdMs > 60000
    || !Array.isArray(tiers) || tiers.length < 1 || tiers.length > 8) {
    throw new SkinError("invalid-interactions", "点击互动的淡化时间、保持时间或分段数量无效");
  }
  let previous = 0;
  const normalized = tiers.map((tier, index) => {
    const hasPool = object(tier) && Object.hasOwn(tier, "files");
    const files = hasPool ? tier.files : [tier?.file];
    if (!object(tier)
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
  if (!object(raw)) throw new SkinError("invalid-manifest", "manifest.json 不是对象");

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
  // 手工修改过的已安装清单也要校验。旧包仍允许反斜杠与 ./ 前缀。
  const artwork = [...characters, ...backgrounds, ...(characterBase ? [characterBase] : [])];
  for (const file of artwork) {
    if (!IMAGE_EXT.has(extOf(file))) throw new SkinError("invalid-asset", "不是支持的图片格式: " + file);
    if (schemaVersion === 1 && (/^[\\/]|[:\x00-\x1f]/.test(file) || file.split(/[\\/]/).includes(".."))) {
      throw new SkinError("unsafe-path", "资源路径越界：" + file);
    }
  }
  if (schemaVersion === 2) {
    if (new Set(characters).size !== characters.length || new Set(backgrounds).size !== backgrounds.length) throw new SkinError("invalid-manifest", "资源路径重复");
    if (backgrounds.length > MAX_FRAMES) throw new SkinError("invalid-manifest", "背景数量超过64张");
    const paths = new Map();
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
  if (object(raw.tokens)) {
    for (const [token, pair] of Object.entries(raw.tokens)) {
      if (!isKnownToken(token)) continue;
      if (!object(pair)) continue;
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
    ...(object(raw.themeDefaults) ? { themeDefaults: readSeeds({ theme: raw.themeDefaults }) } : {}),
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

// 读包、导出和本地资产请求使用同一份用途上限。共用路径先检查较小的立绘上限。
function artworkGroups(manifest) {
  return [
    [[...manifest.characters, ...(manifest.characterBase ? [manifest.characterBase] : [])], MAX_CHARACTER_BYTES, "人物立绘"],
    [manifest.backgrounds, MAX_BACKGROUND_BYTES, "背景图"],
  ];
}

/**
 * 解包一个 ZIP 皮肤包。
 * @param {Buffer} buffer
 * @returns {{ manifest: object, files: Map<string, Buffer> }}
 */
export function readSkinPackage(buffer, { copyStored = true } = {}) {
  let entries;
  try {
    entries = unzip(buffer, { copyStored });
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
  for (const [paths, limit, what] of artworkGroups(manifest)) {
    for (const rel of paths) {
      const normalized = String(rel).replace(/\\/g, "/").replace(/^\.\//, "");
      const bytes = entries.get(normalized);
      if (bytes === undefined) {
        throw new SkinError("missing-asset", `manifest.json 引用的文件不存在: ${normalized}`);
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

  // 一次读取同时供界面与状态投影使用，不跨请求缓存磁盘内容。
  readRecord(id, { strict = false } = {}) {
    try {
      const manifest = this.author(id);
      const { overrides: settings } = this.readSettings(id, manifest);
      const group = { ...manifest,
        ...(settings.brand ? { brand: { ...manifest.brand, ...settings.brand } } : {}),
        ...(settings.theme ? { theme: settings.theme, themeDefaults: manifest.themeDefaults ?? manifest.theme } : {}),
        ...(settings.effects ? { effects: { ...manifest.effects, ...settings.effects,
          ...(manifest.effects?.retreat || settings.effects.retreat ? { retreat: { ...manifest.effects?.retreat, ...settings.effects.retreat } } : {}) } } : {}),
        ...(settings.motions ? { motions: { ...manifest.motions, ...settings.motions } } : {}),
        ...(settings.interactions ? { interactions: settings.interactions } : {}),
      };
      return { manifest, overrides: settings, group };
    } catch (error) {
      if (!strict && (error instanceof SkinError || error instanceof SyntaxError || error.code === "ENOENT")) return null;
      throw error;
    }
  }

  read(id) {
    return this.readRecord(id)?.group ?? null;
  }

  author(id) {
    if (slugify(id) !== id || !id) throw new SkinError("invalid-id", "皮肤组ID无效");
    const dir = this.dirOf(id);
    const file = join(dir, "manifest.json");
    const meta = lstatSync(file, { throwIfNoEntry: false });
    if (!meta) throw new SkinError("not-found", "皮肤组不存在");
    if (!meta.isFile() || lstatSync(dir).isSymbolicLink()) throw new SkinError("unsafe-path", "清单或皮肤组目录不能是链接");
    const manifest = normalizeManifest(JSON.parse(readFileSync(file, "utf8")));
    if (manifest.id !== id) throw new SkinError("invalid-id", "目录与皮肤组 ID 不一致");
    return manifest;
  }

  readSettings(id, manifest = this.author(id)) {
    const file = join(this.dirOf(id), "settings.json");
    const meta = lstatSync(file, { throwIfNoEntry: false });
    if (!meta) return { schemaVersion: 1, overrides: {} };
    if (!meta.isFile()) throw new SkinError("unsafe-path", "个人设置必须是组内普通文件");
    try { return normalizeSettings(JSON.parse(readFileSync(file, "utf8")), manifest); }
    catch (error) { throw new SkinError("invalid-package-config", `皮肤「${id}」的 settings.json 无效：${error.message}`); }
  }

  settingsOf(id, record) {
    const manifest = record?.manifest ?? this.author(id);
    const overrides = record?.overrides ?? this.readSettings(id, manifest).overrides;
    const defaults = { ...manifest.defaults };
    const layerTransition = overrides.effects?.layerTransition ?? manifest.effects?.layerTransition ?? "swap";
    if (manifest.characterBase && layerTransition === "swap") defaults.portraitTiming = { fadeMs: 0 };
    return mergeSettings(defaults, Object.fromEntries(Object.entries(overrides).filter(([key]) => GROUP_KEYS.includes(key))));
  }

  #prepareSettings(id, patch, legacy) {
    const manifest = this.author(id), current = this.readSettings(id, manifest).overrides;
    const cleaned = Object.fromEntries(Object.entries(patch).map(([key, value]) => [
      key, value !== null && GROUP_KEYS.includes(key)
        ? groupSettings({ [key]: value }, manifest.characters, !legacy)[key] : value,
    ]));
    const merged = mergeSettings(current, cleaned);
    // savePalette supplies a complete two-mode snapshot, including deliberate removals.
    if (Object.hasOwn(cleaned, "theme") && cleaned.theme !== null) merged.theme = cleaned.theme;
    return normalizeSettings({ schemaVersion: 1, overrides: merged }, manifest);
  }

  #writeSettings(id, settings) {
    const file = join(this.dirOf(id), "settings.json");
    writeJsonAtomically(file, settings, file + ".tmp-" + process.pid);
    this.metadataVersion++;
    return settings;
  }

  patchSettings(id, patch, { legacy = false } = {}) {
    return this.#writeSettings(id, this.#prepareSettings(id, patch, legacy));
  }

  patchGroups(patches) {
    // 所有组均通过校验后才开始写入。每个文件独立原子替换。
    const prepared = Array.from(patches, ([id, patch]) => [id, this.#prepareSettings(id, patch, true)]);
    for (const [id, settings] of prepared) this.#writeSettings(id, settings);
  }

  // 读取与导出共用实际路径边界，防止本地目录联接把图片指向组外。
  #assetRoot(id) {
    const base = realpathSync.native(this.dirOf(id));
    if (base !== join(realpathSync.native(this.root), id)) throw new SkinError("unsafe-path", "皮肤组路径越界");
    return base;
  }

  #assetPath(base, file) {
    const full = realpathSync.native(resolve(base, file.replace(/\\/g, "/")));
    if (!full.startsWith(base + sep)) throw new SkinError("unsafe-path", "资产路径越界");
    return full;
  }

  exportPackage(id, mode = "current") {
    if (!["current", "author"].includes(mode)) throw new SkinError("invalid-export", "导出模式必须为 current 或 author");
    const manifest = this.author(id), author = { ...manifest, theme: manifest.themeDefaults ?? manifest.theme };
    const base = this.#assetRoot(id);
    const entries = new Map([["manifest.json", Buffer.from(JSON.stringify(author, null, 2))]]);
    let remaining = MAX_EXPANDED_BYTES - entries.get("manifest.json").length;
    for (const [paths, limit] of [...artworkGroups(manifest), [brandFiles(manifest.brand), MAX_BRAND_BYTES]]) {
      for (const file of paths) {
        const name = file.replace(/\\/g, "/").replace(/^\.\//, "");
        if (entries.has(name)) continue;
        const full = this.#assetPath(base, name), stat = statSync(full);
        if (!stat.isFile()) throw new SkinError("invalid-asset", "资产必须是普通文件：" + name);
        if (stat.size > Math.min(limit, remaining)) throw new SkinError("too-large", "导出资产超限：" + name);
        const bytes = readFileSync(full);
        entries.set(name, bytes);
        remaining -= bytes.length;
      }
    }
    if (mode === "current") {
      const settings = this.readSettings(id, manifest);
      if (manifest.themeDefaults && !settings.overrides.theme) settings.overrides.theme = validatePalette(manifest.theme, { sparse: !manifest.characters.length && !manifest.backgrounds.length });
      entries.set("settings.json", Buffer.from(JSON.stringify(settings, null, 2)));
    }
    const data = zip(entries);
    readSkinPackage(data, { copyStored: false });
    return data;
  }

  /** 只原子更新配色，保留资产、规则、作者字段；首次修改时记录皮肤原配色。 */
  savePalette(id, rawTheme, scope) {
    if (slugify(id) !== id || id === "") throw new SkinError("invalid-id", "皮肤组 id 无效");
    const manifest = this.author(id);
    const { overrides } = this.readSettings(id, manifest);
    const theme = validatePalette(rawTheme, { sparse: !manifest.characters.length && !manifest.backgrounds.length });
    if (scope !== undefined && (typeof scope !== "string" || !Object.hasOwn(PALETTE_SCOPES, scope))) {
      throw new SkinError("invalid-palette", "配色区域无效");
    }
    const portable = manifest.schemaVersion === 2 || Object.hasOwn(overrides, "theme");
    const file = join(this.dirOf(id), "manifest.json");
    const raw = portable ? manifest : JSON.parse(readFileSync(file, "utf8"));
    if (scope !== undefined) {
      const current = overrides.theme ?? raw.theme;
      for (const mode of ["light", "dark"]) {
        const next = object(current?.[mode]) ? { ...current[mode] } : {};
        for (const key of PALETTE_SCOPES[scope]) {
          delete next[key];
          if (Object.hasOwn(theme[mode], key)) next[key] = theme[mode][key];
        }
        theme[mode] = next;
      }
    }
    if (portable) {
      this.patchSettings(id, { theme });
      return this.read(id);
    }
    const next = { ...raw, themeDefaults: raw.themeDefaults ?? raw.theme ?? {}, theme };
    const temp = file + ".tmp-" + Math.random().toString(16).slice(2);
    writeJsonAtomically(file, next, temp);
    this.metadataVersion++;
    return normalizeManifest(next);
  }

  /** 列出全部皮肤组（读不出 manifest 的跳过） */
  records() {
    return this.listIds().map(id => this.readRecord(id)).filter(Boolean)
      .sort((a, b) => a.group.name.localeCompare(b.group.name, "zh"));
  }

  list() {
    return this.records().map(record => record.group);
  }

  // 只持有一个短期预检；新预检会使旧窗口的令牌失效。提交不再接收 ZIP，
  // 避免验证和安装使用不同的字节。失败、超时或 Host 卸载都不会改动旧目录。
  #pending;

  clearPreview(id) {
    if (id !== undefined && this.#pending?.id !== id) return;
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
    const pkg = readSkinPackage(buffer, { copyStored: false });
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
    if (typeof id !== "string" || !id || slugify(id) !== id) throw new SkinError("invalid-id", "皮肤组 id 非法");
    const target = this.dirOf(id);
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
    try {
      const full = this.#assetPath(this.#assetRoot(id), rel);
      const stat = statSync(full), mime = mimeOf(rel);
      if (!stat.isFile() || artworkGroups(manifest).some(([paths, limit]) => paths.includes(rel) && stat.size > limit)) return null;
      if (kind === "brand-mark" || kind === "brand-wordmark") {
        if (stat.size > MAX_BRAND_BYTES) return null;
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

  // 素材 URL 只跟随实际的资源映射与文件变化。覆盖确认还须检测清单和个人设置。
  revisions(manifest) {
    const dir = this.dirOf(manifest.id);
    const assets = [manifest.characters, manifest.backgrounds, manifest.characterBase,
      manifest.brand?.mark, manifest.brand?.wordmark];
    const hash = createHash("sha256").update(JSON.stringify(assets));
    const include = file => {
      const stat = statSync(join(dir, file), { throwIfNoEntry: false });
      hash.update(JSON.stringify([file, stat?.size, stat?.mtimeMs, stat?.ctimeMs]));
    };
    for (const path of new Set(assets.flat().filter(Boolean))) include(path.replace(/\\/g, "/"));
    const assetRevision = hash.copy().digest("hex").slice(0, 24);
    include("manifest.json");
    include("settings.json");
    return { assetRevision, revision: hash.digest("hex").slice(0, 24) };
  }

  revision(id) {
    const manifest = this.read(id);
    return manifest ? this.revisions(manifest).revision : "";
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
      // 按组配置由 GROUP_RULES 统一定义，旧版映射仅用于启动时迁移。
      ...Object.fromEntries(GROUP_KEYS.map(key => [key, {}])),
    };
  }

  #load() {
    const base = this.#defaults();
    if (!existsSync(this.file)) return base;
    try {
      const raw = JSON.parse(readFileSync(this.file, "utf8"));
      return object(raw) ? mergeState(base, raw) : base;
    } catch (error) {
      console.warn("[dsh-skin-groups] 状态文件读取失败，使用默认值:", this.file, error.message);
      return base;
    }
  }

  get(records) {
    if (!this.skins) return this.state;
    if (this.projection?.version === this.skins.metadataVersion && this.projection.source === this.state) return this.projection.value;
    const projected = { ...this.state, ...Object.fromEntries(GROUP_KEYS.map(key => [key, { ...this.state[key] }])) };
    for (const record of records ?? this.skins.records()) {
      const id = record.manifest.id;
      for (const [key, value] of Object.entries(this.skins.settingsOf(id, record))) projected[key][id] = value;
    }
    this.projection = { version: this.skins.metadataVersion, source: this.state, value: projected };
    return projected;
  }

  /** Explicit refresh sees external metadata edits without disk work on every stream event. */
  refresh(records) { this.projection = null; return this.get(records); }

  /** Copy first, verify durable sidecars, then remove old map entries. Repeated startup is safe. */
  attachSkins(skins) {
    const next = structuredClone(this.state); let changed = false;
    const records = skins.records();
    for (const { manifest, overrides: saved } of records) {
      const patch = {};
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
    return this.refresh(changed ? undefined : records);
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
    if (!object(partial)) return this.get();
    let globals = partial;
    if (this.skins) {
      globals = { ...partial };
      const byGroup = new Map();
      for (const key of GROUP_KEYS) if (object(partial[key])) {
        const remaining = { ...partial[key] };
        for (const [id, value] of Object.entries(partial[key])) {
          if (!id || slugify(id) !== id || !existsSync(this.skins.dirOf(id))) continue;
          const patch = byGroup.get(id) ?? {};
          patch[key] = value;
          byGroup.set(id, patch);
          delete remaining[id];
        }
        if (Object.keys(remaining).length) globals[key] = remaining;
        else delete globals[key];
      }
      this.skins.patchGroups(byGroup);
      if (!Object.keys(globals).length) return this.get();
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
