/** 本机 .scene 是受限条件脚本。只读取独立目录，不从皮肤 ZIP、manifest 或 HTTP 接收代码。 */
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveFile, validTimeoutSeconds, SCENE_TRIGGER_NAMES, isSceneTool } from "./scene.js";

const MAX_BYTES = 16 * 1024;
export function parseSceneScript(text, characters) {
  if (Buffer.byteLength(text) > MAX_BYTES) throw Error("脚本超过 16 KiB");
  const branches = [];
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const fail = message => { throw Error("第 " + (i + 1) + " 行，" + message); };
    if (branches.length >= 64) fail("最多 64 条规则");
    const match = /^(?:if\s+(.+?)\s+)?return\s+(.+)$/.exec(line);
    if (!match) fail('需要 if 条件 return "表情" 或 return "表情"');
    const branch = {};
    for (const token of match[1]?.split("&&") ?? []) {
      const condition = token.trim();
      const flag = /^(!?)(running|thinking|abnormal)$/.exec(condition);
      const time = /^seconds\s*>=\s*(\d+)$/.exec(condition);
      const name = /^(tool|trigger)\s*==\s*"([^"]{1,128})"$/.exec(condition);
      const key = flag?.[2] ?? name?.[1] ?? (time && "seconds");
      if (!key || Object.hasOwn(branch, key)) fail("条件未知或重复");
      if (flag) branch[key] = !flag[1];
      if (time) {
        branch.seconds = Number(time[1]);
        if (!validTimeoutSeconds(branch.seconds)) fail("时间须为正整数秒");
      }
      if (name) {
        branch[key] = name[2];
        if (key === "trigger" && !SCENE_TRIGGER_NAMES.includes(name[2])) fail("未知触发类型");
        if (key === "tool" && (isSceneTool(name[2]) || !name[2].trim())) fail("不可用的工具名");
      }
    }
    let output;
    try { output = JSON.parse(match[2]); } catch { fail("返回值必须是双引号字符串或字符串数组"); }
    const files = Array.isArray(output) ? output : [output];
    if (!files.length || files.length > 32) fail("每条规则可选 1 至 32 张表情");
    branch.files = files.map(file => {
      const resolved = resolveFile(file, characters);
      if (!resolved.ok) fail(resolved.error);
      return resolved.file;
    });
    branches.push(branch);
  }
  return branches;
}

export function loadSceneScript(home, group) {
  if (!/^[a-z0-9-]{1,64}$/.test(group.id)) return undefined;
  const path = join(home, "skin-group-scripts", group.id + ".scene");
  try {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return undefined;
    if (!stat.isFile() || stat.size > MAX_BYTES) throw Error("需要不超过 16 KiB 的普通文件");
    return parseSceneScript(readFileSync(path, "utf8"), group.characters);
  } catch (error) {
    console.warn("[dsh-skin-groups] " + group.id + ".scene 已跳过，沿用内置规则：" + error.message);
    return undefined;
  }
}
