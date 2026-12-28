import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
execFileSync(process.execPath, [fileURLToPath(new URL("./sync-scene-client.mjs", import.meta.url)), "--check"], { stdio: "inherit" });
