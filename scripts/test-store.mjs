import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SkinStore, StateStore, readSkinPackage } from "../lib/store.js";
import { zip } from "../lib/zip.js";
import { deriveTokenValues, parseHex } from "../lib/tokens.js";

test("derived primary button text stays legible at rest and on hover", () => {
  const brightness = color => parseHex(color).reduce((total, channel, i) => {
    const s = channel / 255;
    return total + [0.2126, 0.7152, 0.0722][i] * (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
  }, .05);
  const colors = ["#4a6dc7", "#82abff", "#007fff", "#00ff00", "#ff0000"];
  for (let n = 0; n < 256; n++) colors.push("#" + n.toString(16).padStart(2, "0").repeat(3));
  for (const accent of colors) {
    const values = deriveTokenValues({ accent });
    const text = brightness(values["--dsw-alias-label-primary-foreground"]);
    for (const state of ["fill", "hover"]) {
      const fill = brightness(values["--dsw-alias-button-primary-" + state]);
      assert.ok(Math.max(text / fill, fill / text) >= 4.5, accent + " " + state);
    }
  }
});

function fixture(t, initial) {
  const root = mkdtempSync(join(tmpdir(), "skin-state-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const skins = new SkinStore(join(root, "skins"));
  const file = join(root, "state.json");
  if (initial) writeFileSync(file, JSON.stringify(initial));
  for (const id of ["a", "b"]) {
    const manifest = { id, schemaVersion: 2, brand: { greetings: [id] }, defaults: { blur: { amount: 8 } } };
    skins.install(zip(new Map([["manifest.json", Buffer.from(JSON.stringify(manifest))]])));
  }
  const state = new StateStore(file);
  state.attachSkins(skins);
  return { skins, state, file };
}

test("portrait gaze and idle switches persist independently of fade time", t => {
  const { state, skins, file } = fixture(t);
  state.patch({ portraitTiming: { a: { fadeMs: 135, idle: false } } });
  state.patch({ portraitTiming: { a: { gaze: false } } });
  const saved = new StateStore(file).attachSkins(skins);
  assert.deepEqual(saved.portraitTiming.a, { fadeMs: 135, idle: false, gaze: false });
  assert.equal(saved.portraitTiming.b, undefined);
  assert.deepEqual(readSkinPackage(skins.exportPackage("a")).settings.overrides.portraitTiming, saved.portraitTiming.a);
  assert.throws(() => skins.patchSettings("a", { portraitTiming: { gaze: 1 } }), { code: "invalid-package-config" });
  const group = skins.settingsOf("a", { manifest: { characterBase: "base.png",
    defaults: { portraitTiming: { idle: false } } }, overrides: {} });
  assert.deepEqual(group.portraitTiming, { idle: false, fadeMs: 0 });
});

test("entrance opt-out survives export and other portrait changes", t => {
  const { state, skins, file } = fixture(t);
  state.patch({ portraitTiming: { a: { entrance: false, tail: false } } });
  state.patch({ portraitTiming: { a: { fadeMs: 0, gaze: true } } });
  const saved = new StateStore(file).attachSkins(skins);
  assert.deepEqual(saved.portraitTiming.a, { entrance: false, tail: false, fadeMs: 0, gaze: true });
  assert.equal(saved.portraitTiming.b, undefined);
  assert.deepEqual(readSkinPackage(skins.exportPackage("a")).settings.overrides.portraitTiming, saved.portraitTiming.a);
  assert.throws(() => skins.patchSettings("a", { portraitTiming: { entrance: "false" } }), { code: "invalid-package-config" });
  assert.throws(() => skins.patchSettings("a", { portraitTiming: { tail: 0 } }), { code: "invalid-package-config" });
});

test("per-group patches clamp legacy values and avoid rewriting global state", t => {
  const { state, skins, file } = fixture(t);
  assert.equal(state.get().blur.a.amount, 8);
  const saved = state.patch({ blur: { a: { amount: 125 } }, portrait: { a: { offsetY: -20.7 } } });
  assert.equal(saved.blur.a.amount, 100);
  assert.equal(saved.portrait.a.offsetY, -21);
  assert.equal(existsSync(file), false);
  assert.equal(state.patch({ blur: { a: null } }).blur.a.amount, 8);
  const next = state.patch({ enabled: false, blur: { b: { amount: 77 } } });
  assert.equal(next.enabled, false);
  assert.deepEqual(new StateStore(file).attachSkins(skins), next);
});

test("validate every group before persisting a batch", t => {
  const { state, skins } = fixture(t);
  assert.throws(() => state.patch({ blur: { a: { amount: 15 } },
    sceneRules: { b: [{ trigger: "idle", file: "missing.png" }] } }), { code: "invalid-package-config" });
  assert.deepEqual(skins.readSettings("a").overrides, {});
  assert.equal(state.get().blur.a.amount, 8);
});

test("migration preserves portable controls and refresh sees external edits", t => {
  const { state, skins, file } = fixture(t, { blur: { a: { amount: 17 } }, presets: { work: "a" } });
  assert.deepEqual(JSON.parse(readFileSync(file)).blur, {});
  assert.equal(skins.readSettings("a").overrides.blur.amount, 17);
  const external = new SkinStore(skins.root);
  external.patchSettings("a", { blur: { amount: 25 } });
  assert.equal(state.get().blur.a.amount, 17);
  assert.equal(state.refresh().blur.a.amount, 25);
  assert.equal(state.get().presets.work, "a");
  writeFileSync(join(skins.dirOf("b"), "settings.json"), "{");
  assert.throws(() => state.patch({ blur: { b: { amount: 42 } } }), { code: "invalid-package-config" });
  assert.equal(readFileSync(join(skins.dirOf("b"), "settings.json"), "utf8"), "{");
});

test("scoped brand palettes preserve unrelated colors in both modes", t => {
  const { skins } = fixture(t);
  const theme = { light: { accent: "#123456" }, dark: { accent: "#112233" } };
  skins.savePalette("a", theme);
  const saved = skins.savePalette("a", { light: { contrast: 27 }, dark: { contrast: 72 } }, "contrast");
  for (const mode of ["light", "dark"]) assert.equal(saved.theme[mode].accent, theme[mode].accent);
  assert.equal(saved.theme.dark.contrast, 72);
});

test("the published browser bundle embeds the tested branding source", () => {
  const client = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");
  const embedded = client.split("// <shared-brand>")[1].split("// </shared-brand>")[0];
  const source = readFileSync(new URL("../lib/brand-client.js", import.meta.url), "utf8");
  assert.equal(embedded.split("\n").slice(2).join("\n").replace(/^    /gm, "").trim(),
    source.replace(/^export /gm, "").trim());
});

test("settings invalidate replacement checks but keep the artwork URL stable", t => {
  const { skins } = fixture(t);
  const before = skins.revisions(skins.read("a"));
  const candidate = skins.preview(skins.exportPackage("a"));
  skins.patchSettings("a", { blur: { amount: 9 } });
  const after = skins.revisions(skins.read("a"));
  assert.equal(after.assetRevision, before.assetRevision);
  assert.notEqual(after.revision, before.revision);
  assert.throws(() => skins.commitPreview(candidate.preview.id, { replace: true, sizes: [] }), { code: "stale-target" });
  assert.equal(skins.settingsOf("a").blur.amount, 9);
});

test("a canceled import cannot discard a newer preview in a different window", t => {
  const { skins } = fixture(t);
  const first = skins.preview(skins.exportPackage("a")).preview;
  const second = skins.preview(skins.exportPackage("b")).preview;
  skins.clearPreview(first.id);
  assert.equal(skins.commitPreview(second.id, { sizes: [], replace: true }).id, "b");
  const last = skins.preview(skins.exportPackage("a")).preview;
  skins.clearPreview(last.id);
  assert.throws(() => skins.commitPreview(last.id, { sizes: [], replace: true }), { code: "preview-expired" });
});

test("invalid identifiers and inherited property names cannot change installed groups", t => {
  const { skins } = fixture(t);
  for (const id of [undefined, 1, ["a"], "../a", "A", " a "]) {
    assert.throws(() => skins.remove(id), { code: "invalid-id" });
  }
  for (const key of ["__proto__", "constructor", "prototype"]) {
    assert.throws(() => skins.patchSettings("a", { effects: { [key]: { opacity: 1 } } }),
      { code: "invalid-package-config" });
  }
  assert.deepEqual(skins.readSettings("a").overrides, {});
});

test("legacy artwork stays local on read and export, including directory links", t => {
  const { skins } = fixture(t);
  const dir = skins.dirOf("a");
  const setImage = image => writeFileSync(join(dir, "manifest.json"), JSON.stringify({ id: "a", characters: [image] }));
  for (const name of ["../b/out.png", "C:\\out.png", "not-art.json", "active.svg"]) {
    setImage(name);
    assert.equal(skins.read("a"), null);
  }
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  writeFileSync(join(dir, "local.png"), png);
  setImage(".\\local.png");
  assert.equal(skins.resolveAsset("a", "character", 0).mime, "image/png");
  assert.deepEqual(readSkinPackage(skins.exportPackage("a")).files.get("local.png"), png);
  writeFileSync(join(skins.dirOf("b"), "out.png"), png);
  symlinkSync(skins.dirOf("b"), join(dir, "other"), "junction");
  setImage("other/out.png");
  assert.equal(skins.resolveAsset("a", "character", 0), null);
  assert.throws(() => skins.exportPackage("a"), { code: "unsafe-path" });
});
