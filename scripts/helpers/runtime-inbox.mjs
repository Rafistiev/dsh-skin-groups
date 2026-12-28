/** 安装版没有导出 Inbox 类。探针直接运行对应代码，按方法体结束位置截取，避免依赖下一个方法名。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

/** 使用安装版投影来生成动态快照，并按会话记录去重。 */
export async function runtimeContextProjection(base, load) {
  const { createUserMessage } = await load("dsh-llm");
  const { deepEqualJson } = await load("dsh-util-values");
  const { isReplacementSurfaceEvent } = await load("dsh-session");
  const source = readFileSync(base + "dsh-agent-loop/lib/index.js", "utf8");
  const start = source.indexOf("//#region lib/types/runtime-context.js"), end = source.indexOf("//#endregion", start);
  assert.ok(start >= 0 && end > start, "找不到原生运行快照投影");
  return vm.runInNewContext(source.slice(start, end) + "\nRuntimeContextProjection", {
    createUserMessage, deepEqualJson, isReplacementSurfaceEvent,
  });
}

export function runtimeInbox(archive) {
  const { z } = createRequire(archive + "/dsh/package.json")("zod");
  const source = readFileSync(archive + "/dsh/node_modules/@deepseek-ai/dsh-agent-loop/lib/index.js", "utf8");
  const start = source.indexOf("//#region lib/types/inbox.js"), end = source.indexOf("//#endregion", start);
  assert.ok(start >= 0 && end > start, "找不到原生 Inbox 投影");
  const inbox = vm.runInNewContext(source.slice(start, end)
    + "\n({ ReactLoopInbox, inboxProjectionDefinition })", { z$1: z });
  const method = (name, globals = {}) => {
    const a = source.indexOf("\n\t" + name + "("), b = source.indexOf("\n\t}", a);
    assert.ok(a >= 0 && b > a, "找不到原生方法 " + name);
    return vm.runInNewContext("({" + source.slice(a, b + 3) + "})", globals)[name.replace(/^async /, "")];
  };
  return { ...inbox, inject: method("inject"), send: method("send"), method };
}
