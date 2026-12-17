/** Read-only package validator for external authors. */
import { readFileSync } from "node:fs";
import { readSkinPackage } from "../lib/store.js";

try {
  if (!process.argv[2]) throw new Error("用法：node scripts/validate-skin.mjs <皮肤包.zip>");
  const { manifest, files, settings } = readSkinPackage(readFileSync(process.argv[2]));
  console.log(JSON.stringify({ ok: true, schemaVersion: manifest.schemaVersion ?? 1, id: manifest.id,
    mode: manifest.characterBase ? "layered" : "full", base: manifest.characterBase ?? null,
    expressions: manifest.characters.length, backgrounds: manifest.backgrounds.length,
    assets: files.size, userSettings: settings !== undefined }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, code: error.code ?? "validation-failed", message: error.message }));
  process.exitCode = 1;
}
