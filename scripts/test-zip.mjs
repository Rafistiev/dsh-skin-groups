import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { crc32, zip, unzip } from "../lib/zip.js";

// Retain standard local/central headers but substitute a deflate payload.
function compressed(bytes) {
  const archive = zip(new Map([["x", bytes]]));
  const data = deflateRawSync(bytes);
  const local = archive.subarray(0, 31), directory = archive.subarray(31 + bytes.length);
  local.writeUInt16LE(8, 8);
  directory.writeUInt16LE(8, 10);
  local.writeUInt32LE(data.length, 18);
  directory.writeUInt32LE(data.length, 20);
  directory.writeUInt32LE(local.length + data.length, directory.length - 6);
  return Buffer.concat([local, data, directory]);
}

test("standard CRC, non-ASCII labels and independent stored buffers", () => {
  const bytes = Buffer.from("123456789");
  assert.equal(crc32(bytes), 0xcbf43926);
  const archive = zip(new Map([["图.png", bytes]]));
  bytes.fill(0);
  const output = unzip(archive);
  archive.fill(0);
  assert.equal(output.get("图.png").toString(), "123456789");
});

test("deflate and stored data share exact size and checksum checks", () => {
  for (const data of [Buffer.alloc(0), Buffer.alloc(8192, 7)]) {
    for (const archive of [compressed(data), zip(new Map([["x", data]]))]) {
      assert.deepEqual(unzip(archive, { maxExpandedBytes: data.length }).get("x"), data);
      const offset = archive.readUInt32LE(archive.length - 6);
      archive[offset + 16] ^= 1;
      assert.throws(() => unzip(archive), /CRC/);
    }
  }
});

test("size budget precedes allocation and bounds dishonest deflate metadata", () => {
  const data = Buffer.alloc(4096, 5);
  const archive = compressed(data);
  const directory = archive.readUInt32LE(archive.length - 6);
  assert.throws(() => unzip(archive, { maxExpandedBytes: 4095 }), { code: "too-large" });
  archive.writeUInt32LE(1, directory + 24);
  assert.throws(() => unzip(archive), { code: "too-large" });
  const pair = zip(new Map([["a", data], ["b", data]]));
  assert.throws(() => unzip(pair, { maxExpandedBytes: 8191 }), { code: "too-large" });
});

test("check local metadata and permit streaming data descriptors", () => {
  const archive = zip(new Map([["x", Buffer.from("text")]]));
  for (const field of [6, 8, 14, 18, 22]) {
    const bad = Buffer.from(archive);
    bad[field] ^= 1;
    assert.throws(() => unzip(bad), { code: "invalid-zip" });
  }
  const directory = archive.readUInt32LE(archive.length - 6);
  const descriptor = Buffer.from(archive.subarray(14, 26));
  archive.fill(0, 14, 26);
  archive[6] |= 8;
  archive[directory + 8] |= 8;
  archive.writeUInt32LE(directory + descriptor.length, archive.length - 6);
  const streamed = Buffer.concat([archive.subarray(0, directory), descriptor, archive.subarray(directory)]);
  assert.equal(unzip(streamed).get("x").toString(), "text");
});

test("corrupt bodies, conflicting file names and truncated central directory fail closed", () => {
  const archive = zip(new Map([["x", Buffer.from("text")]]));
  for (const index of [30, 31, archive.length - 22 - 47 + 32]) {
    const bad = Buffer.from(archive);
    bad[index] ^= 1;
    assert.throws(() => unzip(bad), { code: "invalid-zip" });
  }
  for (const name of ["../x", "a/../x", "a:b", "/x", "a\\x", "x\0.png"]) {
    assert.throws(() => zip(new Map([[name, Buffer.alloc(0)]])), { code: "unsafe-path" });
  }
});
