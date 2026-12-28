import { packageTree } from "./runtime.js";

/** 与宿主 guidance 一致，只有当前作用域最终解析到本次注册才显示。 */
export function sceneToolVisible(tools, definition, agent, { scope = agent, toolSet } = {}) {
  if (!tools || !definition || !agent || !scope) return false;
  const { name } = definition;
  try {
    if (typeof tools.getRegistration === "function") {
      return tools.getRegistration(name, scope) === definition;
    }
    // 0.3.0-rc.1 的 registered 是旧实现细节，仅在缺少公开查询时兼容。
    if (typeof tools.registered === "function") return tools.registered(name, scope) === definition;
    if (tools.include) return false;
    const visible = toolSet ? toolSet.view(agent) : tools.view?.(agent)?.visible;
    return visible?.has(name) ?? false;
  } catch {
    // 同层同名冲突等查询失败时，撤下本插件的提示与目录。
    return false;
  }
}

export function installSceneTool(ctx, definition, activeSkin, onBinding) {
  let refresh = () => {}, ready;
  const tools = ctx.get?.("tools");
  if (tools?.register && !tools.include) {
    // 旧宿主仍按步骤求值；禁止在新版回落为无条件注册。
    ctx.effect(() => tools.register(definition, { when: ({ agent }) => !!activeSkin(agent) }),
      "dsh-skin-groups: switch_scene");
  } else if (ctx.inject) {
    const needs = ["tools", "agents", "agentPresets", "loader"];
    const mount = async scope => {
      const service = scope.get("tools"), agents = scope.get("agents");
      const loader = scope.get("loader");
      const tree = packageTree(loader, "@deepseek-ai/dsh-tools");
      const { AgentToolRegistry } = await tree.import("@deepseek-ai/dsh-tools/pipeline");
      const registry = new AgentToolRegistry();
      registry.register(definition);
      const update = agent => {
        if (!agent?.session?.id) return;
        const skin = activeSkin(agent);
        registry.set(agent, skin ? [definition.name] : []);
        onBinding(agent, skin);
      };
      // 未 set 的 Agent 默认没有任何工具，挂载时也要覆盖已有会话。
      const all = () => { for (const agent of agents.list()) update(agent); };
      scope.effect(() => service.include(registry), "dsh-skin-groups: agent tools");
      // Client 可能已先回报目录。先设置本插件的 Agent 名单，再让目录监听器按最终注册判权。
      scope.on("agent/created", ({ agent }) => update(agent), { global: true, prepend: true });
      scope.on("agent-preset/selected", id => update(agents.get(id)), { global: true });
      scope.effect(() => {
        refresh = all;
        return () => { if (refresh === all) refresh = () => {}; };
      });
      all();
    };
    // 子 fiber 要等父插件 active 才会启动。服务齐全时由父插件等待导入。
    if (needs.every(key => ctx.get?.(key))) ready = mount(ctx);
    else ctx.inject(needs, mount);
  }
  return { refresh: () => refresh(), ready };
}
