// Adapted from wangyuanchuan2022, PR #1 cbcf535. Run with --expose-gc [source directory] [fixture.zip].
// Measure the same sample and Host entry in a fresh, disposable DSH_HOME.
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.argv[2] ?? ".");
// 两侧使用完全相同的 18 张 PNG 和容器，或显式传入同一个大包。构造样本不计时。
const { zip } = await import("../lib/zip.js");
const png = fs.readFileSync(new URL("../icon.png", import.meta.url));
const characters = Array.from({ length: 18 }, (_, i) => "frame-" + i + ".png");
const sample = process.argv[3] ? fs.readFileSync(process.argv[3]) : zip(new Map([
  ["manifest.json", Buffer.from(JSON.stringify({ id: "bench", name: "Bench", characters }))],
  ...characters.map(name => [name, png]),
]));
const { SkinStore, readSkinPackage } = await import(pathToFileURL(join(root, "lib/store.js")));
const { apply } = await import(pathToFileURL(join(root, "lib/index.js")));
const home = fs.mkdtempSync(join(tmpdir(), "skin-bench-"));
process.env.DSH_HOME = home;
const cleanups = [];
const results = { node: process.version, sampleBytes: sample.length };
const round = n => +n.toFixed(3);

async function measure(name, count, run) {
  for (let i = 0; i < 3; i++) await run();
  const times = [];
  global.gc?.();
  const start = process.cpuUsage();
  for (let i = 0; i < count; i++) {
    const t = performance.now();
    await run();
    times.push(performance.now() - t);
  }
  const cpu = process.cpuUsage(start);
  times.sort((a, b) => a - b);
  const row = results[name] = {
    count, samplesMs: times.map(round), medianMs: round(times[Math.floor(count / 2)]), p95Ms: round(times[Math.ceil(count * .95) - 1]),
    meanCpuMs: round((cpu.user + cpu.system) / 1000 / count),
  };
  // Instrument a separate operation so counters do not affect timings.
  const originals = {};
  for (const key of ["readFileSync", "writeFileSync", "readdirSync"]) {
    row[key] = 0;
    originals[key] = fs[key];
    fs[key] = (...args) => { row[key]++; return originals[key](...args); };
  }
  syncBuiltinESMExports();
  const { from, concat } = Buffer;
  row.bufferCopyBytes = 0;
  Buffer.from = (data, ...args) => {
    if (Buffer.isBuffer(data)) row.bufferCopyBytes += data.length;
    return from(data, ...args);
  };
  Buffer.concat = (...args) => {
    const buffer = concat(...args);
    row.bufferCopyBytes += buffer.length;
    return buffer;
  };
  try {
    const output = await run();
    if (typeof output === "string" || Buffer.isBuffer(output)) row.outputBytes = Buffer.byteLength(output);
  } finally {
    Object.assign(Buffer, { from, concat });
    Object.assign(fs, originals);
    syncBuiltinESMExports();
  }
}

try {
  const store = new SkinStore(join(home, "skin-groups"));
  const { id } = store.install(sample);
  let handler;
  await apply({
    webServer: { register: route => { handler = route.handler; } },
    effect: setup => cleanups.push(setup()),
  });
  const getState = async () => {
    let body;
    await handler({ method: "GET", url: "/dsh-skin-groups/state?compact=1", headers: { host: "localhost" } },
      { writeHead: status => assert.equal(status, 200), end: data => { body = data; } });
    return body;
  };
  assert.equal(JSON.parse(await getState()).groups[0].id, id);
  await measure("state", 101, getState);
  await measure("readPackage", 21, () => readSkinPackage(sample));
  await measure("export", 11, () => store.exportPackage(id));
  const exported = readSkinPackage(store.exportPackage(id));
  assert.deepEqual(exported.files, readSkinPackage(sample).files);
  await measure("preview", 5, () => store.preview(sample));
  store.clearPreview();
  console.log(JSON.stringify(results, null, 2));
} finally {
  for (const dispose of cleanups.reverse()) dispose?.();
  fs.rmSync(home, { recursive: true, force: true });
}
