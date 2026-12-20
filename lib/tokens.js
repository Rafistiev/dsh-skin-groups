/**
 * DSH 主题 token 清单与配色派生。
 *
 * token 名单取自 DSH 官方 --dsw-alias-* / --dsw-specific-* 语义层，
 * 覆盖 surfaces / inputs / buttons / sidebar / conversation / labels / borders / status 八组，
 * 是「整站 UI 变色」的完整覆盖面。
 *
 * 每个 token 都必须提供 { light, dark } 成对值——这是 theme.overrideTokens 的硬契约，
 * 传裸字符串会被运行时拒绝。
 */

export const TOKEN_GROUPS = [
  {
    id: "surfaces",
    tokens: [
      "--dsw-alias-bg-base",
      "--dsw-alias-bg-layer-1",
      "--dsw-alias-bg-layer-2",
      "--dsw-alias-bg-layer-3",
      "--dsw-alias-bg-overlay",
      "--dsw-specific-menu",
    ],
  },
  {
    id: "inputs",
    tokens: [
      "--dsw-specific-input-major",
      "--dsw-specific-selector",
      "--dsw-alias-interactive-bg-hover",
      "--dsw-alias-interactive-bg-active",
      "--dsw-alias-interactive-bg-hover-solid",
    ],
  },
  {
    id: "buttons",
    tokens: [
      "--dsw-alias-button-primary-fill",
      "--dsw-alias-button-primary-hover",
      "--dsw-alias-button-info-fill",
      "--dsw-alias-button-info-hover",
      "--dsw-alias-button-elevated-fill",
      "--dsw-alias-button-floating-fill",
      "--dsw-alias-label-primary-foreground",
    ],
  },
  {
    id: "sidebar",
    tokens: [
      "--dsw-specific-sidebar-fill",
      "--dsw-specific-sidebar-nav-item-active",
      "--dsw-specific-sidebar-nav-item-active-accent",
      "--dsw-specific-sidebar-nav-item-hover",
    ],
  },
  {
    id: "conversation",
    tokens: [
      "--dsw-specific-bubble",
      "--dsw-specific-bubble-highlight",
      "--dsw-alias-markdown-code-block",
      "--dsw-alias-markdown-code-block-banner",
      "--dsw-alias-markdown-inline-code",
      "--dsw-alias-markdown-tag",
    ],
  },
  {
    id: "labels",
    tokens: [
      "--dsw-alias-label-primary",
      "--dsw-alias-label-secondary",
      "--dsw-alias-label-tertiary",
      "--dsw-alias-label-caption",
    ],
  },
  {
    id: "borders",
    tokens: [
      "--dsw-alias-border-l1",
      "--dsw-alias-border-l2",
      "--dsw-alias-border-l3",
      "--dsw-alias-border-l4",
      "--dsw-alias-button-ghost-active-border",
    ],
  },
  {
    id: "status",
    tokens: [
      "--dsw-alias-state-business-primary",
      "--dsw-alias-state-success-primary",
      "--dsw-alias-state-warn-primary",
      "--dsw-alias-state-error-primary",
      "--dsw-alias-toast-bg",
      "--dsw-alias-tooltip-bg",
    ],
  },
];

/** 全部 token 名（去重） */
export const TOKEN_NAMES = [...new Set(TOKEN_GROUPS.flatMap((group) => group.tokens))];

const TOKEN_SET = new Set(TOKEN_NAMES);

export function isKnownToken(name) {
  return TOKEN_SET.has(name);
}

// ---------------------------------------------------------------- 颜色运算

/** '#rrggbb' | '#rgb' → [r, g, b]，非法返回 null */
export function parseHex(value) {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short !== null) {
    return [
      parseInt(short[1] + short[1], 16),
      parseInt(short[2] + short[2], 16),
      parseInt(short[3] + short[3], 16),
    ];
  }
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(text);
  if (long !== null) {
    return [parseInt(long[1], 16), parseInt(long[2], 16), parseInt(long[3], 16)];
  }
  return null;
}

export function toHex([r, g, b]) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, "0")}${clamp(g).toString(16).padStart(2, "0")}${clamp(b).toString(16).padStart(2, "0")}`;
}

/** 按比例把 a 混向 b（amount=0 → a，amount=1 → b） */
export function mixHex(a, b, amount) {
  const left = parseHex(a);
  const right = parseHex(b);
  if (left === null || right === null) return a;
  const t = Math.max(0, Math.min(1, amount));
  return toHex([
    left[0] + (right[0] - left[0]) * t,
    left[1] + (right[1] - left[1]) * t,
    left[2] + (right[2] - left[2]) * t,
  ]);
}

function luminance(hex) {
  const rgb = parseHex(hex);
  if (rgb === null) return 1;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function isLightColor(hex) {
  return luminance(hex) > 0.5;
}

// 先保留原有的深灰或白字，临界亮度下用纯黑保证至少 4.5:1。
function buttonInk(fill) {
  const l = luminance(fill) + 0.05;
  if (l / (luminance("#17181a") + 0.05) >= 4.5) return "#17181a";
  return 1.05 / l >= 4.5 ? "#ffffff" : "#000000";
}

// ---------------------------------------------------------------- 配色方案

/**
 * 一套配色方案（用户只给这几个主色，其余 40+ 个 token 自动派生）。
 *
 * @typedef {object} PaletteSeed
 * @property {string} background   画布底色
 * @property {string} surface      面板/卡片色
 * @property {string} foreground   主文字色
 * @property {string} accent       强调色（按钮、品牌）
 * @property {string} [sidebar]    侧栏色（缺省由 background/surface 推出）
 * @property {string} [code]       代码块底色（缺省由 surface 推出）
 * @property {string} [secondaryForeground] 次要文字色（缺省派生）
 * @property {string} [captionForeground] 辅助信息色（缺省派生）
 * @property {string} [inlineCodeForeground] 行内代码文字色（缺省跟随 foreground）
 * @property {string} [codeForeground] 代码块文字色（缺省跟随 foreground）
 */

const EMPTY_SEED = {
  background: "#ffffff",
  surface: "#f5f5f5",
  foreground: "#17181a",
  accent: "#4176e6",
};

// DSH RC.3 design-platform.css: bg-base, bg-layer-1, label-primary, brand-primary and sidebar-fill.
export const HOST_PREVIEW_SEEDS = {
  light: { background: "#ffffff", surface: "#ffffff", foreground: "#0f1115", accent: "#0f1115", sidebar: "#f9fafb" },
  dark: { background: "#151517", surface: "#232324", foreground: "#f9fafb", accent: "#f9fafb", sidebar: "#1b1b1c" },
};

export function seedOnHostMode(seed, mode) {
  return { ...HOST_PREVIEW_SEEDS[mode], ...Object.fromEntries(Object.entries(seed ?? {}).filter(([, v]) => v !== undefined)) };
}

/** 可选的文字覆盖；缺省继续派生，避免把旧皮肤的文字层次固定下来。 */
export const TEXT_COLOR_FIELDS = ["secondaryForeground", "captionForeground", "inlineCodeForeground", "codeForeground"];
export const PALETTE_SCOPES = {
  contrast: ["contrast"],
  interface: ["background", "surface", "accent", "sidebar", "code"],
  text: ["foreground", ...TEXT_COLOR_FIELDS],
};

function normalizeSeed(seed) {
  const merged = { ...EMPTY_SEED, ...(seed ?? {}) };
  return {
    ...Object.fromEntries(TEXT_COLOR_FIELDS.filter((key) => parseHex(merged[key]) !== null).map((key) => [key, merged[key]])),
    background: parseHex(merged.background) === null ? EMPTY_SEED.background : merged.background,
    surface: parseHex(merged.surface) === null ? EMPTY_SEED.surface : merged.surface,
    foreground: parseHex(merged.foreground) === null ? EMPTY_SEED.foreground : merged.foreground,
    accent: parseHex(merged.accent) === null ? EMPTY_SEED.accent : merged.accent,
    sidebar: parseHex(merged.sidebar ?? "") === null ? null : merged.sidebar,
    code: parseHex(merged.code ?? "") === null ? null : merged.code,
    contrast: typeof merged.contrast === "number" && Number.isFinite(merged.contrast)
      ? Math.max(0, Math.min(100, Math.round(merged.contrast))) : 50,
  };
}

/** 编辑器使用完整的实际配色；可选色缺省时仍按原有算法派生。 */
export function resolvePalette(seed) {
  const palette = normalizeSeed(seed);
  return {
    ...palette,
    sidebar: palette.sidebar ?? mixHex(palette.background, palette.surface, 0.35),
    code: palette.code ?? mixHex(palette.surface, palette.foreground, 0.05),
  };
}

/**
 * 由一套种子色推导出全部 token 的取值。
 *
 * mixHex(a, b, t) 的语义是「从 a 向 b 混 t」（t=0 取 a，t=1 取 b）。
 * 所以「在表面色上叠一点前景色」必须写成 mixHex(surface, foreground, t)，
 * 写成反过来会得到几乎等于前景色的深色 —— 亮色主题会变成深底深字。
 *
 * @param {PaletteSeed} seed
 * @returns {Record<string, string>}
 */
export function deriveTokenValues(seed) {
  const palette = normalizeSeed(seed);
  const { background, surface, foreground, accent } = palette;
  const sidebar = palette.sidebar ?? mixHex(background, surface, 0.35);
  const code = palette.code ?? mixHex(surface, foreground, 0.05);

  /** 在 base 上叠一点 ink（t 越大越接近 ink） */
  // 50 与旧算法完全相同；对比度只调整派生层次，不改用户指定的基础色。
  const depth = 0.4 + palette.contrast * 0.012;
  const tint = (base, ink, t) => mixHex(base, ink, Math.min(1, t * depth));

  /** @type {Record<string, string>} */
  const values = {};
  const put = (name, value) => {
    values[name] = value;
  };

  // surfaces —— 层级越高血压感越强，但始终以 surface 为底。
  //
  // 面板保持不透明：背景的可读性交给「遮罩层」负责，而不是靠面板透明。
  // 面板透明会让所有菜单/卡片一起变半透明、文字发花，与遮罩叠加后更脏。

  // 保留全局实色，其他插件可能用它绘制反色文字。
  put("--dsw-alias-bg-base", background);
  put("--dsw-alias-bg-layer-1", surface);
  put("--dsw-alias-bg-layer-2", tint(surface, foreground, 0.05));
  put("--dsw-alias-bg-layer-3", tint(surface, foreground, 0.09));
  put("--dsw-alias-bg-overlay", surface);
  put("--dsw-specific-menu", surface);

  // inputs
  put("--dsw-specific-input-major", background);
  put("--dsw-specific-selector", tint(surface, foreground, 0.05));
  put("--dsw-alias-interactive-bg-hover", tint(background, foreground, 0.06));
  put("--dsw-alias-interactive-bg-active", tint(background, foreground, 0.11));
  put("--dsw-alias-interactive-bg-hover-solid", tint(surface, foreground, 0.07));

  // buttons
  const ink = buttonInk(accent);
  const hover = tint(accent, ink === "#ffffff" ? "#000000" : "#ffffff", 0.14);
  put("--dsw-alias-button-primary-fill", accent);
  put("--dsw-alias-button-primary-hover", hover);
  put("--dsw-alias-button-info-fill", accent);
  put("--dsw-alias-button-info-hover", hover);
  put("--dsw-alias-button-elevated-fill", surface);
  put("--dsw-alias-button-floating-fill", surface);
  put("--dsw-alias-label-primary-foreground", ink);

  // sidebar —— 侧栏要能看出是「独立的一块」
  put("--dsw-specific-sidebar-fill", sidebar);
  put("--dsw-specific-sidebar-nav-item-active", tint(sidebar, foreground, 0.1));
  put("--dsw-specific-sidebar-nav-item-active-accent", tint(sidebar, accent, 0.2));
  put("--dsw-specific-sidebar-nav-item-hover", tint(sidebar, foreground, 0.06));

  // conversation —— 气泡要足够贴近背景，否则前景文字读不出来
  put("--dsw-specific-bubble", tint(background, accent, 0.14));
  put("--dsw-specific-bubble-highlight", tint(background, accent, 0.24));
  put("--dsw-alias-markdown-code-block", code);
  put("--dsw-alias-markdown-code-block-banner", tint(code, foreground, 0.06));
  put("--dsw-alias-markdown-inline-code", tint(code, foreground, 0.05));
  put("--dsw-alias-markdown-tag", tint(code, accent, 0.18));

  // labels —— 次要文字向背景退让
  put("--dsw-alias-label-primary", foreground);
  const muted = 1.5 - palette.contrast / 100;
  put("--dsw-alias-label-secondary", palette.secondaryForeground ?? mixHex(foreground, background, 0.38 * muted));
  put("--dsw-alias-label-tertiary", mixHex(foreground, background, 0.55 * muted));
  put("--dsw-alias-label-caption", palette.captionForeground ?? mixHex(foreground, background, 0.55 * muted));

  // borders —— 以背景为底叠一点点前景色，保持「隐约可见」而不是一道深线
  put("--dsw-alias-border-l1", tint(background, foreground, 0.14));
  put("--dsw-alias-border-l2", tint(background, foreground, 0.22));
  put("--dsw-alias-border-l3", tint(background, foreground, 0.3));
  put("--dsw-alias-border-l4", tint(background, foreground, 0.38));
  put("--dsw-alias-button-ghost-active-border", tint(background, foreground, 0.28));

  // status（语义色不跟随主色，保持可辨识）。
  // toast/tooltip 是「浮在内容之上的深色块」，所以要反向前景色：
  // 亮色主题下用深底浅字，暗色主题下用浅底深字。
  const isLightBg = isLightColor(background);
  put("--dsw-alias-state-business-primary", accent);
  put("--dsw-alias-state-success-primary", "#22c55e");
  put("--dsw-alias-state-warn-primary", "#f59e0b");
  put("--dsw-alias-state-error-primary", isLightBg ? "#dc2626" : "#f25a5a");
  put("--dsw-alias-toast-bg", isLightBg ? tint(background, foreground, 0.86) : tint(background, foreground, 0.12));
  put("--dsw-alias-tooltip-bg", isLightBg ? tint(background, foreground, 0.9) : tint(background, foreground, 0.1));

  return values;
}

/**
 * 把两套 seed（light / dark）展开成 overrideTokens 需要的 {token: {light, dark}} 结构。
 * @param {PaletteSeed} lightSeed
 * @param {PaletteSeed} darkSeed
 */
export function buildTokenOverrides(lightSeed, darkSeed) {
  const light = deriveTokenValues(lightSeed);
  const dark = deriveTokenValues(darkSeed);
  /** @type {Record<string, { light: string, dark: string }>} */
  const overrides = {};
  for (const name of TOKEN_NAMES) {
    const lightValue = light[name];
    const darkValue = dark[name];
    if (lightValue === undefined || darkValue === undefined) continue;
    overrides[name] = { light: lightValue, dark: darkValue };
  }
  return overrides;
}
