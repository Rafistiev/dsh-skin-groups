/** 通过宿主自己的组合树解析模块，避免插件另装一份内核。 */
export function packageTree(loader, name) {
  const entry = [...(loader.entries?.() ?? [])].find(row => row.options?.name === name);
  return entry?.parent?.tree ?? loader.root?.tree ?? loader;
}

export function sessionPackages(scope) {
  const name = scope.get("sessionData") ? "@deepseek-ai/dsh-session-store" : "@deepseek-ai/dsh-session";
  return { name, tree: packageTree(scope.get("loader"), name) };
}

/** 新版要等投影完成注册，再通过句柄读写。旧版 register 仅返回释放函数。 */
export async function acquireProjection(projections, definition) {
  const handle = await projections.register(definition);
  return typeof handle === "function"
    ? { dispose: handle, stateOf: session => projections.stateOf(session, definition.key) }
    : handle;
}
