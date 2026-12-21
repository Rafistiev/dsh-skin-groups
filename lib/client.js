/**
 * dsh-skin-groups — Client 半边。
 *
 * 职责：
 *  1. 主题换色：ctx.theme.overrideTokens(source, tokens)（官方接口，40+ token）
 *  2. 背景层：全屏背景图 + 人物立绘 + 渐变叠层，随主会话可见区域调整构图
 *  3. 立绘切换：conversation.input.right 的滑条
 *  4. 设置页：settings.section 整页（导入/绑定/默认组/总开关）
 *
 * 换色走官方 token 覆盖：不用 !important，不劫持原生 DOM。
 * 加载方式与 dsh-meme / dsh-chat-avatar 一致：__ModuleLoader__.load({id, factory})，
 * id 必须等于 loader entry 名（dsh-skin-groups），否则报 registered without id。
 */
window.__ModuleLoader__.load({
  id: "dsh-skin-groups",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");

    const PACKAGE_ID = "dsh-skin-groups";
    const API = "/dsh-skin-groups";
    const OVERRIDE_SOURCE = PACKAGE_ID;
    const PALETTE_SCOPE_FIELDS = {
      contrast: ["contrast"],
      interface: ["background", "surface", "accent", "sidebar", "code"],
      text: ["foreground", "secondaryForeground", "captionForeground", "inlineCodeForeground", "codeForeground"],
    };
    const samePalette = (a, b, keys = Object.values(PALETTE_SCOPE_FIELDS).flat()) =>
      ["light", "dark"].every((mode) => keys.every((key) => a?.[mode]?.[key] === b?.[mode]?.[key]));
    function replacePaletteFields(base, source, keys) {
      return Object.fromEntries(["light", "dark"].map((mode) => {
        const next = { ...base[mode] };
        for (const key of keys) {
          delete next[key];
          if (Object.hasOwn(source[mode], key)) next[key] = source[mode][key];
        }
        return [mode, next];
      }));
    }

    const h = (...args) => React.createElement(...args);

    // ------------------------------------------------------------ 工具

    async function api(path, options) {
      const response = await fetch(API + path, options);
      const text = await response.text();
      let data;
      try {
        data = text === "" ? {} : JSON.parse(text);
      } catch {
        throw new Error(`接口返回非 JSON: ${text.slice(0, 120)}`);
      }
      if (!response.ok || data?.ok === false) {
        throw new Error(data?.error ?? `请求失败 (${response.status})`);
      }
      return data;
    }

    // ------------------------------------------------------------ 档位语义
    //
    // <shared-scene>
    // 由 scripts/sync-scene-client.mjs 同步。修改 lib/scene.js 后重新生成。
    const ROLES = ["idle","working","error"];
    const DISABLED_PRESET_GROUP = "__disabled__";
    function boundGroupId(state, presetId) {
      if (state.enabled === false) return "";
      const map = state.presets ?? {};
      const bound = presetId && Object.hasOwn(map, presetId) ? map[presetId] : "";
      if (bound === DISABLED_PRESET_GROUP) return "";
      return typeof bound === "string" && bound ? bound : state.defaultGroup || "";
    }
    const validTimeoutSeconds = (value) => Number.isSafeInteger(value) && value >= 1 && value <= Math.floor(Number.MAX_SAFE_INTEGER / 1000);
    const OWN_SCENE_TOOLS = ["switch_scene"];
    const isSceneTool = name => OWN_SCENE_TOOLS.includes(name) || name.startsWith("dsh-skin-groups");
    function activeTools(activity, now) {
      return (activity?.tools ?? []).filter(tool => !tool.done || tool.until > now).sort((a, b) => b.order - a.order);
    }
    function automaticRule(rules, activity, now, tools = activeTools(activity, now)) {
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
    function automaticChoice(group, rules, activity, running, now, script = []) {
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
    function rolesWithRules(group, rules) {
      const roles = { ...group?.roles };
      for (const rule of Array.isArray(rules) ? rules : []) {
        if (!ROLES.includes(rule?.trigger)) continue;
        const index = (group?.characters ?? []).indexOf(rule.file);
        if (index >= 0) roles[rule.trigger] = index;
      }
      return roles;
    }
    function fallbackFrame(role, frameCount) {
      if (frameCount <= 0) return 0;
      if (role === "idle") return 0;
      return frameCount - 1;
    }
    function frameForRole(roles, role, frameCount) {
      if (frameCount <= 0) return 0;
      const declared = typeof roles === "object" && roles !== null ? roles[role] : undefined;
      if (typeof declared === "number" && Number.isFinite(declared)) {
        return clampFrame(declared, frameCount);
      }
      return fallbackFrame(role, frameCount);
    }
    function clampFrame(frame, frameCount) {
      if (frameCount <= 0) return 0;
      const n = typeof frame === "number" ? frame : Number(frame);
      if (!Number.isFinite(n)) return 0;
      return Math.max(0, Math.min(frameCount - 1, Math.round(n)));
    }
    const portraitBasename = name => name.split(/[\\/]/).pop();
    const portraitStem = name => portraitBasename(name).replace(/\.[^.]+$/, "");
    function parsePortraitName(file) {
      const value = typeof file === "string" ? file.trim() : "";
      if (!value || value.length > 512) return { ok: false, code: "invalid_file", error: "file 必须是非空文件名（最多 512 字符）" };
      return { ok: true, file: value };
    }
    function resolveFile(file, characters) {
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
    function scenePermissions(state) {
      const reasons = [];
      if (state?.enabled === false) reasons.push({ code: "disabled", message: "设置中的皮肤组总开关已关闭" });
      if (state?.locked === true) reasons.push({ code: "locked", message: "设置中的立绘全局锁定已开启" });
      if (state?.allowAgentSwitch === false) reasons.push({ code: "agent_switch_disabled", message: "设置中的「允许 Agent 切换」已关闭" });
      return { enabled: state?.enabled !== false, locked: state?.locked === true,
        allowAgentSwitch: state?.allowAgentSwitch !== false, autoSwitch: state?.autoSwitch !== false,
        canAgentSwitch: reasons.length === 0, reasons };
    }
    function canSwitch(state, source) {
      const reason = scenePermissions(state).reasons.find((reason) => source === "agent" || reason.code !== "agent_switch_disabled");
      return reason ? { ok: false, code: reason.code, error: reason.message } : { ok: true };
    }
    // </shared-scene>
    // 与 scene.js 的 SCENE_TRIGGER_NAMES 对齐；新增系统触发时在这里补名称。
    const SCENE_TRIGGERS = [
      { id: "idle", label: "空闲" },
      { id: "working", label: "工作中" },
      { id: "error", label: "异常终止" },
      { id: "timeout", label: "工作超时" },
      { id: "thinking", label: "Thinking" },
      { id: "tool", label: "指定工具" },
      { id: "tool-call", label: "调用工具／执行命令" },
    ];

    // 模糊滑条上限（px）由 Host 通过 /state 的 maxBlurPx 下发，
    // 唯一定义在 lib/store.js 的 MAX_BLUR_PX。这里的 24 只是 Host 还没回话时的
    // 首帧兜底，不在别处重复声明。
    const MAX_BLUR_PX_FALLBACK = 24;

    /**
     * 遮罩的**产品默认值**（2026-10-21 定）。
     * 「恢复默认」把遮罩还原到这三个值，而不是还原到旧的全局字段
     * （veilStrength/veilShift/veilFeather 是历史遗留的全局默认，可能被用户改过，
     *  拿它当"默认"会让按钮点了没反应）。
     */
    const VEIL_DEFAULT = Object.freeze({ strength: 1, shift: 0, feather: 80 });

    /**
     * 当前激活会话的 id。
     * 快照没有 `current` 字段（DSH ≥0.1.7），按「主视图持有的那一行」判定；
     * `current` 与 retainedBy.mainView 都是历史兼容路径。
     */
    function pickCurrentSessionId(snap) {
      if (!snap || !snap.byId) return "";
      const legacy = snap.current;
      if (typeof legacy === "string" && legacy !== "" && snap.byId[legacy]) return legacy;
      for (const row of Object.values(snap.byId)) {
        if (((row && row.retainedBy && row.retainedBy.mainView) || 0) > 0) return row.id;
      }
      return "";
    }

    function assetUrl(groupId, kind, index, stamp, catalogRevision) {
      const query = new URLSearchParams({
        group: groupId,
        kind: kind,
        index: String(index),
        v: String(stamp ?? 0),
      });
      if (catalogRevision) query.set("catalog", catalogRevision);
      return `${API}/asset?${query.toString()}`;
    }

    function rgbColor(value) {
      if (typeof value !== "string") return null;
      const text = value.trim().toLowerCase();
      if (text === "transparent") return [0, 0, 0, 0];
      const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text)?.[1];
      if (hex) {
        const full = hex.length < 5 ? [...hex].map((c) => c + c).join("") : hex;
        return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).concat(full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1);
      }
      const match = /^(rgba?|color)\((.*)\)$/.exec(text);
      if (!match) return null;
      const srgb = match[1] === "color";
      if (srgb && !match[2].startsWith("srgb ")) return null;
      const parts = match[2].replace(/^srgb\s+/, "").split(/[\s,/]+/).filter(Boolean);
      if (parts.length < 3 || parts.length > 4) return null;
      const result = parts.map((part, i) => Number(part.replace(/%$/, "")) * (part.endsWith("%") ? (i === 3 ? 0.01 : 2.55) : i < 3 && srgb ? 255 : 1));
      if (!result.every(Number.isFinite)) return null;
      return result.slice(0, 3).map((n) => Math.max(0, Math.min(255, n))).concat(Math.max(0, Math.min(1, result[3] ?? 1)));
    }

    function rgbText(color) {
      return `rgba(${color.slice(0, 3).map((n) => Math.round(n)).join(",")},${Math.round(color[3] * 10000) / 10000})`;
    }

    // ------------------------------------------------------------ 控制器

    // 新增短动效只需定义预设；同通道采用替换策略，隐藏状态始终优先。
    const PORTRAIT_FADE = { withinSession: 50, context: 600 };
    const MAX_PORTRAIT_FADE_MS = 60000;
    const PORTRAIT_MOTIONS = {
      retreat: { exitDuration: 1000, enterDuration: 600, easing: "ease-in-out", margin: 176 },
      shake: { channel: "gesture", duration: 200, easing: "ease-in-out",
        keyframes: [0, -3, 3, -2, 2, 0].map((x) => ({ translate: `${x}px 0px` })) },
      hop: { channel: "gesture", duration: 200, easing: "ease-in-out",
        keyframes: [0, -3, 0].map((y) => ({ translate: `0px ${y}px` })) },
      "hop-small": { channel: "gesture", duration: 200, easing: "ease-in-out",
        keyframes: [0, -2, 0].map((y) => ({ translate: `0px ${y}px` })) },
      "shake-strong": { channel: "gesture", duration: 300, easing: "ease-in-out",
        keyframes: [0, -6, 6, -4, 4, 0].map((x) => ({ translate: `${x}px 0px` })) },
    };

    const PORTRAIT_CLICK_IDLE_MS = 3000;
    const ABNORMAL_HEADPAT_GROUP = "whale-maid-ready-for-duty";
    const ABNORMAL_HEADPAT_EXPRESSION = "cha_buffering";

    function abnormalHeadpatConfig(file, count) {
      const distance = 1 + Math.floor(Math.min(count, 30) / 10);
      const motion = { ...PORTRAIT_MOTIONS.shake,
        keyframes: [0, -distance, distance, -distance, distance, 0].map(x => ({ translate: `${x}px 0px` })),
      };
      return { fadeMs: PORTRAIT_FADE.withinSession, holdMs: PORTRAIT_CLICK_IDLE_MS, tiers: [{ maxClicks: null, file, motion }] };
    }

    /** 全皮肤共用的一轮点击计数；闲置 3 秒归零，迟到的计时器不能结束新一轮。 */
    class PortraitClickCounter {
      constructor(onChange, onEnd = () => {}, onStart = () => ({})) {
        this.onChange = onChange; this.onEnd = onEnd; this.onStart = onStart;
        this.count = 0; this.lastAt = 0; this.startedAt = 0; this.context = null; this.timer = null; this.serial = 0;
      }
      hit() {
        const now = Date.now();
        if (this.count && now - this.lastAt >= PORTRAIT_CLICK_IDLE_MS) this.finish();
        if (!this.count) { this.context = this.onStart(); this.startedAt = now; }
        this.count++; this.lastAt = now;
        clearTimeout(this.timer);
        const serial = ++this.serial;
        this.timer = setTimeout(() => { if (serial === this.serial) this.finish(); }, PORTRAIT_CLICK_IDLE_MS);
        this.onChange();
        return this.count;
      }
      reset(notify = true) {
        clearTimeout(this.timer); this.timer = null; this.serial++;
        this.count = 0; this.lastAt = 0; this.startedAt = 0; this.context = null;
        if (notify) this.onChange();
      }
      finish() {
        if (!this.count) return;
        const round = { ...this.context, count: this.count, startedAt: this.startedAt, lastAt: this.lastAt, endedAt: Date.now() };
        this.reset(false);
        this.onEnd(round);
        this.onChange();
      }
      getSnapshot() { return { count: this.count, active: this.count > 0, lastAt: this.lastAt }; }
    }

    // 首次试用阈值，单位为 CSS px；留出恢复缓冲，避免临界宽度反复进出。
    const PORTRAIT_STAGE = { hideBelow: 120, showAbove: 180 };

    /** 内部动效入口：显隐 transform、临时 translate、图片布局／淡化各自拥有属性。 */
    class PortraitMotionRuntime {
      constructor(direction, configuration = () => ({})) {
        this.directionOf = direction;
        this.configuration = configuration;
        this.layer = null;
        this.image = null;
        this.hiddenBy = new Set();
        this.animations = new Map();
        this.direction = 1;
      }

      get hidden() { return this.hiddenBy.size > 0; }

      mount(layer) {
        this.layer = layer;
        this.direction = this.directionOf();
        layer.style.setProperty("--dshsg-motion-easing", this.configuration().effects?.retreat?.easing ?? PORTRAIT_MOTIONS.retreat.easing);
        this.refresh(true);
      }

      setHidden(owner, hidden) {
        const before = this.hidden;
        if (hidden) this.hiddenBy.add(owner);
        else this.hiddenBy.delete(owner);
        if (before === this.hidden) return;
        if (this.hidden) this.cancelEffects();
        this.onVisibilityChange?.();
        this.refresh();
      }

      setImage(image, { preserveEffects = false } = {}) {
        if (this.image === image) return;
        if (!preserveEffects) this.cancelEffects();
        this.image = image;
      }

      play(motion, { policy = "replace" } = {}) {
        const effect = typeof motion === "string" ? this.configuration().motions?.[motion] ?? PORTRAIT_MOTIONS[motion] : motion;
        const channel = effect?.channel ?? "gesture";
        if (!effect?.keyframes) throw new Error(`未知立绘动效：${motion}`);
        if (!["replace", "ignore"].includes(policy)) throw new Error(`未知动效冲突策略：${policy}`);
        // transform 由显隐通道独占；短动效使用独立变换属性，禁止覆盖它。
        if (channel !== "gesture" || effect.keyframes.some((frame) => Object.keys(frame)
          .some((key) => !["translate", "rotate", "scale", "opacity", "offset", "easing"].includes(key)))) {
          throw new Error(`立绘动效包含未分配的通道或属性：${name}`);
        }
        if (this.hidden || !this.image || typeof this.layer?.animate !== "function"
          || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return null;
        const previous = this.animations.get(channel);
        if (previous && policy === "ignore") return previous;
        previous?.cancel();
        const animation = this.layer.animate(effect.keyframes, { duration: effect.duration, easing: effect.easing, ...(effect.iterations ? { iterations: effect.iterations } : {}) });
        const handle = { cancel: () => {
          if (this.animations.get(channel) !== handle) return;
          this.animations.delete(channel);
          animation.cancel();
        } };
        this.animations.set(channel, handle);
        handle.finished = animation.finished.then(() => {
          // 旧动效的迟到完成不能清掉同通道的新播放。
          handle.cancel();
          return { status: "finished" };
        }, (error) => {
          handle.cancel();
          if (error?.name !== "AbortError") console.warn("立绘动效播放失败，已恢复基础布局", error);
          return { status: error?.name === "AbortError" ? "cancelled" : "failed" };
        });
        return handle;
      }

      cancelEffects() { for (const handle of [...this.animations.values()]) handle.cancel(); }

      refresh(instant = false) {
        const layer = this.layer;
        if (!layer) return;
        const retreat = this.configuration().effects?.retreat;
        layer.style.setProperty("--dshsg-motion-easing", retreat?.easing ?? PORTRAIT_MOTIONS.retreat.easing);
        layer.style.setProperty("--dshsg-motion-duration", `${this.hidden
          ? retreat?.exitMs ?? PORTRAIT_MOTIONS.retreat.exitDuration : retreat?.enterMs ?? PORTRAIT_MOTIONS.retreat.enterDuration}ms`);
        const direction = this.directionOf();
        // 退场中翻转布局时，直接保持在新方向的画外，避免横穿正文。
        if (this.hidden && direction !== this.direction) instant = true;
        if (this.hidden) this.direction = direction;
        let x = 0;
        if (this.hidden) {
          // 外层位移从测量中减掉，得到图片原来的布局边界。
          const origin = layer.getBoundingClientRect?.() ?? { left: 0, top: 0 };
          const bounds = [...(layer.children ?? [])]
            .flatMap(item => item.portraitBase ? [item.portraitBase] : [item])
            .map((image) => image.getBoundingClientRect?.())
            .filter((rect) => rect && rect.width > 0 && rect.height > 0);
          // 无已解码图片时使用视口兜底；余量同时移出 drop-shadow。
          if (this.direction === -1) x = -Math.max(0, ...(bounds.length
            ? bounds.map((rect) => rect.right - origin.left) : [window.innerWidth])) - (retreat?.margin ?? PORTRAIT_MOTIONS.retreat.margin);
          else x = Math.max(0, window.innerWidth - (bounds.length
            ? Math.min(...bounds.map((rect) => rect.left - origin.left)) : 0)) + (retreat?.margin ?? PORTRAIT_MOTIONS.retreat.margin);
        }
        const transform = `translate3d(${x}px,0px,0)`;
        if (layer.style.transform === transform) return;
        if (instant) layer.style.transition = "none";
        // CSS 过渡从当前呈现位置接续，反复开关不会回跳到动画起点。
        layer.style.transform = transform;
        if (instant) { void layer.offsetWidth; layer.style.transition = ""; }
      }

      detach() {
        this.cancelEffects();
        this.image = null;
        if (!this.layer) return;
        // 根图层仍可能淡出；冻结当前位置，不把旧人物拉回画面。
        const transform = typeof getComputedStyle === "function"
          ? getComputedStyle(this.layer).transform : this.layer.style.transform;
        this.layer.style.transition = "none";
        this.layer.style.transform = transform;
        this.layer = null;
      }
    }

    /** 透明 PNG 命中：考虑 contain 留白和左右贴边，低分辨率采样只在首次点击时建立。 */
    function portraitPixelHit(image, x, y, cache) {
      const rect = image.getBoundingClientRect();
      const ratio = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
      const width = image.naturalWidth * ratio, height = image.naturalHeight * ratio;
      const left = image.dataset.flipped === "true" ? rect.left : rect.right - width;
      const top = rect.bottom - height;
      if (!(width > 0 && height > 0) || x < left || x >= left + width || y < top || y >= top + height) return false;
      if (!cache.has(image)) {
        try {
          const canvas = document.createElement("canvas");
          const scale = Math.min(1, 256 / image.naturalWidth, 512 / image.naturalHeight);
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          cache.set(image, { context, width: canvas.width, height: canvas.height });
        } catch (error) {
          cache.set(image, null);
          console.warn("无法检测立绘透明区域，此图片的点击动效已停用", error);
        }
      }
      const sample = cache.get(image);
      if (!sample) return false;
      try {
        return sample.context.getImageData(Math.floor((x - left) / width * sample.width),
          Math.floor((y - top) / height * sample.height), 1, 1).data[3] > 16;
      } catch (error) {
        cache.set(image, null);
        console.warn("无法检测立绘透明区域，此图片的点击动效已停用", error);
        return false;
      }
    }

    // <portrait-life>
    // 眼部坐标以随包原画为基准。每个表情独立标定，闭眼笑和星形眼保留原画。
    // 左右瞳孔在眼轴上的偏移、上睑位置修正、开合比例。
    const supportsPortraitRig = group => group?.portraitRig?.version === 1;
    const imageMatchesRig = (image, rig) => image?.naturalWidth === rig.canvas[0] && image.naturalHeight === rig.canvas[1];
    const smooth = n => n <= 0 ? 0 : n >= 1 ? 1 : n * n * (3 - 2 * n);
    // 先落上睑，再短暂停留，复位比闭合稍慢。
    const blinkAmount = ms => ms < 84 ? smooth(ms / 84) : 1 - smooth((ms - 118) / 142);

    function eyePixels(image, eyeRig) {
      const { x, y, w, h } = eyeRig.region;
      const patch = document.createElement("canvas");
      patch.width = w; patch.height = h;
      const ctx = patch.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h);
    }

    // 开场睁眼和桌面追踪使用同一表情，复用眼部像素和眼睑标定，避免落位时再读图。
    const eyePainters = new WeakMap();
    function eyePainter(canvas, image, eyeRig, profile) {
      const { x, y, w, h } = eyeRig.region;
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      const cached = eyePainters.get(image);
      if (cached?.rig === eyeRig && cached.profile === profile) return cached.paint.bind(null, ctx);
      const source = eyePixels(image, eyeRig).data;
      const frame = ctx.createImageData(w, h);
      const pixels = frame.data;
      const [left, right, lift, opening] = profile.values;
      const cos = Math.cos(eyeRig.angle), sin = Math.sin(eyeRig.angle);
      const points = [];
      const inside = new Uint8Array(w * h);
      // 眼轴倾斜约 18°。固定眼角和睫毛，整块虹膜（含高光）从眼睑后面经过。
      for (const [k, [cx, cy, side, outer, inner, lidHeight]] of eyeRig.centers.entries()) {
        const pupil = k === 0 ? left : right;
        for (let j = -61; j <= 61; j++) for (let i = -66; i <= 66; i++) {
          const u = (i * cos - j * sin) * side, v = i * sin + j * cos;
          const edge = Math.min(outer - u, inner + u);
          const curve = u / (u > 0 ? outer : inner);
          const top = lift - 21 * opening + .011 * u * u * opening;
          const bottom = lift + (21 + .17 * u) * opening - 13 * Math.abs(curve) ** 6;
          const p = ((cy + j - y) * w + cx + i - x) * 4;
          const r = source[p], b = source[p + 2];
          if (edge > .5 && v > top - 3 && v < bottom + 7 && b >= r - 12 && (b > 130 || r < 36 && b > r + 4 || b > r + 42 && b > 80)) inside[p / 4] = 1;
          if (Math.hypot((u - pupil * side) / 9, (v - lift + 2) / (11 * opening)) < 1) inside[p / 4] = 1;
          const weight = smooth((40 - Math.abs(u - pupil * side)) / 6);
          const lid = lidHeight + .009 * u * u;
          const mask = smooth((edge + 17) / 10) * smooth((v - Math.min(top, -12) + 31) / 10)
            * smooth((Math.max(bottom, 19) + 18 - v) / 10);
          if (mask) points.push({ p, weight, u, v, top, bottom, lid, mask, side });
        }
      }
      // 补足被内眼角截掉的眼白，避免把虹膜边缘拖成长条。
      const texture = source.slice();
      const neighbors = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
      const aperture = new Uint8Array(w * h);
      for (const point of points) {
        const index = point.p / 4;
        let coverage = 0;
        for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) coverage += inside[index + j * w + i];
        point.weight *= smooth((coverage - 10) / 10);
        aperture[index] = coverage >= 20 ? 1 : 0;
        const corner = eyeRig.corner;
        if (corner && point.side < 0 && point.u < corner.threshold) {
          // 从同一表情外眼角取色，保留阴影和脸红时的色调。
          const k = Math.round(Math.min(corner.clamp[1], Math.max(corner.clamp[0], point.v)));
          const from = 4 * (Math.round(corner.at[0] + corner.shift * cos + k * sin) + w * Math.round(corner.at[1] - corner.shift * sin + k * cos));
          texture[point.p] = source[from];
          texture[point.p + 1] = source[from + 1];
          texture[point.p + 2] = source[from + 2];
          aperture[index] = 1;
        }
      }
      for (let step = 1; step <= 9; step++) {
        for (const { p } of points) {
          const n = p / 4;
          if (aperture[n]) continue;
          let r = 0, g = 0, b = 0, count = 0;
          for (const delta of neighbors) {
            const age = aperture[n + delta];
            if (!age || age > step) continue;
            r += texture[p + delta * 4];
            g += texture[p + delta * 4 + 1];
            b += texture[p + delta * 4 + 2];
            count++;
          }
          if (count) {
            texture[p] = r / count;
            texture[p + 1] = g / count;
            texture[p + 2] = b / count;
            aperture[n] = step + 1;
          }
        }
      }
      // 双线性采样保留亚像素运动，在眨眼期间由眼睑遮住虹膜，嘴和眉毛不参与切换。
      function sample(bytes, p, dx, dy, alpha) {
        const a = Math.floor(dx), b = Math.floor(dy);
        const u = dx - a, v = dy - b;
        const start = p + 4 * (a + b * w);
        for (let k = 0; k < 3; k++) {
          const n = start + k, m = n + 4 * w;
          const c = (bytes[n] * (1 - u) + bytes[n + 4] * u) * (1 - v)
            + (bytes[m] * (1 - u) + bytes[m + 4] * u) * v;
          pixels[p + k] += (c - pixels[p + k]) * alpha;
        }
      }
      const paint = (target, dx, dy, blink, closed) => {
        const strength = Math.min(1, Math.hypot(dx, dy));
        pixels.set(source);
        for (let p = 3; p < pixels.length; p += 4) pixels[p] = 0;
        for (const { p, weight, v, top, bottom, lid, mask } of points) {
          pixels[p + 3] = source[p + 3] * Math.max(weight * strength, mask * smooth(blink * 5));
          if (strength && weight) sample(texture, p, -dx, -dy, 1);
          if (!blink || !closed || !mask) continue;
          const upper = top + (lid - top) * blink, lower = bottom + (lid - bottom) * blink;
          const cover = Math.max(smooth((upper + 2 - v) / 4), smooth((v + 2 - lower) / 4), smooth((blink - .8) / .2));
          if (cover) {
            const shift = Math.max(0, lid - upper) * smooth((v - upper + 23) / 16) * smooth((upper + 5 - v) / 6);
            sample(closed, p, shift * sin, shift * cos, mask * cover * smooth(blink * 4));
          }
        }
        target.putImageData(frame, 0, 0);
      };
      eyePainters.set(image, { rig: eyeRig, profile, paint });
      return paint.bind(null, ctx);
    }

    function closedEyePixels(controller) {
      const group = controller.currentGroup;
      const eyeRig = group.portraitRig.eyes;
      const index = group.characters.indexOf(eyeRig.closedFile);
      if (index === -1) return Promise.resolve();
      // 只保留原闭眼表情的眼部像素，开场和待机共用，不写入会话记录。
      const url = assetUrl(group.id, "character", index, group.assetRevision ?? group.revision, group.catalogRevision);
      if (controller.closedEyes?.url !== url || controller.closedEyes?.rig !== eyeRig) {
        const smile = new Image();
        smile.src = url;
        const pixels = smile.decode().then(() => {
          if (imageMatchesRig(smile, group.portraitRig)) return eyePixels(smile, eyeRig).data;
        }).catch(error => {
          if (controller.closedEyes?.pixels === pixels) controller.closedEyes = null;
          console.warn("无法读取闭眼表情，保留原立绘", error);
        });
        controller.closedEyes = { url, rig: eyeRig, pixels };
      }
      return controller.closedEyes.pixels;
    }

    function followEyes(controller, image, file, { gaze, idle }) {
      const eyeRig = controller.currentGroup.portraitRig.eyes;
      if (!Object.hasOwn(eyeRig.frames, file) || !gaze && !idle) return;
      const profile = eyeRig.frames[file];
      const blink = idle && profile.blink;
      if (!blink && !gaze) return;
      const anchor = document.createElement("div"), canvas = document.createElement("canvas");
      anchor.className = "dshsg-eye-anchor";
      controller.layoutImage(anchor, image.portraitLayout);
      const { x, y, w, h } = eyeRig.region;
      // 与底图同宽、贴底。受到 max-width 限制时也按实际画布比例定位。
      canvas.style.cssText = `position:absolute;left:${100 * x / image.naturalWidth}%;width:${100 * w / image.naturalWidth}%;height:auto;bottom:0;transform:translateY(${(y + h - image.naturalHeight) * 100 / h}%)`;
      canvas.style.visibility = "hidden";
      anchor.append(canvas);
      const paint = eyePainter(canvas, image, eyeRig, profile);
      image.parentNode.append(anchor);
      const events = new AbortController();
      const opts = { passive: true, capture: true, signal: events.signal };
      let frame = 0, last = 0, pointer, dx = 0, dy = 0, targetX = 0, targetY = 0;
      let vx = 0, vy = 0, returning = false;
      let closed, blinkTimer, blinkStart, returnTimer, retryTimer;
      const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
      const center = () => {
        pointer = null;
        returning = true;
        targetX = targetY = 0;
        clearTimeout(returnTimer);
        schedule();
      };
      const nextBlink = () => {
        blinkTimer = setTimeout(() => { blinkStart = performance.now(); schedule(); }, 3200 + Math.random() * 3500);
      };
      function draw(time) {
        frame = 0;
        if (pointer) {
          const rect = canvas.getBoundingClientRect();
          const x = pointer.x - rect.left - rect.width * .5;
          const y = pointer.y - rect.top - rect.height * .56;
          const focus = Math.max(215, rect.width * 1.35);
          const radius = Math.hypot(x, y, focus);
          const travel = Math.min(1, profile.values[3], profile.gain);
          const gain = travel * smooth(Math.hypot(x, y) / (focus * .22));
          targetX = x / radius * 6.3 * gain;
          targetY = y / radius * 3.2 * gain;
          returning = false;
          pointer = null;
        }
        // 解析积分临界阻尼。扫视时先加速再停稳，离开时慢些回正，保留变向前的速度。
        const dt = Math.min(40, time - last) / 1000;
        const rate = returning ? 10 : 23;
        const decay = Math.exp(-rate * dt);
        const ax = vx + rate * (dx - targetX), ay = vy + rate * (dy - targetY);
        last = time;
        dx = targetX + (dx - targetX + ax * dt) * decay;
        dy = targetY + (dy - targetY + ay * dt) * decay;
        vx = (vx - rate * ax * dt) * decay;
        vy = (vy - rate * ay * dt) * decay;
        const moving = Math.hypot(dx - targetX, dy - targetY, vx / rate, vy / rate) > .035;
        if (!moving) { dx = targetX; dy = targetY; vx = vy = last = 0; }
        if (blinkStart != null && time >= blinkStart + 260) { blinkStart = null; nextBlink(); }
        const amount = blinkStart == null ? 0 : blinkAmount(time - blinkStart);
        const active = dx || dy || amount;
        canvas.style.visibility = active ? "visible" : "hidden";
        if (active) paint(dx, dy, amount, closed);
        if (moving || blinkStart != null) schedule();
      }
      if (gaze) {
        window.addEventListener("pointermove", event => {
          if (event.pointerType === "touch" || !event.isPrimary) return;
          pointer = { x: event.clientX, y: event.clientY };
          clearTimeout(returnTimer);
          returnTimer = setTimeout(center, 3800);
          schedule();
        }, opts);
        window.addEventListener("pointerout", event => { if (!event.relatedTarget) center(); }, opts);
        window.addEventListener("blur", center, { signal: events.signal });
      }
      const loadBlink = retries => void closedEyePixels(controller).then(data => {
        if (events.signal.aborted) return;
        if (!data) {
          if (retries && !controller.closedEyes) retryTimer = setTimeout(() => loadBlink(retries - 1), 650);
          return;
        }
        closed = data;
        nextBlink();
      });
      if (blink) loadBlink(1);
      return () => {
        events.abort();
        cancelAnimationFrame(frame);
        clearTimeout(blinkTimer);
        clearTimeout(returnTimer);
        clearTimeout(retryTimer);
        anchor.remove();
      };
    }
    // <portrait-rig>
    // 溟月的分层 SVG。共享底图和表情的原始纹理，路径坐标均以原画像素计。
    function svgNode(host, tag, attrs = {}) {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
      host?.append(el);
      return el;
    }

    // 绕尾柄摆动，靠裙边的左叶也有完整行程。前景围裙负责遮挡，不参与变形。
    function finBend(x, y, curve) {
      const [height, range, bend, axis, span, lo, hi] = curve;
      const flex = smooth((height - y) / range);
      return [bend * flex, Math.max(lo, Math.min(hi, (axis - x) / span)) * flex];
    }

    function portraitRig(src, face, id, rig) {
      const spec = rig.appendage;
      const [x0,y0,fw,fh] = spec.field.rect;
      const svg = svgNode(null, "svg", { viewBox: "0 0 1724 3105", width: 1724, height: 3105,
        preserveAspectRatio: "xMidYMax meet", overflow: "visible" });
      const defs = svgNode(svg, "defs");
      const base = svgNode(defs, "image", { id: id + "base", width: 1724, height: 3105, href: src });
      const layer = (name, d, ref = "base") => {
        const clip = svgNode(defs, "clipPath", { id: id + name + "-clip" });
        svgNode(clip, "path", { d, "clip-rule": "evenodd" });
        const group = svgNode(svg, "g", { id: id + name });
        svgNode(group, "use", { href: "#" + id + ref, "clip-path": "url(#" + clip.id + ")" });
        return group;
      };
      const tail = layer("tail", spec.layer);
      layer("body", spec.body);
      let cap;
      if (spec.cap) {
        const [x1,y1,x2,y2] = spec.cap.gradient;
        const finColor = svgNode(defs,"linearGradient",{id:id+"fin-color",gradientUnits:"userSpaceOnUse",x1,y1,x2,y2});
        spec.cap.colors.forEach((color,i) => svgNode(finColor,"stop",{offset:i/2,"stop-color":color}));
        cap = svgNode(tail,"g",{opacity:0});
        svgNode(cap,"path",{d:spec.cap.fill,fill:"url(#"+finColor.id+")"});
        svgNode(cap,"path",{d:spec.cap.stroke,fill:"none",stroke:spec.cap.strokeColor,"stroke-width":4,"stroke-linecap":"round"});
      }
      const filter = svgNode(defs, "filter", { id: id + "bend", filterUnits: "userSpaceOnUse",
        x: x0, y: y0, width: fw, height: fh, "color-interpolation-filters": "sRGB" });
      const map = document.createElement("canvas");
      [map.width,map.height] = spec.field.size;
      const ctx = map.getContext("2d");
      const field = ctx.createImageData(map.width, map.height);
      for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
        const p = 4 * (y * map.width + x);
        const [dx, dy] = finBend(x0+(x+.5)*fw/map.width, y0+(y+.5)*fh/map.height, spec.field.curve);
        field.data[p] = 128 + 255 * dx;
        field.data[p + 1] = 128 + 255 * dy;
        field.data[p + 3] = 255;
      }
      ctx.putImageData(field, 0, 0);
      svgNode(filter, "feImage", { href: map.toDataURL(), result: "flow", preserveAspectRatio: "none" });
      const bend = svgNode(filter, "feDisplacementMap", { in: "SourceGraphic", in2: "flow",
        xChannelSelector: "R", yChannelSelector: "G", scale: 0 });
      tail.setAttribute("filter", "url(#" + filter.id + ")");
      if (face && spec.exportRegions) {
        svgNode(defs, "image", { id: id + "expression", width: 1724, height: 3105, href: face });
        const [surface,left,right,mouth]=spec.exportRegions;
        layer("face", surface + left + right + mouth, "expression");
        layer("left-eye", left, "expression");
        layer("right-eye", right, "expression");
        layer("mouth", mouth, "expression");
      }
      return { svg, base, bend, cap };
    }
    // </portrait-rig>

    let rigSerial = 0;
    function animateTail(controller, base, idle) {
      const rig = controller.currentGroup.portraitRig, spec = rig.appendage;
      const { svg, base: texture, bend, cap } = portraitRig(base.currentSrc || base.src, null, "dshsg-" + ++rigSerial + "-", rig);
      const anchor = document.createElement("div");
      anchor.className = "dshsg-tail-anchor";
      controller.layoutImage(anchor, base.portraitLayout);
      svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible";
      anchor.append(svg);
      const events = new AbortController();
      const { signal } = events;
      let frame, timer, start, amount = 0, over = false;
      const rest = () => {
        amount = 0;
        base.style.clipPath = "";
        anchor.style.visibility = "hidden";
      };
      const beat = strength => {
        if (signal.aborted || !textureReady) return;
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        const initial = amount;
        start = performance.now();
        function draw(now) {
          const t = Math.max(0, now - start) / 1000;
          if (t >= 2.4) { rest(); pause(); return; }
          frame = requestAnimationFrame(draw);
          // 两边各摆到一次，再小幅回摆。中途点击从当前弯度接上。
          const swing = strength * Math.sin(Math.PI * t / .8) * smooth((2.4 - t) / 1.25);
          amount = initial + (swing - initial) * smooth(t / .28);
          bend.setAttribute("scale", amount);
          cap?.setAttribute("opacity", smooth(amount / 9));
          anchor.style.visibility = "visible";
          base.style.clipPath = "inset(100%)";
        }
        frame = requestAnimationFrame(draw);
      };
      const pause = () => { if (idle) timer = setTimeout(() => beat(87), 3900 + Math.random() * 2800); };
      // 反算动过的尾鳍上的落点。裙摆、发卷和两鳍之间的透明区不参与。
      const outline = new Path2D(spec.outline);
      const hitContext = document.createElement("canvas").getContext("2d");
      const foreground = new Path2D(svg.querySelector('clipPath[id$="body-clip"] path').getAttribute("d"));
      const surfaceAt = (x, y) => {
        const matrix = svg.getScreenCTM();
        if (!matrix?.a || !matrix.d) return;
        const { x: u, y: v } = new DOMPoint(x, y).matrixTransform(matrix.inverse());
        const [l,t,r,b]=spec.hit;
        if (u < l || u > r || v < t || v > b) return;
        if (hitContext.isPointInPath(foreground, u, v, "evenodd")) return;
        const [dx, dy] = finBend(u, v, spec.field.curve);
        if (hitContext.isPointInPath(outline, u + amount * dx, v + amount * dy)) return "fin";
        if (amount && hitContext.isPointInPath(outline, u, v)) return "gap";
      };
      let textureReady = false;
      anchor.style.visibility = "hidden";
      texture.addEventListener("load", () => { textureReady = true; pause(); }, { signal, once: true });
      texture.addEventListener("error", () => console.warn("尾鳍图层加载失败，保留原立绘"), { signal, once: true });
      base.after(anchor);
      let hoverFrame, pointer;
      window.addEventListener("pointermove", event => {
        if (event.pointerType === "touch" || !event.isPrimary || !textureReady) return;
        pointer = event;
        if (hoverFrame) return;
        hoverFrame = requestAnimationFrame(() => {
          hoverFrame = 0;
          const inside = surfaceAt(pointer.clientX, pointer.clientY) === "fin"
            && !pointer.target.closest?.('button,a,input,select,textarea,[role="dialog"],[contenteditable="true"]');
          if (inside && !over && (!start || performance.now() - start > 950)) beat(128);
          over = inside;
          pointer = null;
        });
      }, { signal, passive: true });
      return {
        base, idle, rig,
        click(x, y) {
          if (!textureReady) return false;
          const surface = surfaceAt(x, y);
          // 鳍叶摆开后露出的空隙仍对应原图中的不透明像素，跳过后续摸头判定。
          if (surface !== "fin") return surface === "gap";
          beat(178);
          return true;
        },
        stop() {
          events.abort();
          clearTimeout(timer);
          cancelAnimationFrame(frame);
          cancelAnimationFrame(hoverFrame);
          rest();
          anchor.remove();
        },
      };
    }
    // </portrait-life>

    // <portrait-entrance>
    function playEntrance(controller, image, file, onEnd) {
      const opening = window.__dshsgEntrance;
      if (!opening) return;
      const group = controller.currentGroup, rig = group.portraitRig, eyeRig = rig.eyes;
      let paint, closed, lastBlink;
      const color = opening.attach(controller.portraitMotion.image, image, onEnd, blink => {
        if (paint && blink !== lastBlink) paint(0, 0, blink, closed);
        lastBlink = blink;
        return !!paint;
      }, file, rig.opening, group.id, group.revision);
      if (!color) return;
      // 只有日常表情用原闭眼像素睁眼，恢复会话的特殊表情保留其眼型。
      if (eyeRig && file === eyeRig.openingClosedOn && Object.hasOwn(eyeRig.frames,file)) {
        const canvas = document.createElement("canvas");
        const { x, y, w, h } = eyeRig.region;
        canvas.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
        color.append(canvas);
        closedEyePixels(controller).then(data => {
          if (!data || opening.signal.aborted || lastBlink !== undefined) return;
          paint = eyePainter(canvas, image, eyeRig, eyeRig.frames[file]);
          closed = data;
        }).catch(error => console.warn("开场眼部动作加载失败，保留原表情", error));
      }

      return opening.stop;
    }
    // </portrait-entrance>

    function hasCanvasArtwork(group) {
      return !!(group?.characters?.length || group?.backgrounds?.length);
    }

    class SkinController {
      constructor() {
        this.groups = [];
        this.state = {
          presets: {},
          defaultGroup: "",
          enabled: true,
          allowAgentSwitch: true,
          autoSwitch: true,
          locked: false,
        };
        this.activeGroupId = "";
        this.frame = 0;
        this.releaseTokens = null;
        this.themeTokenSignature = "";
        this.colorGroup = null;
        this.colorKeys = [];
        this.rgbAnimation = null;
        this.rgbStyle = null;
        this.rgbCurrent = null;
        this.changingTheme = false;
        this.loaded = false;
        this.error = "";
        this.loading = null;
        this.disposed = false;
        this.currentPresetId = null;
        this.themeService = undefined;

        /** 长轮询已知的推送版本号；只增不减 */
        this.sceneRev = 0;
        /** 长轮询停止开关；普通 teardown 仅拆图层，卸载才终止控制器。 */
        this.sceneStopped = false;
        this.sceneAbort = null;
        this.sceneTimer = null;
        /** 最近一次自动切档的来源（agent / system / ""），仅用于设置页展示 */
        this.lastScene = null;

        this.listeners = new Set();
        this.backdrop = null;
        this.veil = null;
        this.blurLayer = null;
        /** 模糊上限（px），由 Host 的 /state 下发；未回话时用兜底值 */
        this.maxBlurPx = MAX_BLUR_PX_FALLBACK;
        this.localVeil = undefined;
        this.localShift = undefined;
        this.localFeather = undefined;
        this.localBlur = undefined;
        this.localBackgroundAlpha = undefined;
        this.palettePreview = null;
        this.paletteAbort = null;
        this.paletteSequence = 0;
        this.paletteError = "";
        // 设置页的「未保存草稿」存在 controller 上，而不是组件 state：
        // 关闭设置面板会卸载 SettingsPage，放组件里就丢了（2026-10-21 用户要求
        // 「没点保存就关掉设置，回来时数值和按钮状态还在」）。
        // 结构：{ veil: {groupId, strength, shift, feather} | null,
        //         blur: {groupId, amount} | null,
        //         background: {groupId, alpha} | null,
        //         portrait: {groupId, scale, offsetY, offsetX} | null }
        this.drafts = { veil: null, blur: null, background: null, portrait: null };
        // 图层容器（每类一个）与换图令牌：新图追加、旧图延迟卸载
        this.layers = { background: null, character: null };
        this.portraitMotion = new PortraitMotionRuntime(() => this.layoutDirection(this.activeGroupId), () => this.currentGroup ?? {});
        this.portraitMotion.onVisibilityChange = () => this.syncPortraitLife();
        this.headpatSequence = 0;
        this.headpatPending = new Map();
        this.headpatError = "";
        this.abnormalHeadpatSession = "";
        this.catalogError = "";
        this.portraitClicks = new PortraitClickCounter(() => { if (!this.disposed) this.emit(); },
          (round) => this.queueHeadpatReport(round), () => {
            const memorySession = this.memorySessionId();
            const sessionId = memorySession === this.sessionId() ? memorySession : "";
            return { clientId: this.clientId, roundId: `${this.clientId}:${++this.headpatSequence}`,
              group: this.activeGroupId, sessionId, ...(this.useAbnormalHeadpat(sessionId) ? { abnormalHeadpat: true } : {}) };
          });
        this.clickInteraction = null;
        // 仅记住近期各组各档的抽取结果；不写入配置、会话或 Agent 上下文。
        this.clickPoolHistory = new Map();
        this.clickPoolRound = null;
        this.imageTokens = { background: 0, character: 0 };
        this.currentUrls = { background: null, character: null };
        this.pendingUrls = { background: null, character: null };
        /** 换图后「延迟卸载旧图」的定时器：teardown 时统一清掉 */
        this.timers = new Set();
        /** agent 主动切档后压住系统自动切档的标记（下一轮 running=true 时解除） */
        this.agentHold = false;
        this.currentGroup = null;
        this.clientId = window.crypto?.randomUUID?.() ?? "portrait-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
        this.reportSeq = 0;
        this.reportTimer = null;
        this.reportFlight = null;
        this.reportAgain = false;
        this.renderedPortrait = null;
        this.targetPortrait = null;
        this.portraitPhase = "inactive";
        this.portraitError = "";
        this.sceneCommand = null;
        this.sceneAck = null;
        this.sceneResults = [];
        this.activity = null;
        this.activityRev = -1;
        this.activityTurn = "";
        this.activityTimer = null;
        this.followRunning = undefined;
        this.manualHold = false;
        this.holdStartedAt = 0;
        this.autoSelectionKey = "";
        this.toolNames = [];
        this.toolError = "";
        this.binding = null;
        this.bindingSerial = 0;
        this.bindingReady = true;
        this.boundSessionId = "";
        this.memoryError = "";
        this.memoryQueue = new Map();
        this.memoryFlight = null;
        this.pendingManual = null;
        this.manualGesture = false;
        this.manualTimer = null;
        this.retiringRoots = new Map();

        // 首帧与后续更新由同一入口生成，避免快照字段分叉。
        this.emit();
      }

      subscribe = (listener) => {
        this.listeners.add(listener);
        return () => {
          this.listeners.delete(listener);
        };
      };

      getSnapshot = () => this.snapshot;

      emit() {
        this.snapshot = {
          loaded: this.loaded,
          error: this.error,
          memoryError: this.memoryError,
          headpatError: this.headpatError,
          catalogError: this.catalogError,
          bindingReady: this.bindingReady,
          groups: this.groups,
          state: this.state,
          activeGroupId: this.activeGroupId,
          frame: this.frame,
          frameCount: this.currentGroup?.frameCount ?? 0,
          backgroundCount: this.currentGroup?.backgrounds?.length ?? 0,
          // 当前立绘显示名（滑条悬停提示用）
          characterFile: (() => {
            const list = this.currentGroup?.characters ?? [];
            if (list.length === 0) return "";
            const index = Math.max(0, Math.min(list.length - 1, this.frame));
            return this.currentGroup.characterLabels?.[index] ?? list[index]?.split(/[\\/]/).pop() ?? "";
          })(),
          isDark: this.isDarkTheme(),
          lastScene: this.lastScene,
          portraitClicks: this.portraitClicks.getSnapshot(),
          // 未保存草稿（2026-10-21）：设置页重挂载后靠 controller.draftFor() 读回，
          // 这里放一份是为了快照字段完整、便于调试观测；重渲染由 emit() 新建 snapshot 触发。
          drafts: this.drafts ?? { veil: null, blur: null, background: null, portrait: null },
          paletteError: this.paletteError,
          toolNames: this.toolNames,
          toolError: this.toolError,
        };
        for (const listener of this.listeners) listener();
        this.queueSceneReport();
      }

      sessionId() {
        try { return pickCurrentSessionId(this.sessionsService?.list?.getSnapshot?.()); }
        catch { return ""; }
      }

      isPreviewSession(snap, id = this.sessionId()) {
        if (!id) return true;
        try {
          const row = (snap ?? this.sessionsService?.list?.getSnapshot?.())?.byId?.[id];
          if (typeof row?.blank === "boolean") return row.blank;
          return this.sessionsService?.binding?.(id)?.session?.getSnapshot?.()?.blank === true;
        } catch { return false; }
      }

      memorySessionId() {
        return this.isPreviewSession() ? "" : this.boundSessionId || this.sessionId();
      }

      pictureFor(frame, meta = this.lastScene) {
        const group = this.currentGroup;
        const file = group?.characters?.[frame];
        return file ? { group: group.id, groupName: group.name ?? group.id, frame, file, at: meta?.at ?? Date.now(),
          role: meta?.role ?? "", source: meta?.source ?? "preset", reason: meta?.reason ?? "" } : null;
      }

      queueSceneReport() {
        if (this.disposed || !this.clientId || this.reportTimer !== null) return;
        this.reportTimer = setTimeout(() => { this.reportTimer = null; void this.reportScene(); }, 40);
      }

      async reportScene() {
        if (this.reportFlight !== null) { this.reportAgain = true; return; }
        const ac = new AbortController();
        this.reportFlight = ac;
        const timer = setTimeout(() => ac.abort(), 1500);
        const sessionId = this.sessionId();
        const sameSession = !this.boundSessionId || this.boundSessionId === sessionId;
        const reportGroup = sameSession ? this.currentGroup : this.binding?.group;
        const hasPortrait = (reportGroup?.characters?.length ?? 0) > 0;
        const body = { clientId: this.clientId, sessionId, seq: ++this.reportSeq,
          activeGroup: hasPortrait ? reportGroup.id : "",
          catalogRevision: sameSession ? this.currentGroup?.catalogRevision ?? "" : "",
          catalogReady: hasPortrait && !!sessionId && sameSession && this.bindingReady && this.state.enabled !== false
            && this.memorySessionId() === sessionId && this.currentGroup?.id === this.activeGroupId,
          rendered: sameSession ? this.renderedPortrait : null, target: sameSession ? this.targetPortrait : null,
          phase: sameSession ? this.portraitPhase : "inactive", error: this.portraitError, agentHold: sameSession && this.agentHold,
          requestRev: this.sceneCommand?.rev ?? null, ack: this.sceneAck, results: this.sceneResults };
        try {
          const result = await api("/scene/report", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body), signal: ac.signal, keepalive: this.disposed });
          if (result.memoryError && result.memoryError !== this.memoryError && !this.disposed) {
            this.memoryError = result.memoryError;
            this.emit();
          }
          if (!this.disposed && sessionId === this.sessionId()) this.setCatalogError(result.catalogError ?? "");
        } catch { /* 不阻止渲染；下一次状态变化或长轮询重试时补报。 */ }
        finally {
          clearTimeout(timer);
          this.reportFlight = null;
          if (this.reportAgain) {
            this.reportAgain = false;
            if (this.disposed) void this.reportScene();
            else this.queueSceneReport();
          }
        }
      }

      finishScene(status, code = "", error = "") {
        if (!this.sceneCommand || this.sceneAck?.rev === this.sceneCommand.rev) return;
        if (status === "rejected") this.agentHold = this.sceneCommand.previousHold;
        this.sceneAck = { rev: this.sceneCommand.rev, epoch: this.sceneCommand.epoch, status, code, error };
        this.sceneResults.push({ ack: this.sceneAck, rendered: this.renderedPortrait,
          target: this.targetPortrait, phase: this.portraitPhase, error: this.portraitError,
          requestRev: this.sceneCommand.rev, sessionId: this.sessionId(), agentHold: this.agentHold,
          catalogGroup: this.sceneCommand.catalogGroup, catalogRevision: this.sceneCommand.catalogRevision });
        if (this.sceneResults.length > 8) this.sceneResults.shift();
        this.queueSceneReport();
      }

      supersedeScene() {
        const pending = this.sceneCommand && this.sceneAck?.rev !== this.sceneCommand.rev;
        this.finishScene("superseded", "superseded", "切换被后续操作取代");
        if (pending && this.pendingUrls.character !== null) {
          this.imageTokens.character += 1;
          this.pendingUrls.character = null;
          for (const layer of [...(this.layers.character?.children ?? [])]) {
            if (!layer.classList.contains("is-front") && layer.dataset.retiring !== "true") layer.remove();
            if (layer.classList.contains("is-front") && layer.portraitBase?.portraitExpression) {
              layer.portraitBase.portraitExpression.style.opacity = "";
            }
          }
          this.targetPortrait = this.renderedPortrait;
          this.portraitPhase = this.renderedPortrait ? "ready" : "inactive";
        }
        // 终态已存入有界 results，同帧操作合并回报，避免用旧画面覆盖最新状态。
        this.sceneCommand = null;
      }

      /** 读状态与皮肤组列表（并发调用合并成一次） */
      async load() {
        if (this.loading !== null) return this.loading;
        this.loading = (async () => {
          try {
            const data = await api("/state?compact=1");
            if (this.disposed) return;
            this.groups = Array.isArray(data.groups) ? data.groups : [];
            this.metadataVersion = data.metadataVersion;
            this.state = { ...this.state, ...(data.state ?? {}) };
            // 模糊上限由 Host 下发（唯一定义在 lib/store.js），Client 不再内联常量
            if (typeof data.maxBlurPx === "number") this.maxBlurPx = data.maxBlurPx;
            await this.migrateVeilEnabled();
            if (this.disposed) return;
            this.error = "";
            if (!this.loaded) {
              this.entrancePending &&= this.state.enabled !== false && !window.__DSH_BOOT_ANIM__
                && this.groups.some(group => group.portraitRig?.opening);
              if (!this.entrancePending) window.__dshsgEntrance?.stop();
            }
            this.loaded = true;
            this.emit();
            await this.syncToPreset(this.currentPresetId);
            this.applyVeilVars();
            this.refreshSession?.();
          } catch (error) {
            if (this.disposed) return;
            if (!this.loaded) window.__dshsgEntrance?.stop();
            this.error = error instanceof Error ? error.message : String(error);
            this.loaded = true;
            this.emit();
          } finally {
            this.loading = null;
          }
        })();
        return this.loading;
      }

      /** 按当前 preset 决定该用哪个皮肤组 */
      async syncToPreset(presetId) {
        if (this.disposed) return;
        const wanted = boundGroupId(this.state, presetId);
        const group = wanted ? this.groups.find(item => item.id === wanted) : undefined;
        const sessionId = this.sessionId();
        this.cancelHeadpats(round => this.state.enabled === false || (round.sessionId === sessionId && round.group !== group?.id));
        if (group === undefined) {
          this.teardown();
          return;
        }

        const preview = this.isPreviewSession(undefined, sessionId);
        const key = `${sessionId}:${group.id}:${group.revision ?? ""}${preview ? `:preview:${presetId ?? ""}` : ""}`;
        if (this.binding?.key === key && (this.bindingReady || this.binding.pending)) return;
        if (this.bindingReady && this.binding?.sessionId === sessionId && this.binding.preview === preview
          && this.refreshCurrentGroup(group)) return;
        this.endClickInteraction(false);
        this.commitManual();
        this.pendingManual = null;
        clearTimeout(this.manualTimer); this.manualTimer = null;
        this.supersedeScene();
        const binding = { key, serial: ++this.bindingSerial, sessionId, group, preview, pending: true };
        this.binding = binding;
        this.bindingReady = false;
        this.emit();
        let memory = {};
        if (sessionId && !preview && group.characters.length > 0) {
          try { memory = await api("/scene/memory?" + new URLSearchParams({ sessionId, group: group.id })); }
          catch { this.memoryError = "会话立绘记忆读取失败，将使用默认状态；可在下一次切换时重试。"; }
        }
        this.finishBinding(binding, memory);
      }

      /** 同组热更新按文件路径保留当前档位，索引只在新清单内计算。 */
      refreshCurrentGroup(group) {
        if (!group || group.id !== this.currentGroup?.id) return false;
        if (group.revision === this.currentGroup.revision) {
          // Portable branding overrides do not change asset-cache revisions.
          if (JSON.stringify(group.brand) !== JSON.stringify(this.currentGroup.brand)) {
            this.currentGroup = group;
            if (this.binding) this.binding.group = group;
            this.emit();
            return true;
          }
          return false;
        }
        const file = this.renderedPortrait?.group === group.id ? this.renderedPortrait.file : this.currentGroup.characters[this.frame];
        const frame = group.characters.indexOf(file);
        this.supersedeScene();
        this.currentGroup = group;
        if (this.binding) {
          const { sessionId, preview } = this.binding;
          this.binding = { ...this.binding, group,
            key: `${sessionId}:${group.id}:${group.revision ?? ""}${preview ? `:preview:${this.currentPresetId ?? ""}` : ""}` };
        }
        this.frame = frame >= 0 ? frame : frameForRole(this.rolesFor(group), "idle", group.frameCount);
        if (frame < 0) { this.manualHold = false; this.agentHold = false; }
        this.autoSelectionKey = "";
        this.applyGroup(group);
        this.queueSceneReport();
        return true;
      }

      finishBinding(binding, memory = {}) {
        if (this.disposed || this.binding !== binding || this.state.enabled === false || memory.pending === true) return;
        if (memory.error) this.memoryError = memory.error;
        const group = binding.group;
        const saved = binding.preview ? null : memory.selection;
        const canAuto = this.state.autoSwitch !== false && this.state.locked !== true;
        const restore = saved && group.characters.includes(saved.file) && (saved.hold || !canAuto);
        const groupChanged = this.currentGroup?.id !== group.id || this.currentGroup?.revision !== group.revision;
        this.abnormalHeadpatSession = memory.abnormal === true ? binding.sessionId : "";
        this.boundSessionId = binding.sessionId;
        this.activeGroupId = group.id;
        this.currentGroup = group;
        this.agentHold = !!(restore && saved.hold && saved.source === "agent");
        this.manualHold = !!(restore && saved.hold && saved.source === "manual");
        this.holdStartedAt = restore ? saved.at : 0;
        this.autoSelectionKey = "";
        this.frame = restore ? group.characters.indexOf(saved.file)
          : binding.preview ? frameForRole(this.rolesFor(group), "idle", group.frameCount) : 0;
        this.lastScene = { source: restore ? "restored" : "preset", role: "", reason: "", at: restore ? saved.at : Date.now() };
        binding.pending = false;
        this.bindingReady = true;
        if (groupChanged || (hasCanvasArtwork(group) && !this.backdrop)) this.applyGroup(group);
        else this.setFrame(this.frame, { ...this.lastScene, fadeMs: group.effects?.contextMs ?? PORTRAIT_FADE.context });
        this.applyAutomatic({ fadeMs: group.effects?.contextMs ?? PORTRAIT_FADE.context });
        this.emit();
      }

      commitManual() {
        this.manualGesture = false;
        clearTimeout(this.manualTimer); this.manualTimer = null;
        const pending = this.pendingManual;
        if (!pending || this.renderedPortrait?.file !== pending.file || this.renderedPortrait?.group !== pending.group
          || this.renderedPortrait?.source !== "manual") return;
        this.pendingManual = null;
        this.enqueueMemory(pending);
      }

      enqueueMemory(choice) {
        if (!choice.sessionId || !choice.group) return;
        const key = JSON.stringify([choice.sessionId, choice.group]);
        const previous = this.memoryQueue.get(key);
        if (!previous || previous.at <= choice.at) this.memoryQueue.set(key, choice);
        while (this.memoryQueue.size > 16) this.memoryQueue.delete(this.memoryQueue.keys().next().value);
        void this.flushMemory();
      }

      async flushMemory() {
        if (this.memoryQueue.size === 0) return;
        if (this.memoryFlight) return this.memoryFlight;
        this.memoryFlight = (async () => {
          while (this.memoryQueue.size) {
            const [key, choice] = this.memoryQueue.entries().next().value;
            try {
              const result = await api("/scene/memory", { method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify(choice), keepalive: true });
              if (result.error || result.pending) { this.memoryError = result.error ?? "会话尚未装载，立绘记忆等待重试。"; return; }
              if (this.memoryQueue.get(key) === choice) this.memoryQueue.delete(key);
              this.memoryError = "";
            } catch { this.memoryError = "立绘已显示，但会话记忆保存失败；下一次连接时重试。"; return; }
          }
        })();
        try { await this.memoryFlight; }
        finally { this.memoryFlight = null; if (!this.disposed) this.emit(); }
      }

      portraitConfirmed() {
        if (this.renderedPortrait?.source === "manual") {
          if (!this.manualGesture) this.commitManual();
        } else if (this.renderedPortrait?.source === "system") {
          this.enqueueMemory({ sessionId: this.memorySessionId(), group: this.renderedPortrait.group,
            source: "system", at: this.renderedPortrait.at ?? Date.now() });
        }
      }

      applyGroup(group, { fadeMs = PORTRAIT_FADE.context } = {}) {
        if (fadeMs === PORTRAIT_FADE.context) fadeMs = group.effects?.contextMs ?? fadeMs;
        this.endClickInteraction(false);
        this.portraitMotion.cancelEffects();
        // 旧图保留自己的布局快照，直到新图已准备好并完成淡出。
        for (const layer of this.layers.character?.children ?? []) {
          if (layer.dataset.layoutFrozen === "true") continue;
          layer.dataset.layoutFrozen = "true";
          // 正文锚点可能随会话变化，退场层继续使用旧画面的位置。
          layer.style.setProperty("--dshsg-conversation-shift-x", `${this.conversationShiftX ?? 0}px`);
        }
        // 换组时丢掉上一组的未保存草稿：遮罩/模糊/Alpha/立绘都是按组保存的，
        // 继续沿用上一组的草稿会让新组一进来就显示错误的效果。
        this.localVeil = undefined;
        this.localShift = undefined;
        this.localFeather = undefined;
        this.localBlur = undefined;
        this.localBackgroundAlpha = undefined;
        this.clearAllDrafts();
        const artwork = hasCanvasArtwork(group);
        if (!artwork) this.unmountBackdrop();
        this.applyTokens(group);
        if (!artwork) {
          this.targetPortrait = null;
          this.renderedPortrait = null;
          this.portraitPhase = "inactive";
          this.portraitError = "";
          this.syncChatAppearance?.();
          this.emit();
          return;
        }
        this.mountBackdrop();
        // 旧版 Host 只有 revision，新版可在改配色或位移时复用缓存。
        const stamp = group.assetRevision ?? group.revision ?? 0;
        // 背景与档位解耦（2026-10-21）：背景只看「白天/黑夜各绑哪张」，
        // 立绘只看当前档位。滑条不再顺带换背景。
        this.applyBackground();
        this.applyPresentation(group.presentation);
        this.syncChatAppearance?.();
        const count = group.characters.length;
        const frame = count > 0 ? Math.max(0, Math.min(count - 1, this.frame)) : 0;
        this.targetPortrait = this.pictureFor(frame);
        this.setImage("character", count > 0 ? assetUrl(group.id, "character", frame, stamp, group.catalogRevision) : null, { fadeMs });
        // 遮罩与模糊都是按组保存的，换组必须重算（mountBackdrop 只在首次挂载时跑）
        this.applyVeilVars();
        this.applyBlurVars();
        this.emit();
      }

      updateActivity(activity, epoch) {
        this.activity = activity;
        const turn = activity ? `${epoch}:${this.sessionId()}:${activity.turn}` : "";
        // 迟到的轮次快照不能抹掉该轮开始后用户或 Agent 刚做的选择。
        if (activity?.running && turn !== this.activityTurn && activity.startedAt > this.holdStartedAt) {
          this.agentHold = false;
          this.manualHold = false;
          this.autoSelectionKey = "";
        }
        this.activityTurn = turn;
      }

      applyAutomatic({ fadeMs } = {}) {
        clearTimeout(this.activityTimer); this.activityTimer = null;
        const group = this.currentGroup;
        if (this.disposed || !this.bindingReady || !group || this.isPreviewSession() || !canSwitch(this.state, "system").ok
          || this.state.autoSwitch === false || this.agentHold || this.manualHold || this.clickInteraction) return;
        const now = Date.now();
        const rules = this.rulesFor(group.id).filter((rule) => group.characters.includes(rule.file));
        const activity = this.activity;
        const running = activity ? activity.running : this.followRunning;
        if (typeof running !== "boolean") return;
        // 脚本随 /state 更新，不改变图片 revision，也不抢用户和 Agent 的保持状态。
        const script = this.groups.find(item => item.id === group.id)?.sceneScript;
        const { frame, role, deadline, tool, scripted } = automaticChoice(group, rules, activity, running, now, script);
        if (Number.isFinite(deadline)) this.activityTimer = setTimeout(() => { this.activityTimer = null; this.applyAutomatic(); },
          Math.max(1, Math.min(2147483000, deadline - now)));
        const key = `${group.id}:${role}:${tool ?? ""}:${frame}`;
        if (this.autoSelectionKey === key && this.frame === frame && this.lastScene?.source === "system") return;
        this.autoSelectionKey = key;
        this.supersedeScene();
        this.setFrame(frame, { role, source: "system", fadeMs, reason: scripted ? "表情脚本" : tool ? `工具：${tool}` : "" });
      }

      async loadTools() {
        try {
          const data = await api("/tools?sessionId=" + encodeURIComponent(this.sessionId()));
          this.toolNames = (Array.isArray(data.tools) ? data.tools : []).filter((name) => typeof name === "string" && !isSceneTool(name));
          this.toolError = "";
        } catch { this.toolNames = []; this.toolError = "工具列表读取失败，请重新展开菜单重试。"; }
        if (!this.disposed) this.emit();
        return this.toolNames;
      }

      /**
       * 当前主题该用哪张背景（索引）。
       * @returns 背景索引；该组没有背景时返回 -1
       */
      backgroundIndexFor(group, dark) {
        const count = group?.backgrounds?.length ?? 0;
        if (count <= 0) return -1;
        const saved = (group !== null && this.state.background?.[group.id]) || {};
        const raw = dark ? saved.dark : saved.light;
        const fallback = dark ? count - 1 : 0;
        const index = typeof raw === "number" && Number.isFinite(raw) ? Math.round(raw) : fallback;
        return Math.max(0, Math.min(count - 1, index));
      }

      /** 按当前主题重新套用背景图（主题切换 / 绑定变化 / 换组时调用） */
      applyBackground() {
        const group = this.currentGroup;
        if (group === null || this.backdrop === null) return;
        this.applyBackgroundVars();
        const index = this.backgroundIndexFor(group, this.isDarkTheme());
        this.setImage(
          "background",
          index >= 0 ? assetUrl(group.id, "background", index, group.assetRevision ?? group.revision ?? 0) : null,
        );
      }

      /** 把「白天/黑夜」各自绑定到哪张背景写进 state，并立即生效 */
      async setBackground(mode, index) {
        const group = this.currentGroup;
        if (group === null || !this.backgroundEnabledFor(group.id) || (mode !== "light" && mode !== "dark")) return;
        await this.saveState({ background: { [group.id]: { [mode]: index } } });
        this.applyBackground();
      }

      backgroundEnabledFor(groupId) {
        return this.state.background?.[groupId]?.enabled !== false;
      }

      backgroundAlphaFor(groupId) {
        const alpha = this.state.background?.[groupId]?.alpha;
        return typeof alpha === "number" && Number.isFinite(alpha)
          ? Math.max(0, Math.min(100, Math.round(alpha))) : 100;
      }

      backgroundOpacity() {
        if (!this.backgroundEnabledFor(this.activeGroupId)) return 0;
        return (this.localBackgroundAlpha ?? this.backgroundAlphaFor(this.activeGroupId)) / 100;
      }

      applyBackgroundVars() {
        const layer = this.layers.background;
        if (layer) layer.style.opacity = String(this.backgroundOpacity());
        this.applyBlurVars();
      }

      previewBackgroundAlpha(alpha) {
        if (typeof alpha !== "number" || !Number.isFinite(alpha)) return;
        this.localBackgroundAlpha = Math.max(0, Math.min(100, Math.round(alpha)));
        this.applyBackgroundVars();
      }

      discardBackgroundPreview() {
        this.localBackgroundAlpha = undefined;
        this.applyBackgroundVars();
      }

      /** 开关立即按组保存；关闭时保留该组的 Alpha、模糊和图片绑定。 */
      chatAppearance(groupId, key, includeSaved = true) {
        const builtIn = key === "chatPortraitMask"
          ? { enabled: false, threshold: 28, opacity: 25 }
          : { enabled: false, color: "#e4edf8", darkColor: "#25354b", opacity: 75 };
        return { ...builtIn, ...this.packageDefault(key, groupId), ...(includeSaved ? this.state[key]?.[groupId] : {}) };
      }

      chatAppearanceEnabled() {
        const id = this.activeGroupId;
        return !!id && (this.previewChatAppearance(id, "chatPortraitMask").enabled
          || this.previewChatAppearance(id, "chatTextPlate").enabled);
      }

      previewChatAppearance(groupId, key) {
        return this.draftFor(key, groupId)?.value ?? this.chatAppearance(groupId, key);
      }

      applyChatAppearance(column) {
        const id = this.activeGroupId;
        const layer = this.layers.character;
        const mask = this.previewChatAppearance(id, "chatPortraitMask");
        const rect = column?.getBoundingClientRect();
        if (layer && id && mask.enabled && rect?.width > 0 && this.currentGroup?.characters?.length) {
          const x = layer.getBoundingClientRect().left;
          const l = rect.left - x, r = rect.right - x;
          const f = Math.min(rect.width / 2, Math.max(1, rect.width * mask.threshold / 200));
          // 命中检测复用本次实际渲染的渐变停点，坐标相对人物图层，随布局移动。
          const bounds = this.conversationBounds;
          const gap = bounds && (this.layoutDirection(id) === -1 ? rect.left - bounds.left : bounds.right - rect.right);
          const narrow = bounds?.drawn ? smooth(1 - gap / (bounds.drawn * .35)) : 0;
          const alpha = Math.max(mask.opacity / 100, .36 * narrow);
          this.chatMaskStops = { l, r, f, alpha };
          const low = "rgba(0,0,0," + alpha + ")";
          layer.style.setProperty("mask-image", "linear-gradient(to right,#000 " + l + "px,"
            + low + " " + (l + f) + "px," + low + " " + (r - f) + "px,#000 " + r + "px)");
        } else {
          this.chatMaskStops = null;
          layer?.style.removeProperty("mask-image");
        }
        if (!column) return;
        const plate = this.previewChatAppearance(id, "chatTextPlate");
        const scheme = this.themeService?.getTheme?.()?.active?.colorScheme;
        const dark = scheme === "dark" || (scheme !== "light" && this.isDarkTheme());
        const color = dark ? plate.darkColor : plate.color;
        if (id && plate.enabled && /^#[0-9a-f]{6}$/i.test(color)) {
          column.setAttribute("data-dshsg-chat-plate", "");
          column.style.setProperty("--dshsg-chat-plate", color + Math.round(plate.opacity * 2.55).toString(16).padStart(2, "0"));
        } else { column.style?.removeProperty("--dshsg-chat-plate"); column.removeAttribute?.("data-dshsg-chat-plate"); }
      }

      async setChatAppearance(groupId, key, value) {
        await this.saveState({ [key]: { [groupId]: value } });
        this.syncChatAppearance?.();
      }

      async setBackgroundEnabled(groupId, enabled) {
        if (groupId === "") return;
        await this.saveState({ background: { [groupId]: { enabled: enabled === true } } });
        if (this.disposed || groupId !== this.activeGroupId) return;
        this.applyBackgroundVars();
        this.emit();
      }

      /** 背景卡的模糊和 Alpha 一次提交，图片绑定与开关由存储层逐字段合并。 */
      async saveBackgroundParams(groupId, { amount, alpha }) {
        if (groupId === "") return;
        const key = this.layoutKey("blur", groupId);
        const backgroundDraft = this.draftFor("background", groupId);
        const blurDraft = this.draftFor("blur", groupId);
        await this.saveState({
          [key]: { [groupId]: { amount } },
          background: { [groupId]: { alpha } },
        });
        if (this.disposed || groupId !== this.activeGroupId) return;
        if (this.clearSavedDraft("background", backgroundDraft)) this.localBackgroundAlpha = undefined;
        if (this.layoutKey("blur", groupId) === key && this.clearSavedDraft("blur", blurDraft)) {
          this.localBlur = undefined;
        }
        this.applyBackgroundVars();
        this.emit();
      }

      captureColors(keys, group) {
        const active = this.themeService?.getTheme?.()?.active;
        const tokens = active?.tokens ?? {};
        const mode = active?.colorScheme ?? (this.isDarkTheme() ? "dark" : "light");
        let computed, probe;
        try { computed = getComputedStyle(document.body); }
        catch { /* 非浏览器环境仍可读取主题快照 */ }
        const cssValue = (key) => computed?.getPropertyValue?.(key)?.trim();
        const read = (value, depth = 0) => {
          if (depth > 8) return null;
          const variable = typeof value === "string" && /^var\((--[\w-]+)(?:,\s*(.*))?\)$/.exec(value.trim());
          if (variable) return read(tokens[variable[1]] ?? (cssValue(variable[1]) || variable[2]), depth + 1);
          const color = rgbColor(value);
          if (color || !computed || typeof value !== "string" || !value.trim()) return color;
          // 原生 CSS 可以包含 light-dark／color-mix，交给浏览器解析为实际颜色。
          if (!probe) {
            probe = document.createElement("span");
            probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;width:0;height:0";
            document.body.append(probe);
          }
          probe.style.color = "";
          probe.style.color = value;
          return probe.style.color ? rgbColor(getComputedStyle(probe).color) : null;
        };
        const colors = {};
        try {
          for (const key of keys) {
            const color = read(tokens[key] ?? group?.tokens?.[key]?.[mode] ?? cssValue(key));
            if (color) colors[key] = color;
          }
          const base = read(group?.tokens?.["--dsw-alias-bg-base"]?.[mode] ?? tokens["--dsw-alias-bg-base"] ?? cssValue("--dsw-alias-bg-base"));
          if (base) {
            colors["--dshsg-page"] = base;
            colors["--dshsg-rgb-surface"] = hasCanvasArtwork(group) ? [base[0], base[1], base[2], 0] : base;
          }
          for (const [key, variable] of [["inlineCodeForeground", "--dshsg-rgb-inline"], ["codeForeground", "--dshsg-rgb-code"]]) {
            const color = read(group?.palette?.[mode]?.[key] ?? tokens["--dsw-alias-label-primary"] ?? cssValue("--dsw-alias-label-primary"));
            if (color) colors[variable] = color;
          }
          return colors;
        } finally { probe?.remove(); }
      }

      cancelColorAnimation() {
        if (this.rgbAnimation) cancelAnimationFrame(this.rgbAnimation.frame);
        this.rgbAnimation = null;
        this.rgbStyle?.remove(); this.rgbStyle = null; this.rgbCurrent = null;
        document.body.classList.remove("dshsg-rgb", "dshsg-canvas-rgb");
      }

      writeColors(colors) {
        this.rgbCurrent = colors;
        this.rgbStyle.textContent = "body.dshsg-rgb{" + Object.entries(colors)
          .map(([key, color]) => `${key}:${rgbText(color)}!important;`).join("") + "}";
      }

      animateColors(from, to, duration = this.colorGroup?.effects?.colorMs ?? 600) {
        if (duration === 0) { this.cancelColorAnimation(); return; }
        const pairs = Object.entries(to).filter(([key]) => from[key]);
        if (!pairs.some(([key, target]) => target.some((n, i) => n !== from[key][i]))) {
          this.cancelColorAnimation();
          return;
        }
        const animation = { start: performance.now(), frame: null };
        this.rgbAnimation = animation;
        const tick = (now) => {
          if (this.disposed || this.rgbAnimation !== animation) return;
          const progress = Math.max(0, Math.min(1, (now - animation.start) / duration));
          if (progress === 1) { this.cancelColorAnimation(); return; }
          const colors = {};
          for (const [key, target] of pairs) {
            const source = from[key];
            // 透明端点沿用另一端的 RGB，避免淡入／淡出时掺入黑色。
            colors[key] = target.map((n, i) => {
              const a = i < 3 && source[3] === 0 ? target[i] : source[i];
              const b = i < 3 && target[3] === 0 ? source[i] : n;
              return a + (b - a) * progress;
            });
          }
          this.writeColors(colors);
          animation.frame = requestAnimationFrame(tick);
        };
        animation.frame = requestAnimationFrame(tick);
      }

      applyTokens(group) {
        const colorDuration = group?.effects?.colorMs ?? this.colorGroup?.effects?.colorMs ?? 600;
        const keys = [...new Set([...this.colorKeys, ...Object.keys(this.rgbCurrent ?? {}).filter((key) => key.startsWith("--dsw-")), ...Object.keys(group?.tokens ?? {})])];
        const from = { ...this.captureColors(keys, this.colorGroup), ...this.rgbCurrent };
        const artwork = hasCanvasArtwork(group);
        // Preserve the existing visual-group exit fade, but never paint a
        // plugin-owned canvas while a nonvisual group is selected.
        const animateCanvas = artwork || (!group && hasCanvasArtwork(this.colorGroup));
        this.cancelColorAnimation();
        const animate = !this.disposed && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
          && typeof requestAnimationFrame === "function" && typeof cancelAnimationFrame === "function"
          && typeof performance !== "undefined" && this.themeService?.getTheme?.()?.active?.tokens;
        if (animate) {
          this.rgbStyle = document.createElement("style");
          this.rgbStyle.dataset.plugin = PACKAGE_ID + "-rgb";
          document.head.append(this.rgbStyle);
          document.body.classList.add("dshsg-rgb");
          if (animateCanvas) document.body.classList.add("dshsg-canvas-rgb");
          this.writeColors(from);
        }
        this.changingTheme = true;
        if (group) document.body.classList.add("dshsg-active");
        else document.body.classList.remove("dshsg-active");
        if (artwork) document.body.classList.add("dshsg-canvas");
        else document.body.classList.remove("dshsg-canvas");
        this.updateThemeTokens(group);
        // 遮罩颜色跟随「系统当前生效的主 UI 底色」，而不是另存一份。
        // 必须放在覆盖之后：这样读到的是本皮肤组 bg-base 的实际亮/暗值。
        // 原生主题可能仅来自 CSS；测量目标时临时停用中间色层，同步读完后恢复，避免把自身读成目标。
        if (this.rgbStyle) this.rgbStyle.media = "not all";
        let to;
        try { to = this.captureColors(keys, group); }
        finally { if (this.rgbStyle) this.rgbStyle.media = ""; }
        this.syncVeilColor(group);
        this.syncCodeColors(group);
        this.changingTheme = false;
        this.colorGroup = group;
        this.colorKeys = Object.keys(group?.tokens ?? {});
        if (animate) this.animateColors(from, to, colorDuration);
      }

      updateThemeTokens(group) {
        const mode = this.isDarkTheme() ? "dark" : "light";
        const tokens = group?.tokens ?? {};
        // RC.3 requires complete pairs. A nonvisual group's absent mode
        // must fall through to the native theme, not paint the editor's defaults.
        const active = hasCanvasArtwork(group) ? tokens : Object.fromEntries(Object.entries(tokens).flatMap(([key, pair]) =>
          typeof pair?.[mode] === "string" ? [[key, { light: pair[mode], dark: pair[mode] }]] : []));
        const signature = Object.keys(active).length ? JSON.stringify(active) : "";
        if (signature === this.themeTokenSignature) return;
        this.themeTokenSignature = signature;
        const wasChanging = this.changingTheme;
        this.changingTheme = true;
        try {
          const off = this.releaseTokens;
          this.releaseTokens = null;
          off?.();
          if (signature && typeof this.themeService?.overrideTokens === "function") {
            this.releaseTokens = this.themeService.overrideTokens(OVERRIDE_SOURCE, active);
          }
        } catch (error) {
          this.themeTokenSignature = "";
          console.warn("[dsh-skin-groups] 主题覆盖失败:", error);
        } finally { this.changingTheme = wasChanging; }
      }

      syncCodeColors(group) {
        const palette = group && this.palettePreview?.groupId === group.id ? this.palettePreview.palette : group?.palette;
        const colors = palette?.[this.isDarkTheme() ? "dark" : "light"];
        for (const [key, variable, className] of [["inlineCodeForeground", "--dshsg-inline-code-color", "dshsg-custom-inline-code"],
          ["codeForeground", "--dshsg-code-color", "dshsg-custom-code"]]) {
          if (colors?.[key]) {
            document.body.style.setProperty(variable, colors[key]);
            document.body.classList.add(className);
          } else {
            document.body.style.removeProperty(variable);
            document.body.classList.remove(className);
          }
        }
      }

      /** Follow an explicit two-mode skin color, or the live host CSS. Do
       * not sample the DOM in theme/change: the host presenter may run after
       * this listener, and a sampled value would pin the previous theme. */
      syncVeilColor(group) {
        if (!hasCanvasArtwork(group)) {
          document.body.style.removeProperty("--dshsg-page");
          return;
        }
        const tokens = group && this.palettePreview?.groupId === group.id ? this.palettePreview.tokens : group?.tokens;
        const pair = tokens?.["--dsw-alias-bg-base"];
        const color = this.isDarkTheme() ? pair?.dark : pair?.light;
        document.body.style.setProperty("--dshsg-page",
          color && color !== "transparent" ? color : "var(--dsw-alias-bg-layer-1, Canvas)");
      }

      /** 当前是否深色主题 */
      isDarkTheme() {
        try {
          const theme = this.themeService;
          if (theme !== undefined && theme !== null && typeof theme.getTheme === "function") {
            const snapshot = theme.getTheme();
            if (snapshot?.active?.colorScheme === "dark") return true;
            if (snapshot?.active?.colorScheme === "light") return false;
            const preference = snapshot?.preference;
            if (preference === "dark") return true;
            if (preference === "light") return false;
            // system：看 OS 偏好
            return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches === true;
          }
        } catch {
          /* 读不到就按浅色 */
        }
        return false;
      }

      setFrame(frame, meta) {
        if (!meta && !this.bindingReady) return;
        const count = this.currentGroup?.frameCount ?? 0;
        if (count === 0 || !Number.isFinite(frame)) return;
        const next = clampFrame(frame, count);
        const interaction = meta?.source === "interaction" || meta?.source === "interaction-restore";
        if (this.clickInteraction && !interaction) {
          if (meta?.source === "system") return;
          this.endClickInteraction(false);
        }
        if (!meta) {
          this.supersedeScene(); this.manualHold = true; this.holdStartedAt = Date.now();
          clearTimeout(this.activityTimer); this.activityTimer = null;
          this.pendingManual = { sessionId: this.memorySessionId(), group: this.activeGroupId,
            file: this.currentGroup.characters[next], source: "manual", at: this.holdStartedAt };
          clearTimeout(this.manualTimer);
          if (!this.manualGesture) this.manualTimer = setTimeout(() => { this.manualTimer = null; this.commitManual(); }, 250);
        }
        this.lastScene = { frame: next, role: meta?.role ?? "", source: meta?.source ?? "manual", reason: meta?.reason ?? "", at: meta?.at ?? Date.now() };
        this.frame = next;
        this.targetPortrait = this.pictureFor(next);
        this.portraitError = "";
        const group = this.currentGroup;
        if (group !== null) {
          // 只换立绘：背景由「白天/黑夜」绑定决定，滑条不再顺带换背景（2026-10-21）
          this.setImage("character", assetUrl(group.id, "character", next, group.assetRevision ?? group.revision ?? 0, group.catalogRevision),
            { fadeMs: meta?.fadeMs ?? this.portraitFadeFor(group.id), preserveMotion: meta?.preserveMotion === true });
        }
        this.emit();
      }

      rulesFor(groupId) {
        if (!groupId) return [];
        const rules = this.state.sceneRules?.[groupId];
        return Array.isArray(rules) ? rules : [];
      }

      rolesFor(group) {
        return rolesWithRules(group, this.rulesFor(group?.id));
      }

      async setSceneRules(groupId, rules) {
        if (!groupId) return;
        await this.saveState({ sceneRules: { [groupId]: rules } });
        if (!this.disposed && groupId === this.activeGroupId) this.refreshSession?.();
      }

      /**
       * 应用一次「外部」切档（agent 工具或系统自动）。
       *
       * 与 setFrame 的区别：
       *   - setFrame 是用户拖滑条，只改当前档位；
       *   - applyScene 还校验会话和目录，绑定未就绪时拒绝旧请求。
       */
      async applyScene(scene) {
        if (this.disposed || scene === null || typeof scene !== "object") return;
        if (scene.clientId && scene.clientId !== this.clientId) return;
        if (scene.sessionId && scene.sessionId !== this.sessionId()) return;
        // 切换到其他会话后，旧会话请求的回放不再改变当前界面。
        if (scene.at && Date.now() - scene.at > 60000) return;
        this.supersedeScene();
        this.sceneCommand = { rev: scene.rev, epoch: scene.epoch ?? "", sessionId: this.sessionId(), previousHold: this.agentHold };
        this.sceneAck = null;
        const reject = (code, error) => { this.finishScene("rejected", code, error); this.emit(); };
        if (this.clickInteraction && scene.source === "system") return reject("interaction_active", "点击互动期间暂缓自动切换立绘");
        // 请求发出后用户仍可关闭或锁定皮肤；延迟返回的推送也必须尊重当前开关。
        const gate = canSwitch(this.state, scene.source === "system" ? "system" : "agent");
        if (!gate.ok) return reject(gate.code, gate.error);
        const groupId = typeof scene.group === "string" ? scene.group : "";
        const role = typeof scene.role === "string" ? scene.role : "";
        const wantedGroup = groupId || (this.binding?.pending ? this.binding.group?.id : this.currentGroup?.id);
        const group = this.groups.find(item => item.id === wantedGroup);
        if (!group) return reject("no_active_group", "当前会话没有可用的皮肤组");
        this.sceneCommand.catalogGroup = group.id;
        this.sceneCommand.catalogRevision = scene.catalogRevision;
        if (scene.catalogRevision && (scene.catalogGroup !== group.id || scene.catalogRevision !== group.catalogRevision
          || (scene.sessionId && (!this.bindingReady || this.binding?.pending || this.activeGroupId !== group.id
            || this.currentGroup?.catalogRevision !== scene.catalogRevision || this.memorySessionId() !== scene.sessionId)))) {
          return reject("catalog_changed", "立绘目录已更新，请使用新目录中的名称重试。");
        }
        const count = group.frameCount ?? 0;
        if (!count) return reject("no_portraits", "当前皮肤组没有立绘");
        let frame;
        if (typeof scene.file === "string" && scene.file !== "") {
          const resolved = resolveFile(scene.file, group.characters);
          if (!resolved.ok) return reject(resolved.code, resolved.error);
          frame = resolved.frame;
        } else if (typeof scene.frame === "number" && Number.isFinite(scene.frame)) {
          frame = clampFrame(scene.frame, count);
        } else if (ROLES.includes(role)) {
          frame = frameForRole(this.rolesFor(group), role, count);
        } else return reject("invalid_target", "需要有效的 file、role 或 frame");

        const source = typeof scene.source === "string" ? scene.source : "agent";
        const meta = { frame, role, source, reason: typeof scene.reason === "string" ? scene.reason : "", at: scene.at ?? Date.now() };
        this.pendingManual = null;
        this.boundSessionId = this.sessionId();
        this.binding = { key: `${this.boundSessionId}:${group.id}:${group.revision ?? ""}`,
          serial: ++this.bindingSerial, sessionId: this.boundSessionId, group, pending: false };
        this.bindingReady = true;
        this.agentHold = source === "agent";
        if (this.agentHold) this.holdStartedAt = Date.now();
        this.lastScene = meta;
        if (group.id !== this.activeGroupId || group.revision !== this.currentGroup?.revision) {
          this.activeGroupId = group.id;
          this.currentGroup = group;
          this.frame = frame;
          this.applyGroup(group);
        } else {
          this.setFrame(frame, meta);
        }
        this.emit();
      }

      /** 长轮询复用 Host 路由；加载完成再消费 scene，卸载时中止请求与重试。 */
      async startSceneWatch() {
        if (this.sceneStopped || this.sceneAbort !== null) return;
        const ac = new AbortController();
        this.sceneAbort = ac;
        let delay = 0;
        try {
          if (!this.loaded || this.error !== "") await this.load();
          if (this.sceneStopped) return;
          if (this.error !== "") { delay = 3000; return; }
          await this.reportScene();
          await this.flushMemory();
          const sessionId = this.sessionId();
          const binding = this.binding;
          const query = new URLSearchParams({ since: String(this.sceneRev), clientId: this.clientId, sessionId,
            activitySince: String(this.activityRev), group: this.isPreviewSession() ? "" : binding?.group?.id ?? this.activeGroupId });
          const data = await api("/scene?" + query.toString(), { signal: ac.signal });
          if (this.sceneStopped) return;
          if (sessionId !== this.sessionId()) return;
          if (binding !== this.binding) return;
          this.setCatalogError(data.catalogError ?? "");
          const hasScene = data.scene !== null && data.scene !== undefined;
          const metadataChanged = Number.isInteger(data.metadataVersion) && data.metadataVersion !== this.metadataVersion;
          if (hasScene || metadataChanged) {
            // 在消费命令时刷新权限，其他窗口刚保存的锁定也必须生效。
            const latest = await api("/state?compact=1", { signal: ac.signal });
            if (this.sceneStopped || sessionId !== this.sessionId() || binding !== this.binding) return;
            this.state = { ...this.state, ...(latest.state ?? {}) };
            if (Array.isArray(latest.groups)) this.groups = latest.groups;
            this.metadataVersion = latest.metadataVersion;
            if (this.bindingReady) this.refreshCurrentGroup(this.groups.find(group => group.id === this.activeGroupId));
          }
          if (data.activity !== undefined) this.updateActivity(data.activity, data.epoch ?? "");
          if (typeof data.activityRev === "number") this.activityRev = data.activityRev;
          if (binding?.pending) {
            const fresh = this.groups.find(group => group.id === binding.group.id);
            if (!fresh || fresh.revision !== binding.group.revision) {
              void this.syncToPreset(this.currentPresetId);
            } else if (data.memory && data.memory.pending !== true) this.finishBinding(binding, data.memory);
          }
          this.abnormalHeadpatSession = data.memory?.abnormal === true ? sessionId : "";
          if (hasScene) await this.applyScene(data.scene);
          this.applyAutomatic();
          // 本地开关拒绝的旧推送也消费掉，避免反复请求同一条。
          if (typeof data.rev === "number") this.sceneRev = data.rev;
        } catch {
          delay = ac.signal.aborted ? 0 : 3000;
        } finally {
          this.sceneAbort = null;
          if (!this.sceneStopped) {
            this.sceneTimer = setTimeout(() => {
              this.sceneTimer = null;
              void this.startSceneWatch();
            }, delay);
          }
        }
      }
      stopSceneWatch() {
        this.sceneStopped = true;
        this.sceneAbort?.abort();
        clearTimeout(this.sceneTimer);
        this.sceneTimer = null;
      }

      dispose() {
        window.__dshsgEntrance?.stop();
        this.commitManual();
        this.supersedeScene();
        this.disposed = true;
        this.cancelHeadpats(() => true);
        clearTimeout(this.reportTimer);
        this.reportTimer = null;
        this.stopSceneWatch();
        this.teardown();
        this.reportAgain = true;
        // keepalive 在插件卸载时尽力撤销旧的显示观测。
        if (!this.reportFlight) void this.reportScene();
      }

      /**
       * 同一份会话订阅负责 preset 绑定和 running 自动切档。
       *
       * 为什么只跟随激活会话（2026-10-20 用户定）：
       *   后台会话跑任务时抢走画面，用户会以为界面出 bug。多开时视图来回跳，
       *   比"不自动"更糟。所以这里按「主视图持有的那一行」判定当前会话，
       *   只读它的 running，别的会话一概不看。
       *
       * 状态来源按可靠性依次尝试（任一条成功即可）：
       *   1) sessions.binding(id).session.getSnapshot().running —— 最准，但要求该会话
       *      已被主视图 retain（页面开着就是）；
       *   2) 会话行自身的 running 字段；
       *   3) 会话行的 projectionValues.running。
       * 三条都拿不到就什么都不做（宁可不切，也不猜）。
       */
      attachAutoFollow() {
        try {
          const sessions = this.sessionsService;
          const list = sessions && sessions.list;
          if (!list || typeof list.getSnapshot !== "function") return () => {};

          let offRow = null;
          let lastSessionId = "";
          let lastPreview;
          let lastRunning;

          const runningOf = (snap, id) => {
            if (!snap || !snap.byId || id === "") return undefined;
            const row = snap.byId[id];
            if (!row) return undefined;
            try {
              const service = this.sessionsService;
              const binding = typeof service?.binding === "function" ? service.binding(id) : undefined;
              const sessionSnapshot = binding?.session?.getSnapshot?.();
              if (typeof sessionSnapshot?.running === "boolean") return sessionSnapshot.running;
            } catch {
              /* 落到行字段 */
            }
            if (typeof row.running === "boolean") return row.running;
            const projected = row.projectionValues ? row.projectionValues.running : undefined;
            if (typeof projected === "boolean") return projected;
            return undefined;
          };

          const apply = (running) => {
            if (typeof running !== "boolean") return;
            if (running) this.abnormalHeadpatSession = "";
            if (running && lastRunning !== true && !this.activity?.running) {
              this.agentHold = false;
              this.manualHold = false;
            }
            lastRunning = running;
            this.followRunning = running;
            this.applyAutomatic();
          };

          const sync = () => {
            try {
              offRow?.();
              offRow = null;
              const snap = list.getSnapshot();
              const id = pickCurrentSessionId(snap);
              const sessionChanged = id !== lastSessionId;
              const preview = this.isPreviewSession(snap, id);
              const viewChanged = sessionChanged || preview !== lastPreview;
              if (viewChanged) {
                this.commitManual();
                lastRunning = undefined;
                this.supersedeScene();
                this.agentHold = false;
                this.manualHold = false;
                this.activity = null;
                this.activityRev = -1;
                this.activityTurn = "";
                this.followRunning = undefined;
                this.autoSelectionKey = "";
                this.sceneAbort?.abort();
                this.queueSceneReport();
              }
              lastSessionId = id;
              lastPreview = preview;
              if (id === "") {
                if (viewChanged) {
                  this.currentPresetId = "";
                  void this.syncToPreset("");
                }
                return;
              }
              const preset = snap.byId[id]?.projectionValues?.agentPreset;
              const next = typeof preset === "string" ? preset : "";
              if (viewChanged || next !== this.currentPresetId) {
                this.currentPresetId = next;
                void this.syncToPreset(next);
              }
              apply(runningOf(snap, id));

              // 会话状态变了但列表没变的情况（running 翻转不一定会发列表更新）：
              // 直接订阅该会话自身的快照。
              try {
                const binding = typeof this.sessionsService?.binding === "function"
                  ? this.sessionsService.binding(id)
                  : undefined;
                const session = binding?.session;
                if (typeof session?.subscribe === "function") {
                  offRow = session.subscribe(() => {
                    if (lastSessionId !== id) return;
                    try {
                      apply(session.getSnapshot?.()?.running);
                    } catch {
                      /* ignore */
                    }
                  });
                }
              } catch {
                /* binding 拿不到就只靠列表回调 */
              }
            } catch {
              /* 快照瞬时态，忽略 */
            }
          };

          this.refreshSession = sync;
          const offList = typeof list.subscribe === "function" ? list.subscribe(sync) : null;
          sync();
          return () => {
            this.refreshSession = null;
            try {
              offRow?.();
            } catch {
              /* ignore */
            }
            try {
              offList?.();
            } catch {
              /* ignore */
            }
          };
        } catch {
          return () => {};
        }
      }

      /** 按主会话实际占用的范围定位，不依赖侧栏按钮、展开方式或上一次窗口尺寸。 */
      attachConversationAnchor() {
        if (typeof window.ResizeObserver !== "function") return () => {};
        const selector = "[data-conversation-content]";
        const flowSelector = '[data-chat-flow]:not([data-step-process-content])';
        let target = null, column = null, frame = null, stopped = false;
        const measure = () => {
          if (stopped) return;
          const rect = target?.getBoundingClientRect();
          const valid = rect?.width > 0 && rect.height > 0 && !target.closest('[hidden], [aria-hidden="true"]');
          const left = valid ? Math.max(0, rect.left) : 0;
          const right = valid ? Math.min(innerWidth, rect.right) : innerWidth;
          const available = Math.max(0, right - left);
          // 仅在整个会话区几乎被占满时退场，正文列两侧的留白不决定立绘显隐。
          this.portraitMotion.setHidden("viewport-stage", available < (this.portraitMotion.hidden
            ? PORTRAIT_STAGE.showAbove : PORTRAIT_STAGE.hideBelow));
          const style = this.backdrop?.style;
          if (!style) return;
          const image = this.portraitMotion.image;
          const layout = this.currentPortraitLayout;
          const width = image?.offsetWidth || 0;
          const drawn = width * (layout?.scale ?? 1);
          const fit = valid && drawn ? Math.min(1, available * .82 / drawn) : 1;
          const inset = (left + right - innerWidth) / 2;
          // 以右栏收起的构图为基准，兼容首次进入会话时右栏已经展开。
          if (valid) this.conversationAnchorInset ??= left / 2;
          let shift = valid ? inset - this.conversationAnchorInset : 0;
          if (valid && layout && width) {
            const flipped = layout.direction === -1;
            const edge = innerWidth * .02 + width / 2;
            const center = (flipped ? edge : innerWidth - edge) + layout.offsetX;
            const margin = drawn * fit * .19;
            // 侧栏挤压会话时把人物中心留在可见一侧，保留用户的原始偏移。
            shift = Math.max(left + margin, Math.min(right - margin, center + shift)) - center;
          }
          this.conversationShiftX = shift;
          style.setProperty("--dshsg-conversation-shift-x", shift + "px");
          style.setProperty("--dshsg-conversation-fit", String(fit));
          style.setProperty("--dshsg-panel-width", innerWidth - right + "px");
          this.conversationBounds = valid ? { left, right, drawn: drawn * fit } : null;
          this.syncChatAppearance?.();
        };
        const schedule = () => {
          if (stopped || frame !== null) return;
          frame = requestAnimationFrame(() => { frame = null; measure(); });
        };
        const resize = new window.ResizeObserver(schedule);
        const discover = () => {
          if (stopped) return;
          const next = [...document.querySelectorAll(selector)].find((node) => {
            // 排除右栏、嵌入式会话及保留在后台的会话。
            if (node.closest('[hidden], [aria-hidden="true"], [data-sidebar-right-session]')
              || node.parentElement?.closest(selector)) return false;
            const rect = node.getBoundingClientRect();
            const session = node.getAttribute("data-conversation-session");
            return rect.width > 0 && rect.height > 0 && (!session || !this.sessionId() || session === this.sessionId());
          }) ?? null;
          if (next !== target) {
            resize.disconnect(); target = next;
            if (target) {
              resize.observe(target);
              // 主会话触及最小宽度后，左栏仍能把它整体推移，宽度观察不会再触发。
              const nav = target.closest('[class*="_frame"]')?.querySelector('[class*="_sidebarCol"]');
              if (nav) resize.observe(nav);
            }
            this.syncChatAppearance?.();
          }
          schedule();
        };
        const hasContent = (node) => node?.matches?.(selector + "," + flowSelector)
          || node?.querySelector?.(selector + "," + flowSelector);
        const observer = typeof window.MutationObserver === "function" ? new window.MutationObserver((records) => {
          if (records.some((record) => record.type === "attributes"
            ? record.target === target || hasContent(record.target)
            : [...record.addedNodes, ...record.removedNodes].some(hasContent))) discover();
        }) : null;
        observer?.observe(document.body, { subtree: true, childList: true, attributes: true,
          attributeFilter: ["data-conversation-session", "hidden", "aria-hidden"] });
        this.syncChatAppearance = () => {
          const first = this.chatAppearanceEnabled() ? target?.querySelector?.(flowSelector) : null;
          const next = first?.closest(selector) === target ? first : null;
          if (column !== next) {
            if (column) { column.style?.removeProperty("--dshsg-chat-plate"); column.removeAttribute?.("data-dshsg-chat-plate"); resize.unobserve?.(column); }
            column = next;
            if (column) resize.observe(column);
          }
          this.applyChatAppearance(column);
        };
        this.syncConversationAnchor = () => { discover(); measure(); };
        this.schedulePortraitLayout = schedule;
        const onTransition = event => {
          if (target && event.target.contains(target)) schedule();
        };
        document.addEventListener("transitionend", onTransition, true);
        window.addEventListener?.("resize", schedule);
        discover();
        return () => {
          stopped = true; resize.disconnect(); observer?.disconnect();
          if (frame !== null) cancelAnimationFrame(frame);
          window.removeEventListener?.("resize", schedule);
          document.removeEventListener("transitionend", onTransition, true);
          if (column) { column.style?.removeProperty("--dshsg-chat-plate"); column.removeAttribute?.("data-dshsg-chat-plate"); }
          this.applyChatAppearance(null);
          this.syncChatAppearance = null;
          this.syncConversationAnchor = null;
          this.schedulePortraitLayout = null;
          this.conversationBounds = null;
          this.portraitMotion.setHidden("viewport-stage", false);
        };
      }

      syncPortraitLife() {
        const base = this.portraitMotion.image, group = this.currentGroup;
        const image = base?.portraitExpression;
        const prefs = this.state.portraitTiming?.[group?.id];
        const gaze = prefs?.gaze !== false, idle = prefs?.idle !== false;
        const pair = image?.parentNode, rig = group?.portraitRig;
        const visible = supportsPortraitRig(group) && base?.dataset.group === group.id
          && imageMatchesRig(image, rig) && pair?.dataset.portraitPair
          && image.style.opacity !== "0"
          && !document.hidden && !this.portraitMotion.hidden && !this.reduceMotion?.matches;
        if (this.entrance) {
          if (!visible || this.entrance.image !== image || this.entrance.rig !== rig || prefs?.entrance === false) this.entrance.stop();
          return;
        }
        if (this.entrancePending && base?.classList.contains("is-front")) {
          this.entrancePending = false;
          if (visible && rig.opening && prefs?.entrance !== false && imageMatchesRig(base, rig)
            && !document.querySelector('dialog[open],[aria-modal="true"],.dshsg-page')) {
            try {
              const stop = playEntrance(this, image, this.renderedPortrait?.file, () => {
                this.entrance = null;
                this.syncPortraitLife();
              });
              if (stop) {
                this.entrance = { image, stop, rig };
                return;
              }
            } catch (error) {
              console.warn("无法创建立绘开场，保留原立绘", error);
            }
          }
          window.__dshsgEntrance?.stop();
        }
        const tail = visible && rig.appendage && prefs?.tail !== false && imageMatchesRig(base, rig);
        if (!tail || this.tail?.base !== base || this.tail.idle !== idle || this.tail.rig !== rig) {
          this.tail?.stop();
          this.tail = null;
          if (tail) {
            try { this.tail = animateTail(this, base, idle); }
            catch (error) { console.warn("无法启用尾鳍动作，保留原立绘", error); }
          }
        }
        const active = visible && !!rig.eyes && (gaze || idle);
        const previous = this.portraitLife;
        if (active && previous?.image === image && previous.idle === idle && previous.gaze === gaze && previous.rig === rig) return;
        previous?.stop?.();
        if (!active || previous?.pair !== pair) previous?.pair.classList.remove("dshsg-breath");
        this.portraitLife = null;
        if (!active) return;
        pair.classList.toggle("dshsg-breath", idle);
        this.portraitLife = { pair, image, gaze, idle, rig };
        try {
          if (rig.eyes) this.portraitLife.stop = followEyes(this, image, this.renderedPortrait?.file, { gaze, idle });
        } catch (error) {
          console.warn("无法启用眼部动作，保留原立绘", error);
        }
      }

      /** 只旁听真实点击，不接管鼠标事件；负层级人物仍可在空白处被点击。 */
      attachPortraitClicks() {
        const cache = new WeakMap();
        const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
        this.reduceMotion = preference;
        this.entrancePending = !!window.__dshsgEntrance && !document.hidden && !preference?.matches;
        const skipStartup = () => { this.entrancePending = false; };
        const reduceMotion = () => {
          if (document.hidden || preference?.matches) skipStartup();
          if (preference?.matches) this.portraitMotion.cancelEffects();
          this.syncPortraitLife();
        };
        preference?.addEventListener?.("change", reduceMotion);
        document.addEventListener("visibilitychange", reduceMotion);
        let down = null;
        const pointerDown = (event) => {
          skipStartup();
          down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
        };
        const cancel = () => { down = null; };
        const click = (event) => {
          const start = down; down = null;
          const image = this.portraitMotion.image;
          if (this.disposed || !start || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey
            || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5 || this.portraitMotion.hidden
            || !image?.isConnected || image.dataset.group !== this.activeGroupId || !image.classList.contains("is-front")) return;
          // RC.1 让聊天滚动区可程序聚焦。只豁免主聊天列的直接容器，仍检查内外的真实控件。
          if (event.target.closest?.('a,button,input,textarea,select,label,summary,[tabindex]:not(div[tabindex="-1"]:has(> [data-chat-flow]:not([data-step-process-content]))),[contenteditable]:not([contenteditable="false"]),[role="button"],[role="slider"],[role="menu"],[role="dialog"],[role="tab"],[role="combobox"],[role="textbox"],[role="checkbox"],[role="switch"],[role="menuitem"],[role="option"],[role="treeitem"],[data-sidebar-right-session],p,pre,code,li,table,h1,h2,h3,h4,h5,h6,.dshsg-card')
            || document.querySelector('dialog[open],[aria-modal="true"]')) return;
          // 人物在负层级；不透明的侧栏／内容卡片会遮住它，不能仅按 PNG 边界命中。
          if (typeof getComputedStyle === "function") {
            for (let node = event.target; node && node !== document.body; node = node.parentElement) {
              if ((rgbColor(getComputedStyle(node).backgroundColor)?.[3] ?? 0) >= 1) return;
            }
          }
          const mask = this.chatMaskStops;
          if (mask) {
            const x = event.clientX - this.layers.character.getBoundingClientRect().left;
            const depth = Math.min(x - mask.l, mask.r - x);
            if (mask.alpha === 0 && depth >= mask.f) return;
          }
          if (this.tail?.click(event.clientX, event.clientY)) return;
          // 底图与当前已揭示表情的 Alpha 取并集；不纳入待加载或已退场的差分。
          const candidates = image.dataset.baseUrl ? [image, image.portraitExpression] : [image];
          if (candidates.some(candidate => candidate?.isConnected && candidate.parentNode === image.parentNode
            && candidate.dataset.group === this.activeGroupId && candidate.classList.contains("is-front")
            && (typeof getComputedStyle !== "function" || Number(getComputedStyle(candidate).opacity) >= .05)
            && portraitPixelHit(candidate, event.clientX, event.clientY, cache))) this.handlePortraitClick();
        };
        document.addEventListener?.("pointerdown", pointerDown, { capture: true, passive: true });
        document.addEventListener("keydown", skipStartup, { capture: true, once: true });
        document.addEventListener?.("pointercancel", cancel, { capture: true, passive: true });
        document.addEventListener?.("click", click, { capture: true, passive: true });
        return () => {
          preference?.removeEventListener?.("change", reduceMotion);
          document.removeEventListener("visibilitychange", reduceMotion);
          document.removeEventListener?.("pointerdown", pointerDown, true);
          document.removeEventListener("keydown", skipStartup, true);
          document.removeEventListener?.("pointercancel", cancel, true);
          document.removeEventListener?.("click", click, true);
        };
      }

      useAbnormalHeadpat(sessionId) {
        return this.activeGroupId === ABNORMAL_HEADPAT_GROUP && !!sessionId && this.abnormalHeadpatSession === sessionId
          && this.followRunning !== true && resolveFile(ABNORMAL_HEADPAT_EXPRESSION, this.currentGroup?.characters).ok;
      }

      handlePortraitClick() {
        const group = this.currentGroup;
        if (!group?.characters?.length || this.disposed || !this.bindingReady || this.state.enabled === false || this.portraitMotion.hidden) return;
        if (this.clickInteraction && Date.now() >= this.clickInteraction.deadline) this.endClickInteraction(true);
        const count = this.portraitClicks.hit();
        const roundId = this.portraitClicks.context?.roundId;
        if (this.clickPoolRound?.id !== roundId) this.clickPoolRound = { id: roundId, choices: new Map() };
        const config = this.portraitClicks.context?.abnormalHeadpat
          ? abnormalHeadpatConfig(resolveFile(ABNORMAL_HEADPAT_EXPRESSION, group.characters).file, count)
          : group.interactions?.click;
        const tier = config?.tiers.find((item) => item.maxClicks === null || count <= item.maxClicks);
        const files = tier && (tier.files ?? [tier.file]);
        if (!Array.isArray(files) || !files.length || files.some(file => !group.characters.includes(file))) {
          this.portraitMotion.play("shake"); return count;
        }
        if (!this.clickInteraction) {
          this.commitManual();
          this.supersedeScene();
          clearTimeout(this.activityTimer); this.activityTimer = null;
          // 闲置恢复可能仍在解码；不能把上一轮残留的临时表情当成新基线。
          const original = this.renderedPortrait?.group === group.id && this.renderedPortrait.source !== "interaction"
            ? this.renderedPortrait : this.pictureFor(this.frame);
          this.clickInteraction = { group: group.id, sessionId: this.sessionId(), original,
            fadeMs: this.portraitFadeFor(group.id, config.fadeMs), timer: null, serial: 0, deadline: 0 };
        }
        const interaction = this.clickInteraction;
        const tierIndex = config.tiers.indexOf(tier);
        const pool = this.clickPoolRound.choices;
        if (!pool.has(tierIndex)) {
          const key = JSON.stringify([group.id, tierIndex]);
          let choices = files;
          const previous = this.clickPoolHistory.get(key);
          if (choices.length > 1 && choices.includes(previous)) choices = choices.filter(file => file !== previous);
          if (choices.length > 1 && choices.includes(interaction.original?.file)) choices = choices.filter(file => file !== interaction.original.file);
          const file = choices.length === 1 ? choices[0] : choices[Math.floor(Math.random() * choices.length)];
          pool.set(tierIndex, file);
          if (tier.files) {
            this.clickPoolHistory.delete(key);
            this.clickPoolHistory.set(key, file);
            while (this.clickPoolHistory.size > 64) this.clickPoolHistory.delete(this.clickPoolHistory.keys().next().value);
          }
        }
        clearTimeout(interaction.timer);
        interaction.deadline = Date.now() + config.holdMs;
        const serial = ++interaction.serial;
        interaction.timer = setTimeout(() => {
          if (this.clickInteraction === interaction && interaction.serial === serial) this.endClickInteraction(true);
        }, config.holdMs);
        this.setFrame(group.characters.indexOf(pool.get(tierIndex)), { source: "interaction", fadeMs: interaction.fadeMs, preserveMotion: true });
        this.portraitMotion.play(tier.motion, { policy: "replace" });
        return count;
      }

      endClickInteraction(restore) {
        const interaction = this.clickInteraction;
        this.clickInteraction = null;
        clearTimeout(interaction?.timer);
        if (!restore) this.portraitClicks.reset(false);
        else if (Date.now() - this.portraitClicks.lastAt >= PORTRAIT_CLICK_IDLE_MS) this.portraitClicks.finish();
        if (!restore || !interaction || this.disposed || this.activeGroupId !== interaction.group
          || this.sessionId() !== interaction.sessionId) return;
        const frame = this.currentGroup?.characters.indexOf(interaction.original?.file) ?? -1;
        if (frame >= 0) this.setFrame(frame, { source: "interaction-restore", role: interaction.original.role,
          fadeMs: interaction.fadeMs });
        this.applyAutomatic();
      }

      setCatalogError(error) {
        if (typeof error !== "string" || error === this.catalogError) return;
        this.catalogError = error;
        this.emit();
      }

      cancelHeadpats(stale) {
        for (const [id, item] of this.headpatPending) {
          if (!stale(item.round)) continue;
          this.headpatPending.delete(id);
          clearTimeout(item.retry);
          item.abort?.abort();
        }
      }

      queueHeadpatReport(round) {
        if (this.disposed || round.count <= 5 || !round.sessionId || !round.group) return;
        if (this.headpatPending.size >= 32) {
          this.headpatError = "摸头回报等待队列已满，本轮未投递。";
          console.warn("[dsh-skin-groups] " + this.headpatError);
          return;
        }
        const item = { round, attempts: 0, retry: null, abort: null };
        this.headpatPending.set(round.roundId, item);
        void this.sendHeadpatReport(item);
      }

      async sendHeadpatReport(item) {
        const key = item.round.roundId;
        if (this.disposed || this.headpatPending.get(key) !== item) return;
        item.attempts++;
        const abort = new AbortController();
        item.abort = abort;
        const timeout = setTimeout(() => abort.abort(), 5000);
        let result;
        try {
          const response = await fetch(API + "/headpat/report", { method: "POST",
            headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.round), signal: abort.signal });
          result = JSON.parse(await response.text());
          if (!result || typeof result !== "object") throw new Error("Invalid headpat report response");
          if (!response.ok && response.status >= 500) result = { ...result, retryable: true };
        } catch {
          result = { retryable: true, message: "摸头回报连接失败或未收到投递确认" };
        } finally {
          clearTimeout(timeout);
          item.abort = null;
        }
        if (this.disposed || this.headpatPending.get(key) !== item) return;
        if (result.delivered === true || result.code === "inactive_skin_group") {
          this.headpatPending.delete(key); this.headpatError = ""; this.emit(); return;
        }
        if (result.retryable && item.attempts < 3) {
          item.retry = setTimeout(() => { item.retry = null; void this.sendHeadpatReport(item); }, item.attempts * 1000);
          return;
        }
        this.headpatPending.delete(key);
        this.headpatError = result.message || "摸头回报未能投递，本轮已停止重试。";
        console.warn("[dsh-skin-groups] " + this.headpatError);
        this.emit();
      }

      mountBackdrop() {
        if (this.backdrop !== null) return;
        const root = document.createElement("div");
        root.className = "dshsg-backdrop";
        root.dataset.plugin = PACKAGE_ID;
        root.setAttribute("aria-hidden", "true");
        root.style.opacity = "0";
        root.style.transition = "opacity 600ms ease-in-out";

        // 每类一个**容器**，图按切换顺序往里追加：
        //   新立绘插在最前（下层兜底），新背景追加在最后（上层淡入）；
        //   同层里 DOM 顺序决定绘制顺序，旧立绘因此覆盖在新图上淡出。
        //   旧图**不立刻卸载**，留到淡出结束（600ms / 1000ms）再移除，
        //   这样淡出全程都有图可看（2026-10-21 用户要求）。
        //
        // 为什么还要容器包裹层：背景与立绘若在同一平面，后加的背景图会盖住立绘。
        // 两个包裹层各自建立层叠上下文，固定「背景 0 < 立绘 1 < 遮罩 5」。
        //
        // 2026-10-21 追加「模糊层」：必须夹在**背景之上、立绘之下**，
        // 且必须是独立的 backdrop-filter 元素，不能把 filter 挂在背景层自己身上。
        // 原因（原型实测）：挂 filter 会让该层四周出现半透明缝（品红诊断 magenta=0.62），
        // 而独立层把这条缝消到 0.09 以下，同时立绘保持不糊。
        const bgLayer = document.createElement("div");
        bgLayer.className = "dshsg-backdrop__layer dshsg-backdrop__layer--background";

        const blurLayer = document.createElement("div");
        blurLayer.className = "dshsg-backdrop__blur";

        const veilLayer = document.createElement("div");
        veilLayer.className = "dshsg-backdrop__veils";
        const veil = document.createElement("div");
        veil.className = "dshsg-backdrop__veil";
        veilLayer.append(veil);

        const chLayer = document.createElement("div");
        chLayer.className = "dshsg-backdrop__layer dshsg-backdrop__layer--character";

        root.append(bgLayer, blurLayer, veilLayer, chLayer);
        document.body.prepend(root);
        // 让 body 建立层叠上下文，并允许内容层透出背景
        document.body.classList.add("dshsg-on");
        // 应用已保存的遮罩参数（浓度 / 位移 / 羽化）与背景模糊
        this.veil = veil;
        this.blurLayer = blurLayer;
        this.applyVeilVars();
        this.applyBlurVars();

        this.backdrop = root;
        this.layers = { background: bgLayer, character: chLayer };
        this.applyBackgroundVars();
        this.portraitMotion.mount(chLayer);
        this.syncConversationAnchor?.();
        this.imageTokens = { background: this.imageTokens.background + 1, character: this.imageTokens.character + 1 };
        this.currentUrls = { background: null, character: null };
        this.pendingUrls = { background: null, character: null };
      }

      revealBackdrop() {
        if (!this.backdrop) return;
        void this.backdrop.offsetWidth;
        this.backdrop.style.opacity = "1";
      }

      unmountBackdrop() {
        const root = this.backdrop;
        if (!root) return;
        this.backdrop = null;
        this.portraitMotion.detach();
        this.syncPortraitLife();
        this.closedEyes = null;
        this.releaseBackdrop(root);
        this.veil = null;
        this.blurLayer = null;
        this.layers = { background: null, character: null };
        // Never reuse a token held by an earlier load/decode.
        this.imageTokens.background += 1;
        this.imageTokens.character += 1;
        this.currentUrls = { background: null, character: null };
        this.pendingUrls = { background: null, character: null };
      }

      releaseBackdrop(root) {
        const cleanup = () => {
          root.remove(); this.retiringRoots.delete(root);
          if (!this.backdrop && this.retiringRoots.size === 0) document.body.classList.remove("dshsg-on");
        };
        if (this.disposed || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) { cleanup(); return; }
        // 保留底色、遮罩及层叠上下文，防止权限已关闭时退场画面提前被遮掉。
        const page = this.rgbCurrent?.["--dshsg-page"];
        let retiredColor = page ? rgbText(page) : "";
        if (!retiredColor && typeof getComputedStyle === "function") {
          try { retiredColor = getComputedStyle(root).backgroundColor; } catch { /* Detached frame */ }
        }
        retiredColor ||= document.body.style.getPropertyValue?.("--dshsg-page");
        if (retiredColor) root.style.setProperty("--dshsg-page", retiredColor);
        for (const image of this.layers.character?.children ?? []) { image.style.filter = "none"; image.classList.remove("is-front"); }
        for (const image of this.layers.background?.children ?? []) image.classList.remove("is-front");
        root.style.transition = "opacity 1000ms ease-in-out";
        root.style.opacity = "0";
        while (this.retiringRoots.size >= 2) {
          const [old, timer] = this.retiringRoots.entries().next().value;
          clearTimeout(timer); old.remove(); this.retiringRoots.delete(old);
        }
        const timer = setTimeout(cleanup, 1050);
        this.retiringRoots.set(root, timer);
      }

      layoutImage(image, layout = this.currentPortraitLayout) {
        if (!layout) return;
        image.portraitLayout = layout;
        image.dataset.flipped = layout.direction === -1 ? "true" : "false";
        image.style.setProperty("--dshsg-character-scale", String(layout.scale));
        image.style.setProperty("--dshsg-character-offset-x", `${layout.offsetX}px`);
        image.style.setProperty("--dshsg-character-offset-y", `${layout.offsetY}px`);
      }

      layoutPortraitLayer(layer, layout = this.currentPortraitLayout) {
        if (layer.dataset.layoutFrozen === "true") return;
        if (layer.dataset.portraitPair === "true") {
          const base = layer.portraitBase;
          this.layoutImage(base, layout);
          if (base.portraitExpression) this.layoutImage(base.portraitExpression, layout);
          for (const anchor of layer.querySelectorAll(".dshsg-eye-anchor,.dshsg-tail-anchor")) this.layoutImage(anchor, layout);
        } else this.layoutImage(layer, layout);
      }

      revealPortraitUnderlay(...images) {
        for (const image of images) {
          image.style.transition = "none";
          image.classList.add("is-front");
        }
        void images[0].offsetWidth;
        for (const image of images) image.style.transition = "";
      }

      fadePreviousExpression(pair, base, expression, fadeMs) {
        // 组容器仍负责跨组透明度。组内先显示新画面，再单独淡出旧完整画面。
        const oldBase = pair.portraitBase;
        const oldExpression = oldBase.portraitExpression;
        const outgoing = document.createElement("div");
        outgoing.className = "dshsg-backdrop__retiring-expression";
        outgoing.dataset.retiringExpression = "true";
        outgoing.style.setProperty("--dshsg-fade-character", `${fadeMs}ms`);
        outgoing.classList.add("is-front");
        oldBase.remove();
        oldExpression.remove();
        oldBase.style.filter = "none";
        outgoing.append(oldBase, oldExpression);
        // 连续切换时，已经在淡出的更早画面继续留在最上层。
        pair.prepend(outgoing);
        base.remove();
        expression.remove();
        pair.append(base, expression);
        pair.portraitBase = base;
        this.revealPortraitUnderlay(base, expression);
        outgoing.classList.remove("is-front");
        return outgoing;
      }

      /**
       * 换图：组内立绘默认在下层兜底，跨组立绘与背景交叉淡化。
       *
       * 规则：
       *   1. 每次切换新建 <img>：立绘插在容器最前（下层），背景追加在最后（上层）；
       *   2. 加载／解码完成时：揭示新图，开始淡出旧图；跨侧遮罩同时过渡；
       *   3. 旧图在过渡跑完后再 remove（同会话立绘 50ms、上下文切换 600ms / 背景 1000ms）；
       *   4. 旧立绘开始淡出时立即移除 drop-shadow，避免与新图阴影叠加；
       *   5. 卸载定时器从**加载完成**开始计时 —— 图片加载比淡化慢时旧图不会被提前删掉；
       *   6. 加载失败只清掉这一张与 pending 标记，保留旧图，且允许同一 URL 稍后重试。
       */
      setImage(kind, url, options = {}) {
        const host = this.layers?.[kind];
        if (host === undefined || host === null) return;

        if (url === null) {
          this.imageTokens[kind] += 1;
          this.currentUrls[kind] = null;
          this.pendingUrls[kind] = null;
          const exiting = [...(host.children ?? [])];
          for (const child of exiting) { child.classList.remove("is-front"); if (kind === "character") child.style.filter = "none"; }
          if (exiting.length) {
            const timer = setTimeout(() => { this.timers.delete(timer); for (const child of exiting) child.remove(); }, kind === "character" ? 650 : 1050);
            this.timers.add(timer);
          }
          if (kind === "character") {
            this.portraitMotion.setImage(null);
            this.syncPortraitLife();
            this.renderedPortrait = null;
            this.targetPortrait = null;
            this.portraitPhase = "inactive";
            this.queueSceneReport();
          }
          return;
        }
        // 已经是当前显示、或正在加载同一张，都不重复叠加
        if (this.currentUrls[kind] === url) {
          if (this.pendingUrls[kind] !== null) {
            this.imageTokens[kind] += 1;
            this.pendingUrls[kind] = null;
            for (const child of [...(host.children ?? [])]) {
              if (!child.classList.contains("is-front") && child.dataset.retiring !== "true") child.remove();
            }
          }
          if (kind === "character") {
            for (const image of host.children ?? []) if (image.classList.contains("is-front")) {
              image.style.opacity = "";
              if (image.portraitBase?.portraitExpression) image.portraitBase.portraitExpression.style.opacity = "";
              image.dataset.layoutFrozen = "false";
              image.style.removeProperty("--dshsg-conversation-shift-x");
              this.layoutPortraitLayer(image);
            }
            this.portraitMotion.refresh(true);
            this.renderedPortrait = this.targetPortrait;
            this.syncPortraitLife();
            if (this.portraitPhase !== "transitioning") this.portraitPhase = "ready";
            this.finishScene("applied");
            this.queueSceneReport();
            this.portraitConfirmed();
          }
          return;
        }
        if (this.pendingUrls[kind] === url) return;

        if (kind === "character" && !options.preserveMotion) this.portraitMotion.cancelEffects();

        this.pendingUrls[kind] = url;
        if (kind === "character") { this.portraitPhase = "loading"; this.portraitError = ""; this.queueSceneReport(); }
        const token = (this.imageTokens[kind] += 1);
        const first = (host.children?.length ?? 0) === 0;
        const group = this.currentGroup;
        const front = kind === "character" && [...host.children].find(layer => layer.classList.contains("is-front"));
        const frontImage = front && (front.portraitBase ?? front);
        const frontGroup = frontImage && frontImage.dataset.group;
        const changingGroup = !!frontGroup && frontGroup !== this.activeGroupId;
        const changingSide = !!frontImage && frontImage.dataset.flipped !== String(this.currentPortraitLayout?.direction === -1);
        const contextMs = group?.effects?.contextMs ?? PORTRAIT_FADE.context;
        const swapLayer = group?.characterBase && (group.effects?.layerTransition ?? "swap") === "swap";
        const fadeMs = kind !== "character" ? group?.effects?.backgroundMs ?? 1000
          : changingGroup || changingSide ? contextMs || PORTRAIT_FADE.context
          : swapLayer && frontGroup === this.activeGroupId ? this.portraitFadeFor(this.activeGroupId, 0, group)
          : options.fadeMs ?? contextMs;
        const continuingBlend = !group?.characterBase && front?.style?.mixBlendMode === "plus-lighter";
        const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
        const oldLayout = frontImage?.portraitLayout;
        const nextLayout = this.currentPortraitLayout;
        const samePosition = !!oldLayout && !!nextLayout && !changingSide && front.dataset.layoutFrozen !== "true"
          && oldLayout.scale === nextLayout.scale && oldLayout.offsetX === nextLayout.offsetX && oldLayout.offsetY === nextLayout.offsetY;
        const baseUrl = kind === "character" && group?.characterBase
          ? assetUrl(this.activeGroupId, "base", 0, group.assetRevision ?? group.revision ?? 0) : null;
        const expressionUnderlay = swapLayer && fadeMs > 0 && !reducedMotion
          && frontGroup === this.activeGroupId && samePosition && frontImage.dataset.baseUrl === baseUrl;
        const blend = !!front && fadeMs > 0 && !reducedMotion
          && (changingGroup || changingSide || continuingBlend || (swapLayer && !expressionUnderlay));
        const fullTransition = this.currentGroup?.effects?.fullTransition ?? "underlay";
        const layerTransition = this.currentGroup?.effects?.layerTransition ?? "swap";
        const existingPair = !blend && baseUrl && [...host.children].find(layer =>
          layer.dataset.portraitPair === "true" && layer.classList.contains("is-front") && layer.portraitBase.dataset.baseUrl === baseUrl);
        const existingBase = !expressionUnderlay && existingPair?.portraitBase;
        const baseImage = baseUrl ? existingBase || document.createElement("img") : null;
        const superseded = [...(host.children ?? [])].filter(layer => layer !== existingPair && layer.dataset.retiring !== "true");
        const oldExpression = existingBase?.portraitExpression;
        if (oldExpression) oldExpression.style.opacity = "";
        const crossfade = changingGroup || changingSide || (continuingBlend && fadeMs > 0)
          || fullTransition === "crossfade" || superseded.some(layer => layer.dataset.portraitPair === "true");
        const removeShadow = image => { image.style.filter = "none"; };
        let baseReady = Promise.resolve();
        if (baseImage && !existingBase) {
          baseImage.className = "dshsg-backdrop__character";
          baseImage.alt = ""; baseImage.draggable = false;
          baseImage.dataset.group = this.activeGroupId;
          baseImage.dataset.baseUrl = baseUrl;
          baseImage.style.setProperty("--dshsg-fade-character", `${fadeMs}ms`);
          this.layoutImage(baseImage);
          baseReady = new Promise((resolve, reject) => {
            baseImage.onload = () => {
              if (typeof baseImage.decode === "function") baseImage.decode().then(resolve, resolve);
              else resolve();
            };
            baseImage.onerror = () => reject(new Error("角色底图加载失败，保留先前已显示的立绘"));
          });
          // 立即处理拒绝，避免表情图片仍在下载时出现未处理的 Promise rejection。
          baseReady.catch(() => {});
          host.prepend(baseImage);
          baseImage.src = baseUrl;
          // 和常态立绘一起请求闭眼补片，避免会话恢复时才排队加载。
          if (this.entrancePending && window.__dshsgEntrance && group.portraitRig?.eyes?.openingClosedOn
            && this.targetPortrait?.file === group.portraitRig.eyes.openingClosedOn) void closedEyePixels(this);
        }

        const img = document.createElement("img");
        img.className = kind === "background"
          ? "dshsg-backdrop__background"
          : "dshsg-backdrop__character";
        img.alt = "";
        img.draggable = false;
        if (kind === "background") img.style.transition = `opacity ${fadeMs}ms ease-in-out`;
        if (kind === "character") {
          img.dataset.group = this.activeGroupId;
          if (baseImage) {
            img.dataset.expression = "true";
            img.style.filter = "none";
            img.style.zIndex = "1";
          }
          img.style.setProperty("--dshsg-fade-character", `${fadeMs}ms`);
          this.layoutImage(img);
        }

        const reveal = (afterFade = false) => {
          if (this.imageTokens[kind] !== token) {
            img.remove?.(); // 已被更新的切换取代
            if (baseImage && !existingBase) baseImage.remove();
            return;
          }
          if (baseImage && existingBase && layerTransition === "fade-through" && !afterFade && fadeMs > 0
            && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
            if (oldExpression?.classList.contains("is-front")) {
              oldExpression.style.transition = "";
              oldExpression.style.setProperty("--dshsg-fade-character", `${fadeMs}ms`);
              oldExpression.style.opacity = "0";
              this.syncPortraitLife();
              const timer = setTimeout(() => { this.timers.delete(timer); reveal(true); }, fadeMs);
              this.timers.add(timer); return;
            }
          }
          if (kind === "character") {
            const source = this.targetPortrait?.source;
            const command = this.sceneCommand;
            if (source === "agent" && command?.catalogRevision && this.sceneAck?.rev !== command.rev
              && (!this.bindingReady || command.sessionId !== this.sessionId() || command.catalogGroup !== this.activeGroupId
                || command.catalogRevision !== this.currentGroup?.catalogRevision)) {
              return fail("catalog_changed", "加载期间立绘目录发生变化，未显示新立绘。");
            }
            if (source === "agent" || source === "system") {
              if (this.state.enabled === false) return fail("disabled", "设置中的皮肤组总开关已关闭，未显示新立绘");
              if (this.state.locked === true) return fail("locked", "设置中的立绘全局锁定已开启，未显示新立绘");
              if (source === "agent" && this.state.allowAgentSwitch === false) return fail("agent_switch_disabled", "设置中的「允许 Agent 切换」已关闭，未显示新立绘");
            }
          }
          this.pendingUrls[kind] = null;
          this.currentUrls[kind] = url;
          this.revealBackdrop();
          if (kind === "character") {
            if (this.veil?.dataset.flipped !== img.dataset.flipped) this.applyVeilVars(fadeMs);
            if (baseImage) baseImage.portraitExpression = img;
            this.portraitMotion.setImage(baseImage || img, { preserveEffects: options.preserveMotion === true });
            this.schedulePortraitLayout?.();
            this.portraitMotion.refresh(true);
            this.renderedPortrait = this.targetPortrait;
            this.portraitPhase = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "ready" : "transitioning";
            this.finishScene("applied");
            this.queueSceneReport();
            this.portraitConfirmed();
          }

          let incoming = img;
          let outgoingExpression;
          if (baseImage) {
            if (expressionUnderlay) {
              outgoingExpression = this.fadePreviousExpression(existingPair, baseImage, img, fadeMs);
            } else if (existingPair) {
              if (layerTransition === "swap") {
                for (const child of [...existingPair.children]) if (child.dataset.retiringExpression === "true") child.remove();
              }
              oldExpression?.remove();
              img.remove(); existingPair.append(img);
              if (layerTransition === "swap") { img.style.transition = "none"; img.classList.add("is-front"); }
            } else {
              // 先合成底图和差分，再淡化整组，避免半透明底图露出矩形补丁。
              const pair = document.createElement("div");
              pair.className = "dshsg-backdrop__portrait-pair";
              pair.dataset.portraitPair = "true";
              pair.portraitBase = baseImage;
              pair.style.setProperty("--dshsg-fade-character", `${fadeMs}ms`);
              baseImage.remove(); img.remove();
              pair.append(baseImage, img);
              host.prepend(pair);
              baseImage.style.transition = "none";
              img.style.transition = "none";
              baseImage.classList.add("is-front");
              img.classList.add("is-front");
              void pair.offsetWidth;
              pair.classList.add("is-front");
              incoming = pair;
            }
          }
          if (kind === "character" && !first && !baseImage && !crossfade) {
            // 有旧图时，新立绘立即在底层兜底；首次启用走正常淡入。
            this.revealPortraitUnderlay(img);
          }

          // 快速切回时，已经开始退场的图由原计时器清理，继续从当前透明度淡出。
          if (blend && !existingPair) {
            front.style.mixBlendMode = "plus-lighter";
            incoming.style.mixBlendMode = "plus-lighter";
          }
          for (const old of superseded) {
            if (kind === "background") old.style.transition = `opacity ${fadeMs}ms ease-in-out`;
            if (!baseImage && kind === "character" && fullTransition === "swap" && !crossfade) { old.remove(); continue; }
            if (kind === "character") {
              old.style.setProperty("--dshsg-fade-character", `${fadeMs}ms`);
              if (!blend || old !== front) removeShadow(old);
              old.dataset.layoutFrozen = "true";
              if (old === front || old.dataset.portraitPair === "true") old.dataset.retiring = "true";
            }
            old.classList.remove("is-front");
          }
          if (kind !== "character" || first || baseImage || crossfade) { void img.offsetWidth; img.classList.add("is-front"); }
          if (kind === "character") this.syncPortraitLife();

          // 从**现在**（加载完成）开始计时，等过渡跑完再卸载旧图
          const timer = setTimeout(() => {
            this.timers.delete(timer);
            outgoingExpression?.remove();
            for (const old of superseded) {
              if (old.parentNode === host) old.remove();
            }
            if (kind === "character") {
              const remaining = [...host.children].filter(layer => layer.style.mixBlendMode === "plus-lighter");
              if (remaining.length === 1) remaining[0].style.mixBlendMode = "";
            }
            if (kind === "character" && this.imageTokens[kind] === token) {
              this.portraitPhase = "ready";
              this.queueSceneReport();
            }
          }, fadeMs + 50);
          this.timers.add(timer);
        };

        const fail = (code = "image_load_failed", message = "立绘图片加载失败，保留先前已显示的图片") => {
          if (this.imageTokens[kind] !== token) return;
          // 坏图不进容器，旧图原地保留；清 pending 以便同一 URL 之后能重试
          this.pendingUrls[kind] = null;
          img.remove?.();
          if (baseImage && !existingBase) baseImage.remove();
          if (oldExpression) {
            oldExpression.style.opacity = "";
            this.syncPortraitLife();
          }
          if (kind === "character") {
            if (this.entrancePending) {
              this.entrancePending = false;
              window.__dshsgEntrance?.stop();
            }
            if (this.pendingManual?.file === this.targetPortrait?.file) this.pendingManual = null;
            this.portraitPhase = "error";
            this.portraitError = message;
            this.finishScene("rejected", code, message);
            this.queueSceneReport();
          }
        };

        // onload/onerror 都可能与 decode 各触发一次，只认第一次
        let settled = false;
        const settle = (fn) => {
          if (settled) return;
          settled = true;
          fn();
        };
        img.onload = () => {
          // 大图（1–9MB PNG）首次解码在主线程，不等它解完就淡入会掉帧；
          // decode() 失败（极少见）照样揭示，不能卡死。
          const decoded = typeof img.decode === "function" ? img.decode().catch(() => {}) : Promise.resolve();
          if (baseImage) Promise.all([decoded, baseReady]).then(() => {
            if (img.naturalWidth !== baseImage.naturalWidth || img.naturalHeight !== baseImage.naturalHeight) {
              settle(() => fail("image_size_mismatch", "表情差分与底图画布尺寸不一致，保留先前已显示的立绘"));
            } else settle(reveal);
          }, () => settle(() => fail("image_load_failed", "角色底图加载失败，保留先前已显示的立绘")));
          else if (typeof img.decode === "function") decoded.then(() => settle(reveal));
          else settle(reveal);
        };
        img.onerror = () => settle(fail);
        if (kind === "character") host.prepend?.(img);
        else host.append?.(img);
        // 关键：先把「插入后的 opacity:0」提交给样式系统。
        // 否则图片命中缓存时 onload 与插入同一帧到达，浏览器会把 0 → 1
        // 合并成一次样式计算，背景的淡入过渡就不会执行。
        void img.offsetWidth;
        img.src = url;
      }

      /**
       * 应用立绘位置。
       * 优先级：用户在设置页的覆盖 > manifest 里声明的 presentation > 默认值。
       * 每个皮肤组独立保存（不同立绘构图差异很大）。
       */
      layoutDirection(groupId) {
        return this.state.layout?.[groupId]?.flipped === true ? -1 : 1;
      }

      layoutKey(kind, groupId) {
        return this.layoutDirection(groupId) === -1 ? kind + "Flipped" : kind;
      }

      portraitDefaultsFor(groupId, presentation) {
        const defaults = this.groups.find(group => group.id === groupId)?.defaults ?? {};
        const normal = { scale: presentation?.scale ?? 1, offsetY: presentation?.offsetY ?? 0, offsetX: presentation?.offsetX ?? 0, ...defaults.portrait };
        return {
          scale: normal.scale,
          offsetY: normal.offsetY,
          offsetX: this.layoutDirection(groupId) === -1
            ? Math.max(-400, Math.min(400, -normal.offsetX + 200)) : normal.offsetX,
          ...(this.layoutDirection(groupId) === -1 ? defaults.portraitFlipped : {}),
        };
      }

      packageDefault(kind, groupId) {
        const key = ["portrait", "veil", "blur"].includes(kind) ? this.layoutKey(kind, groupId) : kind;
        return this.groups.find(group => group.id === groupId)?.defaults?.[key] ?? {};
      }

      portraitFadeFor(groupId, fallback = PORTRAIT_FADE.withinSession, group = this.groups.find(item => item.id === groupId)) {
        const value = this.state.portraitTiming?.[groupId]?.fadeMs;
        return typeof value === "number" && Number.isFinite(value)
          ? Math.max(0, Math.min(MAX_PORTRAIT_FADE_MS, Math.round(value)))
          : group?.characterBase && (group.effects?.layerTransition ?? "swap") === "swap" ? 0 : fallback;
      }

      async setPortraitFade(groupId, fadeMs) {
        if (groupId === "") return;
        if (!Number.isInteger(fadeMs) || fadeMs < 0 || fadeMs > MAX_PORTRAIT_FADE_MS) {
          throw new Error("请输入 0–60000 ms 的整数");
        }
        await this.saveState({ portraitTiming: { [groupId]: { fadeMs } } });
      }

      async setLayoutFlipped(groupId, flipped) {
        if (groupId === "") return;
        const before = this.layoutDirection(groupId);
        if ((before === -1) === flipped) return;
        const group = this.groups.find((item) => item.id === groupId);
        if (group === undefined) return;
        // 一次提交保存离开模式的可见值（包含草稿）和新的开关状态。
        const portrait = this.draftFor("portrait", groupId) ?? this.portraitFor(groupId, group.presentation);
        const veil = this.draftFor("veil", groupId) ?? this.veilFor(groupId);
        const blur = this.draftFor("blur", groupId)?.amount ?? this.blurFor(groupId);
        const patch = {
          layout: { [groupId]: { flipped } },
          [this.layoutKey("portrait", groupId)]: { [groupId]: {
            scale: portrait.scale, offsetY: portrait.offsetY, offsetX: portrait.offsetX,
          } },
          [this.layoutKey("veil", groupId)]: { [groupId]: {
            strength: veil.strength, shift: veil.shift, feather: veil.feather,
          } },
          [this.layoutKey("blur", groupId)]: { [groupId]: { amount: blur } },
        };
        // 有反转位置记录即已初始化；以后只读取那套值，不再累计 +200。
        if (flipped && this.state.portraitFlipped?.[groupId] === undefined) {
          patch.portraitFlipped = { [groupId]: {
            scale: portrait.scale, offsetY: portrait.offsetY,
            offsetX: Math.max(-400, Math.min(400, -portrait.offsetX + 200)),
          } };
          patch.veilFlipped = { [groupId]: { strength: veil.strength, shift: -veil.shift, feather: veil.feather } };
          patch.blurFlipped = { [groupId]: { amount: blur } };
        }
        await this.saveState(patch);
        if (this.disposed || groupId !== this.activeGroupId) return;
        this.localVeil = undefined;
        this.localShift = undefined;
        this.localFeather = undefined;
        this.localBlur = undefined;
        this.drafts = { ...this.drafts, veil: null, blur: null, portrait: null };
        this.applyPresentation(this.currentGroup?.presentation);
        this.applyVeilVars();
        this.applyBlurVars();
        this.emit();
      }

      portraitFor(groupId, presentation) {
        const override = (groupId !== "" && this.state.portrait?.[groupId]) || {};
        const flipped = this.layoutDirection(groupId) === -1;
        const offsetX = override.offsetX ?? presentation?.offsetX ?? 0;
        const legacy = {
          scale: override.scale ?? presentation?.scale ?? 1,
          offsetY: override.offsetY ?? presentation?.offsetY ?? 0,
          offsetX: flipped ? Math.max(-400, Math.min(400, -offsetX + 200)) : offsetX,
        };
        // 尚无反转记录的旧配置也只从原坐标计算一次补偿；有记录后直接读独立值。
        return flipped
          ? { ...legacy, ...this.state.portraitFlipped?.[groupId] } : legacy;
      }

      applyPresentation(presentation) {
        if (this.backdrop === null) return;
        this.schedulePortraitLayout?.();
        if (this.layoutDirection(this.activeGroupId) === -1) this.backdrop.classList.add("is-flipped");
        else this.backdrop.classList.remove("is-flipped");
        const { scale, offsetY, offsetX } = this.portraitFor(this.activeGroupId, presentation);
        this.currentPortraitLayout = { scale, offsetY, offsetX, direction: this.layoutDirection(this.activeGroupId) };
        this.backdrop.style.setProperty("--dshsg-character-scale", String(scale));
        this.backdrop.style.setProperty("--dshsg-character-offset-y", `${offsetY}px`);
        this.backdrop.style.setProperty("--dshsg-character-offset-x", `${offsetX}px`);
        for (const layer of this.layers.character?.children ?? []) this.layoutPortraitLayer(layer);
        this.portraitMotion.refresh(true);
      }

      /** 实时预览立绘位置（不写盘） */
      previewPortrait({ scale, offsetY, offsetX }) {
        if (this.backdrop === null) return;
        this.schedulePortraitLayout?.();
        if (typeof scale === "number") {
          this.backdrop.style.setProperty("--dshsg-character-scale", String(Math.max(0.2, Math.min(2, scale))));
        }
        if (typeof offsetY === "number") {
          this.backdrop.style.setProperty("--dshsg-character-offset-y", `${Math.max(-400, Math.min(400, Math.round(offsetY)))}px`);
        }
        if (typeof offsetX === "number") {
          this.backdrop.style.setProperty("--dshsg-character-offset-x", `${Math.max(-400, Math.min(400, Math.round(offsetX)))}px`);
        }
        const layout = { ...(this.currentPortraitLayout ?? this.portraitFor(this.activeGroupId, this.currentGroup?.presentation)),
          ...(typeof scale === "number" ? { scale: Math.max(0.2, Math.min(2, scale)) } : {}),
          ...(typeof offsetY === "number" ? { offsetY: Math.max(-400, Math.min(400, Math.round(offsetY))) } : {}),
          ...(typeof offsetX === "number" ? { offsetX: Math.max(-400, Math.min(400, Math.round(offsetX))) } : {}),
          direction: this.layoutDirection(this.activeGroupId) };
        this.currentPortraitLayout = layout;
        for (const layer of this.layers.character?.children ?? []) this.layoutPortraitLayer(layer, layout);
        this.portraitMotion.refresh(true);
      }

      /** 保存某个皮肤组当前模式的立绘位置覆盖 */
      async setPortrait(groupId, patch) {
        if (groupId === "") return;
        const key = this.layoutKey("portrait", groupId);
        const draft = this.draftFor("portrait", groupId);
        await this.saveState({ [key]: { [groupId]: patch } });
        if (this.disposed || groupId !== this.activeGroupId || this.layoutKey("portrait", groupId) !== key) return;
        if (!this.clearSavedDraft("portrait", draft)) return;
        this.applyPresentation(this.currentGroup?.presentation);
        this.emit();
      }

      cancelPaletteRequest() {
        this.paletteSequence++;
        this.paletteAbort?.abort();
        this.paletteAbort = null;
      }

      /** 派生计算只在 Host 保留一份；预览接口不写入皮肤文件。 */
      async previewPalette(groupId, theme) {
        if (this.disposed || groupId !== this.activeGroupId || groupId === "") return;
        this.cancelPaletteRequest();
        const sequence = this.paletteSequence;
        const abort = new AbortController();
        this.paletteAbort = abort;
        this.paletteError = "";
        try {
          const data = await api("/palette/preview", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: groupId, theme }), signal: abort.signal,
          });
          if (this.disposed || sequence !== this.paletteSequence || groupId !== this.activeGroupId) return;
          this.palettePreview = { groupId, tokens: data.group.tokens, previewTokens: data.group.previewTokens, palette: data.group.palette };
          this.applyTokens(data.group);
        } catch (error) {
          if (this.disposed || sequence !== this.paletteSequence || error?.name === "AbortError") return;
          this.paletteError = "配色预览失败：" + String(error?.message ?? error);
        } finally {
          if (sequence === this.paletteSequence) { this.paletteAbort = null; this.emit(); }
        }
      }

      discardPalette(scope) {
        if (scope !== undefined && this.currentGroup !== null) {
          const group = this.currentGroup;
          const draft = this.draftFor("palette", group.id);
          const theme = replacePaletteFields(draft?.theme ?? group.palette, group.palette, PALETTE_SCOPE_FIELDS[scope]);
          if (!samePalette(theme, group.palette)) {
            this.setDraft("palette", { groupId: group.id, theme });
            return this.previewPalette(group.id, theme);
          }
        }
        this.cancelPaletteRequest();
        this.palettePreview = null;
        this.paletteError = "";
        this.clearDraft("palette");
        if (this.currentGroup !== null) this.applyTokens(this.currentGroup);
      }

      async savePalette(groupId, theme, scope) {
        if (groupId === "") return;
        const draft = this.draftFor("palette", groupId);
        this.cancelPaletteRequest();
        const data = await api("/palette", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: groupId, theme, ...(scope === undefined ? {} : { scope }) }),
        });
        if (this.disposed) return;
        this.groups = this.groups.map((group) => group.id === groupId ? data.group : group);
        if (this.activeGroupId === groupId) {
          this.currentGroup = data.group;
          if (scope !== undefined) {
            const pending = this.draftFor("palette", groupId);
            // 只确认本次提交的字段，保留其他区域以及请求期间继续编辑的值。
            let remaining = pending?.theme ?? data.group.palette;
            if (pending) {
              remaining = { light: { ...remaining.light }, dark: { ...remaining.dark } };
              for (const mode of ["light", "dark"]) {
                for (const key of PALETTE_SCOPE_FIELDS[scope]) {
                  if (pending.theme[mode][key] !== theme[mode][key]) continue;
                  delete remaining[mode][key];
                  if (Object.hasOwn(data.group.palette[mode], key)) remaining[mode][key] = data.group.palette[mode][key];
                }
              }
            }
            if (!samePalette(remaining, data.group.palette)) {
              this.setDraft("palette", { groupId, theme: remaining });
              await this.previewPalette(groupId, remaining);
              return;
            }
          }
          if (scope !== undefined || this.draftFor("palette", groupId) === null || this.draftFor("palette", groupId) === draft) {
            this.palettePreview = null;
            this.paletteError = "";
            this.clearDraft("palette");
            this.applyTokens(data.group);
          }
        }
        this.emit();
      }

      teardown() {
        this.endClickInteraction(false);
        this.unmountBackdrop();
        if (this.releaseTokens !== null || this.colorGroup !== null) this.applyTokens(null);
        else if (this.disposed) this.cancelColorAnimation();
        document.body.classList.remove("dshsg-active", "dshsg-canvas");
        document.body.style.removeProperty("--dshsg-inline-code-color");
        document.body.style.removeProperty("--dshsg-code-color");
        document.body.classList.remove("dshsg-custom-inline-code", "dshsg-custom-code");
        this.commitManual();
        this.pendingManual = null;
        clearTimeout(this.manualTimer); this.manualTimer = null;
        this.binding = null; this.bindingSerial++; this.bindingReady = true;
        this.abnormalHeadpatSession = "";
        this.supersedeScene();
        this.activeGroupId = "";
        this.currentGroup = null;
        this.renderedPortrait = null;
        this.targetPortrait = null;
        this.portraitPhase = "inactive";
        this.portraitError = "";
        this.agentHold = false;
        this.manualHold = false;
        this.autoSelectionKey = "";
        clearTimeout(this.activityTimer); this.activityTimer = null;
        this.queueSceneReport();
        if (this.releaseTokens !== null) {
          try {
            this.releaseTokens();
          } catch {
            /* ignore */
          }
          this.releaseTokens = null;
        }
        for (const timer of this.timers) clearTimeout(timer);
        this.timers.clear();
        this.syncChatAppearance?.();
        if (this.disposed) {
          for (const [root, timer] of this.retiringRoots) { clearTimeout(timer); root.remove(); }
          this.retiringRoots.clear();
        }
        if (this.retiringRoots.size === 0) document.body.classList.remove("dshsg-on");
        // 清掉遗留的 CSS 变量：否则下次启用时遮罩底色仍是旧的
        try {
          document.body.style.removeProperty("--dshsg-page");
        } catch {
          /* ignore */
        }
        // 清掉预览值：否则重新启用时 applyVeilVars 会优先读上次未保存的草稿，
        // 与 state 里的实际值不一致。
        this.localVeil = undefined;
        this.localShift = undefined;
        this.localFeather = undefined;
        this.localBlur = undefined;
        // 草稿也一并清掉（2026-10-21 Qwen 审查）：
        this.localBackgroundAlpha = undefined;
        // teardown 的语义是「拆掉整个皮肤效果」，此时没有预览可看；
        // 保留草稿只会让设置页显示一堆无法预览的「未保存」状态，
        // 而且重新启用时 applyGroup 也会 clearAllDrafts —— 两条路径行为要一致。
        this.clearAllDrafts();
      }

      // -------------------------------------------------------- 变更

      async saveState(patch) {
        const data = await api("/state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (this.disposed) return data.state;
        this.state = { ...this.state, ...(data.state ?? {}) };
        if (patch.portraitTiming) this.syncPortraitLife();
        this.emit();
        this.refreshSession?.();
        return data.state;
      }

      brandAppearance(id) {
        return (this.currentGroup?.id === id ? this.currentGroup : this.groups.find(group => group.id === id))?.brand;
      }

      async saveBrand(id, patch) {
        if (!this.groups.find(group => group.id === id)?.brand) return;
        const data = await api("/settings", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, patch: { brand: patch } }) });
        if (this.disposed || !data.group) return;
        this.groups = this.groups.map(group => group.id === id ? data.group : group);
        if (this.currentGroup?.id === id) this.currentGroup = data.group;
        if (this.binding?.group?.id === id) this.binding.group = data.group;
        this.state = { ...this.state, ...(data.state ?? {}) };
        this.emit();
      }

      async importPackage(file, progress) {
        if (file.size > 128 * 1024 * 1024) throw new Error("ZIP 文件超过 128 MiB，请缩小后再试。");
        if (!file.size) throw new Error("ZIP 文件为空，请重新选择。");
        progress("正在校验皮肤包…");
        const { manifest, preview } = await api("/validate?preview=1", {
          method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file,
        });
        if (!preview) throw new Error("请重启 DSH，加载支持导入预检的插件。");
        const query = new URLSearchParams({ id: preview.id });
        let committed = false;
        try {
          if (this.disposed) return null;
          if (preview.replaces && !window.confirm("已存在同 ID 皮肤组「" + manifest.id + "」。确认替换原素材并保留兼容的个人设置？")) return null;
          const sizes = await this.decodePreview(preview, progress);
          if (this.disposed) return null;
          progress("正在保存皮肤组…");
          const data = await api("/import?" + new URLSearchParams({ preview: preview.id }), {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sizes, replace: preview.replaces }),
          });
          committed = true;
          await this.load();
          if (data.warnings?.length) { this.error = data.warnings.join("；"); this.emit(); }
          return data.group;
        } finally {
          if (!committed) await api("/preview?" + query, { method: "DELETE", keepalive: true })
            .catch(error => console.warn("预检资源释放失败，将由 Host 超时清理", error));
        }
      }

      async decodePreview(preview, progress) {
        // 按顺序使用当前浏览器的真实解码器，每次只持有一张解码图，验证失败不提交。
        const sizes = [];
        for (const [index, asset] of preview.files.entries()) {
          if (this.disposed) return null;
          progress("正在检查图片 " + (index + 1) + "/" + preview.files.length);
          const response = await fetch(API + "/preview?" + new URLSearchParams({ id: preview.id, index }));
          if (!response.ok) throw new Error("读取预检图片失败，请重新选择皮肤包：" + asset.path);
          const blob = await response.blob();
          let bitmap, objectUrl;
          try {
            if (asset.mime === "image/svg+xml") {
              // Decode as a sandboxed image, never inject imported SVG markup.
              objectUrl = URL.createObjectURL(blob);
              const image = new Image();
              image.src = objectUrl;
              await image.decode();
              sizes.push([image.naturalWidth, image.naturalHeight]);
            } else {
              bitmap = await createImageBitmap(blob);
              sizes.push([bitmap.width, bitmap.height]);
            }
          } catch {
            throw new Error("无法解码图片，未导入皮肤包：" + asset.path);
          } finally { bitmap?.close(); if (objectUrl) URL.revokeObjectURL(objectUrl); }
        }
        return sizes;
      }

      exportPackage(id, mode = "current") {
        const anchor = document.createElement("a");
        anchor.href = "/dsh-skin-groups/export?" + new URLSearchParams({ id, mode });
        anchor.download = `${id}-${mode}.zip`;
        document.body.append(anchor); anchor.click(); anchor.remove();
      }

      async removeGroup(id) {
        await api("/remove", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: id }),
        });
        if (this.activeGroupId === id) {
          this.teardown();
        }
        await this.load();
      }

      async setEnabled(enabled) {
        await this.saveState({ enabled: enabled });
        await this.syncToPreset(this.currentPresetId);
      }

      async rebind(presetId, groupId) {
        const presets = { ...(this.state.presets ?? {}) };
        if (groupId === "") delete presets[presetId];
        else presets[presetId] = groupId;
        await this.saveState({ presets: presets });
        await this.syncToPreset(this.currentPresetId);
      }

      async setDefaultGroup(groupId) {
        await this.saveState({ defaultGroup: groupId });
        await this.syncToPreset(this.currentPresetId);
      }

      /**
       * 当前皮肤组生效的遮罩参数。
       * 只读取该组的正常／反转参数；旧全局数值由 Host 一次迁移到已有组。
       */
      veilFor(groupId) {
        const saved = (groupId !== "" ? this.state.veil?.[groupId] : undefined) ?? {};
        const legacy = {
          strength: typeof saved.strength === "number"
            ? saved.strength
            : VEIL_DEFAULT.strength,
          shift: this.layoutDirection(groupId) * (typeof saved.shift === "number"
            ? saved.shift
            : VEIL_DEFAULT.shift),
          feather: typeof saved.feather === "number"
            ? saved.feather
            : VEIL_DEFAULT.feather,
        };
        const flipped = this.layoutDirection(groupId) === -1 ? this.state.veilFlipped?.[groupId] : undefined;
        return { strength: flipped?.strength ?? legacy.strength, shift: flipped?.shift ?? legacy.shift,
          feather: flipped?.feather ?? legacy.feather };
      }

      /**
       * 当前皮肤组生效的模糊量（0–100）。
       * 实际像素半径由 blurPxFor 换算，上限来自 Host 下发的 maxBlurPx。
       */
      blurFor(groupId) {
        const saved = (groupId !== "" ? (this.state[this.layoutKey("blur", groupId)]?.[groupId]
          ?? this.state.blur?.[groupId]) : undefined) ?? {};
        return typeof saved.amount === "number" ? saved.amount : 0;
      }

      /** 实时预览遮罩（三个参数一起，不写盘） */
      previewVeilParams({ strength, shift, feather }) {
        if (typeof strength === "number") {
          this.localVeil = Math.max(0, Math.min(1, strength));
        }
        if (typeof shift === "number") {
          this.localShift = Math.max(-2048, Math.min(2048, Math.round(shift)));
        }
        if (typeof feather === "number") {
          this.localFeather = Math.max(10, Math.min(100, Math.round(feather)));
        }
        this.applyVeilVars();
      }

      /** 保存当前皮肤组的遮罩参数（一次写盘，而不是三个 setter 各写一次） */
      async saveVeilParams(groupId, params) {
        if (groupId === "") return;
        const key = this.layoutKey("veil", groupId);
        const draft = this.draftFor("veil", groupId);
        const entry = {
          strength: Math.max(0, Math.min(1, params.strength)),
          shift: Math.max(-2048, Math.min(2048, Math.round(params.shift))),
          feather: Math.max(10, Math.min(100, Math.round(params.feather))),
        };
        await this.saveState({ [key]: { [groupId]: entry } });
        if (this.disposed || groupId !== this.activeGroupId || this.layoutKey("veil", groupId) !== key) return;
        if (!this.clearSavedDraft("veil", draft)) return;
        this.localVeil = entry.strength;
        this.localShift = entry.shift;
        this.localFeather = entry.feather;
        this.applyVeilVars();
        this.emit();
      }

      /** 实时预览背景模糊（不写盘） */
      previewBlur(amount) {
        if (typeof amount === "number") {
          this.localBlur = Math.max(0, Math.min(100, Math.round(amount)));
        }
        this.applyBlurVars();
      }

      get veilEnabled() {
        return this.state[this.layoutKey("veil", this.activeGroupId)]?.[this.activeGroupId]?.enabled !== false;
      }

      /** 旧浏览器值只迁移一次；已有 Host 配置优先，确认落盘后才清理旧键。 */
      async migrateVeilEnabled() {
        const prefix = "dsh-skin-groups:veil-enabled";
        let storage, global, entries;
        try {
          storage = window.localStorage;
          if (!storage) return;
          global = storage.getItem(prefix);
          entries = this.groups.flatMap((group) => ["veil", "veilFlipped"].map((kind) => {
            const key = prefix + ":" + JSON.stringify([group.id, kind]);
            const raw = storage.getItem(key);
            return { groupId: group.id, kind, key, raw, value: raw === "true" || raw === "false" ? raw : global };
          }));
        } catch (error) {
          console.warn("无法读取旧遮罩开关，继续使用按组保存的配置", error);
          return;
        }
        const pending = entries.filter(({ groupId, kind, value }) =>
          typeof this.state[kind]?.[groupId]?.enabled !== "boolean" && (value === "true" || value === "false"));
        if (pending.length) {
          const patch = Object.fromEntries(["veil", "veilFlipped"].map((kind) => [kind,
            Object.fromEntries(pending.filter((entry) => entry.kind === kind)
              .map(({ groupId, value }) => [groupId, { enabled: value === "true" }]))]));
          try {
            const data = await api("/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
            if (this.disposed) return;
            if (pending.some(({ groupId, kind, value }) => data.state?.[kind]?.[groupId]?.enabled !== (value === "true"))) {
              throw new Error("未收到保存确认");
            }
            this.state = { ...this.state, ...data.state };
          } catch (error) {
            throw new Error("旧遮罩开关迁移失败，旧值已保留；请检查连接后重试。" + String(error?.message ?? error), { cause: error });
          }
        }
        try {
          for (const { key, raw } of entries) if (raw !== null && storage.getItem(key) === raw) storage.removeItem(key);
          if (global !== null && storage.getItem(prefix) === global) storage.removeItem(prefix);
        } catch (error) {
          console.warn("遮罩开关已按组保存，旧浏览器键清理失败；后续仍以按组配置为准", error);
        }
      }

      async setVeilEnabled(enabled) {
        const groupId = this.activeGroupId;
        if (groupId === "") return;
        const key = this.layoutKey("veil", groupId);
        await this.saveState({ [key]: { [groupId]: { enabled: enabled === true } } });
        if (this.disposed || groupId !== this.activeGroupId || key !== this.layoutKey("veil", groupId)) return;
        this.applyVeilVars();
        this.emit();
      }

      /** 把遮罩参数写到 CSS 变量上（统一入口，避免各处重复） */
      applyVeilVars(fadeMs = 0) {
        if (this.veil === null || this.veil === undefined) return;
        const flipped = String(this.layoutDirection(this.activeGroupId) === -1);
        const current = this.veil;
        const changingSide = current.dataset.flipped !== undefined && current.dataset.flipped !== flipped;
        // 图片还在下载时，让遮罩与仍在画面中的旧立绘保持在原来的方向。
        if (changingSide && this.pendingUrls.character && this.portraitMotion.image?.dataset.flipped === current.dataset.flipped) return;
        if (changingSide && fadeMs > 0 && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
          const next = document.createElement("div");
          next.className = current.className;
          next.style.opacity = "0";
          next.style.setProperty("--dshsg-veil-fade", `${fadeMs}ms`);
          current.parentNode.append(next);
          this.veil = next;
          current.style.setProperty("--dshsg-veil-fade", `${fadeMs}ms`);
          void next.offsetWidth;
          current.style.opacity = "0";
          const timer = setTimeout(() => {
            this.timers.delete(timer);
            current.remove();
            if (this.veil === next) next.style.removeProperty("--dshsg-veil-fade");
          }, fadeMs + 50);
          this.timers.add(timer);
        }
        this.veil.dataset.flipped = flipped;
        const saved = this.veilFor(this.activeGroupId);
        const shift = this.layoutDirection(this.activeGroupId)
          * (typeof this.localShift === "number" ? this.localShift : saved.shift);
        const feather = typeof this.localFeather === "number" ? this.localFeather : saved.feather;
        const strength = typeof this.localVeil === "number" ? this.localVeil : saved.strength;
        this.veil.style.width = `calc(100% + ${shift}px)`;
        this.veil.style.setProperty("--dshsg-veil-shift", `${shift}px`);
        this.veil.style.setProperty("--dshsg-veil-feather", `${feather}%`);
        // 纯色区固定 20%：与默认羽化 80% 相加正好铺满 100%。
        this.veil.style.setProperty("--dshsg-veil-solid", "20%");
        this.veil.style.opacity = this.veilEnabled ? String(strength) : "0";
      }

      /** 清除预览草稿，回到已保存值（设置页「撤销」用） */
      discardVeilPreview() {
        this.localVeil = undefined;
        this.localShift = undefined;
        this.localFeather = undefined;
        this.applyVeilVars();
      }

      discardBlurPreview() {
        this.localBlur = undefined;
        this.applyBlurVars();
      }

      /** 丢弃立绘位置草稿，回到 manifest/store 里生效的位置 */
      discardPortraitPreview(presentation) {
        this.applyPresentation(presentation ?? this.currentGroup?.presentation);
      }

      /** 把模糊量写到模糊层上（半径由 --dshsg-blur-px 驱动，效果见 SKIN_CSS） */
      applyBlurVars() {
        if (this.blurLayer === null || this.blurLayer === undefined) return;
        const saved = this.blurFor(this.activeGroupId);
        const amount = typeof this.localBlur === "number" ? this.localBlur : saved;
        const px = this.blurPxFor(amount);
        this.blurLayer.style.setProperty("--dshsg-blur-px", `${px}px`);
        // 0 时彻底关掉，省掉一层全屏合成
        this.blurLayer.style.display = px > 0 && this.backgroundOpacity() > 0 ? "block" : "none";
      }

      /** 0–100 的模糊量 → 实际像素半径（上限由 Host 下发） */
      blurPxFor(amount) {
        const max = typeof this.maxBlurPx === "number" ? this.maxBlurPx : MAX_BLUR_PX_FALLBACK;
        return Math.round((Math.max(0, Math.min(100, amount)) / 100) * max * 10) / 10;
      }

      // ------------------------------------------------ 未保存草稿（跨面板开关保留）

      /** 读某类草稿（只返回属于当前皮肤组的那份，防止串组） */
      draftFor(kind, groupId) {
        const draft = this.drafts?.[kind] ?? null;
        if (draft === null || draft.groupId !== groupId) return null;
        return draft;
      }

      /** 写草稿并通知界面重绘（不写盘） */
      setDraft(kind, draft) {
        if (this.drafts === undefined) this.drafts = { veil: null, blur: null, background: null, portrait: null };
        this.drafts[kind] = draft;
        this.emit();
      }

      /** 清掉某类草稿（保存成功 / 撤销 / 换组时调用） */
      clearDraft(kind) {
        if (this.drafts === undefined) return;
        if (this.drafts[kind] === null) return;
        this.drafts[kind] = null;
        this.emit();
      }

      /** 保存只确认提交时的草稿；等待期间产生的新编辑继续保留。 */
      clearSavedDraft(kind, draft) {
        if ((this.drafts?.[kind] ?? null) !== draft) return false;
        this.clearDraft(kind);
        return true;
      }

      /** 全部清掉（换组 / teardown 用）。必须 emit：快照里的 drafts 也要跟着清。 */
      clearAllDrafts() {
        if (this.drafts === undefined) return;
        this.cancelPaletteRequest();
        this.palettePreview = null;
        this.paletteError = "";
        this.drafts = { veil: null, blur: null, background: null, portrait: null };
        this.emit();
      }
    }

    // ------------------------------------------------------------ 样式

    const SKIN_CSS = [
      // ---- 背景层 ----
      // z-index:-1 要停在「画布之上、内容之下」，靠 body 的 isolation 建立层叠上下文。
      ".dshsg-on{isolation:isolate}",
      ".dshsg-backdrop{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none",
      ";background:var(--dshsg-page,transparent)}",

      // 两类各自独立层叠：背景 0 < 立绘 1 < 遮罩 5。
      // 没有这层包裹，背景前层(z1)会盖住旧立绘(z0)，旧图看起来是瞬间消失。
      ".dshsg-backdrop__layer{position:absolute;inset:0;pointer-events:none}",
      ".dshsg-backdrop__layer--background{z-index:0}",
      // RC.1 AssistantMarkdown body > MarkdownText; excludes reasoning, actions, and user bubbles.
      "body.dshsg-active [data-dshsg-chat-plate] [class*='xMeOpW_root']>[class*='xMeOpW_body']>[class*='GRA1Wq_markdown']{display:block;width:fit-content;min-width:0;max-width:100%;box-sizing:border-box;padding:10px 16px;overflow-wrap:anywhere;background-color:var(--dshsg-chat-plate,transparent);border-radius:var(--dsw-radius-xl,16px)}",
      ".dshsg-backdrop__layer--character{z-index:2;isolation:isolate;transition:transform var(--dshsg-motion-duration,1000ms) var(--dshsg-motion-easing,ease-in-out)}",

      // ---- 模糊层：夹在背景(0)与立绘(2)之间，z-index:1 ----
      //
      // 为什么必须是独立元素 + backdrop-filter，而不是给背景层加 filter：
      //   原型实测（.vendor/blur-proto）：filter 挂在自己身上会让该层四周出现
      //   半透明缝（品红诊断 magenta=0.62，独立层 0.09），且图片缩放后仍有残缝。
      //   独立层只糊它下面的东西，立绘在上层不受影响（立绘锐度保持 86%）。
      //
      // 效果固定为毛玻璃：高斯模糊 + 提饱和（颜色更透亮）。
      // 半径统一由 --dshsg-blur-px 驱动，0 时该层被 JS 设为 display:none。
      ".dshsg-backdrop__blur{position:absolute;inset:0;z-index:1;pointer-events:none",
      ";display:none;backdrop-filter:blur(var(--dshsg-blur-px,0px)) saturate(1.35)",
      ";-webkit-backdrop-filter:blur(var(--dshsg-blur-px,0px)) saturate(1.35)}",

      // 背景图：铺满整个视口。
      //
      // 之前用了 width:min(58vw,1100px) + right:0，导致图片左边缘是一条垂直硬边。
      // 遮罩在那一带还没完全盖住，硬边就透过遮罩露出来 —— 这就是「分水岭」的真正来源。
      // 铺满全屏后没有硬边，渐变可以干净地过渡。
      // 过渡时长：背景 1s；立绘同会话 50ms、会话／预设绑定切换 600ms。
      ".dshsg-backdrop__background{position:absolute;inset:0",
      ";width:100%;height:100%;object-fit:cover;object-position:center right",
      ";opacity:0;z-index:0;transition:opacity var(--dshsg-fade,1000ms) ease-in-out}",
      ".dshsg-backdrop__background.is-front{opacity:1}",

      // 立绘：右侧贴底。
      // 不要给立绘加 mask-image：素材本身带 alpha 边距，再削会造成"衣服透明"。
      // 层级放最低（z-index:0），让遮罩压在它上面一起被渐变覆盖。
      //
      // 变换原点 = 图片中心（transform-origin: center）：
      // 缩放围绕中心、位移也以中心为基准，直觉上就是"把这张图整体挪动"。
      // 用 translate() 再 scale()——注意顺序：先位移后缩放，位移量不会被 scale 放大。
      ".dshsg-backdrop__character,.dshsg-eye-anchor,.dshsg-tail-anchor{position:absolute;right:2vw;bottom:0;z-index:0",
      ";height:94%;width:auto;max-width:46vw",
      ";object-fit:contain;object-position:bottom right;transform-origin:center center",
      ";transform:translate(calc(var(--dshsg-character-offset-x,0px) + var(--dshsg-conversation-shift-x,0px)),var(--dshsg-character-offset-y,0px)) scale(calc(var(--dshsg-character-scale,1) * var(--dshsg-conversation-fit,1)))}",
      ".dshsg-backdrop__character{opacity:0;transition:opacity var(--dshsg-fade-character,600ms) ease-in-out",
      ";filter:drop-shadow(0 12px 40px rgb(0 0 0 / 28%))}",
      ".dshsg-backdrop__character.is-front{opacity:1}",
      ".dshsg-backdrop__portrait-pair{position:absolute;inset:0;z-index:0;isolation:isolate;opacity:0;transition:opacity var(--dshsg-fade-character,600ms) ease-in-out}",
      ".dshsg-backdrop__portrait-pair.is-front{opacity:1}",
      ".dshsg-backdrop__retiring-expression{position:absolute;inset:0;z-index:2;opacity:0;transition:opacity var(--dshsg-fade-character,600ms) ease-in-out}",
      ".dshsg-backdrop__retiring-expression.is-front{opacity:1}",
      ".dshsg-backdrop__character[data-flipped=true],.dshsg-eye-anchor[data-flipped=true],.dshsg-tail-anchor[data-flipped=true]{right:auto;left:2vw;object-position:bottom left}",
      ".dshsg-tail-anchor{aspect-ratio:1724/3105;pointer-events:none;filter:drop-shadow(0 12px 40px rgb(0 0 0 / 28%))}",
      ".dshsg-eye-anchor{aspect-ratio:1724/3105;z-index:1;pointer-events:none}",
      // 吸气时上身略抬，呼气回落后短暂停顿。点击和退场走外层，不打断同组的呼吸周期。
      "@keyframes dshsg-breathe{0%,94%,100%{transform:none}40%{transform:scaleY(1.005)}}",
      "@media (prefers-reduced-motion:no-preference){.dshsg-breath{transform-origin:center bottom;animation:dshsg-breathe 5.2s ease-in-out infinite}}",
      // 只反转遮罩本身；右侧锚点使扩展后的渐变也关于视口中心对称。
      ".dshsg-backdrop__veil[data-flipped=true]{left:auto;right:0;transform:scaleX(-1)}",

      // ---- 遮罩：一整片连续的大渐变，压在背景与立绘之上 ----
      // 遮罩 z-index 最高，人物和背景被同一个渐变一起覆盖，
      // 不会出现「纯色区 / 分水岭 / 图片」三段式，也不会把人物削透明。
      //
      // 三个可调参数（由 JS 写到 CSS 变量，设置页直接拖）：
      //   --dshsg-veil-shift    水平位移(px)：把整条渐变右移，让「完全透明区」离开可视范围
      //   --dshsg-veil-feather  羽化宽度(%)：从「完全盖住」过渡到「完全透明」跨越的百分比
      //   --dshsg-veil-solid    纯色区(%)：左端起多少百分比保持 100% 不透明
      //
      // 为什么羽化用百分比而不是像素：
      // 用 px 时，宽屏（2560+）下 1400px 只覆盖到一半，右侧会出现"没有遮罩"的硬边界；
      // 百分比是相对遮罩自身宽度，窗口再宽过渡也按比例铺满，永远不会半途截断。
      // 位移仍用 px —— 它是"整体平移"的语义，用像素才可预测。
      //
      // 渐变结构：0 → solid 全不透明；solid → solid+feather 平滑过渡到透明；
      // 之后一直透明。过渡段用 8 个等距停靠点做近似线性，避免出现 banding。
      ".dshsg-backdrop__veils{position:absolute;inset:0;z-index:5;isolation:isolate}",
      ".dshsg-backdrop:not(.is-flipped) .dshsg-backdrop__veils{transform:translateX(calc(-1 * var(--dshsg-panel-width,0px)))}",
      ".dshsg-backdrop__veil{position:absolute;top:0;bottom:0;left:0",
      ";width:calc(100% + var(--dshsg-veil-shift,0px))",
      ";mix-blend-mode:plus-lighter;transition:opacity var(--dshsg-veil-fade,0ms) ease-in-out",
      ";background:linear-gradient(90deg,",
      // 纯色区
      "var(--dshsg-page) 0%,",
      "var(--dshsg-page) var(--dshsg-veil-solid,20%),",
      // 羽化过渡：8 段近似线性（都相对元素自身宽度，天然随窗口缩放）
      "color-mix(in srgb,var(--dshsg-page) 88%,transparent) calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%) * 0.125),",
      "color-mix(in srgb,var(--dshsg-page) 75%,transparent) calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%) * 0.25),",
      "color-mix(in srgb,var(--dshsg-page) 63%,transparent) calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%) * 0.375),",
      "color-mix(in srgb,var(--dshsg-page) 50%,transparent) calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%) * 0.5),",
      "color-mix(in srgb,var(--dshsg-page) 38%,transparent) calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%) * 0.625),",
      "color-mix(in srgb,var(--dshsg-page) 25%,transparent) calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%) * 0.75),",
      "color-mix(in srgb,var(--dshsg-page) 12%,transparent) calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%) * 0.875),",
      "transparent calc(var(--dshsg-veil-solid,20%) + var(--dshsg-veil-feather,80%)))}",

      "@media (prefers-reduced-motion:reduce){.dshsg-backdrop,.dshsg-backdrop__background,.dshsg-backdrop__character,.dshsg-backdrop__portrait-pair,.dshsg-backdrop__retiring-expression,.dshsg-backdrop__layer--character,.dshsg-backdrop__veil{transition:none}}",

      // 只让宿主的画布容器透出图片。其他面板也用 bg-base 绘制反色文字和图标。
      "body.dshsg-canvas #root,body.dshsg-canvas #root [class*='_frame']:has(> [class*='_centerCol']),",
      "body.dshsg-canvas #root [class*='_centerCol'],",
      "body.dshsg-canvas #root [data-phase]:has(> [data-slot-factory] > [data-conversation-content][data-conversation-variant='main']),",
      "body.dshsg-canvas #root [data-conversation-content] [class*='_scrollport']",
      "{background-color:transparent!important}",
      // 输入区只保留任务卡和输入框自身的圆角底色，外层渐变会盖住立绘和底边。
      "body.dshsg-canvas #root [data-conversation-content][data-conversation-variant='main'] [data-composer-seat]",
      "{background:transparent!important}",
      // 主面板保留两侧画面，只在中间内容列加深底色。不要覆盖内部卡片、菜单和对话框。
      "body.dshsg-canvas #root [data-global-panel]{",
      "--dshsg-panel:color-mix(in srgb,var(--dsw-alias-bg-base) 78%,transparent);",
      "--dsw-alias-label-tertiary:color-mix(in srgb,var(--dsw-alias-label-primary) 78%,var(--dsw-alias-bg-base));",
      "background:linear-gradient(90deg,transparent calc(50% - 640px),var(--dshsg-panel) calc(50% - 480px),",
      "var(--dshsg-panel) calc(50% + 480px),transparent calc(50% + 640px))}",
      "body.dshsg-canvas #root [data-global-panel] > [data-slot='main'] > :is(main,section,div):not([role])",
      "{background-color:transparent!important}",
      // DSH 原生开关的滑块与主按钮共用前景色，轨道也应使用匹配的底色。
      "body.dshsg-canvas #root button[role='switch'][aria-checked='true'][class*='_switch']:has(> [class*='_thumb'])",
      "{background-color:var(--dsw-alias-button-primary-fill)}",
      "body.dshsg-canvas #root [class*='_sidebarCol']{background:var(--dsw-specific-sidebar-fill)!important}",
      ".dshsg-slider{display:flex;align-items:center;gap:6px;height:28px;margin:0 4px;position:relative}",
      ".dshsg-gear{position:relative;display:flex;align-items:center}",
      ".dshsg-filename{position:absolute;left:0;bottom:calc(100% + 6px);z-index:41;padding:2px 6px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:10px;line-height:1.5;color:var(--dsw-alias-label-secondary);white-space:nowrap;pointer-events:none}",
      ".dshsg-slider__more{border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1;padding:2px 4px;border-radius:6px;cursor:pointer}",
      ".dshsg-slider__more:hover,.dshsg-slider__more.is-open{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-border-l1)}",
      ".dshsg-scenemenu{position:absolute;right:0;bottom:calc(100% + 6px);z-index:40;display:flex;flex-direction:column;gap:2px;padding:6px 8px;min-width:132px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);box-shadow:0 6px 20px rgba(0,0,0,.28)}",
      ".dshsg-scenemenu__row{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:11px;line-height:1.2;color:var(--dsw-alias-label-primary);cursor:pointer;padding:2px 0}",
      ".dshsg-scenemenu__label{white-space:nowrap}",
      // 锁定时的"不生效"视觉：整行（含勾选框）变暗，但不禁用
      ".dshsg-scenemenu__row.is-dim{opacity:.45}",
      ".dshsg-scenemenu__row.is-dim:hover{opacity:.7}",
      ".dshsg-slider__range{width:104px;height:20px;cursor:ew-resize;accent-color:var(--dsw-alias-brand-primary)}",
      ".dshsg-slider__label{font-size:11px;line-height:1;color:var(--dsw-alias-label-secondary);min-width:2.4em;text-align:center}",
      ".dshsg-page{display:flex;flex-direction:column;gap:18px;font-size:13px;color:var(--dsw-alias-label-primary)}",
      ".dshsg-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:14px 16px",
      ";background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:10px}",
      ".dshsg-card__title{font-size:13px;font-weight:600}",
      // ---- 合并卡（2026-10-22 用户要求）----
      // 外观设置各段共用一张卡；
      // 「默认皮肤组 / 按预设绑定皮肤组」两张合并成另一张（后者**不要**分隔线）。
      //
      // 做法：外层 .dshsg-card-stack 提供唯一的边框/圆角/底色，内层 .dshsg-card
      // 去掉自己那套；相邻两段之间由「后一张卡的 border-top」画一条小横线。
      // 为什么不用「把四段内容塞进一张卡」：遮罩段与立绘段在禁用态整段不渲染
      //（编辑目标为空，见 editingDisabled），而分隔线必须是**段的附属物**——
      // 挂在后一张卡上，段不渲染时线自然也不在，不会出现悬空的横线。
      // 内层各段仍保留自己的 padding / 卡片头 / 右上角操作区，视觉上就是分组卡片。
      ".dshsg-card-stack{display:flex;flex-direction:column",
      ";border:1px solid var(--dsw-alias-border-l1);border-radius:10px",
      ";background:var(--dsw-alias-bg-layer-1);overflow:hidden}",
      ".dshsg-card-stack > .dshsg-card{border:none;border-radius:0;background:transparent}",
      ".dshsg-card-stack > .dshsg-card + .dshsg-card{border-top:1px solid var(--dsw-alias-border-l1)}",
      // 变体：合并但段间**不**画横线
      ".dshsg-card-stack--plain > .dshsg-card + .dshsg-card{border-top:none}",
      // 卡片头：标题在左、操作按钮在右上角（三张卡片统一）
      ".dshsg-card__head{display:flex;align-items:center;justify-content:space-between;gap:12px}",
      ".dshsg-veil-head{justify-content:flex-start;gap:10px}",
      ".dshsg-veil-head > .dshsg-actions{margin-left:auto}",
      ".dshsg-veil-switch{appearance:none;position:relative;flex:0 0 auto;width:34px;height:20px;margin:0;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .15s}",
      ".dshsg-veil-switch::after{content:'';position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-layer-1);transition:transform .15s}",
      ".dshsg-veil-switch:checked{background:var(--dsw-alias-brand-primary)}",
      ".dshsg-veil-switch:checked::after{transform:translateX(14px)}",
      ".dshsg-veil-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}",
      ".dshsg-veil--off .dshsg-card__head > .dshsg-actions,.dshsg-veil--off .dshsg-row--slider,.dshsg-veil--off .dshsg-veil-head > .dshsg-card__title{filter:grayscale(1);opacity:.45}",
      ".dshsg-veil--off .dshsg-opacity{cursor:not-allowed}",
      ".dshsg-background--off > :not(.dshsg-card__head),.dshsg-background--off .dshsg-card__head > .dshsg-actions,.dshsg-background--off .dshsg-card__head > .dshsg-card__title{filter:grayscale(1);opacity:.45}",
      ".dshsg-background--off .dshsg-opacity,.dshsg-background--off .dshsg-select{cursor:not-allowed}",
      // 操作区固定宽度、内容左对齐：三张卡片的按钮**左边缘对齐成一列**。
      // 三个按钮（保存/撤销/恢复默认）常驻，宽度要放得下「恢复默认」四个字，
      // 否则置灰时字会折行（实测 13em 不够，用 15em）。
      ".dshsg-actions{display:flex;align-items:center;justify-content:flex-start;flex:0 0 auto;gap:8px;width:15em}",
      ".dshsg-row{display:flex;align-items:center;justify-content:space-between;gap:12px}",
      // 滑条行（2026-10-21 用户定的全局排版）：标题在左、加粗；数值在右；
      // 中间是滑条。justify-content 用 flex-start，靠 flex:1 的滑条把右侧推过去。
      ".dshsg-row--slider{justify-content:flex-start;gap:8px}",
      // 滑条小标题：字号与 .dshsg-hint 一致，只是加粗
      ".dshsg-label{font-size:12px;line-height:1.6;font-weight:600;min-width:5em;flex:0 0 auto}",
      // 滑条两端的方向提示，别让它们被压缩
      ".dshsg-hint--end{flex:0 0 auto;min-width:1.2em;text-align:center}",
      ".dshsg-hint{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}",
      // 加粗版小标题（2026-10-22 用户要求：「浅色深色模式绑定设置」加粗高亮）。
      // 只加粗、**不换色**——用户明确选了最保守的一种，保持 .dshsg-hint 的次要色。
      ".dshsg-hint--strong{font-weight:600}",
      // 数值固定最小宽度 + 等宽数字：滑条拖动时右侧不会左右抖动
      ".dshsg-value{font-size:12px;font-weight:600;color:var(--dsw-alias-brand-primary)",
      ";font-variant-numeric:tabular-nums;flex:0 0 auto;min-width:5.5em;text-align:right}",
      ".dshsg-sep{height:1px;background:var(--dsw-alias-border-l1);margin:12px 0;opacity:.6}",
      ".dshsg-opacity{flex:1;height:20px;cursor:ew-resize;accent-color:var(--dsw-alias-brand-primary)}",
      ".dshsg-select{min-width:150px;padding:5px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1)",
      ";background:var(--dsw-alias-bg-layer-2);color:inherit;font:inherit}",
      ".dshsg-auto-rules{display:flex;flex-direction:column;gap:10px}",
      ".dshsg-rule-table{width:100%;table-layout:fixed;border-collapse:collapse;flex:none;font:inherit;color:inherit}",
      ".dshsg-rule-table th,.dshsg-rule-table td{padding:8px;text-align:left;vertical-align:middle;line-height:20px",
      ";border-bottom:1px solid var(--dsw-alias-border-l1)}",
      ".dshsg-rule-table th{font-size:12px;font-weight:600}",
      ".dshsg-rule-table tbody tr{height:50px}",
      ".dshsg-rule-table .dshsg-select{width:100%;min-width:0;box-sizing:border-box}",
      ".dshsg-rule-expression{display:flex;align-items:center;gap:8px;min-width:0}",
      ".dshsg-rule-expression .dshsg-select{flex:1;min-width:0}",
      ".dshsg-rule-default{color:var(--dsw-alias-label-secondary);opacity:.65}",
      ".dshsg-trigger-button{display:block;width:100%;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dshsg-trigger-menu{position:fixed;z-index:10020;width:190px;box-sizing:border-box;padding:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:0 4px 16px #0003;font:inherit}",
      ".dshsg-trigger-item{display:flex;align-items:center;justify-content:space-between;box-sizing:border-box;width:100%;min-height:28px;padding:4px 8px;border:0;border-radius:4px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer;overflow-wrap:anywhere}",
      ".dshsg-trigger-item:hover,.dshsg-trigger-item:focus-visible{background:var(--dsw-alias-bg-layer-3)}",
      ".dshsg-trigger-item:disabled{opacity:.4;cursor:default}",
      ".dshsg-tool-menu{width:250px;overflow-y:auto;overscroll-behavior:contain}",
      ".dshsg-tool-menu .dshsg-trigger-item{font-size:12px;min-height:26px}",
      ".dshsg-timeout{display:flex;align-items:center;gap:4px;margin-top:6px;font-size:12px}",
      ".dshsg-timeout input{width:72px;min-width:0;padding:3px;box-sizing:border-box;background:var(--dsw-alias-bg-layer-2);color:inherit;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;font:inherit}",
      ".dshsg-timeout input[aria-invalid=true]{border-color:#d66}",
      ".dshsg-timing-input{display:flex;align-items:center;gap:6px;font-size:12px}",
      ".dshsg-timing-input input{width:88px;min-width:0;padding:4px 6px;box-sizing:border-box;background:var(--dsw-alias-bg-layer-2);color:inherit;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;font:inherit}",
      ".dshsg-timing-input input[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}",
      ".dshsg-palette-card{flex:none}",
      ".dshsg-palette-modes{display:flex;align-items:center;gap:8px}",
      ".dshsg-palette-modes [aria-pressed=true]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}",
      ".dshsg-palette-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}",
      ".dshsg-color-field{display:flex;flex-direction:column;gap:6px;min-width:0}",
      ".dshsg-color-inputs{display:flex;gap:8px;align-items:center;min-width:0}",
      ".dshsg-color-swatch{box-sizing:border-box;width:44px;height:32px;padding:2px;flex:none",
      ";border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);cursor:pointer}",
      ".dshsg-color-hex{box-sizing:border-box;width:100%;min-width:0;height:32px;padding:5px 8px",
      ";border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2)",
      ";color:inherit;font:inherit;font-variant-numeric:tabular-nums}",
      ".dshsg-color-hex[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}",
      ".dshsg-palette-status{min-height:20px}",
      ".dshsg-palette-sections{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}",
      ".dshsg-palette-section{display:flex;flex-direction:column;gap:12px;min-width:0}",
      ".dshsg-palette-actions{display:flex;justify-content:flex-end;align-items:flex-end;gap:6px;min-width:0;flex-wrap:wrap}",
      ".dshsg-palette-card .dshsg-row--slider{flex-wrap:wrap}",
      ".dshsg-palette-example{margin:0;min-width:0;display:flex;flex-direction:column;gap:6px}",
      ".dshsg-palette-example figcaption{font-size:12px;color:var(--dsw-alias-label-secondary)}",
      ".dshsg-palette-sample{box-sizing:border-box;min-width:0;min-height:160px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);overflow:hidden}",
      ".dshsg-palette-mini{display:grid;grid-template-columns:58px minmax(0,1fr);height:160px}",
      ".dshsg-palette-mini__sidebar{padding:12px 7px;background:var(--dsw-specific-sidebar-fill);border-right:1px solid var(--dsw-alias-border-l1)}",
      ".dshsg-palette-mini__nav{padding:7px 5px;margin-bottom:6px;border-radius:4px}",
      ".dshsg-palette-mini__nav.is-selected{background:var(--dsw-specific-sidebar-nav-item-active-accent)}",
      ".dshsg-palette-mini__line{display:block;width:75%;height:4px;border-radius:2px;background:var(--dsw-alias-label-secondary)}",
      ".dshsg-palette-mini__nav.is-selected .dshsg-palette-mini__line{background:var(--dsw-alias-button-primary-fill)}",
      ".dshsg-palette-mini__main{padding:12px;display:flex;flex-direction:column;gap:9px;min-width:0}",
      ".dshsg-palette-mini__card{padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:5px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:7px}",
      ".dshsg-palette-mini__bubble{align-self:flex-end;width:48%;padding:9px;border-radius:6px;background:var(--dsw-specific-bubble)}",
      ".dshsg-palette-mini__input{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 6px;border:1px solid var(--dsw-alias-border-l2);border-radius:5px;background:var(--dsw-specific-input-major)}",
      ".dshsg-palette-mini__send{display:grid;place-items:center;width:24px;height:22px;flex:none;border-radius:4px;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font-size:14px;line-height:1}",
      ".dshsg-palette-text{padding:12px;font-size:13px;line-height:1.6;overflow-wrap:anywhere}",
      ".dshsg-palette-text p{margin:0 0 5px;font:inherit;color:inherit}",
      ".dshsg-palette-text .dshsg-palette-text__secondary{color:var(--dsw-alias-label-secondary)}",
      ".dshsg-palette-text .dshsg-palette-text__caption{font-size:12px;color:var(--dsw-alias-label-caption)}",
      ".dshsg-palette-text code{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--dshsg-inline-code-color,var(--dsw-alias-label-primary));background:var(--dsw-alias-markdown-inline-code);padding:1px 4px;border-radius:3px}",
      ".dshsg-palette-text pre{margin:6px 0 0;padding:7px 9px;border-radius:5px;background:var(--dsw-alias-markdown-code-block);white-space:pre-wrap;overflow-wrap:anywhere}",
      ".dshsg-palette-text pre code{padding:0;background:transparent;color:var(--dshsg-code-color,var(--dsw-alias-label-primary))}",
      "body.dshsg-active.dshsg-custom-inline-code #root :not(pre)>code{color:var(--dshsg-inline-code-color,var(--dsw-alias-label-primary))}",
      "body.dshsg-active.dshsg-custom-code #root pre code{color:var(--dshsg-code-color,var(--dsw-alias-label-primary))}",
      "body.dshsg-canvas-rgb #root,body.dshsg-canvas-rgb #root [data-rightbar-collapsed][class*='_frame'],",
      "body.dshsg-canvas-rgb #root [class*='_centerCol'],body.dshsg-canvas-rgb #root [data-conversation-content] [class*='_scrollport']",
      "{background-color:var(--dshsg-rgb-surface,transparent)!important}",
      "body.dshsg-rgb #root :not(pre)>code{color:var(--dshsg-rgb-inline,var(--dsw-alias-label-primary))!important}",
      "body.dshsg-rgb #root pre code{color:var(--dshsg-rgb-code,var(--dsw-alias-label-primary))!important}",
      // 绑定区域使用独立的流式分段和网格行，不参与纵向 flex 压缩。
      ".dshsg-binding-card{display:block;flex:none;overflow:visible}",
      ".dshsg-binding-card > .dshsg-binding-section{display:block}",
      ".dshsg-binding-card .dshsg-card__title{line-height:20px}",
      ".dshsg-binding-row{display:grid;grid-template-columns:minmax(0,1fr) 150px;align-items:center;gap:12px}",
      ".dshsg-binding-heading{display:flex;align-items:center;flex-wrap:wrap;gap:4px 20px;text-align:left}",
      ".dshsg-binding-heading .dshsg-card__title{flex:none}",
      ".dshsg-binding-card .dshsg-binding-default{color:var(--dsw-alias-label-secondary)}",
      ".dshsg-binding-card option{color:var(--dsw-alias-label-primary)}",
      ".dshsg-binding-section > .dshsg-hint,.dshsg-binding-section > .dshsg-empty,.dshsg-binding-list{margin-top:10px}",
      ".dshsg-binding-list{display:grid;gap:6px}",
      ".dshsg-binding-item{display:grid;grid-template-columns:minmax(0,1fr) 150px;align-items:center;gap:10px",
      ";box-sizing:border-box;min-height:48px}",
      ".dshsg-binding-item .dshsg-item__meta{display:grid;gap:2px}",
      ".dshsg-binding-item .dshsg-item__name{line-height:16px}",
      ".dshsg-binding-item .dshsg-item__sub{line-height:14px;overflow-wrap:anywhere}",
      ".dshsg-binding-choice{position:relative;display:block;width:150px;height:32px;min-width:0}",
      ".dshsg-binding-choice:after{content:'';position:absolute;right:12px;top:50%;width:5px;height:5px",
      ";border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor",
      ";transform:translateY(-65%) rotate(45deg);pointer-events:none}",
      ".dshsg-binding-choice > .dshsg-select{appearance:none;-webkit-appearance:none;box-sizing:border-box",
      ";display:block;width:100%;min-width:0;height:32px;min-height:32px;max-height:32px",
      ";padding:5px 28px 5px 8px;line-height:20px}",
      ".dshsg-btn{padding:5px 12px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1)",
      ";background:transparent;color:inherit;font:inherit;cursor:pointer",
      ";white-space:nowrap;flex:0 0 auto}",
      ".dshsg-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}",
      ".dshsg-btn--primary{background:var(--dsw-alias-button-primary-fill)",
      ";border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
      ".dshsg-btn--danger:hover:not(:disabled){border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}",
      // 禁用态就是「开关」：变亮=可点，变灰=不可点（2026-10-21 用户定）。
      // 对比要够明显，否则常驻的按钮看不出当前是否可用。
      ".dshsg-btn:disabled{opacity:.4;cursor:default;color:var(--dsw-alias-label-secondary)",
      ";border-color:var(--dsw-alias-border-l1)}",
      // 「保存」按钮的满框高亮（2026-10-21 用户要求）：
      // 有未保存改动时加主色实心边框 + 主色文字 + 淡主色底，视觉上一眼可辨。
      ".dshsg-btn--armed{border-color:var(--dsw-alias-brand-primary)",
      ";color:var(--dsw-alias-brand-primary);font-weight:600",
      ";box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary)",
      ";background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent)}",
      ".dshsg-btn--armed:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}",
      ".dshsg-list{display:flex;flex-direction:column;gap:6px}",
      ".dshsg-item{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px",
      ";border-radius:8px;background:var(--dsw-alias-bg-layer-2)}",
      ".dshsg-item__meta{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".dshsg-item__name{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dshsg-item__sub{font-size:11px;color:var(--dsw-alias-label-secondary)}",
      ".dshsg-error{padding:8px 10px;border-radius:8px;font-size:12px;color:var(--dsw-alias-state-error-primary)",
      ";background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent)}",
      // 设置操作的错误提示脱离排版；出现或清除时不改变卡片位置。
      ".dshsg-settings-error{position:fixed;right:20px;bottom:20px;z-index:1000",
      ";max-width:min(420px,calc(100vw - 40px));box-sizing:border-box;overflow-wrap:anywhere",
      ";background:var(--dsw-alias-bg-layer-2);box-shadow:0 4px 16px rgb(0 0 0 / 20%);pointer-events:none}",
      ".dshsg-empty{padding:16px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px}",
    ].join("");

    // ------------------------------------------------------------ 组件

    /**
     * 设置页的标准滑条行（2026-10-21 用户定的排版约定）。
     *
     * 以后本项目设置里加新滑条一律走这里，不要另写一套：
     *   标题（加粗，字号不变）| 起点提示 | 滑条 | 终点提示 | 数值 | 可选按钮（如「恢复默认」）
     * 全部在同一行；标题与数值都在滑条右侧之外，数值紧贴滑条右边。
     *
     * @param {object} props
     * @param {string} props.title        左侧标题，必填
     * @param {string} [props.minLabel]   滑条左端提示（如「淡」）
     * @param {string} [props.maxLabel]   滑条右端提示（如「浓」）
     * @param {string} [props.value]      右侧数值文本
     * @param {object} props.inputProps   传给 <input type="range"> 的属性
     * @param {Array}  [props.after]      数值右侧的额外节点（按钮等）
     */
    function SliderRow({ title, minLabel, maxLabel, value, inputProps, after }) {
      return h("div", { className: "dshsg-row dshsg-row--slider" },
        h("span", { className: "dshsg-label" }, title),
        minLabel === undefined ? null
          : h("span", { className: "dshsg-hint dshsg-hint--end" }, minLabel),
        h("input", { className: "dshsg-opacity", type: "range", ...inputProps }),
        maxLabel === undefined ? null
          : h("span", { className: "dshsg-hint dshsg-hint--end" }, maxLabel),
        value === undefined ? null : h("span", { className: "dshsg-value" }, value),
        ...(after ?? []),
      );
    }

    /**
     * 卡片右上角的操作区（2026-10-21 用户定，三张设置卡片统一版式）。
     *
     * **三个按钮常驻**，可用状态由 disabled 表达（变亮 = 可点，变灰 = 不可点）：
     *   - 保存     ：有未保存草稿时可点
     *   - 撤销     ：有未保存草稿时可点（丢弃草稿回到已保存值）
     *   - 恢复默认 ：当前值偏离产品默认时可点（与是否有草稿无关）
     * 操作进行中（busy）时全部置灰，避免重复提交。
     *
     * @param {object} props
     * @param {boolean} props.dirty        当前是否有未保存草稿
     * @param {boolean} props.customized   当前值是否偏离产品默认
     * @param {boolean} props.busy         是否有操作正在进行
     * @param {Function} props.onSave
     * @param {Function} props.onDiscard
     * @param {Function} props.onReset
     */
    function CardActions({ dirty, customized, busy, saveDisabled, onSave, onDiscard, onReset }) {
      const locked = busy === true;
      const canSave = locked === false && dirty === true && saveDisabled !== true;
      return h("span", { className: "dshsg-actions" },
        h("button", {
          // 可保存时加满框高亮（2026-10-21 用户要求）：主色描边 + 主色文字，
          // 和「只是没禁用」的普通按钮区分开，一眼看到"这里有待保存的改动"。
          className: canSave ? "dshsg-btn dshsg-btn--armed" : "dshsg-btn",
          disabled: !canSave,
          onClick: onSave,
        }, "保存"),
        h("button", {
          className: "dshsg-btn",
          disabled: locked || dirty !== true,
          onClick: onDiscard,
        }, "撤销"),
        h("button", {
          className: "dshsg-btn",
          disabled: locked || customized !== true,
          onClick: onReset,
        }, "恢复默认"),
      );
    }

    function Toggle({ checked, onChange, disabled, label }) {
      return h("input", {
        type: "checkbox",
        checked: checked === true,
        disabled: disabled === true,
        "aria-label": label,
        style: {
          width: "16px",
          height: "16px",
          cursor: disabled === true ? "default" : "pointer",
          accentColor: "var(--dsw-alias-brand-primary)",
        },
        onChange: (event) => onChange(event.currentTarget.checked),
      });
    }

    /**
     * 滑条 + 自动切换小菜单。
     *
     * 交互（2026-10-21 用户定）：
     *   - 鼠标停在滑条区 **半秒** → 菜单弹出；鼠标离开 → 收起
     *   - 点「⚙」也能开/关
     *   - 菜单**向上展开**，只有三个开关，不写描述
     */
    function FrameSlider({ controller }) {
      const snap = React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
      const [open, setOpen] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [fileHover, setFileHover] = React.useState(false);
      const openTimerRef = React.useRef(null);
      const closeTimerRef = React.useRef(null);
      const draggingRef = React.useRef(false);

      const cancelOpen = () => {
        if (openTimerRef.current !== null) {
          clearTimeout(openTimerRef.current);
          openTimerRef.current = null;
        }
      };
      const cancelClose = () => {
        if (closeTimerRef.current !== null) {
          clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
      };
      React.useEffect(() => () => {
        cancelOpen();
        cancelClose();
      }, []);

      if (snap.loaded === false) return null;
      if (snap.activeGroupId === "" || snap.frameCount < 2) return null;

      const value = Math.min(snap.frame, snap.frameCount - 1);
      const state = snap.state ?? {};
      const fileName = snap.characterFile ?? "";

      // 齿轮悬停 0.5 秒开菜单；点齿轮只负责「开」，不负责「关」（2026-10-21 用户定）
      const scheduleOpen = () => {
        if (open || draggingRef.current) return;
        cancelOpen();
        openTimerRef.current = setTimeout(() => {
          openTimerRef.current = null;
          if (!draggingRef.current) setOpen(true);
        }, 500);
      };
      // 唯一关闭路径：鼠标离开「齿轮 + 菜单」这片区域。留 200ms 宽限，
      // 让指针跨过齿轮与菜单之间的空隙时不会闪一下关掉。
      const scheduleClose = () => {
        cancelOpen();
        cancelClose();
        closeTimerRef.current = setTimeout(() => {
          closeTimerRef.current = null;
          setOpen(false);
        }, 200);
      };
      const persist = (patch) => {
        if (busy) return;
        setBusy(true);
        Promise.resolve(controller.saveState(patch))
          .catch(() => {})
          .finally(() => setBusy(false));
      };
      // dimmed：锁定后「agent 切换 / 跟随会话」两行变暗（纯视觉，仍可点）
      const row = (label, checked, onChange, title, dimmed) =>
        h(
          "label",
          { className: "dshsg-scenemenu__row" + (dimmed ? " is-dim" : ""), title: title },
          h("span", { className: "dshsg-scenemenu__label" }, label),
          h(Toggle, { checked: checked, onChange: onChange, disabled: busy, label: title ?? label }),
        );

      return h(
        "div",
        {
          className: "dshsg-slider",
          "data-plugin": PACKAGE_ID,
        },
        h("input", {
          className: "dshsg-slider__range",
          type: "range",
          min: 0,
          max: snap.frameCount - 1,
          step: 1,
          value: value,
          "aria-label": "立绘档位",
          onPointerDown: () => {
            draggingRef.current = true;
            controller.manualGesture = true;
            cancelOpen();
          },
          onPointerUp: () => {
            draggingRef.current = false;
            controller.commitManual();
          },
          onPointerCancel: () => { draggingRef.current = false; controller.commitManual(); },
          onKeyDown: () => { controller.manualGesture = true; },
          onKeyUp: () => controller.commitManual(),
          onBlur: () => controller.commitManual(),
          disabled: snap.bindingReady === false,
          onMouseEnter: () => setFileHover(true),
          onMouseLeave: () => setFileHover(false),
          onChange: (event) => controller.setFrame(Number(event.currentTarget.value)),
        }),
        h("span", { className: "dshsg-slider__label" }, value + 1 + "/" + snap.frameCount),
        h(
          "div",
          {
            className: "dshsg-gear",
            onMouseEnter: scheduleOpen,
            onMouseLeave: () => {
              cancelOpen();
              if (open) scheduleClose();
            },
          },
          h(
            "button",
            {
              className: "dshsg-slider__more" + (open ? " is-open" : ""),
              type: "button",
              "aria-label": "自动切换设置",
              "aria-expanded": open ? "true" : "false",
              // 只开不关：关闭只认「鼠标离开菜单区」
              onClick: () => {
                cancelOpen();
                cancelClose();
                setOpen(true);
              },
            },
            "⚙",
          ),
          open
            ? h(
                "div",
                {
                  className: "dshsg-scenemenu",
                  role: "menu",
                  onMouseEnter: cancelClose,
                  onMouseLeave: scheduleClose,
                },
                // 锁定后前两行变暗（纯视觉提示"现在不生效"，仍可点）
                row("agent 切换", state.allowAgentSwitch !== false, (next) => persist({ allowAgentSwitch: next }), "允许 agent 主动切换", state.locked === true),
                row("跟随会话", state.autoSwitch !== false, (next) => persist({ autoSwitch: next }), "跟随当前会话运行状态自动切换", state.locked === true),
                row("锁定", state.locked === true, (next) => persist({ locked: next }), "锁定（忽略一切自动切换）"),
              )
            : null,
        ),
        fileHover && fileName !== ""
          ? h("div", { className: "dshsg-filename" }, fileName)
          : null,
      );
    }

    function nextTimeoutSeconds(rules) {
      const used = new Set(rules.filter((rule) => rule.trigger === "timeout").map((rule) => rule.seconds));
      let seconds = 60;
      while (used.has(seconds)) seconds += 60;
      return seconds;
    }

    function RuleTriggerMenu({ controller, rule, rules, disabled, label, onChange }) {
      const [position, setPosition] = React.useState(null);
      const [toolsOpen, setToolsOpen] = React.useState(false);
      const anchor = React.useRef(null), menu = React.useRef(null), submenu = React.useRef(null);
      const close = () => { setPosition(null); setToolsOpen(false); };
      React.useEffect(() => {
        if (!position) return;
        const outside = (event) => {
          if (![anchor, menu, submenu].some((ref) => ref.current?.contains(event.target))) close();
        };
        const escape = (event) => { if (event.key === "Escape") { close(); anchor.current?.focus(); } };
        document.addEventListener("pointerdown", outside);
        document.addEventListener("keydown", escape);
        window.addEventListener("resize", close);
        // 宿主滚动时关闭浮层，浮层本身滚动不关闭，也不参与卡片尺寸计算。
        const scroll = (event) => { if (!menu.current?.contains(event.target) && !submenu.current?.contains(event.target)) close(); };
        document.addEventListener("scroll", scroll, true);
        return () => {
          document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape);
          window.removeEventListener("resize", close); document.removeEventListener("scroll", scroll, true);
        };
      }, [position]);
      React.useEffect(() => { close(); }, [disabled]);
      const choose = (trigger, tool) => {
        onChange({ trigger, file: rule.file, ...(trigger === "timeout" ? { seconds: rule.trigger === "timeout" ? rule.seconds : nextTimeoutSeconds(rules) } : {}),
          ...(trigger === "tool" ? { tool } : {}) }); close();
      };
      const caption = rule.trigger === "tool" ? "工具：" + rule.tool
        : SCENE_TRIGGERS.find(({ id }) => id === rule.trigger)?.label ?? rule.trigger;
      return h("div", null,
        h("button", { ref: anchor, type: "button", className: "dshsg-select dshsg-trigger-button", disabled,
          title: caption, "aria-label": label, "aria-haspopup": "menu", "aria-expanded": !!position,
          onClick: () => {
            if (position) { close(); return; }
            const rect = anchor.current?.getBoundingClientRect();
            if (!rect) return;
            const width = window.innerWidth, height = window.innerHeight;
            const left = Math.max(8, Math.min(rect.left, width - 198));
            setPosition({ left, top: Math.max(8, Math.min(rect.bottom + 4, height - 210)),
              side: left + 190 + 250 <= width - 8 ? "right" : "left", height });
          },
        }, caption + " ▾"),
        position ? h("div", { ref: menu, className: "dshsg-trigger-menu", role: "menu", "aria-label": "触发规则",
          style: { left: position.left + "px", top: position.top + "px", maxHeight: (position.height - position.top - 8) + "px", overflowY: "auto" } },
          ...SCENE_TRIGGERS.map(({ id, label: name }) => h("button", {
            key: id, type: "button", role: "menuitem", className: "dshsg-trigger-item",
            disabled: !["tool", "timeout"].includes(id) && id !== rule.trigger && rules.some((other) => other.trigger === id),
            "aria-haspopup": id === "tool" ? "menu" : undefined,
            "aria-expanded": id === "tool" ? toolsOpen : undefined,
            onMouseEnter: () => { setToolsOpen(id === "tool"); if (id === "tool") void controller.loadTools(); },
            onClick: () => { if (id === "tool") { setToolsOpen(true); void controller.loadTools(); } else choose(id); },
            onKeyDown: (event) => { if (id === "tool" && event.key === "ArrowRight") { setToolsOpen(true); void controller.loadTools(); } },
          }, name, id === "tool" ? h("span", null, "▶") : null)),
        ) : null,
        position && toolsOpen ? h("div", { ref: submenu, className: "dshsg-trigger-menu dshsg-tool-menu", role: "menu", "aria-label": "选择工具",
          style: { left: Math.max(8, Math.min(window.innerWidth - 258, position.side === "right" ? position.left + 190 : position.left - 250)) + "px",
            top: position.top + "px", maxHeight: Math.min(300, position.height - position.top - 8) + "px" } },
          controller.toolError ? h("div", { className: "dshsg-hint" }, controller.toolError)
            : controller.toolNames.length === 0 ? h("div", { className: "dshsg-hint" }, "暂无可选工具")
            : controller.toolNames.map((name) => h("button", { key: name, type: "button", role: "menuitem", className: "dshsg-trigger-item",
              disabled: rules.some((other) => other !== rule && other.trigger === "tool" && other.tool === name),
              onClick: () => choose("tool", name) }, name)),
        ) : null,
      );
    }

    function TimeoutSecondsField({ seconds, usedSeconds = [], disabled, onChange }) {
      const [raw, setRaw] = React.useState(String(seconds));
      React.useEffect(() => { setRaw(String(seconds)); }, [seconds]);
      const duplicate = usedSeconds.includes(Number(raw));
      const valid = /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw)) && Number(raw) <= Math.floor(Number.MAX_SAFE_INTEGER / 1000) && !duplicate;
      const commit = () => { if (valid && Number(raw) !== seconds) onChange(Number(raw)); };
      return h("label", { className: "dshsg-timeout" }, h("input", {
        type: "number", min: 1, step: 1, value: raw, disabled, "aria-label": "工作超时秒数", "aria-invalid": !valid,
        title: valid ? "连续工作达到此秒数时触发" : duplicate ? "此秒数已有超时规则" : "请输入至少 1 秒的整数",
        onChange: (event) => setRaw(event.currentTarget.value), onBlur: commit,
        onKeyDown: (event) => { if (event.key === "Enter") commit(); if (event.key === "Escape") setRaw(String(seconds)); },
      }), "s");
    }

    function PortraitTimingField({ controller, group, busy, run }) {
      const value = controller.portraitFadeFor(group?.id);
      const [raw, setRaw] = React.useState(String(value));
      React.useEffect(() => { setRaw(String(value)); }, [value, group?.id]);
      const disabled = busy || !group;
      const valid = /^\d+$/.test(raw) && Number.isInteger(Number(raw)) && Number(raw) <= MAX_PORTRAIT_FADE_MS;
      const commit = () => {
        if (disabled || !valid || Number(raw) === value) return;
        void run("portrait-timing", () => controller.setPortraitFade(group.id, Number(raw)));
      };
      return h("label", { className: "dshsg-row", title: "对话内表情切换动画时长" },
        h("span", { className: "dshsg-hint" }, "表情/立绘切换间隔"),
        h("span", { className: "dshsg-timing-input" },
          h("input", {
            type: "number", min: 0, max: MAX_PORTRAIT_FADE_MS, step: 1, value: raw,
            disabled, "aria-label": "表情/立绘切换间隔", "aria-invalid": !valid,
            onChange: (event) => setRaw(event.currentTarget.value), onBlur: commit,
            onKeyDown: (event) => {
              if (event.key === "Enter") { event.preventDefault(); commit(); }
              if (event.key === "Escape") setRaw(String(value));
            },
          }), "ms"),
      );
    }

    function AutoRuleEditor({ controller, group, busy, run }) {
      const rules = controller.rulesFor(group?.id);
      const files = group?.characters ?? [];
      const disabled = busy || !group || files.length === 0;
      const unused = SCENE_TRIGGERS.filter(({ id }) => id !== "tool" && !rules.some((rule) => rule.trigger === id));
      const fileLabel = (file) => group?.characterLabels?.[files.indexOf(file)] ?? file.split(/[\\/]/).pop();
      const save = (next) => {
        if (disabled) return;
        void run("scene-rules", async () => {
          await controller.setSceneRules(group.id, next);
        });
      };
      const update = (index, patch) => save(rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule));

      return h("div", { className: "dshsg-auto-rules" },
        h("div", { className: "dshsg-card__head" },
          h("span", { className: "dshsg-card__title" }, "自动触发立绘"),
          h("button", {
            className: "dshsg-btn",
            disabled,
            onClick: async () => {
              if (disabled) return;
              const trigger = unused[0]?.id ?? "timeout";
              const index = ROLES.includes(trigger) ? frameForRole(group.roles, trigger, files.length) : 0;
              save([...rules, { trigger, file: files[index], ...(trigger === "timeout" ? { seconds: nextTimeoutSeconds(rules) } : {}) }]);
            }, "aria-label": "添加自动触发规则",
          }, "＋ 添加规则"),
        ),
        h("div", { className: "dshsg-hint" }, group
          ? "当前皮肤组：" + group.name + "。选择后自动保存；新增条件仅在手动添加规则后生效。"
          : "启用并绑定皮肤组后，可添加自动触发规则。"),
        h("table", { className: "dshsg-rule-table", "aria-label": "自动触发立绘规则" },
          h("colgroup", null,
            h("col", { style: { width: "52px" } }),
            h("col", { style: { width: "30%" } }),
            h("col", null),
          ),
          h("thead", null, h("tr", null,
            ...["序号", "触发规则", "表情"].map((title) => h("th", { key: title, scope: "col" }, title)),
          )),
          h("tbody", null, rules.length === 0
            ? h("tr", null,
              h("td", null, "1"),
              h("td", null, h("span", { className: "dshsg-rule-default" }, "（默认规则）")),
              h("td", null, h("span", { className: "dshsg-rule-default" }, "（默认表情组）")),
            )
            : rules.map((rule, index) => h("tr", { key: rule.trigger === "tool" ? "tool:" + rule.tool
              : rule.trigger === "timeout" ? "timeout:" + rule.seconds : rule.trigger },
              h("td", null, String(index + 1)),
              h("td", null, h(RuleTriggerMenu, { controller, rule, rules, disabled, label: "触发条件 " + (index + 1),
                onChange: (next) => save(rules.map((item, i) => i === index ? next : item)) }),
                rule.trigger === "timeout" ? h(TimeoutSecondsField, { seconds: rule.seconds,
                  usedSeconds: rules.filter((other) => other !== rule && other.trigger === "timeout").map((other) => other.seconds), disabled,
                  onChange: (seconds) => update(index, { seconds }) }) : null),
              h("td", null, h("div", { className: "dshsg-rule-expression" },
                h("select", {
                  className: "dshsg-select", value: rule.file, disabled, title: fileLabel(rule.file),
                  "aria-label": "触发立绘 " + (index + 1),
                  onChange: (event) => update(index, { file: event.currentTarget.value }),
                },
                  !files.includes(rule.file) ? h("option", { value: rule.file }, fileLabel(rule.file) + "（文件已移除，规则不生效）") : null,
                  ...files.map((file) => h("option", { key: file, value: file }, fileLabel(file))),
                ),
                h("button", {
                  className: "dshsg-btn", disabled, "aria-label": "删除自动触发规则 " + (index + 1),
                  onClick: () => save(rules.filter((_rule, i) => i !== index)),
                }, "删除"),
              )),
            )),
          ),
        ),
        h("div", { className: "dshsg-hint" },
          "自动优先级：异常终止 ＞ 指定工具 ＞ 调用工具／执行命令 ＞ Thinking ＞ 工作超时 ＞ 工作中／空闲。超时可配置多档，已达到的最大秒数优先。工具至少保持 3s，且等待同批全部结束；重复调用刷新计时。执行命令指 Agent 运行终端或脚本，不含用户 / 命令。异常终止只认整轮最终失败或主动停止。"),
      );
    }

    const PALETTE_FIELDS = [
      ["background", "画布底色"], ["surface", "面板／卡片色"],
      ["accent", "强调色"],
      ["sidebar", "侧栏色"], ["code", "代码块底色"],
    ];
    const TEXT_PALETTE_FIELDS = [
      ["foreground", "主文字色", "--dsw-alias-label-primary"],
      ["secondaryForeground", "次要文字色", "--dsw-alias-label-secondary"],
      ["captionForeground", "辅助信息色", "--dsw-alias-label-caption"],
      ["inlineCodeForeground", "行内代码文字色", "--dsw-alias-label-primary"],
      ["codeForeground", "代码块文字色", "--dsw-alias-label-primary"],
    ];

    function normalizeHexInput(value) {
      const text = String(value).trim().replace(/^#/, "");
      if (/^[0-9a-f]{6}$/i.test(text)) return "#" + text.toLowerCase();
      if (/^[0-9a-f]{3}$/i.test(text)) return "#" + text.toLowerCase().split("").map((c) => c + c).join("");
      return null;
    }

    function PaletteColorField({ label, value, disabled, onChange, onValidity }) {
      const [raw, setRaw] = React.useState(value);
      const editing = React.useRef(false);
      React.useEffect(() => { if (!editing.current) setRaw(value); }, [value]);
      const valid = normalizeHexInput(raw) !== null;
      const commit = () => {
        const color = normalizeHexInput(raw);
        onValidity(color !== null);
        if (color !== null) { setRaw(color); if (color !== value) onChange(color); }
      };
      return h("div", { className: "dshsg-color-field" },
        h("span", { className: "dshsg-label" }, label),
        h("div", { className: "dshsg-color-inputs" },
          h("input", {
            className: "dshsg-color-swatch", type: "color", value, disabled,
            "aria-label": label + "取色盘", title: "选择颜色，可在取色盘内输入 RGB",
            onChange: (event) => {
              const color = event.currentTarget.value;
              setRaw(color); onValidity(true); onChange(color);
            },
          }),
          h("input", {
            className: "dshsg-color-hex", type: "text", value: raw, disabled,
            inputMode: "text", spellCheck: false, maxLength: 7,
            "aria-label": label + " HEX", "aria-invalid": !valid,
            onChange: (event) => {
              const text = event.currentTarget.value;
              const color = normalizeHexInput(text);
              setRaw(text); onValidity(color !== null);
              if (color !== null && color !== value) onChange(color);
            },
            onFocus: () => { editing.current = true; },
            onBlur: () => { editing.current = false; commit(); },
            onKeyDown: (event) => { if (event.key === "Enter") event.currentTarget.blur(); },
          }),
        ),
      );
    }

    /** 局部覆盖两套 token 中正在编辑的一套，不依赖应用当前的主题模式。 */
    function PaletteExamples({ tokens, palette, mode, kind }) {
      const style = { colorScheme: mode };
      for (const [name, value] of Object.entries(tokens ?? {})) {
        if (value?.[mode]) style[name] = value[mode];
      }
      // 显式回退到本示意的主文字色，隔离应用当前模式上的代码颜色。
      style["--dshsg-inline-code-color"] = palette?.[mode]?.inlineCodeForeground ?? "var(--dsw-alias-label-primary)";
      style["--dshsg-code-color"] = palette?.[mode]?.codeForeground ?? "var(--dsw-alias-label-primary)";
      const line = (width) => h("span", { className: "dshsg-palette-mini__line", style: width ? { width } : undefined });
      return kind === "interface" ?
        h("figure", { className: "dshsg-palette-example" },
          h("figcaption", null, "界面示意"),
          h("div", { className: "dshsg-palette-sample dshsg-palette-mini", style,
            role: "img", "aria-label": "界面配色示意：侧栏、选中项、卡片、消息与输入框" },
            h("div", { className: "dshsg-palette-mini__sidebar", "aria-hidden": true },
              h("div", { className: "dshsg-palette-mini__nav is-selected" }, line()),
              h("div", { className: "dshsg-palette-mini__nav" }, line()),
              h("div", { className: "dshsg-palette-mini__nav" }, line("55%")),
            ),
            h("div", { className: "dshsg-palette-mini__main", "aria-hidden": true },
              h("div", { className: "dshsg-palette-mini__card" }, line("42%"), line("85%")),
              h("div", { className: "dshsg-palette-mini__bubble" }, line()),
              h("div", { className: "dshsg-palette-mini__input" }, line("40%"),
                h("span", { className: "dshsg-palette-mini__send" }, "↑")),
            ),
          ),
        ) :
        h("figure", { className: "dshsg-palette-example" },
          h("figcaption", null, "文字示意"),
          h("div", { className: "dshsg-palette-sample dshsg-palette-text", style },
            h("p", null, "今天也有新的灵感。Hello, world!"),
            h("p", { className: "dshsg-palette-text__secondary" }, "次要说明：观察文字层次与清晰度。"),
            h("p", { className: "dshsg-palette-text__caption" }, "辅助信息 · 12:30"),
            h("p", null, "行内代码 ", h("code", null, "hello")),
            h("pre", null, h("code", null, 'const message = "你好";')),
          ),
        );
    }

    function PaletteActions({ label, dirty, invalid, busy, onSave, onDiscard }) {
      const canSave = dirty && !invalid && !busy;
      return h("div", { className: "dshsg-palette-actions", role: "group", "aria-label": label + "操作" },
        h("button", { className: canSave ? "dshsg-btn dshsg-btn--armed" : "dshsg-btn",
          disabled: !canSave, "aria-label": "保存" + label, onClick: onSave }, "保存"),
        h("button", { className: "dshsg-btn", disabled: busy || !(dirty || invalid),
          "aria-label": "撤销" + label, onClick: onDiscard }, "撤销"),
      );
    }

    function PaletteEditor({ controller, group, busy, run }) {
      const [mode, setMode] = React.useState(() => controller.isDarkTheme() ? "dark" : "light");
      const [invalid, setInvalid] = React.useState({});
      const [resetKey, setResetKey] = React.useState({ interface: 0, text: 0 });
      if (!group?.palette) return null;
      const draft = controller.draftFor("palette", group.id);
      const theme = draft?.theme ?? group.palette;
      const defaults = group.paletteDefaults ?? group.palette;
      const preview = controller.palettePreview?.groupId === group.id ? controller.palettePreview : group;
      const tokens = preview.previewTokens ?? preview.tokens;
      const palette = preview.palette;
      const customized = JSON.stringify(theme[mode]) !== JSON.stringify(defaults[mode]);
      const invalidHex = Object.values(invalid).some(Boolean);
      const edit = (patch, replace = false) => {
        const current = controller.draftFor("palette", group.id)?.theme ?? group.palette;
        const next = { ...current, [mode]: replace ? { ...patch } : { ...current[mode], ...patch } };
        controller.setDraft("palette", { groupId: group.id, theme: next });
        void controller.previewPalette(group.id, next);
      };
      const actions = (scope, label) => {
        const fields = PALETTE_SCOPE_FIELDS[scope];
        return h(PaletteActions, {
          label, busy, dirty: !samePalette(theme, group.palette, fields),
          invalid: fields.some((key) => invalid[key]),
          onSave: () => void run("save-palette-" + scope, () => controller.savePalette(group.id,
            controller.draftFor("palette", group.id)?.theme ?? group.palette, scope)),
          onDiscard: () => {
            setInvalid((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !fields.includes(key))));
            setResetKey((current) => ({ ...current, [scope]: (current[scope] ?? 0) + 1 }));
            void controller.discardPalette(scope);
          },
        });
      };
      return h("div", { className: "dshsg-card dshsg-palette-card" },
        h("div", { className: "dshsg-card__head" },
          h("span", { className: "dshsg-card__title" }, "UI 配色"),
          h("button", { className: "dshsg-btn", disabled: busy || !(customized || invalidHex),
            onClick: () => { setInvalid({}); setResetKey((keys) => ({ interface: keys.interface + 1, text: keys.text + 1 })); edit(defaults[mode], true); },
          }, "恢复默认"),
        ),
        h("div", { className: "dshsg-palette-modes", role: "group", "aria-label": "配色模式" },
          h("span", { className: "dshsg-label" }, "配色模式"),
          ...[["light", "浅色"], ["dark", "深色"]].map(([id, label]) => h("button", {
            key: id, className: "dshsg-btn", disabled: busy, "aria-pressed": mode === id,
            onClick: () => { setInvalid({}); setMode(id); },
          }, label)),
        ),
        h(SliderRow, {
          title: "对比度", minLabel: "柔和", maxLabel: "清晰", value: String(theme[mode].contrast),
          inputProps: { min: 0, max: 100, step: 1, value: theme[mode].contrast,
            "aria-label": "配色对比度", disabled: busy,
            onChange: (event) => edit({ contrast: Number(event.currentTarget.value) }),
          },
          after: [actions("contrast", "对比度")],
        }),
        h("div", { className: "dshsg-palette-sections" },
          ...[["interface", "界面配色", PALETTE_FIELDS], ["text", "文字配色", TEXT_PALETTE_FIELDS]].map(([kind, label, fields]) =>
            h("section", { key: kind, className: "dshsg-palette-section", "aria-label": label },
              h(PaletteExamples, { tokens, palette, mode, kind }),
              h("div", { className: "dshsg-palette-grid" },
                ...fields.map(([key, fieldLabel, token]) => h(PaletteColorField, {
                  key: group.id + ":" + mode + ":" + resetKey[kind] + ":" + key,
                  label: fieldLabel, value: theme[mode][key] ?? tokens?.[token]?.[mode] ?? theme[mode].foreground, disabled: busy,
                  onChange: (color) => edit({ [key]: color }),
                  onValidity: (valid) => setInvalid((current) => ({ ...current, [key]: !valid })),
                })),
                actions(kind, label),
              ),
            )),
        ),
        h("div", { className: "dshsg-hint dshsg-palette-status", role: "status" },
          invalidHex ? "请输入有效的 3 位或 6 位十六进制颜色。"
            : controller.paletteError || "选色实时预览。对比度、界面与文字分别保存或撤销，各自包含浅色、深色设置。"),
      );
    }

    /** 默认组与预设绑定共用一个控件入口；只渲染内容，保存仍由设置页统一调度。 */
    function renderSkinBindingsCard({ controller, groups, state, presets, busy, run }) {
      const choice = (value, emptyLabel, label, action, save) => h("span", { className: "dshsg-binding-choice" },
        h("select", {
          className: "dshsg-select" + (value === "" ? " dshsg-binding-default" : ""), value, disabled: busy, "aria-label": label,
          onChange: (event) => {
            const selected = event.currentTarget.value;
            void run(action, () => save(selected));
          },
        },
          ...(action === "bind" ? [h("option", { value: DISABLED_PRESET_GROUP }, "（不启用）")] : []),
          h("option", { value: "", className: "dshsg-binding-default" }, emptyLabel),
          ...groups.map((group) => h("option", { key: group.id, value: group.id }, group.name)),
        ),
      );
      let bindings;
      if (presets.supported === false) {
        bindings = h("div", { className: "dshsg-hint" }, "读不到预设名单（Host 的 agentPresets 服务不可用），暂时只能使用默认皮肤组。");
      } else if (presets.presets.length === 0) {
        bindings = h("div", { className: "dshsg-empty" }, "没有可用的预设。");
      } else {
        bindings = h("div", { className: "dshsg-list dshsg-binding-list" },
          ...presets.presets.map((preset) => h("div", { className: "dshsg-item dshsg-binding-item", key: preset.id },
            h("div", { className: "dshsg-item__meta" },
              h("span", { className: "dshsg-item__name" }, preset.name ?? preset.id),
              h("span", { className: "dshsg-item__sub" }, preset.broken ? "不可用：" + preset.broken : preset.id),
            ),
            choice(state.presets?.[preset.id] ?? "", "（使用默认组）", "预设皮肤组 " + preset.id,
              "bind", (value) => controller.rebind(preset.id, value)),
          )),
        );
      }
      return h("div", { className: "dshsg-card-stack dshsg-card-stack--plain dshsg-binding-card" },
        h("div", { className: "dshsg-card dshsg-binding-section" },
          h("div", { className: "dshsg-binding-row" },
            h("div", { className: "dshsg-binding-heading" },
              h("span", { className: "dshsg-card__title" }, "默认皮肤组"),
              h("span", { className: "dshsg-hint" }, "未设置指定皮肤组的通用皮肤组选项"),
            ),
            choice(state.defaultGroup ?? "", "（不启用）", "默认皮肤组", "default", (value) => controller.setDefaultGroup(value)),
          ),
        ),
        h("div", { className: "dshsg-card dshsg-binding-section" },
          h("div", { className: "dshsg-card__title" }, "按预设绑定皮肤组"),
          bindings,
        ),
      );
    }

    // 设置分区保持为纯渲染函数；草稿归控制器所有，操作锁仍由整页共享。
    function renderBackgroundSettings({ controller, activeId, count, busy, run }) {
      const defaultBlur = controller.packageDefault("blur", activeId).amount ?? 0;
      const defaultAlpha = controller.packageDefault("background", activeId).alpha ?? 100;
      const editingDisabled = activeId === "";
      const blurDraft = controller.draftFor("blur", activeId);
      const backgroundDraft = controller.draftFor("background", activeId);
      const backgroundEnabled = controller.backgroundEnabledFor(activeId);
      const savedBackgroundAlpha = controller.backgroundAlphaFor(activeId);
      const backgroundAlphaView = backgroundDraft?.alpha ?? savedBackgroundAlpha;
      const backgroundDirty = backgroundAlphaView !== savedBackgroundAlpha;
      const backgroundCustomized = backgroundAlphaView !== defaultAlpha;
      const savedBlur = controller.blurFor(activeId);
      const blurView = blurDraft?.amount ?? savedBlur;
      const blurDirty = blurDraft !== null && blurDraft.amount !== savedBlur;
      const blurCustomized = blurView !== defaultBlur;
      const editBlur = (amount) => {
        if (!controller.backgroundEnabledFor(activeId)) return;
        controller.setDraft("blur", { groupId: activeId, amount });
        controller.previewBlur(amount);
      };
      const editBackgroundAlpha = (alpha) => {
        if (!controller.backgroundEnabledFor(activeId)) return;
        controller.setDraft("background", { groupId: activeId, alpha });
        controller.previewBackgroundAlpha(alpha);
      };
      const resetBackgroundDraft = () => {
        controller.setDraft("blur", { groupId: activeId, amount: defaultBlur });
        controller.previewBlur(defaultBlur);
        editBackgroundAlpha(defaultAlpha);
      };
      const discardBackground = () => {
        controller.clearDraft("blur");
        controller.discardBlurPreview();
        controller.clearDraft("background");
        controller.discardBackgroundPreview();
      };
      const group = controller.currentGroup;
      const backgroundSwitch = () => h("input", {
        type: "checkbox",
        role: "switch",
        className: "dshsg-veil-switch",
        "aria-label": "开启背景",
        "aria-checked": backgroundEnabled,
        checked: backgroundEnabled,
        disabled: editingDisabled || count === 0 || busy !== "",
        onChange: (event) => {
          const enabled = event.currentTarget.checked;
          void run("toggle-background", () => controller.setBackgroundEnabled(activeId, enabled));
        },
      });
      if (count === 0) {
        return h("div", { className: "dshsg-card" },
          h("div", { className: "dshsg-card__head dshsg-veil-head" },
            h("span", { className: "dshsg-card__title" }, "背景"),
            backgroundSwitch()),
          h("div", { className: "dshsg-hint" }, "当前皮肤组没有背景图。"),
        );
      }
      const lightIndex = controller.backgroundIndexFor(group, false);
      const darkIndex = controller.backgroundIndexFor(group, true);
      const picker = (mode, label, current) =>
        h("div", { className: "dshsg-row" },
          h("span", { className: "dshsg-hint", style: { minWidth: "3em" } }, label),
          h("select", {
            className: "dshsg-select",
            value: String(current),
            "aria-label": label + "背景",
            disabled: editingDisabled || !backgroundEnabled || busy !== "",
            onChange: (event) => void run("background", async () => {
              await controller.setBackground(mode, Number(event.currentTarget.value));
            }),
          }, group.backgrounds.map((file, index) =>
            h("option", { value: String(index) }, file.split(/[\\/]/).pop()))),
        );
      return h("div", { className: backgroundEnabled ? "dshsg-card" : "dshsg-card dshsg-background--off" },
        // 卡片头：标题在左，保存/撤销/恢复默认在右上角
        h("div", { className: "dshsg-card__head dshsg-veil-head" },
          h("span", { className: "dshsg-card__title" }, "背景"),
          backgroundSwitch(),
          h(CardActions, {
            dirty: blurDirty || backgroundDirty,
            customized: blurCustomized || backgroundCustomized,
            // 目标组不可编辑时整体锁死（未启用 / 绑定组不存在）
            busy: busy !== "" || editingDisabled || !backgroundEnabled,
            onDiscard: discardBackground,
            onSave: () => {
              void run("save-background", async () => {
                await controller.saveBackgroundParams(activeId, { amount: blurView, alpha: backgroundAlphaView });
              });
            },
            // 只改草稿，不写盘：可再点「撤销」回滚，直到点「保存」
            onReset: resetBackgroundDraft,
          }),
        ),

        // 第一行：背景模糊（2026-10-21 用户要求提到最上）
        h(SliderRow, {
          title: "背景模糊",
          value: blurView + "%" + (blurView > 0 ? "（" + controller.blurPxFor(blurView) + "px）" : ""),
          inputProps: {
            // 用户看到的是 0–100%，内部线性映射到 0–24px
            min: 0,
            max: 100,
            step: 1,
            value: blurView,
            "aria-label": "背景模糊度",
            disabled: editingDisabled || !backgroundEnabled || busy !== "",
            onChange: (event) => editBlur(Number(event.currentTarget.value)),
          },
        }),

        h(SliderRow, {
          title: "背景 Alpha 值",
          value: backgroundAlphaView + "%",
          inputProps: {
            min: 0, max: 100, step: 1, value: backgroundAlphaView,
            "aria-label": "背景 Alpha 值",
            disabled: editingDisabled || !backgroundEnabled || busy !== "",
            onChange: (event) => editBackgroundAlpha(Number(event.currentTarget.value)),
          },
        }),

        // 分隔线挪到模糊与「浅色/深色绑定」之间
        h("div", { className: "dshsg-sep" }),
        // 加粗版（2026-10-22 用户要求）：这行是「背景模糊」与下面两个下拉的
        // 分节标题，比普通说明文字重要，用 --strong 只加粗、不换色。
        h("div", { className: "dshsg-hint dshsg-hint--strong" }, "浅色深色模式绑定设置"),
        picker("light", "浅色", lightIndex),
        picker("dark", "深色", darkIndex),
      );
    }

    function renderVeilSettings({ controller, activeId, busy, run }) {
      const veilDefault = { ...VEIL_DEFAULT, ...controller.packageDefault("veil", activeId) };
      if (activeId === "") return null;
      const savedVeil = controller.veilFor(activeId);
      const veilEnabled = controller.veilEnabled;
      const veilDraft = controller.draftFor("veil", activeId);
      const veilView = veilDraft !== null ? veilDraft : savedVeil;
      const veilDirty = veilDraft !== null
        && (veilDraft.strength !== savedVeil.strength
          || veilDraft.shift !== savedVeil.shift
          || veilDraft.feather !== savedVeil.feather);
      // 「已自定义」= **当前显示值**不等于产品默认值。
      // 用 veilView 而不是 savedVeil：这样「恢复默认」按下后（草稿已改、尚未保存）
      // 按钮立刻变灰，符合「点了恢复默认 → 又撤销」的直觉。
      const veilCustomized = veilView.strength !== veilDefault.strength
        || veilView.shift !== veilDefault.shift
        || veilView.feather !== veilDefault.feather;

      /** 改遮罩草稿并实时预览 */
      const editVeil = (patch) => {
        if (!controller.veilEnabled) return;
        const next = {
          groupId: activeId,
          strength: veilView.strength,
          shift: veilView.shift,
          feather: veilView.feather,
          ...patch,
        };
        controller.setDraft("veil", next);
        controller.previewVeilParams(next);
      };

      const resetVeilDraft = () => {
        const next = { groupId: activeId, ...veilDefault };
        controller.setDraft("veil", next);
        controller.previewVeilParams(next);
      };
      const discardVeil = () => {
        controller.clearDraft("veil");
        controller.discardVeilPreview();
      };
      return h("div", { className: veilEnabled ? "dshsg-card" : "dshsg-card dshsg-veil--off" },
        // 上边线由合并卡的相邻段样式绘制，下边线将开关与遮罩参数分开。
        h("div", { className: "dshsg-row" },
          h("span", { className: "dshsg-card__title" }, "左右布局翻转"),
          h(Toggle, {
            checked: controller.layoutDirection(activeId) === -1,
            label: "左右布局翻转",
            disabled: busy !== "",
            onChange: (next) => void run("flip-layout", async () => {
              await controller.setLayoutFlipped(activeId, next);
            }),
          }),
        ),
        h("div", { className: "dshsg-sep" }),
        h("div", { className: "dshsg-card__head dshsg-veil-head" },
          h("span", { className: "dshsg-card__title" }, "遮罩"),
            h("input", {
              type: "checkbox",
              role: "switch",
              className: "dshsg-veil-switch",
              "aria-label": "开启遮罩",
              "aria-checked": veilEnabled,
              checked: veilEnabled,
              disabled: busy !== "",
              onChange: (event) => {
                const enabled = event.currentTarget.checked;
                void run("toggle-veil", () => controller.setVeilEnabled(enabled));
              },
            }),
          h(CardActions, {
            dirty: veilDirty,
            customized: veilCustomized,
            busy: busy !== "" || !veilEnabled,
            onDiscard: discardVeil,
            onSave: () => {
              const toSave = {
                strength: veilView.strength,
                shift: veilView.shift,
                feather: veilView.feather,
              };
              void run("save-veil", async () => {
                await controller.saveVeilParams(activeId, toSave);
              });
            },
            // 恢复默认只改草稿，不写盘：可以再点「撤销」回滚，直到点「保存」
            onReset: resetVeilDraft,
          }),
        ),
        h(SliderRow, {
          title: "遮罩浓度",
          minLabel: "淡",
          maxLabel: "浓",
          value: Math.round(veilView.strength * 100) + "%",
          inputProps: {
            min: 0,
            max: 1,
            step: 0.01,
            // 非受控：拖动时由本地草稿驱动，避免被 store 的旧值弹回
            value: veilView.strength,
            "aria-label": "遮罩浓度",
            disabled: !veilEnabled,
            // 拖动实时预览，**不写盘**；写盘只发生在「保存」按钮
            onChange: (event) => editVeil({ strength: Number(event.currentTarget.value) }),
          },
        }),

        // 形状参数（与浓度同属一个面板，不再插分隔线）
        h(SliderRow, {
          title: "水平位移",
          minLabel: "左",
          maxLabel: "右",
          value: (veilView.shift > 0 ? "+" : "") + veilView.shift + " px",
          inputProps: {
            min: -2048,
            max: 2048,
            step: 1,
            value: veilView.shift,
            "aria-label": "遮罩水平位移",
            disabled: !veilEnabled,
            onChange: (event) => editVeil({ shift: Number(event.currentTarget.value) }),
          },
        }),
        h(SliderRow, {
          title: "羽化宽度",
          minLabel: "硬",
          maxLabel: "柔",
          value: veilView.feather + " %",
          inputProps: {
            min: 10,
            max: 100,
            step: 1,
            value: veilView.feather,
            "aria-label": "羽化宽度",
            disabled: !veilEnabled,
            onChange: (event) => editVeil({ feather: Number(event.currentTarget.value) }),
          },
        }),
      );
    }

    function renderPortraitLife({ controller, activeGroup, busy, run }) {
      if (!supportsPortraitRig(activeGroup)) return null;
      const rig = activeGroup.portraitRig;
      if (!rig.eyes && !rig.appendage) return null;
      const id = activeGroup.id;
      const option = (key, label, hint) => h("label", { className: "dshsg-row" },
        h("span", null, label, h("span", { className: "dshsg-hint", style: { marginLeft: 12 } }, hint)),
        h(Toggle, { label, checked: controller.state.portraitTiming?.[id]?.[key] !== false,
          disabled: !!busy, onChange: value => void run(key, () =>
            controller.saveState({ portraitTiming: { [id]: { [key]: value } } })) }));
      return h("div", { className: "dshsg-card" },
        h("span", { className: "dshsg-card__title" }, "立绘互动"),
        rig.eyes ? option("gaze", "目光跟随", "视线随鼠标移动，停留片刻后回正") : null,
        rig.appendage ? option("tail", "局部摆动", "掠过轻摆，点击触发，开启待机动画时偶尔轻摆") : null,
        option("idle", "待机动画", rig.eyes ? "轻微呼吸，睁眼时偶尔眨眼" : "偶尔摆动"),
        h("div", { className: "dshsg-hint" }, "开启系统的「减少动态效果」后，以上动画都会暂停。"));
    }

    function renderPortraitSettings({ controller, activeGroup, busy, run }) {
      // 与设置页统一口径：只用 controller.activeGroupId，不再 ?? groups[0] 兜底
      const target = activeGroup;
      if (target === undefined) return null;
      const p = controller.portraitDefaultsFor(target.id, target.presentation);
      const { scale: savedScale, offsetY: savedY, offsetX: savedX } = controller.portraitFor(target.id, target.presentation);

      // 当前编辑值：有草稿用草稿，否则用已保存值
      // （草稿存在 controller 上，关闭设置面板再回来仍在）
      const draft = controller.draftFor("portrait", target.id);
      const scaleValue = draft !== null ? draft.scale : savedScale;
      const offsetYValue = draft !== null ? draft.offsetY : savedY;
      const offsetXValue = draft !== null ? draft.offsetX : savedX;

      const isDirty = draft !== null
        && (draft.scale !== savedScale || draft.offsetY !== savedY || draft.offsetX !== savedX);
      // 按显示值判定自定义；保留覆盖记录以钉住当前值，不跟随未来 manifest 变化。
      const isCustomized = scaleValue !== (p.scale ?? 1)
        || offsetYValue !== (p.offsetY ?? 0)
        || offsetXValue !== (p.offsetX ?? 0);

      // 改草稿并实时预览
      const edit = (patch) => {
        const nextDraft = {
          groupId: target.id,
          scale: scaleValue,
          offsetY: offsetYValue,
          offsetX: offsetXValue,
          ...patch,
        };
        controller.setDraft("portrait", nextDraft);
        controller.previewPortrait(nextDraft);
      };

      return h("div", { className: "dshsg-card" },
        h("div", { className: "dshsg-card__head" },
          h("span", { className: "dshsg-card__title" }, "立绘位置"),
          h(CardActions, {
            dirty: isDirty,
            customized: isCustomized,
            busy: busy !== "",
            onDiscard: () => {
              controller.clearDraft("portrait");
              controller.discardPortraitPreview(target.presentation);
            },
            onSave: () => {
              const toSave = { scale: scaleValue, offsetY: offsetYValue, offsetX: offsetXValue };
              void run("save-portrait", async () => {
                await controller.setPortrait(target.id, toSave);
              });
            },
            // 恢复默认只改草稿，不写盘：可再点「撤销」回滚，直到点「保存」
            onReset: () => {
              const next = {
                groupId: target.id,
                scale: p.scale ?? 1,
                offsetY: p.offsetY ?? 0,
                offsetX: p.offsetX ?? 0,
              };
              controller.setDraft("portrait", next);
              controller.previewPortrait(next);
            },
          }),
        ),

        // 缩放
        h(SliderRow, {
          title: "缩放",
          minLabel: "小",
          maxLabel: "大",
          value: scaleValue.toFixed(2) + "×",
          inputProps: {
            min: 0.2,
            max: 2,
            step: 0.01,
            value: scaleValue,
            "aria-label": "立绘缩放",
            onChange: (event) => edit({ scale: Number(event.currentTarget.value) }),
          },
        }),

        // 垂直
        h(SliderRow, {
          title: "垂直位置",
          minLabel: "上",
          maxLabel: "下",
          value: (offsetYValue > 0 ? "+" : "") + offsetYValue + " px",
          inputProps: {
            min: -400,
            max: 400,
            step: 1,
            value: offsetYValue,
            "aria-label": "立绘垂直位置",
            onChange: (event) => edit({ offsetY: Number(event.currentTarget.value) }),
          },
        }),

        // 水平
        h(SliderRow, {
          title: "水平位置",
          minLabel: "左",
          maxLabel: "右",
          value: (offsetXValue > 0 ? "+" : "") + offsetXValue + " px",
          inputProps: {
            min: -400,
            max: 400,
            step: 1,
            value: offsetXValue,
            "aria-label": "立绘水平位置",
            onChange: (event) => edit({ offsetX: Number(event.currentTarget.value) }),
          },
        }),

        h("div", { className: "dshsg-hint" },
          "以立绘图片的中心为原点：正负数值让整张图相对中心平移，缩放也以中心为基准。按皮肤组分别保存。"),
      );
    }

    function renderChatAppearance({ controller, activeId, busy, run }, key) {
      if (!activeId) return null;
      const mask = key === "chatPortraitMask";
      const saved = controller.chatAppearance(activeId, key);
      const defaults = controller.chatAppearance(activeId, key, false);
      const draft = controller.draftFor(key, activeId);
      const value = draft?.value ?? saved;
      const invalid = draft?.invalid === true;
      const dirty = Object.keys(saved).some(name => saved[name] !== value[name]);
      const customized = Object.keys(defaults).some(name => defaults[name] !== value[name]);
      const title = mask ? "立绘防文字遮罩设置" : "文字背景设置";
      const edit = (delta, field, valid) => {
        const current = controller.draftFor(key, activeId);
        const invalidColors = delta === defaults ? {} : { ...current?.invalidColors };
        if (field) invalidColors[field] = !valid;
        controller.setDraft(key, { groupId: activeId,
          value: { ...(current?.value ?? saved), ...delta },
          invalidColors, invalid: Object.values(invalidColors).some(Boolean) });
        controller.syncChatAppearance?.();
      };
      const resetColorEditor = () => {
        if (!mask) controller.chatColorEditorVersion = (controller.chatColorEditorVersion ?? 0) + 1;
      };
      const slider = (name, label) => h(SliderRow, {
        title: label, value: value[name] + "%",
        inputProps: { min: 0, max: 100, step: 1, value: value[name],
          "aria-label": label, "aria-valuetext": value[name] + "%",
          disabled: !!busy, onChange: event => edit({ [name]: Number(event.currentTarget.value) }) },
      });
      return h("div", { key: activeId + key, className: "dshsg-card" },
        h("div", { className: "dshsg-card__head dshsg-veil-head" },
          h("span", { className: "dshsg-card__title" }, title),
          h("input", { type: "checkbox", role: "switch", className: "dshsg-veil-switch",
            "aria-label": "开启" + title, "aria-checked": value.enabled,
            checked: value.enabled, disabled: !!busy,
            onChange: event => edit({ enabled: event.currentTarget.checked }) }),
          h(CardActions, { dirty: dirty || invalid, customized: customized || invalid, busy: !!busy,
            saveDisabled: invalid,
            onDiscard: () => { resetColorEditor(); controller.clearDraft(key); controller.syncChatAppearance?.(); },
            onReset: () => { resetColorEditor(); edit(defaults); },
            onSave: () => void run("save-" + key, async () => {
              await controller.setChatAppearance(activeId, key, value);
              controller.clearSavedDraft(key, draft);
              controller.syncChatAppearance?.();
            }) }),
        ),
        mask ? slider("threshold", "遮罩临界值")
          : [["color", "浅色模式底板"], ["darkColor", "深色模式底板"]].map(([name, label]) =>
            h(PaletteColorField, { key: activeId + ":" + name + ":" + (controller.chatColorEditorVersion ?? 0),
              label, value: value[name], disabled: !!busy,
              onValidity: valid => {
                const nowInvalid = controller.draftFor(key, activeId)?.invalidColors?.[name] === true;
                if (nowInvalid === valid) edit({}, name, valid);
              },
              onChange: color => edit({ [name]: color }, name, true) })),
        slider("opacity", mask ? "立绘保留不透明度" : "底板不透明度"),
        h("div", { className: "dshsg-hint" }, mask ? "立绘在聊天列两侧渐隐，不移动文字。"
          : "只为回复正文加气泡；短句收拢，长文按聊天列宽度换行。"),
      );
    }

    function renderAutoSwitchSettings({ controller, activeGroup, snap, busy, run }) {
      const state = snap.state ?? {};
      const activeId = controller.activeGroupId ?? "";
      return h("div", { className: "dshsg-card" },
        h("div", { className: "dshsg-card__title" }, "自动切换档位"),
        h("div", { className: "dshsg-row" },
          h("span", { className: "dshsg-hint", style: { flex: 1 } }, "允许 agent 主动切换"),
          h(Toggle, {
            checked: state.allowAgentSwitch !== false,
            label: "允许 agent 主动切换",
            disabled: busy !== "",
            onChange: (next) => void run("allow-agent", async () => {
              await controller.saveState({ allowAgentSwitch: next });
            }),
          }),
        ),
        h("div", { className: "dshsg-row" },
          h("span", { className: "dshsg-hint", style: { flex: 1 } }, "跟随当前会话运行状态自动切换"),
          h(Toggle, {
            checked: state.autoSwitch !== false,
            label: "跟随会话状态自动切换",
            disabled: busy !== "",
            onChange: (next) => void run("auto-switch", async () => {
              await controller.saveState({ autoSwitch: next });
            }),
          }),
        ),
        h("div", { className: "dshsg-row" },
          h("span", { className: "dshsg-hint", style: { flex: 1 } }, "锁定（忽略一切自动切换）"),
          h(Toggle, {
            checked: state.locked === true,
            label: "锁定自动切换",
            disabled: busy !== "",
            onChange: (next) => void run("locked", async () => {
              await controller.saveState({ locked: next });
            }),
          }),
        ),
        snap.lastScene !== null
          ? h("div", { className: "dshsg-hint" },
              "最近一次自动切换：" + snap.lastScene.frame + "/" + Math.max(1, snap.frameCount) +
              (snap.lastScene.role === "" ? "" : "（" + snap.lastScene.role + "）") +
              " · 来自 " + (snap.lastScene.source === "system" ? "会话状态" : "agent") +
              (snap.lastScene.reason === "" ? "" : " · " + snap.lastScene.reason))
          : h("div", { className: "dshsg-hint" },
              "未设置规则时沿用皮肤包默认立绘。锁定后 Agent 与自动切换都不生效，手动滑条仍然可用。"),
        h("div", { className: "dshsg-sep" }),
        h(PortraitTimingField, { key: activeId, controller, group: activeGroup, busy: busy !== "", run }),
        h("div", { className: "dshsg-sep" }),
        h(AutoRuleEditor, { controller, group: activeGroup, busy: busy !== "", run }),
      );
    }

    function renderSkinImportSettings({ controller, groups, busy, run, fileRef, progress, setProgress }) {
      const onPick = (event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file === undefined) return;
        void run("import", async () => {
          await controller.importPackage(file, setProgress);
        });
      };

      return h("div", { className: "dshsg-card" },
        h("div", { className: "dshsg-card__title" }, "导入皮肤组"),
        h("div", { className: "dshsg-hint" },
          "选择 ZIP 皮肤包。新版只需清单与声明的背景、立绘或品牌素材，不必三项齐全。"),
        h("div", { className: "dshsg-row" },
          h("input", {
            ref: fileRef,
            type: "file",
            accept: ".zip,application/zip",
            style: { display: "none" },
            onChange: onPick,
          }),
          h("button", {
            className: "dshsg-btn dshsg-btn--primary",
            disabled: busy !== "",
            onClick: () => { if (fileRef.current !== null) fileRef.current.click(); },
          }, "选择 ZIP 文件"),
          busy === "import" ? h("span", { role: "status", className: "dshsg-hint" }, progress) : null,
        ),
        h("div", { className: "dshsg-sep" }),
        h("div", { className: "dshsg-card__title" }, "已安装的皮肤组"),
        groups.length === 0
          ? h("div", { className: "dshsg-empty" }, "还没有皮肤组，先导入一个 ZIP 包。")
          : h("div", { className: "dshsg-list" },
              ...groups.map((group) =>
                h("div", { className: "dshsg-item", key: group.id },
                  h("div", { className: "dshsg-item__meta" },
                    h("span", { className: "dshsg-item__name" }, group.name),
                    h("span", { className: "dshsg-item__sub" },
                      [group.frameCount ? group.frameCount + " 档立绘" : "", group.backgrounds.length > 0 ? "含背景" : "", group.brand ? "含品牌" : "", "v" + group.version].filter(Boolean).join(" · ")),
                  ),
                  h("button", {
                    className: "dshsg-btn", disabled: busy !== "",
                    onClick: () => controller.exportPackage(group.id, "current"), title: "携带当前已保存的调整",
                  }, "导出当前"),
                  h("button", {
                    className: "dshsg-btn", disabled: busy !== "",
                    onClick: () => controller.exportPackage(group.id, "author"), title: "仅导出作者默认配置",
                  }, "导出原版"),
                  h("button", {
                    className: "dshsg-btn dshsg-btn--danger",
                    disabled: busy !== "",
                    onClick: () => {
                      if (!window.confirm("确定删除「" + group.name + "」？相关预设绑定也会一并解除。")) return;
                      void run("remove", async () => {
                        await controller.removeGroup(group.id);
                      });
                    },
                  }, "删除"),
                ),
              ),
            ),
      );
    }

    function BrandSettings({ controller, group, busy, run }) {
      const saved = controller.brandAppearance(group.id);
      const [draft, setDraft] = React.useState(null);
      const [invalid, setInvalid] = React.useState({});
      const [revision, setRevision] = React.useState(0);
      if (!saved) return null;
      const edit = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
      const value = { ...saved, ...draft };
      const clear = () => {
        setDraft(null);
        setInvalid({});
        setRevision(n => n + 1);
      };
      const color = (name, label, fallback) => h(PaletteColorField, {
        key: name + ":" + revision, label, value: value[name] ?? fallback, disabled: !!busy,
        onChange: next => edit(name, next), onValidity: valid => setInvalid(flags =>
          flags[name] === !valid ? flags : { ...flags, [name]: !valid }),
      });
      const switchRow = (name, label) => h("div", { className: "dshsg-row" },
        h("span", { className: "dshsg-label" }, label),
        h(Toggle, { checked: value[name] === true, label, disabled: !!busy,
          onChange: next => edit(name, next) }));
      return h("div", { className: "dshsg-card" },
        h("div", { className: "dshsg-card__head" },
          h("span", { className: "dshsg-card__title" }, "品牌与欢迎语"),
          h(CardActions, {
            dirty: draft !== null || Object.values(invalid).some(Boolean),
            customized: false,
            busy: !!busy,
            saveDisabled: Object.values(invalid).some(Boolean),
            onDiscard: clear,
            onSave: () => void run("save-brand", async () => {
              if (!draft) return;
              await controller.saveBrand(group.id, draft);
              clear();
            }),
          })),
        h("div", { className: "dshsg-hint" }, "图标和字标素材由皮肤包提供。PNG 保持原色；可染色 SVG 可单独调色。"),
        /\.svg$/i.test(value.mark ?? "") ? [
          color("markColor", "浅色模式图标色（侧栏与首页）", "#2563eb"),
          color("markDarkColor", "深色模式图标色（侧栏与首页）", value.markColor ?? "#2563eb"),
        ] : null,
        /\.svg$/i.test(value.wordmark ?? "") ? [
          color("wordmarkColor", "浅色模式字标色", "#202124"),
          color("wordmarkDarkColor", "深色模式字标色", "#f1f3f4"),
        ] : null,
        h("label", { className: "dshsg-hint" }, "侧栏名称",
          h("input", {
            value: value.wordmarkText ?? "", type: "text", maxLength: 64, disabled: !!busy,
            placeholder: "留空使用皮肤包字标或原版名称", style: { display: "block", width: "100%", boxSizing: "border-box" }, "aria-label": "侧栏名称",
            onChange: event => edit("wordmarkText", event.currentTarget.value),
          })),
        switchRow("showHarness", "显示 HARNESS 徽章"),
        switchRow("showPreview", "显示「预览版」徽章"),
        h("div", { className: "dshsg-hint" }, "首页欢迎语由皮肤包定义。如需修改，请更新包内清单并重新导入。"),
      );
    }

    function SettingsPage({ controller }) {
      const snap = React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
      const [presets, setPresets] = React.useState({ supported: false, presets: [] });
      const [busy, setBusy] = React.useState("");
      const [error, setError] = React.useState("");
      const [progress, setProgress] = React.useState("");
      const fileRef = React.useRef(null);

      React.useEffect(() => {
        void controller.load();
        api("/presets")
          .then((data) => setPresets({
            supported: data.supported === true,
            presets: Array.isArray(data.presets) ? data.presets : [],
          }))
          .catch(() => setPresets({ supported: false, presets: [] }));
      }, [controller]);

      // 用 ref 承载"进行中"标记，而不是闭包里的 busy：
      // busy 是上一次渲染的值，同一 tick 内连点两次都能通过判空，导致重复提交。
      const busyRef = React.useRef(false);

      const run = async (label, task) => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(label);
        setError("");
        try {
          await task();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          busyRef.current = false;
          setBusy("");
        }
      };

      const groups = snap.groups ?? [];
      const state = snap.state ?? {};

      // 编辑目标与渲染控制器一致；无活动组时禁止编辑，不回退到 groups[0]。
      const activeId = controller.activeGroupId ?? "";
      const activeGroup = activeId === ""
        ? undefined
        : (groups.find((item) => item.id === activeId) ?? undefined);
      const enabledGroup = state.enabled !== false && !!activeGroup;
      const hasBackground = enabledGroup && (snap.backgroundCount ?? 0) > 0;
      const hasPortrait = enabledGroup && (snap.frameCount ?? 0) > 0;
      const openingGroup = activeGroup ?? (state.enabled === false ? groups.find(group => group.id === state.defaultGroup) : undefined);
      const entranceEnabled = state.portraitTiming?.[openingGroup?.id]?.entrance !== false;
      const activeSettings = { controller, activeId, busy, run };
      const settingsModule = (title, ...cards) => h("div", { className: "dshsg-card-stack", role: "group", "aria-label": title },
        h("div", { className: "dshsg-card" },
          h("span", { className: "dshsg-card__title", role: "heading", "aria-level": 3 }, title)),
        ...cards,
      );

      return h(
        "div",
        { className: "dshsg-page", "data-plugin": PACKAGE_ID },

        (error || snap.error || snap.memoryError || snap.headpatError || snap.catalogError) ? h("div", { className: "dshsg-error dshsg-settings-error", role: "alert" }, error || snap.error || snap.memoryError || snap.headpatError || snap.catalogError) : null,

        h("div", { className: "dshsg-card" },
          h("div", { className: "dshsg-row" },
            h("span", { className: "dshsg-card__title" }, "启用皮肤组"),
            h(Toggle, {
              checked: state.enabled !== false,
              label: "启用皮肤组",
              disabled: busy !== "",
              onChange: (next) => void run("toggle", async () => {
                await controller.setEnabled(next);
              }),
            }),
          ),
          h("div", { className: "dshsg-hint" }, "关闭后完全使用 DSH 原生配色与外观，已导入的皮肤组会保留。"),
        ),

        openingGroup?.portraitRig?.opening ? h("label", { className: "dshsg-card" },
          h("span", { className: "dshsg-row" },
            h("span", { className: "dshsg-card__title" }, "开机动画"),
            h("span", { className: "dshsg-hint", style: { marginLeft: "auto" } }, entranceEnabled ? "已开启" : "已关闭"),
            h("input", { type: "checkbox", role: "switch", className: "dshsg-veil-switch",
              "aria-label": "开机动画", checked: entranceEnabled, disabled: !!busy,
              onChange: event => {
                const entrance = event.currentTarget.checked;
                void run("entrance", () => controller.saveState({ portraitTiming: { [openingGroup.id]: { entrance } } }));
              } }),
          ),
          h("span", { className: "dshsg-hint" }, !entranceEnabled
            ? "下次打开网页时不加载开机动画。目光跟随、尾鳍和待机设置保持不变。"
            : "使用此皮肤组时自动播放，点击或按键跳过。开启「减少动态效果」时不播放。"),
        ) : null,

        // A 方案：常用换肤入口前移，构图随后；导入与完整资产列表放到页尾。
        renderSkinBindingsCard({ controller, groups, state, presets, busy: busy !== "", run }),

        h("div", { className: "dshsg-card" },
          h("div", { className: "dshsg-card__title", role: "status" },
            "当前皮肤组：" + (activeGroup?.name ?? "未启用")),
        ),

        hasBackground ? settingsModule("背景",
          renderBackgroundSettings({ ...activeSettings, count: snap.backgroundCount }),
          renderVeilSettings(activeSettings),
        ) : null,
        hasPortrait ? settingsModule("立绘",
          renderPortraitLife({ ...activeSettings, activeGroup }),
          renderPortraitSettings({ ...activeSettings, activeGroup }),
          renderChatAppearance(activeSettings, "chatPortraitMask"),
          renderAutoSwitchSettings({ ...activeSettings, activeGroup, snap }),
        ) : null,
        enabledGroup && activeGroup.brand ? h(BrandSettings, {
          key: activeId, controller, group: activeGroup, busy, run,
        }) : null,
        enabledGroup ? settingsModule("通用外观",
          renderChatAppearance(activeSettings, "chatTextPlate"),
          h(PaletteEditor, { key: activeId, controller, group: activeGroup, busy: busy !== "", run }),
        ) : null,
        renderSkinImportSettings({ controller, groups, busy, run, fileRef, progress, setProgress }),

      );
    }

    // ------------------------------------------------------------ 会话 preset

    // pickCurrentSessionId 定义在文件上部（档位语义那一节），preset 跟随与
    // 自动切档共用同一个判定，避免两处漂移。

    // <shared-brand>
    // 由 scripts/sync-brand-client.mjs 同步。
    // Optional RC.3 branding. No private state, prompt injection, or host component replacement.
    function brandGreetingPicker(random = Math.random) {
      const previous = new Map();
      return (id, list) => {
        const choices = [...new Set(list)].filter(s => typeof s === "string" && s.trim());
        const nonRepeating = choices.filter(s => s !== previous.get(id));
        const pool = nonRepeating.length ? nonRepeating : choices;
        const chosen = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))] || "";
        if (chosen) previous.set(id, chosen);
        return chosen;
      };
    }

    // Recognize placeholders, but never look up arbitrary object properties or private host data.
    // No providers are installed by default; unrecognized placeholders are preserved literally.
    function formatBrandGreeting(template, providers = new Map()) {
      return String(template ?? "").replace(/\{([^{}]{1,40})\}/g, (literal, key) => {
        try {
          const value = providers.get(key)?.();
          return typeof value === "string" ? value : literal;
        } catch { return literal; }
      });
    }

    function mountBrandClient(ctx, controller, React, assetUrl, claimGreeting) {
      if (typeof document === "undefined" || !document.body || typeof MutationObserver !== "function") return;
      const OWN = "data-dshsg-welcome-owned";
      const ORIGINAL = "data-dshsg-welcome-original";
      const MAIN = '[data-conversation-content][data-conversation-variant="main"][data-content-phase="hero"]';
      const MARK = '[data-slot="conversation.hero.brand.mark"]';
      const css = document.createElement("style");
      css.dataset.plugin = "dsh-skin-groups-welcome";
      css.textContent = "[" + ORIGINAL + "]{display:none!important}";
      document.head.append(css);
      const picker = brandGreetingPicker();
      const images = new Map();
      const disposers = new Map();
      const passes = name => node => [...node?.classList ?? []].some(cls => cls.endsWith("_" + name));
      const hitbox = passes("fishHitbox"), headline = passes("headline"), stack = passes("stack");
      const titleGroup = passes("titleGroup"), previewBadge = passes("previewBadge");
      let stopped = false, scheduled = false, current = null, visit = null, painted = null, rejected = null;
      const trim = s => typeof s === "string" ? s.trim() : "";
      const color = s => /^#[0-9a-f]{6}$/i.test(trim(s)) ? trim(s) : "var(--dsw-alias-label-primary, currentColor)";
      const svg = s => /\.(svg)$/i.test(trim(s));
      const nativeInk = "var(--dsw-alias-label-primary, currentColor)";
      function schedule() {
        if (stopped || scheduled) return;
        scheduled = true;
        queueMicrotask(() => { scheduled = false; if (!stopped) update(); });
      }
      function clear() {
        if (!painted) return;
        painted.row.removeAttribute(ORIGINAL);
        painted.custom.remove();
        painted = null;
      }
      function find() {
        const mains = [...document.querySelectorAll(MAIN)];
        if (mains.length !== 1) return null;
        const main = mains[0];
        // A retained or background occurrence is not a visible welcome entrance.
        if (document.visibilityState === "hidden" || main.closest("[hidden], [aria-hidden='true']")
            || !main.getClientRects().length || getComputedStyle(main).visibility !== "visible") return { main, deferred: true };
        const seats = [...main.querySelectorAll("[data-composer-seat]")].filter(x => x.closest("[data-conversation-content]") === main);
        if (seats.length !== 1) return null;
        const seat = seats[0];
        const marks = [...seat.querySelectorAll(MARK)].filter(x => x.closest("[data-composer-seat]") === seat && x.closest("[data-conversation-content]") === main);
        if (marks.length !== 1) return { main };
        const hit = marks[0].parentElement;
        const row = hit?.parentElement;
        const titles = row?.children[1];
        if (!hitbox(hit) || !headline(row) || !stack(row?.parentElement) || row.children.length !== 2
          || row.firstElementChild !== hit || !titleGroup(titles) || titles.children.length < 1 || titles.children.length > 2
          || (titles.children.length === 2 && !previewBadge(titles.children[1]))) return { main };
        return { main, row, title: titles.children[0], badge: titles.children[1], hit };
      }
      function dimensions(img, size, max) {
        return Math.max(1, Math.min(max, size * img.width / img.height));
      }
      function artStyle(item, ink, size, max) {
        const width = dimensions(item, size, max);
        const base = { width, height: size, maxWidth: "100%", flex: "none", display: "inline-block", verticalAlign: "middle" };
        if (!item.vector) return { ...base, objectFit: "contain" };
        return { ...base, backgroundColor: ink, mask: "url(" + JSON.stringify(item.url) + ") center / contain no-repeat" };
      }
      function preload(group, file, kind) {
        if (!trim(file)) return null;
        const vector = svg(file);
        if (vector && globalThis.CSS?.supports && !CSS.supports("mask", "url(x) center / contain no-repeat")) return null;
        const url = assetUrl(group.id, kind, 0, group.assetRevision ?? group.revision);
        if (images.has(url)) return images.get(url);
        const item = { url, vector, ready: false, failed: false, width: 0, height: 0 };
        images.set(url, item);
        if (images.size > 64) images.delete(images.keys().next().value);
        const image = new Image();
        const fail = () => { item.failed = true; schedule(); };
        image.onload = () => {
          const finish = () => {
            item.width = image.naturalWidth;
            item.height = image.naturalHeight;
            item.ready = item.width > 0 && item.height > 0;
            if (!item.ready) item.failed = true;
            schedule();
          };
          if (typeof image.decode === "function") image.decode().then(finish, fail);
          else finish();
        };
        image.onerror = fail;
        image.src = url;
        return item;
      }
      function reactArt(item, ink, size, max, label) {
        const style = artStyle(item, ink, size, max);
        return item.vector
          ? React.createElement("span", { role: label ? "img" : undefined, "aria-label": label || undefined, "aria-hidden": !label || undefined, style })
          : React.createElement("img", { src: item.url, alt: label ?? "", style });
      }
      const getCurrent = () => current;
      function SidebarMark({ size = 24 }) {
        const value = React.useSyncExternalStore(subscribeVisual, getCurrent);
        return value?.mark?.ready ? reactArt(value.mark, value.markInk, size, size) : null;
      }
      function SidebarName() {
        const value = React.useSyncExternalStore(subscribeVisual, getCurrent);
        if (!value) return null;
        const { wordmark, wordmarkInk, name, showHarness } = value;
        return React.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", minWidth: 0 } },
          wordmark?.ready ? reactArt(wordmark, wordmarkInk, 22, 145, name || undefined)
            : React.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: nativeInk } }, name),
          showHarness ? React.createElement("span", { style: { fontSize: 9, fontWeight: 600, color: "var(--dsw-alias-label-inverse, #fff)", background: nativeInk, borderRadius: 3, padding: "1px 4px", flex: "none" } }, "HARNESS") : null);
      }
      function slot(name, live, component) {
        if (!live) {
          const off = disposers.get(name);
          disposers.delete(name);
          try { off?.(); } catch {}
          return;
        }
        if (!disposers.has(name)) {
          try {
            const off = ctx.slots.inject(name, () => ctx.slots.register({ name, priority: -5 }, component));
            if (typeof off === "function") disposers.set(name, off);
          } catch { /* Do not compete with another owner. Retry on the next group. */ }
        }
      }
      function paint(found, greeting, values) {
        const { row, title, badge, hit } = found;
        const custom = document.createElement("div");
        custom.setAttribute(OWN, "");
        custom.style.cssText = "display:none;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;min-width:0;max-width:100%;font-size:26px;line-height:1.25;font-weight:500;color:" + nativeInk;
        if (values.mark?.ready) {
          const item = values.mark;
          const icon = document.createElement(item.vector ? "span" : "img");
          if (!item.vector) { icon.src = item.url; icon.alt = ""; }
          icon.setAttribute("aria-hidden", "true");
          Object.assign(icon.style, artStyle(item, values.markInk, 34, 34), { width: "34px", height: "34px" });
          custom.append(icon);
        } else {
          // Keep the existing visual when a pack customizes only the text. This detached SVG
          // comes exclusively from the built-in fallback, never from imported content.
          const native = hit.querySelector(":scope > [data-slot] > svg");
          if (native?.namespaceURI === "http://www.w3.org/2000/svg" && native.querySelector(":scope > path")) {
            const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            for (const key of ["width", "height", "viewBox", "fill"]) {
              if (native.hasAttribute(key)) icon.setAttribute(key, native.getAttribute(key));
            }
            const path = document.createElementNS(icon.namespaceURI, "path");
            path.setAttribute("d", native.querySelector(":scope > path").getAttribute("d") ?? "");
            path.setAttribute("fill", "currentColor");
            icon.append(path);
            icon.setAttribute("aria-hidden", "true");
            custom.append(icon);
          }
        }
        const text = document.createElement("span");
        text.textContent = greeting || title.textContent;
        text.style.cssText = "min-width:0;max-width:100%;overflow-wrap:anywhere;text-align:center";
        custom.append(text);
        if (values.showPreview && badge?.textContent) {
          const small = document.createElement("span");
          small.textContent = badge.textContent;
          small.style.cssText = "align-self:flex-start;font-size:12px;border:1px solid currentColor;border-radius:999px;padding:1px 6px;white-space:nowrap";
          custom.append(small);
        }
        row.after(custom);
        row.setAttribute(ORIGINAL, "");
        if (getComputedStyle(row).display !== "none") {
          row.removeAttribute(ORIGINAL);
          custom.remove();
          rejected = row;
          return;
        }
        custom.style.display = "flex";
        painted = { row, custom, values, greeting };
      }
      function update() {
        const group = controller.currentGroup;
        const config = group && controller.bindingReady && controller.state?.enabled !== false
          ? controller.brandAppearance(group.id) : null;
        const live = config && config.enabled !== false;
        const dark = controller.isDarkTheme?.() === true;
        const mark = live ? preload(group, config.mark, "brand-mark") : null;
        const wordmark = live ? preload(group, config.wordmark, "brand-wordmark") : null;
        const name = live ? trim(config.wordmarkText) : "";
        // The official wordmark combines the name and HARNESS in one SVG. A ready,
        // mark-only customization can hide its badge using a plain literal label.
        // A pending or broken requested wordmark instead keeps the official fallback.
        const markOnlyName = mark?.ready && !trim(config.wordmark) && !name && config.showHarness !== true
          ? "deepseek" : "";
        const next = {
          mark: mark?.ready ? mark : null, wordmark: wordmark?.ready ? wordmark : null, name: name || markOnlyName,
          markInk: color(dark ? (config?.markDarkColor || config?.markColor) : config?.markColor), wordmarkInk: color(dark ? config?.wordmarkDarkColor : config?.wordmarkColor),
          showHarness: live && config.showHarness === true, showPreview: live && config.showPreview === true,
        };
        const valuesChanged = !current || Object.keys(next).some(k => next[k] !== current[k]);
        if (valuesChanged) {
          current = next;
          for (const fn of visualListeners) fn();
        }
        slot("sidebar.brand.mark", !!next.mark, SidebarMark);
        slot("sidebar.brand.name", !!next.wordmark || !!next.name, SidebarName);
        const found = find();
        if (found?.deferred) return;
        const greetings = Array.isArray(config?.greetings) ? config.greetings : [];
        const wantsGreeting = greetings.length > 0 || (typeof claimGreeting === "function" && !!config?.greetingSchedule);
        if (!found || !live || (!config.mark && !wantsGreeting)) {
          clear();
          // A pending group is not a navigation away from the current welcome row.
          if (!found || controller.bindingReady) visit = null;
          return;
        }
        const signature = JSON.stringify([greetings, config.greetingSchedule]);
        if (visit && (visit.main !== found.main || visit.id !== group.id || visit.signature !== signature)) { visit = null; rejected = null; }
        if (!found.row || found.row === rejected || (config.mark && !next.mark)) { clear(); return; }
        if (!visit) {
          // Confirm our scoped stylesheet can actually hide the native row
          // before asking the Host to spend this instance's first-welcome quota.
          clear();
          found.row.setAttribute(ORIGINAL, "");
          const canDisplay = getComputedStyle(found.row).display === "none";
          found.row.removeAttribute(ORIGINAL);
          if (!canDisplay) { rejected = found.row; return; }
          const thisVisit = { main: found.main, id: group.id, signature, raw: "", period: "", waiting: false };
          visit = thisVisit;
          rejected = null;
          if (wantsGreeting && typeof claimGreeting === "function") {
            const token = globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
            thisVisit.waiting = true;
            // The host owns the claim once dispatched. Ignore stale UI results rather
            // than trying to undo a server decision or issuing another claim on failure.
            Promise.resolve().then(() => {
              if (stopped || visit !== thisVisit) return null;
              return claimGreeting(group.id, token);
            }).then(result => {
              if (stopped || visit !== thisVisit) return;
              thisVisit.waiting = false;
              thisVisit.raw = trim(result?.line);
              thisVisit.period = trim(result?.period);
              schedule();
            }, () => {
              if (stopped || visit !== thisVisit) return;
              thisVisit.waiting = false;
              schedule();
            });
          } else {
            thisVisit.raw = picker(group.id, greetings);
          }
        }
        // Only the skin display name and the Host's public period label are exposed.
        const greeting = formatBrandGreeting(visit.raw, new Map([
          ["皮肤名", () => group.name], ["时段", () => visit.period || undefined],
        ]));
        if (visit.waiting || (!greeting && !next.mark)) { clear(); return; }
        if (painted?.row === found.row && painted.values === current && painted.greeting === greeting
          && painted.custom.parentElement === found.row.parentElement && getComputedStyle(found.row).display === "none") return;
        clear();
        paint(found, greeting, current);
      }
      const visualListeners = new Set();
      const subscribeVisual = fn => { visualListeners.add(fn); return () => visualListeners.delete(fn); };
      const watched = MARK + ", [data-conversation-content], [data-composer-seat], [" + OWN + "]";
      const relevant = node => node.nodeType === 1 && (node.matches(watched) || node.querySelector(watched));
      const observer = new MutationObserver(records => {
        // Treat the host's main-occurrence change as a new entrance without reading its session ID.
        if (visit && records.some(record => record.attributeName === "data-conversation-session" && record.target === visit.main)) visit = null;
        if (records.some(record => record.type === "attributes" ||
          [...record.addedNodes, ...record.removedNodes].some(relevant))) schedule();
      });
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-content-phase", "data-slot", "data-conversation-variant", "data-conversation-session", "hidden", "aria-hidden"] });
      document.addEventListener("visibilitychange", schedule);
      const offController = controller.subscribe(schedule);
      schedule();
      return () => {
        stopped = true;
        observer.disconnect();
        document.removeEventListener("visibilitychange", schedule);
        offController?.();
        clear();
        css.remove();
        for (const key of [...disposers.keys()]) slot(key, false);
        visualListeners.clear();
        images.clear();
      };
    }
    // </shared-brand>

    // ------------------------------------------------------------ 入口

    // 只声明真正必需的硬依赖。
    // sessions 是可选增强。RC.1 可能在皮肤插件启动后才提供它。
    exports.inject = ["theme", "slots"];

    exports.apply = function apply(ctx) {
      const style = document.createElement("style");
      style.dataset.plugin = PACKAGE_ID;
      style.textContent = SKIN_CSS;
      document.head.append(style);
      ctx.effect(() => () => style.remove(), "dsh-skin-groups: styles");

      const controller = new SkinController();
      controller.themeService = ctx.get("theme");
      // 可选服务的生命周期与页面不同。只在服务可用时订阅，卸载时释放。
      const followService = (name, subscribe) => {
        const mount = scope => {
          scope.effect(() => {
            let service;
            try { service = scope.get(name); } catch { return () => {}; }
            return subscribe(service);
          }, "dsh-skin-groups: " + name);
        };
        if (typeof ctx.inject === "function") ctx.inject([name], mount);
        else mount(ctx);
      };

      ctx.effect(() => () => controller.dispose(), "dsh-skin-groups: controller");
      const claimGreeting = (id, entry) => api("/brand/greeting", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, entry }) });
      ctx.effect(() => mountBrandClient(ctx, controller, React, assetUrl, claimGreeting), "dsh-skin-groups: branding");
      ctx.effect(() => controller.attachConversationAnchor(), "dsh-skin-groups: conversation portrait anchor");
      ctx.effect(() => controller.attachPortraitClicks(), "dsh-skin-groups: portrait click motion");
      ctx.effect(() => {
        const flush = () => { controller.commitManual(); void controller.flushMemory(); };
        window.addEventListener?.("pagehide", flush);
        return () => window.removeEventListener?.("pagehide", flush);
      }, "dsh-skin-groups: session memory flush");

      // 主题切换时同步遮罩颜色：浅色/深色偏好变化、注册表更新、
      // 或 system 偏好下 OS 配色翻转，都会触发 theme/change。
      ctx.effect(() => {
        const dispose = ctx.on("theme/change", () => {
          if (controller.changingTheme) return;
          if (controller.currentGroup && !hasCanvasArtwork(controller.currentGroup)) {
            // Wait until all listeners (including the host presenter) have
            // received the original change before publishing a narrower layer.
            void Promise.resolve().then(() => {
              const group = controller.colorGroup;
              if (!controller.disposed && group && !hasCanvasArtwork(group)) controller.updateThemeTokens(group);
            });
          }
          controller.cancelColorAnimation();
          try {
            controller.syncVeilColor(controller.currentGroup);
            controller.syncCodeColors(controller.currentGroup);
          } catch {
            /* 颜色同步失败不影响主题本身 */
          }
          // 背景按白天/黑夜绑定跟随主题切换（2026-10-21）
          try {
            controller.applyBackground();
            controller.syncChatAppearance?.();
            controller.emit();
          } catch {
            /* 背景还没挂上（首次启动）时忽略 */
          }
        });
        return () => {
          try {
            dispose?.();
          } catch {
            /* ignore */
          }
        };
      }, "dsh-skin-groups: follow theme for veil color");

      // 系统自动切档：只跟随当前激活会话的 running ⇄ idle（开关见设置页）
      followService("sessions", service => {
        controller.sessionsService = service;
        const stop = controller.attachAutoFollow();
        return () => { stop(); controller.sessionsService = undefined; };
      });

      // agent 主动切档：长轮询接 Host 的 SceneBus
      void controller.startSceneWatch();

      // 立绘滑条
      try {
        ctx.slots.inject("conversation.input.right", () =>
          ctx.slots.register({
            name: "conversation.input.right",
            id: "dsh-skin-groups-slider",
            order: 12,
            inject: () => ({ controller: controller }),
          }, FrameSlider));
      } catch (error) {
        console.warn("[dsh-skin-groups] 滑条注册失败:", error);
      }

      // 设置页
      ctx.slots.inject("settings.section", () =>
        ctx.slots.register({
          name: "settings.section",
          id: PACKAGE_ID,
          order: 16.5,
          label: "皮肤组",
          inject: () => ({ controller: controller }),
        }, SettingsPage));

      void controller.load();
    };

    return exports;
  },
});
