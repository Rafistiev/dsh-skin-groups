/** Host 安装事务回归；WebP/PNG 是有效小图，sizes 模拟浏览器实际返回，非浏览器测试。 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SkinStore } from "../lib/store.js";
import { zip } from "../lib/zip.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4kNLwHwAGMAKkgxkajAAAAABJRU5ErkJggg==", "base64");
const webp = Buffer.from("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vz0AAA=", "base64");
const wide = Buffer.from("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoCAAEAAUAmJaQAA3AA/vz0AAA=", "base64");
function pack(version, face = webp, base = png) {
  const manifest = { id: "trial", version, name: "测试", characters: ["face.webp"], characterBase: "base.png", backgrounds: ["bg.webp"] };
  return zip(new Map([["manifest.json", Buffer.from(JSON.stringify(manifest))],
    ["face.webp", face], ["base.png", base], ["bg.webp", wide]]));
}
const root = mkdtempSync(join(tmpdir(), "skin-import-"));
const store = new SkinStore(root);
const snapshot = () => readdirSync(store.dirOf("trial")).sort().map(file => [file, readFileSync(join(root, "trial", file))]);
function prepare(data = pack("2")) {
  const { preview } = store.preview(data);
  const sizes = preview.files.map((_, index) => {
    const { bytes } = store.previewFile(preview.id, index);
    return [bytes.equals(wide) ? 2 : 1, 1];
  });
  return { id: preview.id, result: { sizes, replace: preview.replaces } };
}
function denied(code, action) {
  const before = snapshot(), version = store.metadataVersion;
  assert.throws(action, { code });
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(readdirSync(root), ["trial"]);
  assert.equal(store.metadataVersion, version);
}
try {
  const first = prepare(pack("1"));
  assert.equal(first.result.replace, false);
  assert.equal(store.commitPreview(first.id, first.result).version, "1");
  store.patchSettings("trial", { portrait: { offsetX: 88 } });
  denied("replacement-required", () => store.install(pack("2")));
  denied("invalid-asset", () => store.preview(pack("2", webp, png.subarray(0, 39))));
  denied("invalid-asset", () => store.preview(pack("2", webp.subarray(0, 22))));
  denied("image-size-mismatch", () => {
    const { id, result } = prepare(pack("2", wide));
    store.commitPreview(id, result);
  });
  denied("invalid-asset", () => {
    const { preview } = store.preview(pack("2"));
    store.commitPreview(preview.id, { sizes: [[1, 1], [1, 1], [2, 1]], replace: true });
  });
  denied("invalid-asset", () => {
    const { id, result } = prepare();
    result.sizes[1] = [0, 1];
    store.commitPreview(id, result);
  });
  denied("replacement-required", () => {
    const { id, result } = prepare();
    store.commitPreview(id, { ...result, replace: false });
  });
  const stale = prepare();
  store.patchSettings("trial", { portrait: { offsetX: 124 } });
  denied("stale-target", () => store.commitPreview(stale.id, stale.result));
  const former = prepare(), current = prepare();
  denied("preview-expired", () => store.commitPreview(former.id, former.result));
  assert.equal(store.commitPreview(current.id, current.result).version, "2");
  assert.equal(store.settingsOf("trial").portrait.offsetX, 124);
  denied("preview-expired", () => store.commitPreview(current.id, current.result));
  const cancelled = prepare();
  store.clearPreview();
  denied("preview-expired", () => store.previewFile(cancelled.id, 0));
  console.log("导入预检通过：新建、覆盖确认、损坏图片、混合格式画布、回执、并发、失效令牌、设置保留。");
} finally {
  store.clearPreview();
  rmSync(root, { recursive: true, force: true });
}
