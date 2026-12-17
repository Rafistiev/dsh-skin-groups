/**
 * 场景（档位）语义 —— 纯函数，不碰 fs / DOM / ctx，便于单测。
 *
 * 设计（2026-10-20 用户定）：
 *   1. 用户规则优先于 manifest.roles；未配置时，皮肤包作者写 roles: { idle: 0, working: 1, error: 1 }，
 *      插件按「角色名」切档，作者想表达什么就表达什么。
 *   2. **缺 roles 时回退固定规则**：idle = 第 0 档，working / error = 最后一档。
 *      回退只保证「装了就能用」，不覆盖作者意图 —— 有 roles 就一定按 roles。
 *   3. 档位一律钳制到 [0, frameCount-1]，越界的 roles 在 manifest 校验阶段就丢掉。
 *
 * 谁在切：
 *   - agent 主动（switch_scene 工具）→ 需要 allowAgentSwitch 且未 locked
 *   - 系统自动（当前会话 running ⇄ idle）→ 需要 autoSwitch 且未 locked
 *   - 用户手动滑条 → 永远有效，且优先级最高（它直接改当前档位，不再走这套语义）
 */

export const DISABLED_PRESET_GROUP = "__disabled__";
export function boundGroupId(state, presetId) {
  if (state.enabled === false) return "";
  const map = state.presets ?? {};
  const bound = presetId && Object.hasOwn(map, presetId) ? map[presetId] : "";
  if (bound === DISABLED_PRESET_GROUP) return "";
  return typeof bound === "string" && bound ? bound : state.defaultGroup || "";
}

/** 支持的三个角色名（manifest.roles 的键） */
export const ROLES = ["idle", "working", "error"];

// 增强条件只在用户显式配置后生效。
export const SCENE_TRIGGER_NAMES = [...ROLES, "timeout", "thinking", "tool", "tool-call"];
export const OWN_SCENE_TOOLS = ["switch_scene"];
export const isSceneTool = name => OWN_SCENE_TOOLS.includes(name) || name.startsWith("dsh-skin-groups");
export const TOOL_HOLD_MS = 3000;
export function isAbnormalTurnEnd(reason) {
  return ["error", "blocked"].includes(reason?.kind)
    || (reason?.kind === "aborted" && reason.reason?.kind === "user");
}

export const validTimeoutSeconds = (value) => Number.isSafeInteger(value) && value >= 1 && value <= Math.floor(Number.MAX_SAFE_INTEGER / 1000);

/** 超时按秒数、指定工具按工具名去重；其余条件各一条。文件路径不依赖档序。 */
export function normalizeSceneRules(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const rules = [];
  for (const rule of raw) {
    if (!SCENE_TRIGGER_NAMES.includes(rule?.trigger)) continue;
    if (typeof rule.file !== "string" || rule.file.trim() === "" || rule.file.length > 512) continue;
    const next = { trigger: rule.trigger, file: rule.file };
    if (rule.trigger === "timeout") {
      if (!validTimeoutSeconds(rule.seconds)) continue;
      next.seconds = rule.seconds;
    }
    if (rule.trigger === "tool") {
      if (typeof rule.tool !== "string" || !rule.tool.trim() || rule.tool.length > 128
        || isSceneTool(rule.tool.trim())) continue;
      next.tool = rule.tool.trim();
    }
    const key = rule.trigger === "tool" ? `tool:${next.tool}`
      : rule.trigger === "timeout" ? `timeout:${next.seconds}` : rule.trigger;
    if (seen.has(key)) continue;
    rules.push(next);
    seen.add(key);
  }
  return rules;
}

export function activeTools(activity, now) {
  return (activity?.tools ?? []).filter(tool => !tool.done || tool.until > now).sort((a, b) => b.order - a.order);
}

/** 只选择显式配置的增强规则；空闲/工作仍由原有默认映射兜底。 */
export function automaticRule(rules, activity, now, tools = activeTools(activity, now)) {
  if (!activity) return null;
  if (activity.abnormal) return rules.find((rule) => rule.trigger === "error") ?? null;
  for (const tool of tools) {
    const rule = rules.find((rule) => rule.trigger === "tool" && rule.tool === tool.name);
    if (rule) return rule;
  }
  if (tools.length) {
    const rule = rules.find((rule) => rule.trigger === "tool-call");
    if (rule) return rule;
  }
  if (!activity.running) return null;
  if (activity.thinking) {
    const rule = rules.find((rule) => rule.trigger === "thinking");
    if (rule) return rule;
  }
  let timeout = null;
  for (const rule of rules) if (rule.trigger === "timeout" && validTimeoutSeconds(rule.seconds)
    && now - activity.startedAt >= rule.seconds * 1000 && (!timeout || rule.seconds > timeout.seconds)) timeout = rule;
  return timeout;
}

/** 在同一个活动快照上算出基础表情、用户脚本覆盖和下次需要重算的时间。 */
export function automaticChoice(group, rules, activity, running, now, script = []) {
  const tools = activeTools(activity, now);
  const rule = automaticRule(rules, activity, now, tools);
  const role = rule?.trigger ?? (running ? "working" : "idle");
  const base = rule ? group.characters.indexOf(rule.file)
    : frameForRole(rolesWithRules(group, rules), role, group.frameCount);
  let deadline = Infinity;
  const schedule = at => { if (at > now && at < deadline) deadline = at; };
  for (const tool of tools) {
    if (rules.some(r => r.trigger === "tool-call" || r.tool === tool.name)
      || script.some(branch => branch.tool === tool.name)) schedule(tool.until);
  }
  if (activity?.running) {
    for (const r of rules) if (r.trigger === "timeout") schedule(activity.startedAt + r.seconds * 1000);
    for (const branch of script) if (branch.seconds) schedule(activity.startedAt + branch.seconds * 1000);
  }
  for (const branch of script) {
    if ((branch.running !== undefined && branch.running !== running)
      || (branch.thinking !== undefined && branch.thinking !== !!activity?.thinking)
      || (branch.abnormal !== undefined && branch.abnormal !== !!activity?.abnormal)
      || (branch.seconds && !(activity?.running && now >= activity.startedAt + branch.seconds * 1000))
      || (branch.trigger && branch.trigger !== role)
      || (branch.tool && !tools.some(tool => tool.name === branch.tool))) continue;
    const index = Math.max(0, (activity?.turn ?? 1) - 1) % branch.files.length;
    const frame = group.characters.indexOf(branch.files[index]);
    if (frame >= 0) return { role, frame, deadline, tool: branch.tool ?? rule?.tool, scripted: true };
    break; // 目录在脚本解析后发生变化时，保留原有选择。
  }
  return { role, frame: base, deadline, tool: rule?.tool };
}

/** 用户规则覆盖皮肤包 roles；文件已移除时继续采用皮肤包的默认映射。 */
export function rolesWithRules(group, rules) {
  const roles = { ...group?.roles };
  for (const rule of Array.isArray(rules) ? rules : []) {
    if (!ROLES.includes(rule?.trigger)) continue;
    const index = (group?.characters ?? []).indexOf(rule.file);
    if (index >= 0) roles[rule.trigger] = index;
  }
  return roles;
}

/**
 * 校验并规范化 manifest.roles。
 * @param {unknown} raw manifest 里的 roles 字段
 * @param {number} frameCount 立绘张数
 * @returns {Record<string, number>} 合法的角色 → 档位映射（可能为空对象）
 */
export function normalizeRoles(raw, frameCount) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const out = {};
  for (const role of ROLES) {
    const value = raw[role];
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) continue;
    const frame = Math.round(n);
    // 越界的声明直接丢掉，而不是钳制：钳制会把作者的笔误悄悄变成另一档，
    // 丢掉则回退到固定规则，行为可预期（并且能在 SKIN-FORMAT 里文档化为错误）。
    if (frame < 0 || frame > frameCount - 1) continue;
    out[role] = frame;
  }
  return out;
}

/** 缺 roles 时的固定规则：idle 看第 0 档，其余看最后一档 */
export function fallbackFrame(role, frameCount) {
  if (frameCount <= 0) return 0;
  if (role === "idle") return 0;
  return frameCount - 1;
}

/** 按角色名解析档位（roles 优先，缺则回退固定规则） */
export function frameForRole(roles, role, frameCount) {
  if (frameCount <= 0) return 0;
  const declared = typeof roles === "object" && roles !== null ? roles[role] : undefined;
  if (typeof declared === "number" && Number.isFinite(declared)) {
    return clampFrame(declared, frameCount);
  }
  return fallbackFrame(role, frameCount);
}

/** 档位钳制 */
export function clampFrame(frame, frameCount) {
  if (frameCount <= 0) return 0;
  const n = typeof frame === "number" ? frame : Number(frame);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(frameCount - 1, Math.round(n)));
}

export const portraitBasename = name => name.split(/[\\/]/).pop();
export const portraitStem = name => portraitBasename(name).replace(/\.[^.]+$/, "");

/** 显示名必须能解析回原路径。真实文件名优先于可能撞名的短名。 */
export function portraitLabels(files) {
  const counts = values => {
    const result = new Map();
    for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
    return result;
  };
  const names = counts(files.map(portraitBasename));
  const stems = counts(files.map(portraitStem));
  return files.map(file => {
    const name = portraitBasename(file), stem = portraitStem(file);
    if (stem && stem.trim() === stem && stems.get(stem) === 1 && !names.has(stem)) return stem;
    if (name.trim() === name && names.get(name) === 1) return name;
    return file;
  });
}

export function parsePortraitName(file) {
  const value = typeof file === "string" ? file.trim() : "";
  if (!value || value.length > 512) return { ok: false, code: "invalid_file", error: "file 必须是非空文件名（最多 512 字符）" };
  return { ok: true, file: value };
}

/** 文件路径、basename、原始短名优先，最后兼容省略 cha_ 的简写。 */
export function resolveFile(file, characters) {
  const parsed = parsePortraitName(file);
  const files = Array.isArray(characters) ? characters : [];
  const failed = (code, error) => ({ ok: false, code, error, availableFiles: files });
  if (!parsed.ok) return { ...parsed, availableFiles: files };
  const value = parsed.file;
  const indexed = files.map((name, frame) => ({ name, frame }));
  let matches = indexed.filter(({ name }) => name === value);
  if (matches.length === 0 && !/[\\/]/.test(value)) {
    matches = indexed.filter(({ name }) => portraitBasename(name) === value);
    if (!matches.length) matches = indexed.filter(({ name }) => portraitStem(name) === value);
    if (!matches.length) matches = indexed.filter(({ name }) => portraitStem(name).replace(/^cha_/, "") === value);
  }
  if (matches.length === 0) return failed("file_not_found", `当前皮肤组没有立绘：${value}`);
  if (matches.length > 1) return { ...failed("ambiguous_file", `文件名匹配不唯一，请使用目录中的名称：${value}`), availableFiles: matches.map(({ name }) => name) };
  return { ok: true, frame: matches[0].frame, file: matches[0].name, role: "" };
}

/** 有组、待前端解析两条路径共用参数优先级。只有拿到目录后才能判定上限和重名。 */
export function parseSceneTarget(intent) {
  const role = typeof intent?.role === "string" ? intent.role.trim().toLowerCase() : "";
  const hasFrame = intent?.frame != null && intent.frame !== "";
  if (intent?.file !== undefined) {
    if (role || hasFrame) return { ok: false, code: "conflicting_arguments", error: "file 与 role / frame 不能同时指定" };
    const parsed = parsePortraitName(intent.file);
    return parsed.ok ? { ...parsed, frame: null, role: "" } : parsed;
  }
  if (role) {
    if (!ROLES.includes(role)) return { ok: false, code: "invalid_role", error: `role 只能是 ${ROLES.join(" / ")}` };
    return { ok: true, file: "", frame: null, role };
  }
  if (!hasFrame) return { ok: false, code: "missing_target", error: "需要给 file、frame 或 role 之一" };
  const number = Number(intent.frame);
  if (!Number.isFinite(number)) return { ok: false, code: "invalid_frame", error: "frame 必须是数字" };
  if (number < 0) return { ok: false, code: "frame_out_of_range", error: "frame 不能是负数" };
  return { ok: true, file: "", frame: Math.round(number), number, role: "" };
}

/**
 * 解析一次切换请求。
 * @param {{ frame?: unknown, role?: unknown }} intent
 * @param {{ roles?: Record<string, number>, frameCount: number }} group
 * @returns {{ ok: true, frame: number, role: string } | { ok: false, error: string }}
 */
export function resolveIntent(intent, group) {
  const frameCount = typeof group?.frameCount === "number" ? group.frameCount : 0;
  if (frameCount <= 0) return { ok: false, code: "no_portraits", error: "当前皮肤组没有立绘，无法切换档位" };

  const roles = group?.roles ?? {};
  const parsed = parseSceneTarget(intent);
  if (!parsed.ok) return parsed;
  if (parsed.file) return resolveFile(parsed.file, group.characters);
  if (parsed.role) return { ok: true, frame: frameForRole(roles, parsed.role, frameCount), role: parsed.role };
  if (parsed.number > frameCount - 1) {
    return { ok: false, code: "frame_out_of_range", error: `frame 超出范围：当前皮肤组共 ${frameCount} 档（0..${frameCount - 1}）` };
  }
  const frame = parsed.frame;
  // 反查这个档位对应的角色名（用于回报，不参与判定）
  const role = Object.keys(roles).find((key) => roles[key] === frame) ?? "";
  return { ok: true, frame, role };
}

/**
 * 这次切换是否被允许（总开关 / 锁定 / agent 权限）。
 * @param {{ enabled?: boolean, locked?: boolean, allowAgentSwitch?: boolean }} state
 * @param {'agent' | 'system'} source
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function canSwitch(state, source) {
  const reason = scenePermissions(state).reasons.find((reason) => source === "agent" || reason.code !== "agent_switch_disabled");
  return reason ? { ok: false, code: reason.code, error: reason.message } : { ok: true };
}

export function scenePermissions(state) {
  const reasons = [];
  if (state?.enabled === false) reasons.push({ code: "disabled", message: "设置中的皮肤组总开关已关闭" });
  if (state?.locked === true) reasons.push({ code: "locked", message: "设置中的立绘全局锁定已开启" });
  if (state?.allowAgentSwitch === false) reasons.push({ code: "agent_switch_disabled", message: "设置中的「允许 Agent 切换」已关闭" });
  return { enabled: state?.enabled !== false, locked: state?.locked === true,
    allowAgentSwitch: state?.allowAgentSwitch !== false, autoSwitch: state?.autoSwitch !== false,
    canAgentSwitch: reasons.length === 0, reasons };
}

export const SCENE_PERMISSION_SCOPE = "仅限制立绘切换，不应据此推断用户拒绝交流或互动。";

/** 只描述当前权限；无时间戳、历史值或画面状态，交由内核做快照去重。 */
export function scenePolicyText(state) {
  const policy = scenePermissions(state);
  return policy.canAgentSwitch
    ? "立绘权限：允许调用 switch_scene。"
    : `立绘权限：禁止调用 switch_scene。原因：${policy.reasons.map((reason) => reason.message).join("；")}。此限制不代表用户拒绝交流或互动。`;
}

/** agent 状态 → 角色名（系统自动切换用） */
export function roleForStatus(status) {
  if (status === "running") return "working";
  if (status === "error") return "error";
  return "idle";
}
