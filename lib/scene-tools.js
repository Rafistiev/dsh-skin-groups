import { packageTree } from "./runtime.js";

/** 绑定、工具声明、提示词和目录共同使用的可见性判定。 */
export function sceneToolVisible(tools, agent, toolSet) {
  if (!tools || !agent) return false;
  // RC.1 的 PTC 根只有 run_code，registered 才能按 Agent 检查程序绑定。
  if (typeof tools.registered === "function") return !!tools.registered("switch_scene", agent);
  const visible = toolSet ? toolSet.view(agent) : tools.view?.(agent)?.visible;
  return visible?.has("switch_scene") ?? true;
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
      scope.on("agent/created", ({ agent }) => update(agent), { global: true });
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
