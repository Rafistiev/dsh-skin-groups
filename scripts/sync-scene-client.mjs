/** DSH 的单文件 Client 不能直接 import 本地 ESM。只同步白名单中的纯函数。 */
import { readFileSync, writeFileSync } from "node:fs";
import * as scene from "../lib/scene.js";

const client = new URL("../lib/client.js", import.meta.url);
const source = readFileSync(client, "utf8");
const eol = source.includes("\r\n") ? "\r\n" : "\n";
const names = [
  "ROLES", "DISABLED_PRESET_GROUP", "boundGroupId", "validTimeoutSeconds", "OWN_SCENE_TOOLS", "isSceneTool",
  "activeTools", "automaticRule", "automaticChoice", "rolesWithRules", "fallbackFrame", "frameForRole", "clampFrame",
  "portraitBasename", "portraitStem", "parsePortraitName", "resolveFile", "scenePermissions", "canSwitch",
];
const definitions = names.map(name => {
  const value = scene[name];
  if (value === undefined) throw Error("未找到共享定义 " + name);
  const code = typeof value === "function" ? value.toString() : JSON.stringify(value);
  return code.startsWith("function ") ? code : "const " + name + " = " + code + ";";
});
const block = ["// <shared-scene>", "// 由 scripts/sync-scene-client.mjs 同步。修改 lib/scene.js 后重新生成。",
  ...definitions, "// </shared-scene>"].join("\n").split(/\r?\n/).map(line => line ? "    " + line : "").join(eol);
const marker = /^    \/\/ <shared-scene>[\s\S]*?^    \/\/ <\/shared-scene>/m;
if (!marker.test(source)) throw Error("缺少共享代码标记");
const next = source.replace(marker, () => block);
if (process.argv.includes("--check")) {
  if (source !== next) throw Error("Client 共享规则未同步，请运行 node scripts/sync-scene-client.mjs");
} else if (source !== next) writeFileSync(client, next);
